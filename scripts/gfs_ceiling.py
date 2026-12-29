"""NOAA GFS native cloud ceiling, collected inside the normal GFS hourly producer.
Collect one GRIB record per 3 h lead, preserve partial progress, publish only
complete atomic runs. No new requests for runs already published.
"""
import datetime as dt
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys
from urllib.error import HTTPError

import eccodes as ec
import numpy as np
from PIL import Image
from avisos_campos import index, read
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from meteofox_domains import AREA_A, axes

STEPS = tuple(range(0, 121, 3))
BOUNDS = [[AREA_A[2], AREA_A[0]], [AREA_A[3], AREA_A[1]]]
SIZE = (951, 832)
TILE = 64
LIMITS = np.array([200, 500, 1000, 1500, 3000, 5000])
CLEAR = np.uint32(0xfffffe)
MISSING = np.uint32(0xffffff)
PALETTE = np.array([[146,32,79,255],[210,45,56,255],[231,106,47,255],[246,177,61,255],
                    [233,228,74,255],[57,175,105,255],[215,231,238,255]], dtype=np.uint8)
BASES = ('https://noaa-gfs-bdp-pds.s3.amazonaws.com/', 'https://storage.googleapis.com/global-forecast-system/')


def native(blob, cycle, lead, terrain=False):
    gid = ec.codes_new_from_message(blob)
    try:
        expected = dict(dataDate=int(cycle.strftime('%Y%m%d')), dataTime=cycle.hour*100,
                        stepType='instant', endStep=lead, centre='kwbc', discipline=0,
                        typeOfLevel='surface' if terrain else 'cloudCeiling',
                        parameterCategory=3, parameterNumber=5,
                        units='m' if terrain else 'gpm')
        for k, v in expected.items():
            if ec.codes_get(gid, k) != v:
                raise ValueError(f'CEIL +{lead}: {k} incorreto')
        x,y = axes()
        lat = ec.codes_get_array(gid, 'latitudes')
        lon = (ec.codes_get_array(gid, 'longitudes')+180)%360-180
        w,e,s,n = AREA_A
        mask = (lat>=s)&(lat<=n)&(lon>=w)&(lon<=e)
        lat,lon,values = lat[mask],lon[mask],ec.codes_get_values(gid)[mask]
        if ec.codes_get(gid, 'bitmapPresent'):
            values=np.where(ec.codes_get_array(gid,'bitmap')[mask]==1,values,np.nan)
        order=np.lexsort((lon,-lat))
        if not (np.array_equal(lat[order],np.repeat(y[::-1],len(x))) and
                np.array_equal(lon[order],np.tile(x,len(y)))):
            raise ValueError('Grelha CEIL incompatível')
        values=values[order].reshape(len(y),len(x))
        if not terrain:
            # UPP no-ceiling is exactly 20000 gpm before GRIB packing.
            # Real packed GFS has 0.4 gpm precision and can decode as
            # 19999.842 or 20000.299. Account for the native quantization
            # increment (one bin), not a fixed epsilon or a cloud-height guess.
            quantum=2.0**ec.codes_get(gid,'binaryScaleFactor') * 10.0**(-ec.codes_get(gid,'decimalScaleFactor'))
            values=normalize_clear(values,quantum)

        if terrain and (not np.isfinite(values).all() or values.min()<-1000 or values.max()>10000):
            raise ValueError('Orografia inválida')
        return values
    finally:
        ec.codes_release(gid)


def normalize_clear(values,quantum):
    if not np.isfinite(quantum) or quantum<=0 or quantum>10:
        raise ValueError('Precisão GRIB ceiling inválida')
    return np.where(np.isfinite(values)&(np.abs(values-20000)<=quantum*1.001),20000.,values)


def agl(msl, terrain):
    # NOAA UPP AVIATION.f CALCEILING: GFS uses CLDZ (MSL); 20000 m
    # encodes no diagnosed ceiling. Pack tolerance accounts for GRIB rounding.
    # Reference: https://github.com/NOAA-EMC/UPP/blob/develop/sorc/ncep_post.fd/AVIATION.f
    good=np.isfinite(msl)&(msl>=0)&(msl<=20000.1)
    clear=good&(msl>=19999.9)
    feet=np.floor(np.maximum(msl-terrain,0)*3.280839895)
    return np.where(clear,CLEAR,np.where(good,feet,MISSING)).astype('uint32')


def fetch_field(cycle, lead, key, terrain=False):
    path=f'gfs.{cycle:%Y%m%d}/{cycle:%H}/atmos/gfs.t{cycle:%H}z.pgrb2.0p25.f{lead:03d}'
    for i,base in enumerate(BASES):
        url=base+path
        try:
            lines=index(url+'.idx')
            match=[pos for pos,line in enumerate(lines) if key in line]
            if len(match)!=1: raise ValueError('HGT ausente ou ambígua')
            offset,end=[int(line.split(':')[1]) for line in lines[match[0]:match[0]+2]]
            return native(read(url,(offset,end-offset)),cycle,lead,terrain)
        except HTTPError as exc:
            if exc.code!=404 or i==len(BASES)-1: raise


def fetch(cycle, lead, terrain):
    return agl(fetch_field(cycle,lead,':HGT:cloud ceiling:'),terrain)


def terrain_for_cycle(cycle,pending):
    path=pending/'terrain.npy'
    x,y=axes()
    if path.exists():
        a=np.load(path,allow_pickle=False)
        if a.shape==(len(y),len(x)) and np.isfinite(a).all() and a.min()>=-1000 and a.max()<=10000:
            return a
    value=fetch_field(cycle,0,':HGT:surface:',True)
    tmp=path.with_suffix('.tmp')
    with tmp.open('wb') as f:np.save(f,value,allow_pickle=False)
    tmp.replace(path)
    return value


