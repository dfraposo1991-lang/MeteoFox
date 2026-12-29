"""One bounded official CDS request: daily accumulations at 00Z, previous day."""
import os,time,json,zipfile,tempfile
from pathlib import Path
import numpy as np,xarray as xr
from agera5_pilot import API,classify_error
def main():
 import cdsapi
 key=os.environ['CDS_API_KEY'];out=Path('era5-land-midnight-output');out.mkdir(exist_ok=True)
 api=cdsapi.Client(url=API,key=key,quiet=True,debug=False,timeout=90)
 req={'variable':['total_precipitation','snowfall'],'year':'1991','month':'01','day':[f'{d:02}' for d in range(2,32)],'time':['00:00'],'area':[46.8,12.2,46.7,12.3],'data_format':'netcdf','download_format':'unarchived'}
 try:
  start=time.monotonic();file=out/'source.nc';api.retrieve('reanalysis-era5-land',req,str(file))
  with tempfile.TemporaryDirectory() as d:
   if zipfile.is_zipfile(file):
    with zipfile.ZipFile(file) as z:
     paths=[]
     for i,inf in enumerate(z.infolist()):
      if inf.filename.endswith('.nc'):
       p=Path(d)/f'{i}.nc';p.write_bytes(z.read(inf));paths.append(p)
   else:paths=[file]
   vals={}
   for path in paths:
    with xr.open_dataset(path) as ds:
     timeaxis='valid_time' if 'valid_time' in ds.coords else 'time'
     dates=ds[timeaxis].values.astype('datetime64[D]')-np.timedelta64(1,'D')
     assert np.array_equal(dates,np.arange(np.datetime64('1991-01-01'),np.datetime64('1991-01-31')))
     lat=ds.latitude.values;lon=ds.longitude.values;iy=np.argsort(lat);ix=np.argsort(lon)
     assert np.allclose(lat[iy],[46.7,46.8],atol=1e-4) and np.allclose(lon[ix],[12.2,12.3],atol=1e-4)
     for name,v in ds.data_vars.items():
      if name not in ('sf','tp'):continue
      assert v.attrs.get('units') in ('m','m of water equivalent')
      vals[name]=v.transpose(timeaxis,'latitude','longitude').values[:,iy,:][:,:,ix].astype(float)*1000
   assert set(vals)=={'sf','tp'} and all(v.shape==(30,2,2) and np.isfinite(v).all() for v in vals.values())
   assert all((v>=-.001).all() for v in vals.values()) and (vals['sf']<=vals['tp']+.001).all()
   np.savez_compressed(out/'daily.npz',latitude=np.array([46.7,46.8]),longitude=np.array([12.2,12.3]),**vals)
   report={'status':'ok','days':30,'cells':4,'actual_seconds':round(time.monotonic()-start,1),'source_bytes':file.stat().st_size}
 except Exception as e:report={'status':'failed',**classify_error(e)}
 (out/'report.json').write_text(json.dumps(report,indent=2));print('Midnight accumulation test:',report['status'],flush=True)
if __name__=='__main__':main()
