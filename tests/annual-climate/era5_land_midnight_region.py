"""One-time regional daily accumulation benchmark. Keep exact selected points only."""
import os,time,json,zipfile,tempfile,sys
from pathlib import Path
import numpy as np,xarray as xr
from agera5_pilot import API,classify_error
def main():
 import cdsapi
 plan=json.loads(Path(sys.argv[1]).read_text());key=os.environ['CDS_API_KEY'];out=Path('era5-land-midnight-region-output');out.mkdir(exist_ok=True)
 api=cdsapi.Client(url=API,key=key,quiet=True,debug=False,timeout=90)
 # 1991–1995 valid dates, shifted one day = 1990-12-31..1995-12-30.
 # Retain exact dates in output; endpoint is filled by next 5-year block.
 req={'variable':['total_precipitation','snowfall'],'year':[str(y) for y in range(1991,1996)],'month':[f'{m:02}' for m in range(1,13)],'day':[f'{d:02}' for d in range(1,32)],'time':['00:00'],'area':plan['area'],'data_format':'netcdf','download_format':'unarchived'}
 try:
  start=time.monotonic();file=Path('era5-land-midnight-source.nc');api.retrieve('reanalysis-era5-land',req,str(file));points=np.array([p['cell'] for p in plan['cells']]);vals={}
  with tempfile.TemporaryDirectory() as d:
   if zipfile.is_zipfile(file):
    with zipfile.ZipFile(file) as z:
     paths=[]
     for i,inf in enumerate(z.infolist()):
      if inf.filename.endswith('.nc'):
       p=Path(d)/f'{i}.nc';p.write_bytes(z.read(inf));paths.append(p)
   else:paths=[file]
   for path in paths:
    with xr.open_dataset(path) as ds:
     timeaxis='valid_time' if 'valid_time' in ds.coords else 'time'
     dates=ds[timeaxis].values.astype('datetime64[D]')-np.timedelta64(1,'D')
     expected=np.arange(np.datetime64('1990-12-31'),np.datetime64('1995-12-31'))
     assert np.array_equal(dates,expected)
     lat=ds.latitude.values;lon=ds.longitude.values;iy=np.array([np.abs(lat-a).argmin() for a,b in points]);ix=np.array([np.abs(lon-b).argmin() for a,b in points])
     assert np.allclose(lat[iy],points[:,0],atol=1e-4) and np.allclose(lon[ix],points[:,1],atol=1e-4)
     for name,v in ds.data_vars.items():
      if name not in ('sf','tp'):continue
      assert v.attrs.get('units') in ('m','m of water equivalent')
      vals[name]=v.transpose(timeaxis,'latitude','longitude').values[1:,iy,ix].astype(float)*1000
   assert set(vals)=={'sf','tp'}
   good=np.isfinite(vals['sf']).all(axis=0)&np.isfinite(vals['tp']).all(axis=0)&(vals['sf']>=-.001).all(axis=0)&(vals['tp']>=-.001).all(axis=0)&(vals['sf']<=vals['tp']+.001).all(axis=0)
   np.savez_compressed(out/'daily-selected.npz',points=points[good],dates=dates[1:],tp=vals['tp'][:,good].astype('float32'),sf=vals['sf'][:,good].astype('float32'))
   report={'status':'ok','selected_cells':len(points),'valid_cells':int(good.sum()),'missing_points':points[~good].tolist(),'selected_days':len(dates)-1,'actual_seconds':round(time.monotonic()-start,1),'source_bytes':file.stat().st_size,'actual_tile':plan['tile']}
 except Exception as e:report={'status':'failed',**classify_error(e)}
 (out/'report.json').write_text(json.dumps(report,indent=2));print('Midnight region test:',report['status'],flush=True)
if __name__=='__main__':main()
