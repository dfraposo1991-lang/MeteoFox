"""Bounded official ECMWF ARCO feasibility test after CDS annual aggregation timeout.
Use user's existing CDS credential only against official arco.datastores.ecmwf.int.
Never print credential, raw exceptions, or authenticated URLs. No full-grid download.
"""
import os,json,time,traceback
from pathlib import Path
import numpy as np,xarray as xr
from climate_baseline import DATES,DAYS,build
from climate_temperature_qc import build_qc
from climate_precip_types import build as buildtype
ROOT='https://arco.datastores.ecmwf.int/'
AGERA=ROOT+'cadl-arco-geo-001/arco/sis_agrometeorological_indicators/all/geoChunked.zarr'
ERA=ROOT+'cadl-arco-geo-002/arco/reanalysis_era5_single_levels/sfc/geoChunked.zarr'
# No duplicated earlier successful point/region: central Portugal mainland.
AGERA_FIELDS={'Temperature_Air_2m_Max_24h':'tx','Temperature_Air_2m_Min_24h':'tn','Precipitation_Flux':'pr','Cloud_Cover_Mean_24h':'cloud','Precipitation_Duration_Fraction':'wet','Precipitation_Solid_Duration_Fraction':'solid','Precipitation_Rain_Duration_Fraction':'rain'}
ERA_FIELDS={'t2m':'temp','tp':'pr','tcc':'cloud'}
ALIAS={'tx':['Temperature_Air_2m_Max_24h','2m_temperature_24_hour_maximum'],'tn':['Temperature_Air_2m_Min_24h','2m_temperature_24_hour_minimum'],'pr':['Precipitation_Flux','precipitation_flux','tp','total_precipitation'],'cloud':['Cloud_Cover_Mean_24h','cloud_cover_24_hour_mean','tcc','total_cloud_cover'],'wet':['Precipitation_Duration_Fraction','precipitation_duration_fraction'],'solid':['Precipitation_Solid_Duration_Fraction','solid_precipitation_duration_fraction'],'rain':['Precipitation_Rain_Duration_Fraction','liquid_precipitation_duration_fraction'],'temp':['t2m','2m_temperature']}
def open_store(url,key):
    import requests,fsspec
    assert url.startswith(ROOT)
    headers={'Authorization':'Bearer '+key}
    # Metadata-only test distinguishes a client-library failure from provider denial.
    status={}
    for suffix in ('/.zmetadata','/zarr.json'):
        r=requests.get(url+suffix,headers=headers,timeout=30,allow_redirects=False);status[suffix]=r.status_code
        if r.status_code==200:break
    print('Official store metadata HTTP',status,flush=True)
    if not any(x==200 for x in status.values()):raise RuntimeError('metadata access denied or unavailable')
    mapper=fsspec.get_mapper(url,headers=headers)
    return xr.open_zarr(mapper,consolidated=True,chunks={})
def coords(ds,axis,values):
    a=np.asarray(ds[axis].values,dtype=float);idx=[int(np.abs(a-v).argmin()) for v in values]
    actual=a[idx];return idx,actual

def probe_ag(key,out):
    start=time.monotonic();ds=open_store(AGERA,key);report={'dataset':'AgERA5 ARCO v2 daily','variables':list(ds.data_vars)}
    (out/'agera-report.json').write_text(json.dumps(report,indent=2))
    xy={k:next((n for n in ALIAS[k] if n in ds.data_vars),None) for k in ('tx','tn','pr','cloud','wet','solid','rain')};assert all(xy.values()),xy
    ti='time' if 'time' in ds.coords else 'valid_time';y,lat=coords(ds,'latitude',[40.2,40.3]);x,lon=coords(ds,'longitude',[-8.3,-8.2]);assert len(set(y))==2 and len(set(x))==2
    sub=ds[list(xy.values())].isel(latitude=y,longitude=x).sel({ti:slice('1991-01-01','2020-12-31')})
    report['chunks']={k:[list(a) for a in ds[n].chunks] if ds[n].chunks else None for k,n in xy.items()};report['selected_coords']=[lat.tolist(),lon.tolist()];report['source_variable_names']=xy
    # No physical data outside 2x2 source cells (backend may read compressed chunks).
    data=sub.load();assert np.array_equal(data[ti].values.astype('datetime64[D]'),np.array(DATES,dtype='datetime64[D]'))
    vals={k:np.asarray(data[n].transpose(ti,'latitude','longitude').values,dtype=np.float32) for k,n in xy.items()};assert all(v.shape==(DAYS,2,2) and np.isfinite(v).all() for v in vals.values())
    report['fields']={k:{'min':float(v.min()),'max':float(v.max()),'units':data[xy[k]].attrs.get('units','')} for k,v in vals.items()};report['summary']={};
    for i in range(2):
      for j in range(2):
        a={k:v[:,i,j] for k,v in vals.items()};b,q=build_qc(a['tx']-273.15,a['tn']-273.15,a['pr'],a['cloud']);t,_=buildtype(a['pr'],rain_duration=a['rain'],solid_duration=a['solid']);report['summary'][f'{lat[i]:.2f},{lon[j]:.2f}']={'annual_precip_mm':float(a['pr'].sum()/30),'qc':q,'baseline_bytes':len(b.tobytes()),'types_bytes':len(t.tobytes())}
    np.savez_compressed(out/'agera-four-cells.npz',latitude=lat,longitude=lon,dates=data[ti].values.astype('datetime64[D]'),**vals)
    report['status']='ok';report['elapsed_seconds']=round(time.monotonic()-start,1);report['selected_uncompressed_bytes']=sum(a.nbytes for a in vals.values());(out/'agera-report.json').write_text(json.dumps(report,indent=2));print('AgERA5 direct 4 cells',report['elapsed_seconds'],'seconds',flush=True)
