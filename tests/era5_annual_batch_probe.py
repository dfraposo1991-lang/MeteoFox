"""One-year, 2x2-degree continental pilot for annual retrieval feasibility.
No production workflow, no publishing, and no new meteorological RUNs.
"""
import os,time,json,zipfile,tempfile,datetime as dt
from pathlib import Path
import numpy as np,xarray as xr
from agera5_pilot import API,classify_error
DATASET='derived-era5-single-levels-daily-statistics'
YEAR=1991; AREA=[47,9,45,11]
DATES=np.arange(np.datetime64(f'{YEAR}-01-01'),np.datetime64(f'{YEAR+1}-01-01'))
TASKS=[('tmax',['2m_temperature'],'daily_max',{'t2m':'K'}),('tmin',['2m_temperature'],'daily_min',{'t2m':'K'}),('cloud',['total_cloud_cover'],'daily_mean',{'tcc':'(0 - 1)'}),('precip_snow',['total_precipitation','snowfall'],'daily_sum',{'tp':'m','sf':'m of water equivalent'})]
def req(v,stat):
    return {'product_type':'reanalysis','variable':v,'year':str(YEAR),'month':[f'{i:02}' for i in range(1,13)],'day':[f'{i:02}' for i in range(1,32)],'daily_statistic':stat,'time_zone':'utc+00:00','frequency':'1_hourly','area':AREA}
def analyse(path,expected):
    out={};arrays={}
    with tempfile.TemporaryDirectory() as d:
        if zipfile.is_zipfile(path):
            with zipfile.ZipFile(path) as a:
                for i,info in enumerate(a.infolist()):
                    if info.filename.endswith('.nc'):
                        (Path(d)/f'{i}.nc').write_bytes(a.read(info))
        else:(Path(d)/'data.nc').write_bytes(path.read_bytes())
        for p in Path(d).glob('*.nc'):
            with xr.open_dataset(p) as ds:
                for v in expected:
                    if v not in ds.data_vars:continue
                    a=ds[v];tm='valid_time' if 'valid_time' in a.dims else 'time'
                    assert set(a.dims)=={tm,'latitude','longitude'}
                    a=a.transpose(tm,'latitude','longitude').sortby('latitude').sortby('longitude')
                    assert a.shape==(len(DATES),9,9),a.shape
                    assert np.array_equal(a[tm].values.astype('datetime64[D]'),DATES)
                    assert np.allclose(a.latitude.values,np.arange(45,47.01,.25)) and np.allclose(a.longitude.values,np.arange(9,11.01,.25))
                    arr=a.values.astype(np.float32);assert np.isfinite(arr).all()
                    unit=a.attrs.get('units','')
                    if v=='t2m':assert unit=='K' and np.all((arr>180)&(arr<350))
                    if v=='tcc':assert np.all((arr>=-1e-6)&(arr<=1.000001))
                    if v in ('tp','sf'):assert unit in ('m','m of water equivalent') and np.all((arr>=-1e-7)&(arr<1))
                    out[v]={'unit':unit,'min':float(arr.min()),'max':float(arr.max()),'positive_days':int((arr>1e-4).sum()),'samples':int(arr.size),'shape':list(arr.shape)}
                    arrays[v]=arr
    assert set(out)==set(expected)
    return out,arrays
def main():
    key=os.environ.get('CDS_API_KEY')
    if not key:raise SystemExit('Missing CDS_API_KEY')
    import cdsapi
    api=cdsapi.Client(url=API,key=key,quiet=True,debug=False,timeout=120)
    out=Path('era5-annual-batch-output');out.mkdir(exist_ok=True)
    report={};stack={}
    for name,variables,stat,fields in TASKS:
        start=time.monotonic();p=out/(name+'.zip')
        try:
            api.retrieve(DATASET,req(variables,stat),str(p))
            summary,arrays=analyse(p,fields)
            stack.update({(name if k=='t2m' else k):a for k,a in arrays.items()})
            report[name]={'status':'ok','bytes':p.stat().st_size,'seconds':round(time.monotonic()-start,1),'fields':summary}
            print(name,'valid',p.stat().st_size,'bytes',flush=True)
        except Exception as e:
            report[name]={'status':'failed',**classify_error(e)}
            print(name,'failed',json.dumps(report[name]),flush=True)
        (out/'report.json').write_text(json.dumps(report,indent=2))
        if report[name]['status']=='failed':raise SystemExit('Pilot halted')
    assert np.all(stack['tmin']<=stack['tmax']+1e-5)
    assert np.all(stack['sf']<=stack['tp']+1e-6)
    assert np.any(stack['sf']>1e-4),'Expected actual falling snow in the Alps pilot.'
    np.savez_compressed(out/'annual_arrays.npz',**stack)
    report['total']={'bytes':sum(r['bytes'] for r in report.values()),'samples':sum(a.size for a in stack.values()),'seconds':round(sum(r['seconds'] for r in report.values()),1),'snowfall_mm_max_daily':float(stack['sf'].max()*1000)}
    (out/'report.json').write_text(json.dumps(report,indent=2))
if __name__=='__main__':main()
