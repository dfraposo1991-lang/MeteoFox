"""One-time ERA5-Land daily precip/snow collection on exact selected geo chunks."""
import os,json,time,traceback,gzip,hashlib,sys
from pathlib import Path
import numpy as np,dask
from arco_continental_scale_probe import open_store,LAND_PRECIP,LAND_SNOW,EXPECTED,START,END,DAYS
from climate_snow_supplement import build
from climate_baseline import DATES
def slug(p):return f'{round(p[0]*100)}_{round(p[1]*100)}'
def main():
 plan=json.loads(Path(sys.argv[1]).read_text());batch=int(sys.argv[2]) if len(sys.argv)>2 else None;plan=plan['batches'][batch] if batch is not None else plan;out=Path('arco-snow-partial-output')/(f'{batch:02}' if batch is not None else 'pilot');out.mkdir(exist_ok=True,parents=True)
 key=os.environ['CDS_API_KEY'];start=time.monotonic()
 prefix_file=Path('snow-prefix/daily-selected.npz');assert hashlib.sha256(prefix_file.read_bytes()).hexdigest()=='7f12ed611da17cfcc46eed54e3207a88c302d8187d39248f39bcae74cf48e087'
 prefix=np.load(prefix_file,allow_pickle=False)
 prefix_points={tuple(p):i for i,p in enumerate(prefix['points'].tolist())}
 first=np.datetime64('1995-12-31T00','h');last=np.datetime64('2021-01-01T00','h')
 expected=np.arange(first,last+np.timedelta64(1,'h'),np.timedelta64(1,'h'))
 n_days=(len(expected)-1)//24
 assert n_days==9133 and np.array_equal(prefix['dates'],np.array(DATES[:1825],dtype='datetime64[D]'))
 assert [prefix['tp'].shape,prefix['sf'].shape]==[(1825,313),(1825,313)]
 # Instrument just bytes returned by remote reads, no credentials or URLs retained.
 from fsspec.implementations.http import HTTPFileSystem
 import threading
 lock=threading.Lock();counter={'bytes':0,'calls':0};original=HTTPFileSystem._cat_file
 async def counted(self,*args,**kwargs):
  b=await original(self,*args,**kwargs)
  with lock:counter['bytes']+=len(b);counter['calls']+=1
  return b
 HTTPFileSystem._cat_file=counted
 ps=open_store(LAND_PRECIP,key);ss=open_store(LAND_SNOW,key)
 assert np.array_equal(ps.latitude.values,ss.latitude.values) and np.array_equal(ps.longitude.values,ss.longitude.values)
 lat=np.asarray(ps.latitude.values);lon=np.asarray(ps.longitude.values)
 assert np.allclose([lat[0],lat[-1],len(lat)],[-90,90,1801]) and np.allclose([lon[0],lon[-1],len(lon)],[-179.9,180,3600])
 assert ps['tp'].encoding['chunks'][1:]==ss['sf'].encoding['chunks'][1:]==(4,8) or list(ps['tp'].encoding['chunks'][1:])==list(ss['sf'].encoding['chunks'][1:])==[4,8]
 report={'source':'Copernicus ERA5-Land SF+TP, 0.1 degree','days':DAYS,'reused_prefix_days':1825,'retrieved_remaining_days':n_days,'batch':batch,'groups':{},'requested':sum(len(g['points']) for g in plan)}
 for group in plan:
  ident='_'.join(map(str,group['chunk']));clock=time.monotonic()
  try:
   p=np.asarray(group['points']);y=np.array([np.abs(lat-a).argmin() for a,b in p]);x=np.array([np.abs(lon-b).argmin() for a,b in p])
   assert np.allclose(lat[y],p[:,0],atol=1e-5) and np.allclose(lon[x],p[:,1],atol=1e-5) and (y//4==group['chunk'][0]).all() and (x//8==group['chunk'][1]).all()
   a=int(y.min());b=int(x.min());data=[]
   for ds,name in [(ps,'tp'),(ss,'sf')]:
    ti='time' if 'time' in ds.coords else 'valid_time'
    with dask.config.set(scheduler='threads',num_workers=3):
     v=ds[name].isel(latitude=slice(a,int(y.max())+1),longitude=slice(b,int(x.max())+1)).sel({ti:slice('1995-12-31T00:00','2021-01-01T00:00')}).load()
    assert np.array_equal(v[ti].values.astype('datetime64[h]'),expected) and v.attrs['units'] in ('m','m of water equivalent')
    z=v.transpose(ti,'latitude','longitude').values[:,y-a,x-b].astype('float64')
    # Signed daily sums first; reject non-finite or meaningful negative source samples.
    finite=np.isfinite(z).all(axis=0)&(z>=-1e-6).all(axis=0)
    z=z[1:].reshape(n_days,24,len(p)).sum(1)*1000;data.append((z,finite))
   tp,pp=data[0];sf,sp=data[1];ok=pp&sp;hashes={};missing=[]
   for i,point in enumerate(p):
    if not ok[i]:missing.append(point.tolist());continue
    try:
     j=prefix_points[tuple(point.tolist())];r=build(np.concatenate([prefix['tp'][:,j],tp[:,i]]),np.concatenate([prefix['sf'][:,j],sf[:,i]]))
    except ValueError:missing.append(point.tolist());continue
    body=gzip.compress(b'MFSP'+bytes([1])+r.tobytes(),mtime=0);f=out/(slug(point)+'.snow.gz');f.write_bytes(body);hashes[slug(point)]=hashlib.sha256(body).hexdigest()
   report['groups'][ident]={'status':'complete','sha256':hashes,'missing':missing,'seconds':round(time.monotonic()-clock,2)}
  except Exception as e:
   status=getattr(e,'status',None) or getattr(e,'status_code',None);report['groups'][ident]={'status':'failed','missing':group['points'],'exception_type':type(e).__name__,'http_status':status if isinstance(status,int) else None,'frames':[{'file':Path(f.filename).name,'line':f.lineno} for f in traceback.extract_tb(e.__traceback__)[-5:]]}
  (out/'report.json').write_text(json.dumps(report,indent=2));print('chunk',ident,report['groups'][ident]['status'],flush=True)
  if report['groups'][ident].get('http_status') in (401,403,429):break
 report.update(complete=sum(len(g.get('sha256',{})) for g in report['groups'].values()),elapsed_seconds=round(time.monotonic()-start,2),http_payload_bytes=counter['bytes'],http_payload_calls=counter['calls'])
 (out/'report.json').write_text(json.dumps(report,indent=2));print({k:v for k,v in report.items() if k!='groups'},flush=True)
 if any(v.get('http_status') in (401,403,429) for v in report['groups'].values()):raise SystemExit('Provider access/rate cap; retain completed groups')
if __name__=='__main__':main()
