"""One targeted diagnostic of already failed cells, no successful-cell requests.
Record source-field validation and recover complete compatible arrays without
making missing values zero. No forecast run or publication.
"""
import os,json,tempfile,zipfile,hashlib,gzip,sys,time
from pathlib import Path
import numpy as np,xarray as xr
from agera5_batch_collect import API,DATASET,VARIABLES,FIELDS,EXACT,slug,err
from climate_baseline import build,DAYS
from climate_precip_types import build as buildtype

def inspect(raw,point):
    report={'point':point,'fields':{}};vals={}
    with tempfile.TemporaryDirectory() as d:
        if zipfile.is_zipfile(raw):
            with zipfile.ZipFile(raw) as z:
                for i,m in enumerate(z.infolist()):
                    if m.filename.endswith('.nc'):(Path(d)/f'{i}.nc').write_bytes(z.read(m))
        else:(Path(d)/'data.nc').write_bytes(raw.read_bytes())
        for p in Path(d).glob('*.nc'):
            with xr.open_dataset(p) as ds:
                timekey='valid_time' if 'valid_time' in ds.coords else 'time'
                time=ds[timekey].values.astype('datetime64[D]').reshape(-1)
                loc=[float(ds.latitude.values.reshape(-1)[0]),float(ds.longitude.values.reshape(-1)[0])]
                report['actual_point']=loc;report['actual_dates']=len(time);report['date_exact']=bool(np.array_equal(time,EXACT));report['point_exact']=bool(np.allclose(loc,point,atol=1e-4,rtol=0))
                if not report['date_exact'] or not report['point_exact']:return report,{}
                for k,da in ds.data_vars.items():
                    if k not in FIELDS or timekey not in da.dims:continue
                    a=np.asarray(da.values,dtype=float).reshape(-1)
                    if len(a)!=DAYS:report['fields'][k]={'count':len(a),'expected':DAYS};continue
                    finite=np.isfinite(a);v=a[finite]
                    report['fields'][k]={'count':len(a),'finite':int(finite.sum()),'missing':int((~finite).sum()),'min':float(v.min()) if len(v) else None,'max':float(v.max()) if len(v) else None,'below_zero':int((v<0).sum()),'above_one':int((v>1).sum()),'unit':str(da.attrs.get('units',''))}
                    vals[k]=a
    if FIELDS[0] in vals and FIELDS[1] in vals:
        dif=vals[FIELDS[0]]-vals[FIELDS[1]];report['tmax_below_tmin']=int((dif<0).sum());report['min_tmax_minus_tmin']=float(np.nanmin(dif)) if np.isfinite(dif).any() else None
    return report,vals

def recover(report,vals,point,out):
    if not report.get('date_exact') or not report.get('point_exact'):return 'wrong location/date coverage'
    if not set(FIELDS[:4])<=vals.keys():return 'core fields absent'
    tx,tn,pr,cloud=[vals[k] for k in FIELDS[:4]]
    if not all(np.isfinite(a).all() for a in (tx,tn,pr,cloud)):return 'core values missing'
    # Only numerical floating-point roundoff of nonnegative fractions/totals
    # may be clamped, within an explicitly documented tolerance. Real invalid
    # values or temperature inversions are never repaired by invention.
    if not ((tx>=tn)&(tn>180)&(tx<350)&(pr>=-1e-8)&(cloud>=-2e-7)&(cloud<=1+2e-7)).all():return 'core physical validation failed'
    pr=np.maximum(0,pr);cloud=np.clip(cloud,0,1)
    base=build(tx-273.15,tn-273.15,pr,cloud);label=slug(point);(out/(label+'.baseline.gz')).write_bytes(gzip.compress(base.tobytes(),mtime=0))
    if not set(FIELDS[4:])<=vals.keys():return 'core recovered; optional types absent'
    wet,solid,rain=[vals[k] for k in FIELDS[4:]]
    if not all(np.isfinite(a).all() and ((a>=-2e-7)&(a<=1+2e-7)).all() for a in (wet,solid,rain)):return 'core recovered; optional types invalid or incomplete'
    type_data,_=buildtype(pr,rain_duration=np.clip(rain,0,1),solid_duration=np.clip(solid,0,1));(out/(label+'.types.gz')).write_bytes(gzip.compress(b'MFPT'+bytes([1])+type_data.tobytes(),mtime=0))
    return 'core and types recovered'

def main():
    import cdsapi
    key=os.environ.get('CDS_API_KEY');assert key
    api=cdsapi.Client(url=API,key=key,quiet=True,debug=False,timeout=90)
    # Failed mainland-on-island mountain and coastal city (both Sicily), plus
    # isolated small island. No repeat of any successful historical request.
    targets=[[37.7,15.0],[38.1,13.3],[37.4,24.4]]
    out=Path('agera5-failed-output');out.mkdir(exist_ok=True);reports={}
    for p in targets:
        label=slug(p)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                raw=Path(tmp)/'daily.nc';api.retrieve(DATASET,{'variable':VARIABLES,'location':{'latitude':p[0],'longitude':p[1]},'date':['1991-01-01/2020-12-31'],'data_format':'netcdf'},str(raw))
                r,vals=inspect(raw,p);r['source_sha256']=hashlib.sha256(raw.read_bytes()).hexdigest();r['source_bytes']=raw.stat().st_size
                r['recovery']=recover(r,vals,p,out);reports[label]=r
        except Exception as e:
            reports[label]={'point':p,**err(e),'exception_type':type(e).__name__}
        (out/'diagnostics.json').write_text(json.dumps(reports,indent=2));print(label,reports[label].get('recovery',reports[label].get('category')),flush=True)
        if reports[label].get('category') in ('licence_or_terms','authentication','quota_or_rate_limit'):break
if __name__=='__main__':main()