def stamp(cycle): return cycle.strftime('%Y%m%d%H')
def iso(cycle): return cycle.isoformat()
def digest(path): return hashlib.sha256(path.read_bytes()).hexdigest()


def rgb_values(values):
    return np.stack((values>>16,(values>>8)&255,values&255),axis=-1).astype('uint8')


def raster_indices():
    w,e,s,n=AREA_A; W,H=SIZE
    x=w+(np.arange(W)+.5)*(e-w)/W
    merc=lambda latitude:np.arcsinh(np.tan(np.deg2rad(latitude)))
    y=np.rad2deg(np.arctan(np.sinh(merc(n)-(np.arange(H)+.5)*(merc(n)-merc(s))/H)))
    return np.clip(np.floor((n-y)*4+.5).astype(int),0,round((n-s)*4)),np.clip(np.floor((x-w)*4+.5).astype(int),0,round((e-w)*4))


def render(values,path):
    iy,ix=raster_indices()
    classes=np.searchsorted(LIMITS,values[np.ix_(iy,ix)],side='right')
    rgba=PALETTE[classes]
    rgba[values[np.ix_(iy,ix)]>=CLEAR,3]=0
    Image.fromarray(rgba).save(path,optimize=True)


def collect(cycle,root,horizon=120,pending_root=None):
    directory=stamp(cycle)
    pending=(pending_root or root/'pending')/directory/'v2';pending.mkdir(parents=True,exist_ok=True)
    x,y=axes()
    terrain=terrain_for_cycle(cycle,pending)
    def one(lead):
        path=pending/f'{lead:03}.npy'
        if path.exists():
            try:
                a=np.load(path,allow_pickle=False)
                if a.shape==(len(y),len(x)) and a.dtype==np.uint32 and a.max()<16777216:return a
            except (OSError,ValueError,EOFError):pass
        values=fetch(cycle,lead,terrain)
        tmp=path.with_suffix('.tmp')
        with tmp.open('wb') as f:np.save(f,values,allow_pickle=False)
        tmp.replace(path)
        print(f'CEIL +{lead:03} · {values.size} pontos',flush=True)
        return values
    with ThreadPoolExecutor(max_workers=4) as pool:
        return np.stack(list(pool.map(one,[lead for lead in STEPS if lead<=horizon])))


def build(cycle,root,values):
    x,y=axes()
    assert values.shape==(len(STEPS),len(y),len(x)) and values.dtype==np.uint32 and values.max()<16777216
    directory=stamp(cycle)+'-gfs2'
    target=root/directory;target.mkdir(exist_ok=True)
    frames=[]
    for step,frame in zip(STEPS,values):
        name=f'CEIL_{step:03}.png';render(frame,target/name)
        frames.append(dict(step=step,file=name,valid_utc=iso(cycle+dt.timedelta(hours=step)),sha256=digest(target/name)))
    tiles=target/'points';tiles.mkdir(exist_ok=True)
    hashes={}
    for j in range(0,len(y),TILE):
        for i in range(0,len(x),TILE):
            block=values[:,j:j+TILE,i:i+TILE]
            _,h,w=block.shape
            name=f'{i//TILE}_{j//TILE}.png'
            Image.fromarray(rgb_values(block.reshape(len(STEPS)*h,w))).save(tiles/name,optimize=True)
            hashes[name]=digest(tiles/name)
    return dict(product='gfs-ceiling',diagnostic_version=2,source='NOAA GFS',parameter='HGT:cloud ceiling',unit='ft AGL',clear_code=int(CLEAR),missing_code=int(MISSING),resolution=.25,
                projection='EPSG:3857',bounds=BOUNDS,run_utc=iso(cycle),directory=directory,frames=frames,
                size=list(SIZE),point_tiles=dict(version=1,width=len(x),height=len(y),tile_size=TILE,hashes=hashes))


def publish(cycle,root,horizon=120,pending_root=None):
    root.mkdir(exist_ok=True,parents=True)
    manifest=root/'manifest.json'
    old=json.loads(manifest.read_text()) if manifest.exists() else {'runs':[]}
    runs=old['runs']
    if runs and dt.datetime.fromisoformat(runs[0]['run_utc'])>=cycle:
        print('CEIL já publicada; sem pedidos NOAA');return
    values=collect(cycle,root,horizon,pending_root)
    if horizon<120:return
    if np.any(np.all(values==MISSING,axis=(1,2))):raise ValueError('Prazo CEIL inteiramente ausente')
    try:
        fresh=build(cycle,root,values)
    except Exception:
        import shutil
        shutil.rmtree(root/(stamp(cycle)+'-gfs2'),ignore_errors=True)
        raise
    # The latest complete series, plus the preceding validated runs, remain
    # available to clients using another model's valid-time axis.
    runs=[fresh,*[r for r in runs if r.get('diagnostic_version')==2]][:4]
    tmp=manifest.with_suffix('.tmp');tmp.write_text(json.dumps(dict(schema=1,runs=runs),separators=(',',':')));tmp.replace(manifest)
    import shutil
    shutil.rmtree((pending_root or root/'pending')/stamp(cycle),ignore_errors=True)
    if pending_root is None:shutil.rmtree(root/'pending',ignore_errors=True)
    for p in root.glob('*-gfs[12]'):
        if p.name not in {r['directory'] for r in runs}:shutil.rmtree(p)
