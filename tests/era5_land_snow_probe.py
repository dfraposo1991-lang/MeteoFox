"""One-time official ERA5-Land de-accumulated falling-snow source pilot.
Selected island reference cells only; no operational forecast changes."""
import os,time,json,zipfile,tempfile
from pathlib import Path
import numpy as np,xarray as xr
from agera5_pilot import API,classify_error
DATASET='reanalysis-era5-land-timeseries'
POINTS={'madeira_high':[32.7,-16.9],'graciosa_high':[39.0,-28.0],'scotland_high':[56.8,-5.0]}
def analyse(path,point):
    with tempfile.TemporaryDirectory() as d:
        if zipfile.is_zipfile(path):
            with zipfile.ZipFile(path) as a:
                for i,info in enumerate(a.infolist()):
                    if info.filename.endswith('.nc'):(Path(d)/f'{i}.nc').write_bytes(a.read(info))
        else:(Path(d)/'data.nc').write_bytes(path.read_bytes())
        for p in Path(d).glob('*.nc'):
            with xr.open_dataset(p) as ds:
                sf=next((k for k in ds.data_vars if k.lower() in ('sf','snowfall')),None)
                if sf is None:continue
                a=ds[sf];tm='valid_time' if 'valid_time' in ds.coords else 'time'
                times=ds[tm].values.astype('datetime64[h]').reshape(-1)
                vals=a.values.reshape(-1)
                assert len(times)==len(vals)==31*24
                assert np.all(np.diff(times)==np.timedelta64(1,'h'))
                assert times[0]==np.datetime64('1991-01-01T00') and times[-1]==np.datetime64('1991-01-31T23')
                assert abs(float(ds.latitude.values.reshape(-1)[0])-point[0])<1e-4 and abs(float(ds.longitude.values.reshape(-1)[0])-point[1])<1e-4
                unit=a.attrs.get('units','')
                assert unit in ('m','m of water equivalent')
                n=int(np.isfinite(vals).sum())
                if n!=len(vals):return {'status':'incomplete','finite_hours':n,'hours':len(vals)}
                assert np.all(vals>=-1e-6)
                return {'status':'ok','variable':sf,'unit':unit,'finite_hours':n,'max_hourly_mm':float(vals.max()*1000),'monthly_snow_water_mm':float(np.maximum(vals,0).sum()*1000),'positive_hours':int(np.sum(vals>=.0001))}
    return {'status':'unexpected_variables'}
def main():
    key=os.environ.get('CDS_API_KEY')
    if not key:raise SystemExit('Missing CDS_API_KEY')
    import cdsapi
    api=cdsapi.Client(url=API,key=key,quiet=True,debug=False,timeout=90)
    out=Path('era5-land-snow-output');out.mkdir(exist_ok=True,parents=True);report={}
    for name,p in POINTS.items():
        dest=out/(name+'.nc');start=time.monotonic()
        try:
            api.retrieve(DATASET,{'variable':['snowfall'],'location':{'latitude':p[0],'longitude':p[1]},'date':['1991-01-01/1991-01-31'],'data_format':'netcdf'},str(dest))
            report[name]={**analyse(dest,p),'bytes':dest.stat().st_size,'point':p,'seconds':round(time.monotonic()-start,1)}
        except Exception as e:report[name]={'point':p,'status':'failed',**classify_error(e)}
        print(name,report[name]['status'],flush=True)
        (out/'report.json').write_text(json.dumps(report,indent=2))
        if report[name].get('category') in ('licence_or_terms','authentication','quota_or_rate_limit','invalid_request'):break
if __name__=='__main__':main()
