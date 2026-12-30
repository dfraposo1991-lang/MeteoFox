"""C8 geometry: bounded exact native GFS records in normal GFS producer.
No alternate provider or independent cycle. Missing cloud base/top is valid.
One native record per field/3h validity; persist individual successes.
"""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError
import numpy as np
from avisos_campos import index,read
import eccodes as ec
from convection26 import FIELD_DIR,SHAPE,X,Y
from convection_c8 import thermal_geometry

FIELDS = {
    'base': ('PRES','convective cloud bottom level','convectiveCloudBottom',0,'Pa',3,0),
    'top': ('PRES','convective cloud top level','convectiveCloudTop',0,'Pa',3,0),
    **{f't{h}':('TMP',f'{h} mb','isobaricInhPa',h,'K',0,0) for h in (500,700,850,925)},
}
STEPS=tuple(range(9,55,3))
GEOMETRY=('base','top','cold','topT','depth')
BASES=('https://noaa-gfs-bdp-pds.s3.amazonaws.com/','https://storage.googleapis.com/global-forecast-system/')

def decode(blob,cycle,lead,key):
    _,_,leveltype,level,units,category,number=FIELDS[key]
    gid=ec.codes_new_from_message(blob)
    try:
        expected=dict(dataDate=int(cycle.strftime('%Y%m%d')),dataTime=cycle.hour*100,
                      endStep=lead,stepType='instant',centre='kwbc',discipline=0,
                      typeOfLevel=leveltype,level=level,units=units,
                      parameterCategory=category,parameterNumber=number,
                      Ni=1440,Nj=721,latitudeOfFirstGridPointInDegrees=90.,
                      longitudeOfFirstGridPointInDegrees=0.,latitudeOfLastGridPointInDegrees=-90.,
                      longitudeOfLastGridPointInDegrees=359.75,iDirectionIncrementInDegrees=.25,
                      jDirectionIncrementInDegrees=.25,iScansNegatively=0,jScansPositively=0,
                      jPointsAreConsecutive=0,alternativeRowScanning=0)
        for k,v in expected.items():
            if ec.codes_get(gid,k)!=v:raise ValueError(f'C8 {key} +{lead}: {k}')
        values=ec.codes_get_values(gid).reshape(721,1440)
        rr=np.rint((90-Y)*4).astype(int);cc=np.rint((X%360)*4).astype(int)
        native=values[np.ix_(rr,cc)];z=native.astype('f4')
        if ec.codes_get(gid,'bitmapPresent'):
            z[native==ec.codes_get(gid,'missingValue')]=np.nan
        validate_field(z,key)
        return z
    finally:ec.codes_release(gid)

def validate_field(a,key):
    if a.shape!=SHAPE:raise ValueError('C8 grid')
    finite=np.isfinite(a)
    if key.startswith('t') and key[1:].isdigit():
        if not finite.all() or a.min()<150 or a.max()>350:raise ValueError('C8 temperature')
    elif np.isinf(a).any() or np.any((a[finite]<=0)|(a[finite]>110000)):
        raise ValueError('C8 pressure')

def fetch(cycle,lead,key):
    name,level,*_=FIELDS[key]
    path=f'gfs.{cycle:%Y%m%d}/{cycle:%H}/atmos/gfs.t{cycle:%H}z.pgrb2.0p25.f{lead:03d}'
    for i,base in enumerate(BASES):
        url=base+path
        try:
            lines=index(url+'.idx')
            match=[j for j,line in enumerate(lines) if f':{name}:{level}:{lead} hour fcst:' in line]
            if len(match)!=1 or match[0]>=len(lines)-1:raise ValueError(f'C8 field {key} missing')
            start,end=[int(line.split(':')[1]) for line in lines[match[0]:match[0]+2]]
            if not 0<end-start<5000000:raise ValueError('C8 byte range')
            return decode(read(url,(start,end-start)),cycle,lead,key)
        except HTTPError as exc:
            if exc.code!=404 or i==len(BASES)-1:raise

def write(path,**kw):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix('.tmp')
    with tmp.open('wb') as out:np.savez_compressed(out,**kw)
    tmp.replace(path)

def load(path,cycle,lead):
    with np.load(path,allow_pickle=False) as data:
        if data['cycle'].item()!=cycle.strftime('%Y%m%d%H') or data['lead'].item()!=lead:
            raise ValueError('C8 cycle/lead')
        g=tuple(data[k] for k in GEOMETRY)
    if any(a.shape!=SHAPE or np.isinf(a).any() for a in g):raise ValueError('C8 geometry grid')
    for key,a in zip(GEOMETRY[:2],g[:2]):validate_field(a,key)
    if not np.isfinite(g[2]).all() or not np.isfinite(g[4]).all() or g[2].min()<0 or g[4].min()<0:
        raise ValueError('C8 geometry')
    return g

def collect(cycle,root,horizon):
    stamp=cycle.strftime('%Y%m%d%H')
    pending=root/'pending'/'c8'
    # Keep only active cycle; completed geometry lives in standard shared handoff.
    import shutil
    if pending.exists():
        for path in pending.iterdir():
            if path.is_dir() and path.name!=stamp:shutil.rmtree(path)
    local=pending/stamp
    shared=root/'shared'/'fields'/stamp/FIELD_DIR
    def one(lead):
        dest=shared/f'c8-{lead:03}.npz'
        try:load(dest,cycle,lead);return True
        except (OSError,ValueError,KeyError):pass
        arrays={}
        try:
            for key in FIELDS:
                path=local/f'{lead:03}-{key}.npz'
                try:
                    with np.load(path,allow_pickle=False) as d:
                        if d['cycle'].item()!=stamp or d['lead'].item()!=lead or d['key'].item()!=key:raise ValueError('identity')
                        a=d['value'];validate_field(a,key)
                except (OSError,ValueError,KeyError):
                    a=fetch(cycle,lead,key);write(path,cycle=stamp,lead=lead,key=key,value=a)
                arrays[key]=a
            _,cold,topT,depth=thermal_geometry(*(arrays[k] for k in FIELDS))
            write(dest,cycle=stamp,lead=lead,base=arrays['base'],top=arrays['top'],cold=cold,topT=topT,depth=depth)
            load(dest,cycle,lead)
            for key in FIELDS:(local/f'{lead:03}-{key}.npz').unlink(missing_ok=True)
            return True
        except Exception as exc:
            print(f'C8 GFS +{lead:03} pending: {exc}',flush=True)
            return False
    with ThreadPoolExecutor(max_workers=4) as pool:
        complete=all(list(pool.map(one,STEPS)))
    if complete:
        (root/'c8-cycle').write_text(stamp)
    return complete
