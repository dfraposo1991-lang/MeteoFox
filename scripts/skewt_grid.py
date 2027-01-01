"""Derive compact point-sounding tiles from the LABS pressure GRIB messages already retrieved.

No ECMWF client, retrieval or new parameters. Native model surface pressure is
not in the existing LABS data; do not guess a terrain mask from MSL pressure.
"""
from datetime import timezone
from pathlib import Path
import gzip, hashlib, json, struct
import numpy as np

LEVELS=(1000,925,850,700,600,500,400,300,250,200)
STEPS=tuple(range(9,55,3))
PARAMS=('t','r','u','v')
REGIONS={'A':(-49.,30.,17.,65.,.25),'B':(-10.,-6.,36.9,42.2,.1)}
TILE=20
MISSING=np.int16(-32768)
HEADER=struct.Struct('<4sI6H')

def iso(t):return t.astimezone(timezone.utc).isoformat().replace('+00:00','Z')
def sha(b):return hashlib.sha256(b).hexdigest()
def axes(region):
    w,e,s,n,res=region
    x=w+np.arange(round((e-w)/res)+1)*res
    y=s+np.arange(round((n-s)/res)+1)*res
    return x,y

class Writer:
    def __init__(self,cycle,output,regions=None,steps=STEPS,levels=LEVELS):
        self.cycle=cycle;self.output=Path(output);self.regions=regions or REGIONS;self.steps=tuple(steps);self.levels=tuple(levels)
        self.mask_steps={};self.seen=set();self.maps={};self.data={}
        self.coords={k:axes(v) for k,v in self.regions.items()}
        for k,(x,y) in self.coords.items():self.data[k]=np.full((len(self.steps),len(self.levels),len(y),len(x),4),MISSING,dtype='<i2')
    def _map(self,meta):
        ni,nj=meta['Ni'],meta['Nj'];dx,dy=meta['di'],meta['dj'];lon0,lat0=meta['lon0'],meta['lat0'];idir=-1 if meta['ineg'] else 1;jdir=1 if meta['jpos'] else -1
        # Open data is a regular global 0.1-degree grid. Reject any other grid
        # instead of extrapolating or trusting the nearest point of a regional file.
        if ni!=3600 or nj!=1801 or abs(dx-.1)>1e-6 or abs(dy-.1)>1e-6 or abs(abs(lat0)-90)>1e-5 or meta['alt'] or meta['jcon']:
            raise ValueError(f'Grelha global IFS 0p1 incompatível: {meta}')
        if (jdir==1 and lat0>0) or (jdir==-1 and lat0<0):raise ValueError('Orientação da latitude inválida')
        key=tuple(meta.items())
        if key in self.maps:return self.maps[key]
        result={}
        for r,(x,y) in self.coords.items():
            # For A the .25 grid is sampled at the nearest .1 point, with
            # deterministic ties; B points are exactly on the native .1 axes.
            i=np.floor(((x-lon0)*idir%360)/dx+.50000001).astype(int)%ni
            j=np.floor((y-lat0)*jdir/dy+.50000001).astype(int)
            if np.any((j<0)|(j>=nj)):raise ValueError('Ponto fora da grelha')
            result[r]=(j[:,None]*ni+i[None,:]).ravel()
        self.maps[key]=result;return result
    def add_values(self,step,level,param,values,meta,unit):
        if step not in self.steps or level not in self.levels or param not in PARAMS:raise ValueError('Campo inesperado')
        key=(step,level,param)
        if key in self.seen:raise ValueError('Campo duplicado')
        valid_units={'t':{'K'},'r':{'%'},'u':{'m s**-1','m s-1','m/s','m s^-1'},'v':{'m s**-1','m s-1','m/s','m s^-1'}}
        if unit not in valid_units[param]:raise ValueError(f'Unidade inválida {param}: {unit}')
        index=self._map(meta);values=np.asarray(values).ravel()
        if len(values)!=meta['Ni']*meta['Nj']:raise ValueError('Dimensões GRIB inválidas')
        for region,idx in index.items():
            z=values[idx].reshape(self.data[region].shape[2:4]);lo,hi={'t':(150,350),'r':(-2,200),'u':(-200,200),'v':(-200,200)}[param];good=np.isfinite(z)&(z>=lo)&(z<=hi)
            if good.mean()<.99:raise ValueError(f'Campo incompleto {key} {region}')
            if param=='t':z=z-273.15
            if param=='r':z=np.maximum(z,0)
            self.data[region][self.steps.index(step),self.levels.index(level),:,:,PARAMS.index(param)]=np.where(good,np.rint(z*10),MISSING).astype('<i2')
        self.seen.add(key)
    def message(self,gid,step,level,param,units):
        import eccodes as ec
        def get(name):return ec.codes_get(gid,name)
        if get('gridType')!='regular_ll' or get('typeOfLevel')!='isobaricInhPa' or get('stepType')!='instant' or get('centre')!='ecmf':raise ValueError('Campo não isobárico IFS')
        meta=dict(Ni=int(get('Ni')),Nj=int(get('Nj')),di=float(get('iDirectionIncrementInDegrees')),dj=float(get('jDirectionIncrementInDegrees')),lon0=float(get('longitudeOfFirstGridPointInDegrees')),lat0=float(get('latitudeOfFirstGridPointInDegrees')),ineg=bool(get('iScansNegatively')),jpos=bool(get('jScansPositively')),alt=bool(get('alternativeRowScanning')),jcon=bool(get('jPointsAreConsecutive')))
        self.add_values(step,level,param,ec.codes_get_array(gid,'values'),meta,units)
    def end_step(self,step):
        # The existing 0.1-degree retrieval has no native surface pressure.
        # A coarser 0.25-degree mask would falsely imply surface validation.
        self.mask_steps[str(step)]=False
    def finish(self):
        expected={(s,l,p) for s in self.steps for l in self.levels for p in PARAMS}
        if expected!=self.seen:raise ValueError(f'Dados de perfil incompletos: {len(expected-self.seen)} em falta')
        self.output.mkdir(parents=True,exist_ok=True);tiles={};regions={};total=0
        for k,arr in self.data.items():
            x,y=self.coords[k];regions[k]={'bounds':list(self.regions[k][:4]),'resolution':self.regions[k][4],'nx':len(x),'ny':len(y)}
            for y0 in range(0,len(y),TILE):
                for x0 in range(0,len(x),TILE):
                    field=arr[:,:,y0:y0+TILE,x0:x0+TILE,:];h,w=field.shape[2:4]
                    name=f'{k}-{y0//TILE:02d}-{x0//TILE:02d}.bin.gz'
                    raw=HEADER.pack(f'SK{k}1'.encode(),int(self.cycle.timestamp()),x0,y0,w,h,len(self.steps),len(self.levels))+field.tobytes(order='C')
                    b=gzip.compress(raw,compresslevel=5,mtime=0);(self.output/name).write_bytes(b);tiles[name]={'sha256':sha(b),'bytes':len(b)};total+=len(b)
        manifest={'schema':1,'run_utc':iso(self.cycle),'source_resolution':.1,'sampling':'nearest native grid point','steps':list(self.steps),'levels':list(self.levels),'fields':list(PARAMS),'units':['degC','%','m/s','m/s'],'scale':.1,'missing':int(MISSING),'tile_size':TILE,'regions':regions,'terrain_mask_resolution':None,'terrain_mask_steps':{str(s):self.mask_steps.get(str(s),False) for s in self.steps},'tiles':tiles,'bytes':total}
        b=json.dumps(manifest,separators=(',',':'),sort_keys=True).encode();(self.output/'manifest.json').write_bytes(b)
        print(f'Skew-T: {len(tiles)} zonas {total/1024/1024:.1f} MiB, RUN {iso(self.cycle)}',flush=True)
        return manifest