def probe_era(key,out):
    start=time.monotonic();ds=open_store(ERA,key);report={'dataset':'ERA5 ARCO hourly native 0.25','variables':list(ds.data_vars)};(out/'era-report.json').write_text(json.dumps(report,indent=2))
    xy={k:next((n for n in ALIAS[k] if n in ds.data_vars),None) for k in ('temp','pr','cloud')};assert all(xy.values()),xy
    ti='time' if 'time' in ds.coords else 'valid_time';y,lat=coords(ds,'latitude',[40.25,40.5]);x,lon=coords(ds,'longitude',[-8.25,-8.0]);assert np.allclose(lat,[40.25,40.5]) and np.allclose(lon,[-8.25,-8.0])
    sub=ds[list(xy.values())].isel(latitude=y,longitude=x).sel({ti:slice('1991-01-01T00:00','1992-01-01T00:00')});data=sub.load();expected=np.arange(np.datetime64('1991-01-01T00','h'),np.datetime64('1992-01-01T01','h'));assert np.array_equal(data[ti].values.astype('datetime64[h]'),expected)
    vals={k:np.asarray(data[n].transpose(ti,'latitude','longitude').values,dtype=np.float32) for k,n in xy.items()};assert all(a.shape==(8761,2,2) and np.isfinite(a).all() for a in vals.values())
    assert np.all((vals['temp']>180)&(vals['temp']<350));assert (vals['pr']>=-1e-8).all() and (vals['cloud']>=-1e-7).all() and (vals['cloud']<=1.000001).all()
    # ERA5 hourly accumulated precipitation ends at the timestamp, hence UTC
    # day d uses 01Z of d through 00Z of d+1; instantaneous T/cloud use 00–23Z.
    t=vals['temp'][:-1].reshape(365,24,2,2)-273.15;p=np.maximum(vals['pr'][1:],0).reshape(365,24,2,2)*1000;c=np.clip(vals['cloud'][:-1],0,1).reshape(365,24,2,2)
    daily={'tmax':t.max(1),'tmin':t.min(1),'precip':p.sum(1),'cloud':c.mean(1)}
    np.savez_compressed(out/'era-four-cells-1991.npz',latitude=lat,longitude=lon,dates=np.arange(np.datetime64('1991-01-01'),np.datetime64('1992-01-01')),**daily)
    report.update(status='ok',selected_coords=[lat.tolist(),lon.tolist()],elapsed_seconds=round(time.monotonic()-start,1),selected_uncompressed_bytes=sum(a.nbytes for a in vals.values()),fields={k:{'min':float(v.min()),'max':float(v.max()),'units':data[xy[k]].attrs.get('units','')} for k,v in vals.items()},chunks={k:ds[n].encoding.get('chunks') for k,n in xy.items()});(out/'era-report.json').write_text(json.dumps(report,indent=2));print('ERA5 direct 4 cells one year',report['elapsed_seconds'],'seconds',flush=True)
def main():
    key=os.environ.get('CDS_API_KEY');assert key,'missing authorized CDS key';out=Path('arco-probe-output');out.mkdir(exist_ok=True)
    for name,fn in [('agera',probe_ag),('era',probe_era)]:
        try:fn(key,out)
        except Exception as e:
            path=out/(name+'-report.json');r=json.loads(path.read_text()) if path.exists() else {};r.update(status='failed',exception_type=type(e).__name__,frames=[{'file':Path(f.filename).name,'function':f.name,'line':f.lineno} for f in traceback.extract_tb(e.__traceback__)[-8:]]);path.write_text(json.dumps(r,indent=2));print(name,'failed',type(e).__name__,r['frames'],flush=True)
if __name__=='__main__':main()
