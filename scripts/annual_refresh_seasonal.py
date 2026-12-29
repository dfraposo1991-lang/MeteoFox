"""Update only the two official monthly NMME probability products. No historical recollection."""
from pathlib import Path
import argparse,calendar,datetime as dt,json,tempfile,urllib.request,base64
import numpy as np
from scipy.io import netcdf_file
def split_seasonal(path,out):
 obj=json.loads(Path(path).read_text());out=Path(out);out.mkdir(parents=True,exist_ok=True)
 a=obj['area'];months=obj['fields']['temperature']['probabilities']['months']
 assert months==obj['fields']['precipitation']['probabilities']['months']
 fields={k:np.frombuffer(base64.b64decode(v['probabilities']['base64']),dtype='<u2').reshape(v['probabilities']['shape']) for k,v in obj['fields'].items()}
 tiles={}
 for y in range(a['ny']):
  for x in range(a['nx']):
   lat=a['south']+y;lon=a['west']+x
   t=tiles.setdefault(f'{min(9,(lat-a["south"])//5)}_{min(15,(lon-a["west"])//5)}',{})
   probs={k:arr[:,y,x,:].tolist() for k,arr in fields.items()}
   assert all(999<=sum(p)<=1001 and all(0<=q<=1000 for q in p) for v in probs.values() for p in v)
   t[f'{lat},{lon}']=probs
 assert len(tiles)==160 and sum(map(len,tiles.values()))==3920
 for key,cells in tiles.items():
  (out/(key+'.json')).write_text(json.dumps({'schema':1,'issue':obj['issue'],'months':months,'cells':cells},separators=(',',':')))
 return {'tiles':len(tiles),'cells':3920}
BASE='https://ftp.cpc.ncep.noaa.gov/NMME/prob/netcdf/'
def run(issue,source,out):
 y,m=map(int,issue.split('-'));expected_issue=(y-1960)*12+m-1
 fields={};months=None
 for field,name in [('temperature','tmp2m'),('precipitation','prate')]:
  f=Path(source)/(f'{name}.{y:04}{m:02}.prob.mon.nc')
  with netcdf_file(f,'r',mmap=False) as ds:
   t=ds.variables['target'].data.astype(int)
   assert int(ds.variables['initial_time'].data[0])==expected_issue
   assert t[0]==expected_issue and np.array_equal(t,np.arange(t[0],t[0]+len(t)))
   mm=[f'{1960+v//12}-{v%12+1:02}' for v in t]
   # Keep same current/next-month method as original: start at lead 1.
   mm=mm[1:]
   if months is None:months=mm
   else:assert months==mm
   x=(ds.variables['lon'].data+180)%360-180;lat=ds.variables['lat'].data
   ix=[np.where(x==k)[0][0] for k in range(-49,31)];iy=[np.where(lat==k)[0][0] for k in range(17,66)]
   a=np.stack([ds.variables['prob_'+k].data[1:][:,iy,:][:,:,ix] for k in ['below','norm','above']],axis=-1).astype('float64')
   assert a.shape==(len(months),49,80,3) and np.isfinite(a).all() and (a>=0).all() and (a<=1).all() and np.max(np.abs(a.sum(axis=-1)-1))<1e-5
   raw=a*1000;q=np.floor(raw).astype('int32');diff=1000-q.sum(axis=-1);assert diff.min()>=0 and diff.max()<=3
   order=np.argsort(-(raw-q),axis=-1);rr,ii,jj=np.indices(diff.shape)
   for k in range(3):q[rr,ii,jj,order[...,k]]+=(diff>k)
   assert (q.sum(axis=-1)==1000).all() and np.max(np.abs(q-raw))<1.00001
   fields[field]={'probabilities':{'months':months,'shape':list(q.shape),'base64':base64.b64encode(q.astype('<u2').tobytes()).decode()}}
 data={'schema':1,'issue':issue,'area':{'id':'A3','west':-49,'east':30,'south':17,'north':65,'nx':80,'ny':49},'fields':fields}
 with tempfile.TemporaryDirectory() as d:
  p=Path(d)/'data.json';p.write_text(json.dumps(data,separators=(',',':')));return split_seasonal(p,out)
def main():
 ap=argparse.ArgumentParser();ap.add_argument('issue');ap.add_argument('out');ap.add_argument('--offline-source');a=ap.parse_args()
 dt.date.fromisoformat(a.issue+'-01')
 if a.offline_source:print(run(a.issue,a.offline_source,a.out));return
 with tempfile.TemporaryDirectory() as d:
  for name in ['tmp2m','prate']:
   fname=f'{name}.{a.issue.replace("-","")}.prob.mon.nc'
   with urllib.request.urlopen(BASE+fname,timeout=60) as r:b=r.read(8_000_001)
   assert 1000<len(b)<=8_000_000;Path(d,fname).write_bytes(b)
  print(run(a.issue,d,a.out))
def update_package(root,issue,offline=None):
 """Refresh only the official 160 seasonal tiles and exact asset hashes."""
 import annual_assets,shutil
 from urllib.error import HTTPError
 root=Path(root);annual=root/'annual_climate';manifest_path=annual/'manifest.json'
 manifest=json.loads(manifest_path.read_text())
 annual_assets.names(root)
 old=json.loads((annual/'seasonal/0_0.json').read_text())['issue']
 if issue<=old:
  print(json.dumps({'status':'already-current','issue':old}));return
 with tempfile.TemporaryDirectory() as d:
  tmp=Path(d);source=Path(offline) if offline else tmp/'source';source.mkdir(exist_ok=True)
  if not offline:
   try:
    for name in ['tmp2m','prate']:
     fname=f'{name}.{issue.replace("-","")}.prob.mon.nc'
     with urllib.request.urlopen(BASE+fname,timeout=60) as r:b=r.read(8_000_001)
     assert 1000<len(b)<=8_000_000
     (source/fname).write_bytes(b)
   except HTTPError as exc:
    if exc.code==404:
     print(json.dumps({'status':'not-yet-issued','issue':issue}));return
    raise
  tiles=tmp/'seasonal';run(issue,source,tiles)
  old_files={p.name for p in (annual/'seasonal').glob('*.json')}
  assert old_files=={p.name for p in tiles.glob('*.json')} and len(old_files)==160
  inventory_path=annual/'assets.json';inventory=json.loads(inventory_path.read_text())
  for path in tiles.glob('*.json'):
   rel='annual_climate/seasonal/'+path.name;assert rel in inventory['files']
   data=json.loads(path.read_text());assert data['issue']==issue
   inventory['files'][rel]=annual_assets.digest(path)
  for path in tiles.glob('*.json'):shutil.copyfile(path,annual/'seasonal'/path.name)
  y,m=map(int,issue.split('-'));manifest['seasonal_issue']=issue
  manifest['year']=max(manifest['year'],y+(m==12))
  manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,separators=(',',':')))
  inventory_path.write_text(json.dumps(inventory,separators=(',',':')))
  annual_assets.names(root)
  print(json.dumps({'status':'updated','issue':issue,'tiles':160,'historical_recollection':False}))
if __name__=='__main__':
 import sys
 if '--update-package' in sys.argv:
  ap=argparse.ArgumentParser();ap.add_argument('--update-package',required=True);ap.add_argument('--issue',default=dt.datetime.now(dt.timezone.utc).strftime('%Y-%m'));ap.add_argument('--offline-source');args=ap.parse_args()
  dt.date.fromisoformat(args.issue+'-01');update_package(args.update_package,args.issue,args.offline_source)
 else:main()
