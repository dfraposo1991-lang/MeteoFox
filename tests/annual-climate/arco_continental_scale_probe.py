"""Measured official ARCO scale test, not production collection.
16 native ERA5 continental cells over 30 years, four ERA5-Land snow cells.
Daily precipitation ends at valid timestamp, T/cloud sampled 00–23 UTC.
"""
import os,json,time,traceback
from pathlib import Path
import numpy as np,xarray as xr
from arco_continental_probe import open_store,coords,ALIAS,ERA,ROOT
from climate_baseline import DATES,DAYS,DTYPE
from climate_baseline_batch import build_many
from climate_precip_types import build as buildtype
LAND_SNOW=ROOT+'cadl-arco-geo-030/arco/reanalysis_era5_land/sfc-snow/geoChunked.zarr'
LAND_PRECIP=ROOT+'cadl-arco-geo-009/arco/reanalysis_era5_land/sfc-pressure-precipitation/geoChunked.zarr'
START='1991-01-01T00:00';END='2021-01-01T00:00'
EXPECTED=np.arange(np.datetime64(START,'h'),np.datetime64(END,'h')+np.timedelta64(1,'h'))

def take(ds,names,latvals,lonvals):
    ti='time' if 'time' in ds.coords else 'valid_time';y,lat=coords(ds,'latitude',latvals);x,lon=coords(ds,'longitude',lonvals)
    assert np.allclose(lat,latvals,atol=1e-4,rtol=0) and np.allclose(lon,lonvals,atol=1e-4,rtol=0)
    a=ds[list(names.values())].isel(latitude=y,longitude=x).sel({ti:slice(START,END)}).load()
    assert np.array_equal(a[ti].values.astype('datetime64[h]'),EXPECTED)
    vals={k:np.asarray(a[n].transpose(ti,'latitude','longitude').values,dtype=np.float32) for k,n in names.items()};assert all(v.shape==(DAYS*24+1,len(lat),len(lon)) for v in vals.values())
    return lat,lon,vals,{k:a[n].attrs.get('units','') for k,n in names.items()}
def main():
    key=os.environ.get('CDS_API_KEY');assert key;out=Path('arco-scale-output');out.mkdir(exist_ok=True)
    report={}
    try:
        start=time.monotonic();ds=open_store(ERA,key);names={k:next(n for n in ALIAS[k] if n in ds.data_vars) for k in ('temp','pr','cloud')}
        meta_seconds=time.monotonic()-start
        lat,lon,a,units=take(ds,names,[47,46.75,46.5,46.25],[12,12.25,12.5,12.75]);assert all(np.isfinite(v).all() for v in a.values());assert units['temp']=='K' and units['pr']=='m'
        elapsed=time.monotonic()-start;s=a['temp'][:-1].reshape(DAYS,24,16)-273.15;p=np.maximum(a['pr'][1:],0).reshape(DAYS,24,16)*1000;c=np.clip(a['cloud'][:-1],0,1).reshape(DAYS,24,16)
        assert ((s>=-95)&(s<=65)).all() and (a['pr']>=-1e-8).all() and ((a['cloud']>=-1e-7)&(a['cloud']<=1.000001)).all()
        arrays={'tmax':s.max(1),'tmin':s.min(1),'precip':p.sum(1),'cloud':c.mean(1)}
        del a,s,p,c
        b=build_many(arrays['tmax'],arrays['tmin'],arrays['precip'],arrays['cloud']);assert b.shape==(16,365)
        np.savez_compressed(out/'native-era5-baseline.npz',latitude=lat,longitude=lon,baseline=b)
        report['native_era5']={'status':'ok','cells':16,'days':DAYS,'variables':names,'metadata_seconds':round(meta_seconds,2),'read_seconds':round(elapsed,2),'total_seconds':round(time.monotonic()-start,2),'selected_raw_hourly_bytes':(DAYS*24+1)*16*3*4,'chunks':{k:ds[n].encoding.get('chunks') for k,n in names.items()},'max_precip_mm':float(arrays['precip'].max()),'min_tmin':float(arrays['tmin'].min()),'max_tmax':float(arrays['tmax'].max())}
        print('ERA5 native 16 cells 30 years',report['native_era5']['read_seconds'],'seconds',flush=True)
    except Exception as e:report['native_era5']={'status':'failed','type':type(e).__name__,'frames':[{'file':Path(f.filename).name,'function':f.name,'line':f.lineno} for f in traceback.extract_tb(e.__traceback__)[-6:]]};print('ERA5 native 16 failed',type(e).__name__,flush=True)
    (out/'report.json').write_text(json.dumps(report,indent=2))
    try:
        start=time.monotonic();ps=open_store(LAND_PRECIP,key);ss=open_store(LAND_SNOW,key)
        tp=next(n for n in ('tp','total_precipitation') if n in ps.data_vars);sf=next(n for n in ('sf','snowfall') if n in ss.data_vars)
        lat,lon,p,pu=take(ps,{'pr':tp},[46.7,46.8],[12.2,12.3]);lat2,lon2,s,su=take(ss,{'snow':sf},[46.7,46.8],[12.2,12.3]);assert np.array_equal(lat,lat2) and np.array_equal(lon,lon2)
        assert np.isfinite(p['pr']).all() and np.isfinite(s['snow']).all()
        assert pu['pr']=='m' and su['snow'] in ('m','m of water equivalent')
        assert (p['pr']>=-1e-8).all() and (s['snow']>=-1e-8).all()
        pr=np.maximum(0,p['pr'][1:]).reshape(DAYS,24,2,2).sum(1)*1000;snow=np.maximum(0,s['snow'][1:]).reshape(DAYS,24,2,2).sum(1)*1000
        assert np.all(snow<=pr+.001);assert np.any(snow>.1)
        np.savez_compressed(out/'era5-land-snow-daily.npz',latitude=lat,longitude=lon,precip=pr,snow=snow)
        report['land_snow']={'status':'ok','cells':4,'days':DAYS,'seconds':round(time.monotonic()-start,2),'max_snow_water_mm':float(snow.max()),'positive_snow_days':int((snow>.1).sum()),'max_snow_minus_total_mm':float((snow-pr).max()),'chunks':{'pr':ps[tp].encoding.get('chunks'),'snow':ss[sf].encoding.get('chunks')},'units':{'precip':pu['pr'],'snow':su['snow']}}
        print('ERA5-Land actual snowfall 4 cells 30 years',report['land_snow']['seconds'],'seconds',flush=True)
    except Exception as e:report['land_snow']={'status':'failed','type':type(e).__name__,'frames':[{'file':Path(f.filename).name,'function':f.name,'line':f.lineno} for f in traceback.extract_tb(e.__traceback__)[-6:]]};print('ERA5-Land snow failed',type(e).__name__,flush=True)
    (out/'report.json').write_text(json.dumps(report,indent=2))
if __name__=='__main__':main()
