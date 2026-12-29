"""One-time ERA5 native 0.25 degree pilot. No production collection or publication."""
import datetime as dt, json, os, sys, tempfile, time, zipfile
from pathlib import Path
from agera5_pilot import API, classify_error
import numpy as np
import xarray as xr
DATASET='derived-era5-single-levels-daily-statistics'
AREA=[49,2,48.5,2.5] # Nine 0.25-degree cells, metropolitan Paris
DAYS=[f'{i:02}' for i in range(1,8)]
TASKS=[('tmax',['2m_temperature'],'daily_max',{'t2m':'K'}),
       ('tmin',['2m_temperature'],'daily_min',{'t2m':'K'}),
       ('cloud',['total_cloud_cover'],'daily_mean',{'tcc':'(0 - 1)'}),
       ('precip_snow',['total_precipitation','snowfall'],'daily_sum',{'tp':'m','sf':'m of water equivalent'})]
def request(variables,stat):
    return {'product_type':'reanalysis','variable':variables,'year':'1991','month':['01'],'day':DAYS,'daily_statistic':stat,'time_zone':'utc+00:00','frequency':'1_hourly','area':AREA}
def analyse(path,expected):
    saved={}
    with tempfile.TemporaryDirectory() as d:
        if zipfile.is_zipfile(path):
            with zipfile.ZipFile(path) as a:
                for i,info in enumerate(a.infolist()):
                    if not info.filename.endswith('.nc'):continue
                    p=Path(d)/f'{i}.nc';p.write_bytes(a.read(info))
        else:
            p=Path(d)/'data.nc';p.write_bytes(path.read_bytes())
        for p in Path(d).glob('*.nc'):
            with xr.open_dataset(p) as ds:
                for v in expected:
                    if v not in ds.data_vars:continue
                    a=ds[v];tm='valid_time' if 'valid_time' in a.dims else 'time'
                    assert set(a.dims)=={tm,'latitude','longitude'}, a.dims
                    a=a.transpose(tm,'latitude','longitude')
                    assert a.shape==(7,3,3),a.shape
                    assert np.array_equal(a[tm].values.astype('datetime64[D]'),np.arange(np.datetime64('1991-01-01'),np.datetime64('1991-01-08')))
                    assert np.allclose(sorted(a.latitude.values),[48.5,48.75,49.]) and np.allclose(sorted(a.longitude.values),[2.,2.25,2.5])
                    val=a.values.astype(float); assert np.isfinite(val).all()
                    unit=a.attrs.get('units','')
                    if v=='t2m': assert unit=='K' and np.all((val>180)&(val<350))
                    if v=='tcc': assert np.all((val>=-1e-6)&(val<=1.000001))
                    if v in ('tp','sf'): assert unit in ('m','m of water equivalent') and np.all((val>=-1e-7)&(val<1))
                    saved[v]={'unit':unit,'min':float(val.min()),'max':float(val.max()),'centre_series':list(map(float,a.sel(latitude=48.75,longitude=2.25).values)),'samples':int(val.size),'shape':list(val.shape)}
    assert set(saved)==set(expected),set(saved)
    return saved
def main():
    key=os.environ.get('CDS_API_KEY')
    if not key:raise SystemExit('Missing CDS_API_KEY')
    import cdsapi
    api=cdsapi.Client(url=API,key=key,quiet=True,debug=False,timeout=90)
    out=Path(sys.argv[1]);out.mkdir(exist_ok=True,parents=True)
    report={}
    for name,variables,stat,fields in TASKS:
        start=time.monotonic();p=out/(name+'.zip')
        try:
            api.retrieve(DATASET,request(variables,stat),str(p))
            report[name]={'status':'ok','bytes':p.stat().st_size,'seconds':round(time.monotonic()-start,1),'fields':analyse(p,fields)}
            print(name,'valid',p.stat().st_size,'bytes',flush=True)
        except Exception as e:
            report[name]={'status':'failed',**classify_error(e)}
            print(name,'failed',json.dumps(report[name]),flush=True)
        (out/'report.json').write_text(json.dumps(report,indent=2))
        if report[name]['status']=='failed':raise SystemExit('Pilot halted')
    assert all(x<=y for x,y in zip(report['tmin']['fields']['t2m']['centre_series'],report['tmax']['fields']['t2m']['centre_series']))
    assert all(x<=y+1e-6 for x,y in zip(report['precip_snow']['fields']['sf']['centre_series'],report['precip_snow']['fields']['tp']['centre_series']))
if __name__=='__main__':main()
