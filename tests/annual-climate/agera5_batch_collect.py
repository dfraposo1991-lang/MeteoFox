"""One-time, bounded AgERA5 history for selected island reference cells only.
One request per distinct point; separate job batches, at most 2 jobs in parallel.
Do not publish data or alter operational runs. Save validated compact summaries
per cell, raw history only in temporary disk and then deleted. Track missing
points for selective retry instead of rerunning successful requests.
"""
import os,json,sys,tempfile,time,zipfile,hashlib
from pathlib import Path
import numpy as np,xarray as xr,gzip
from climate_baseline import DATES,DAYS,build
from climate_precip_types import build as buildtype
API='https://cds.climate.copernicus.eu/api'
DATASET='sis-agrometeorological-indicators-timeseries'
VARIABLES=['2m_temperature_24_hour_maximum','2m_temperature_24_hour_minimum','precipitation_flux','cloud_cover_24_hour_mean','precipitation_duration_fraction','solid_precipitation_duration_fraction','liquid_precipitation_duration_fraction']
FIELDS=['Temperature_Air_2m_Max_24h','Temperature_Air_2m_Min_24h','Precipitation_Flux','Cloud_Cover_Mean_24h','Precipitation_Duration_Fraction','Precipitation_Solid_Duration_Fraction','Precipitation_Rain_Duration_Fraction']
EXACT=np.array(DATES,dtype='datetime64[D]')
def slug(p):return f'{round(p[0]*100)}_{round(p[1]*100)}'
def source_array(path,point):
    vals={}
    with tempfile.TemporaryDirectory() as d:
        if zipfile.is_zipfile(path):
            with zipfile.ZipFile(path) as a:
                for i,info in enumerate(a.infolist()):
                    if info.filename.endswith('.nc'):(Path(d)/f'{i}.nc').write_bytes(a.read(info))
        else:(Path(d)/'data.nc').write_bytes(path.read_bytes())
        for p in Path(d).glob('*.nc'):
            with xr.open_dataset(p) as ds:
                tm='valid_time' if 'valid_time' in ds.coords else 'time'
                if not np.array_equal(ds[tm].values.astype('datetime64[D]').reshape(-1),EXACT):raise ValueError('date coverage')
                lat=float(ds.latitude.values.reshape(-1)[0]);lon=float(ds.longitude.values.reshape(-1)[0])
                if abs(lat-point[0])>1e-4 or abs(lon-point[1])>1e-4:raise ValueError('wrong location')
                for k,da in ds.data_vars.items():
                    if tm not in da.dims or k not in FIELDS:continue
                    a=np.asarray(da.values,dtype=float).reshape(-1)
                    if len(a)!=DAYS:raise ValueError('wrong number of records')
                    vals[k]=a
    if not set(FIELDS)<=set(vals):raise ValueError('unexpected variables')
    tx,tn,pr,cloud,wet,solid,liquid=[vals[k] for k in FIELDS]
    if not all(np.isfinite(a).all() for a in vals.values()):raise ValueError('missing values')
    if not np.all((tx>=tn)&(tn>180)&(tx<350)&(pr>=0)&(cloud>=0)&(cloud<=1)&(wet>=0)&(wet<=1)&(solid>=0)&(solid<=1)&(liquid>=0)&(liquid<=1)):raise ValueError('physical values')
    return tx,tn,pr,cloud,wet,solid,liquid
def err(e):
    response=getattr(e,'response',None);status=getattr(response,'status_code',None)
    message=str(e).lower()
    if any(w in message for w in ('licence','license','terms of use','terms and conditions','required agreements')):kind='licence_or_terms'
    elif status==401 or any(w in message for w in ('unauthenticated','unauthorized','invalid token','authentication failed','invalid credentials')):kind='authentication'
    elif status==429 or 'rate limit' in message:kind='quota_or_rate_limit'
    elif isinstance(e,ValueError):kind='validation'
    elif status in (400,422):kind='invalid_request'
    else:kind='source_unavailable'
    return {'status':'failed','category':kind,'http_status':status if isinstance(status,int) else None}
def main():
    key=os.environ.get('CDS_API_KEY')
    if not key:raise SystemExit('Missing CDS_API_KEY')
    batch=int(sys.argv[1]);plan=json.loads(Path(sys.argv[2]).read_text())
    points=plan['batches'][batch];assert 0<len(points)<=36
    assert len({tuple(p) for p in points})==len(points)
    out=Path('agera5-batch-output')/f'{batch:02}';out.mkdir(exist_ok=True,parents=True)
    rep=out/'report.json';report=json.loads(rep.read_text()) if rep.exists() else {}
    import cdsapi
    api=cdsapi.Client(url=API,key=key,quiet=True,debug=False,timeout=90)
    for p in points:
        label=slug(p);base=out/(label+'.baseline.gz');types=out/(label+'.types.gz')
        if report.get(label,{}).get('status')=='ok' and base.exists() and types.exists():continue
        start=time.monotonic()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                raw=Path(tmp)/'daily.nc'
                api.retrieve(DATASET,{'variable':VARIABLES,'location':{'latitude':p[0],'longitude':p[1]},'date':['1991-01-01/2020-12-31'],'data_format':'netcdf'},str(raw))
                tx,tn,pr,cloud,wet,solid,liquid=source_array(raw,p)
                source_sha=hashlib.sha256(raw.read_bytes()).hexdigest();source_bytes=raw.stat().st_size
                b=build(tx-273.15,tn-273.15,pr,cloud)
                t,kind=buildtype(pr,rain_duration=liquid,solid_duration=solid)
                base.write_bytes(gzip.compress(b.tobytes(),mtime=0));types.write_bytes(gzip.compress(b'MFPT'+bytes([1])+t.tobytes(),mtime=0))
                report[label]={'point':p,'status':'ok','days':DAYS,'variables':len(FIELDS),'source':'Copernicus AgERA5 time series','source_sha256':source_sha,'source_bytes':source_bytes,'baseline_bytes':base.stat().st_size,'types_bytes':types.stat().st_size,'annual_precip_mm':round(float(pr.sum()/30),1),'mean_tmax_c':round(float(tx.mean()-273.15),2),'mean_tmin_c':round(float(tn.mean()-273.15),2),'seconds':round(time.monotonic()-start,1)}
        except Exception as e:
            report[label]={'point':p,**err(e)}
        print(label,report[label]['status'],flush=True)
        rep.write_text(json.dumps(report,indent=2))
        if report[label].get('category') in ('licence_or_terms','authentication','quota_or_rate_limit','invalid_request'):break
    summary={'batch':batch,'requested':len(points),'complete':sum(v.get('status')=='ok' for v in report.values()),'missing':[p for p in points if report.get(slug(p),{}).get('status')!='ok']}
    (out/'summary.json').write_text(json.dumps(summary,indent=2))
    print(summary,flush=True)
if __name__=='__main__':main()
