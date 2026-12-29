"""Diagnose only the four previously failed snowfall cells using same source.
Retain actual daily accumulations (before any clamping), counts and units.
"""
import os,json,time,traceback
from pathlib import Path
import numpy as np
from arco_continental_scale_probe import open_store,LAND_PRECIP,LAND_SNOW,take,DAYS

def main():
    key=os.environ.get('CDS_API_KEY');assert key;out=Path('arco-snow-qc-output');out.mkdir(exist_ok=True);start=time.monotonic();report={}
    try:
        ps=open_store(LAND_PRECIP,key);ss=open_store(LAND_SNOW,key)
        tp=next(n for n in ('tp','total_precipitation') if n in ps.data_vars);sf=next(n for n in ('sf','snowfall') if n in ss.data_vars)
        lat,lon,p,pu=take(ps,{'pr':tp},[46.7,46.8],[12.2,12.3]);lat2,lon2,s,su=take(ss,{'snow':sf},[46.7,46.8],[12.2,12.3]);assert np.array_equal(lat,lat2) and np.array_equal(lon,lon2)
        assert np.isfinite(p['pr']).all() and np.isfinite(s['snow']).all()
        report['units']={'precip':pu['pr'],'snow':su['snow']};assert pu['pr']=='m' and su['snow'] in ('m','m of water equivalent')
        def stats(a):return {'min_mm':float(a.min()*1000),'max_mm':float(a.max()*1000),'negative_count':int((a<0).sum()),'below_minus_0_001_mm':int((a<-1e-6).sum()),'below_minus_0_01_mm':int((a<-1e-5).sum())}
        report['hourly']={'pr':stats(p['pr']),'snow':stats(s['snow'])}
        # Sum signed deaccumulated values first, no invention or clipping of
        # potentially meaningful negative source samples before diagnostics.
        pr=p['pr'][1:].astype('float64').reshape(DAYS,24,2,2).sum(1)*1000;snow=s['snow'][1:].astype('float64').reshape(DAYS,24,2,2).sum(1)*1000
        report['daily']={'pr_min_mm':float(pr.min()),'snow_min_mm':float(snow.min()),'negative_pr_days':int((pr<0).sum()),'negative_snow_days':int((snow<0).sum()),'pr_below_minus_0_01_mm':int((pr<-.01).sum()),'snow_below_minus_0_01_mm':int((snow<-.01).sum()),'snow_minus_total_max_mm':float((snow-pr).max()),'snow_exceeds_total_by_0_01mm':int((snow>pr+.01).sum())}
        np.savez_compressed(out/'era5-land-snow-signed-daily.npz',latitude=lat,longitude=lon,precip=pr,snow=snow)
        report['status']='diagnostic_complete';report['elapsed_seconds']=round(time.monotonic()-start,2);report['selected_cells']=4;report['days']=DAYS
    except Exception as e:report.update(status='failed',exception_type=type(e).__name__,frames=[{'file':Path(f.filename).name,'function':f.name,'line':f.lineno} for f in traceback.extract_tb(e.__traceback__)[-6:]])
    (out/'report.json').write_text(json.dumps(report,indent=2));print('Snow QC',report.get('status'),flush=True)
if __name__=='__main__':main()
