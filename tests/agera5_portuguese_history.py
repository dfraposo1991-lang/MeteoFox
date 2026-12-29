"""One-time collection of the 13 remaining selected Portuguese island cells.
No repeated downloads of the 12 already validated points.
Check selected coastal/mountain island native cells contain
actual daily AgERA5 data; no production collection, no main modifications."""
import os,time,json,zipfile,tempfile,datetime as dt
from pathlib import Path
import numpy as np,xarray as xr
from agera5_pilot import API,DATASET,VARIABLES,FIELDS,START,END,classify_error
POINTS={'pt_3280_-1690': [32.8, -16.9], 'pt_3700_-2510': [37.0, -25.1], 'pt_3770_-2560': [37.7, -25.6], 'pt_3780_-2550': [37.8, -25.5], 'pt_3780_-2520': [37.8, -25.2], 'pt_3850_-2850': [38.5, -28.5], 'pt_3850_-2840': [38.5, -28.4], 'pt_3860_-2870': [38.6, -28.7], 'pt_3870_-2820': [38.7, -28.2], 'pt_3870_-2810': [38.7, -28.1], 'pt_3870_-2730': [38.7, -27.3], 'pt_3870_-2720': [38.7, -27.2], 'pt_3870_-2710': [38.7, -27.1]}
VARS=VARIABLES[:7]
FIELDS=['Temperature_Air_2m_Max_24h', 'Temperature_Air_2m_Min_24h', 'Precipitation_Flux', 'Cloud_Cover_Mean_24h', 'Precipitation_Duration_Fraction', 'Precipitation_Solid_Duration_Fraction', 'Precipitation_Rain_Duration_Fraction']
DATE=np.arange(np.datetime64(START),np.datetime64(END)+np.timedelta64(1,'D'))
def analyse(path,point):
    with tempfile.TemporaryDirectory() as d:
        if zipfile.is_zipfile(path):
            with zipfile.ZipFile(path) as a:
                for i,info in enumerate(a.infolist()):
                    if info.filename.endswith('.nc'):(Path(d)/f'{i}.nc').write_bytes(a.read(info))
        else:(Path(d)/'data.nc').write_bytes(path.read_bytes())
        vals={};meta={}
        for p in Path(d).glob('*.nc'):
            with xr.open_dataset(p) as ds:
                tm='valid_time' if 'valid_time' in ds.coords else 'time'
                assert np.array_equal(ds[tm].values.astype('datetime64[D]').reshape(-1),DATE)
                for k,da in ds.data_vars.items():
                    if tm not in da.dims:continue
                    a=np.asarray(da.values).reshape(-1)
                    if len(a)!=len(DATE):raise ValueError('Not a single point')
                    vals[k]=a
                    meta[k]={'unit':da.attrs.get('units',''),'finite':int(np.isfinite(a).sum()),'min':float(np.nanmin(a)) if np.isfinite(a).any() else None,'max':float(np.nanmax(a)) if np.isfinite(a).any() else None}
                lat=float(ds.latitude.values.reshape(-1)[0]);lon=float(ds.longitude.values.reshape(-1)[0])
                assert abs(lat-point[0])<1e-4 and abs(lon-point[1])<1e-4
        if not set(FIELDS)<=set(vals):return {'status':'unexpected_variables','variables':meta}
        valid={k:meta[k]['finite'] for k in FIELDS}
        if any(n!=len(DATE) for n in valid.values()):return {'status':'incomplete','valid':valid,'variables':meta}
        tx,tn,pr,cloud,wet,solid,liquid=[vals[k] for k in FIELDS]
        assert np.all((tn<=tx)&(tn>180)&(tx<350)&(pr>=0)&(cloud>=0)&(cloud<=1)&(wet>=0)&(wet<=1)&(solid>=0)&(solid<=1)&(liquid>=0)&(liquid<=1))
        return {'status':'ok','variables':meta,'annual_precip_mm':round(float(pr.sum()/30),1),'mean_tmax_c':round(float(tx.mean()-273.15),2),'mean_tmin_c':round(float(tn.mean()-273.15),2)}
def main():
    key=os.environ.get('CDS_API_KEY')
    if not key:raise SystemExit('Missing CDS_API_KEY')
    import cdsapi
    api=cdsapi.Client(url=API,key=key,quiet=True,debug=False,timeout=90)
    out=Path('agera5-portuguese-history-output');out.mkdir(exist_ok=True)
    report={}
    for name,p in POINTS.items():
        dest=out/(name+'.nc');start=time.monotonic()
        try:
            api.retrieve(DATASET,{'variable':VARS,'location':{'latitude':p[0],'longitude':p[1]},'date':[f'{START}/{END}'],'data_format':'netcdf'},str(dest))
            result=analyse(dest,p)
            report[name]={**result,'point':p,'bytes':dest.stat().st_size,'seconds':round(time.monotonic()-start,1)}
        except Exception as e:
            report[name]={'point':p,'status':'failed',**classify_error(e)}
        print(name,report[name]['status'],flush=True)
        (out/'report.json').write_text(json.dumps(report,indent=2))
        if report[name].get('category') in ('licence_or_terms','authentication','quota_or_rate_limit'):break
if __name__=='__main__':main()
