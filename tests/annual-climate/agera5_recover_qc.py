"""Recover only previously failed requested island cells after diagnosed Tmax/Tmin inversions.
No successful-cell downloads, no operational forecast production or publication.
"""
import os,json,tempfile,hashlib,gzip,sys,shutil,time
from pathlib import Path
import numpy as np
from agera5_batch_collect import API,DATASET,VARIABLES,FIELDS,slug,err
from agera5_failed_diagnostics import inspect
from climate_temperature_qc import build_qc
from climate_temperature_eligible import build_eligible
from climate_precip_types import build as buildtype

def recover(report,vals,point,out):
    if not report.get('date_exact') or not report.get('point_exact'):raise ValueError('wrong location/date coverage')
    if not set(FIELDS[:4])<=vals.keys():raise ValueError('core field missing')
    tx,tn,pr,cloud=[vals[k] for k in FIELDS[:4]]
    if not all(np.isfinite(a).all() for a in (tx,tn,pr,cloud)):raise ValueError('core value missing')
    # Keep only trivial float32 roundoff tolerance; actual invalid values fail.
    if not ((pr>=-1e-8)&(cloud>=-2e-7)&(cloud<=1+2e-7)).all():raise ValueError('core precipitation/cloud physical validation failed')
    pr=np.maximum(0,pr);cloud=np.clip(cloud,0,1)
    try:base,qc=build_qc(tx-273.15,tn-273.15,pr,cloud)
    except ValueError as e:
        if str(e) not in ('temperature exclusion exceeds 2%','monthly temperature coverage fails 3/5 rule','calendar day valid years below 26','temperature tercile effective sample below seven years'):raise
        base,qc=build_eligible(tx-273.15,tn-273.15,pr,cloud)
    label=slug(point);(out/(label+'.baseline.gz')).write_bytes(gzip.compress(base.tobytes(),mtime=0))
    report['temperature_qc']=qc;report['baseline_bytes']=(out/(label+'.baseline.gz')).stat().st_size
    report['annual_precip_mm']=round(float(pr.sum()/30),1)
    if not set(FIELDS[4:])<=vals.keys():return 'core recovered; optional types absent'
    wet,solid,rain=[vals[k] for k in FIELDS[4:]]
    if not all(np.isfinite(a).all() and ((a>=-2e-7)&(a<=1+2e-7)).all() for a in (wet,solid,rain)):return 'core recovered; optional types invalid or incomplete'
    type_data,_=buildtype(pr,rain_duration=np.clip(rain,0,1),solid_duration=np.clip(solid,0,1));(out/(label+'.types.gz')).write_bytes(gzip.compress(b'MFPT'+bytes([1])+type_data.tobytes(),mtime=0))
    report['types_bytes']=(out/(label+'.types.gz')).stat().st_size
    return 'core and types recovered'

def main():
    import cdsapi
    key=os.environ.get('CDS_API_KEY');assert key
    targets=json.loads(Path(sys.argv[1]).read_text());assert 0<len(targets)<=64 and len({tuple(p) for p in targets})==len(targets)
    api=cdsapi.Client(url=API,key=key,quiet=True,debug=False,timeout=90)
    out=Path('agera5-qc-output');out.mkdir(exist_ok=True);reports={}
    for p in targets:
        label=slug(p);report={'point':p};start=time.monotonic()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                raw=Path(tmp)/'daily.nc';api.retrieve(DATASET,{'variable':VARIABLES,'location':{'latitude':p[0],'longitude':p[1]},'date':['1991-01-01/2020-12-31'],'data_format':'netcdf'},str(raw))
                report,vals=inspect(raw,p);report['source_sha256']=hashlib.sha256(raw.read_bytes()).hexdigest();report['source_bytes']=raw.stat().st_size
                try:report['recovery']=recover(report,vals,p,out);report['status']='ok'
                except ValueError as e:
                    # Locally raised descriptive validation only. Keep the failed raw
                    # result in the private CI artifact for analysis, never rerun blindly.
                    report['recovery']=str(e);report['status']='failed';q=out/'unresolved-source';q.mkdir(exist_ok=True);shutil.copy2(raw,q/(label+'.nc'))
        except Exception as e:report.update(err(e));report['exception_type']=type(e).__name__
        report['seconds']=round(time.monotonic()-start,1);reports[label]=report
        (out/'report.json').write_text(json.dumps(reports,indent=2));print(label,report.get('recovery',report.get('category')),flush=True)
        if report.get('category') in ('licence_or_terms','authentication','quota_or_rate_limit'):break
    summary={'requested':len(targets),'complete':sum(x.get('status')=='ok' for x in reports.values()),'missing':[p for p in targets if reports.get(slug(p),{}).get('status')!='ok']}
    (out/'summary.json').write_text(json.dumps(summary,indent=2));print(summary,flush=True)
if __name__=='__main__':main()