def verify(folder,cycle):
    folder=Path(folder);m=json.loads((folder/'manifest.json').read_text());assert m['schema']==1 and m['run_utc']==iso(cycle) and m['steps']==list(STEPS) and m['levels']==list(LEVELS) and m['fields']==list(PARAMS)
    names=set()
    for r,region in REGIONS.items():
        x,y=axes(region);shape=m['regions'][r];assert shape=={'bounds':list(region[:4]),'resolution':region[4],'nx':len(x),'ny':len(y)}
        for y0 in range(0,len(y),TILE):
            for x0 in range(0,len(x),TILE):
                w,h=min(TILE,len(x)-x0),min(TILE,len(y)-y0);name=f'{r}-{y0//TILE:02d}-{x0//TILE:02d}.bin.gz';names.add(name);b=(folder/name).read_bytes();entry=m['tiles'][name]
                assert len(b)==entry['bytes'] and sha(b)==entry['sha256'];raw=gzip.decompress(b)
                assert HEADER.unpack_from(raw)==(f'SK{r}1'.encode(),int(cycle.timestamp()),x0,y0,w,h,len(STEPS),len(LEVELS)) and len(raw)==HEADER.size+len(STEPS)*len(LEVELS)*h*w*4*2
    assert names==set(m['tiles']) and m['bytes']==sum(v['bytes'] for v in m['tiles'].values())
    return m
