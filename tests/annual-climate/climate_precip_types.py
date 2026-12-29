"""Optional precipitation type information without additional historical data.
AgERA5 solid duration is not snowfall or hail. Rain/solid both on the same
day do not prove simultaneous mixed precipitation. ERA5 total−snow can
represent non-snow precipitation amount when both come from identical source.
"""
import numpy as np
from climate_baseline import DAYS,MONTH,YEAR,MD365,_groups,_pack_unsigned
import json,gzip,struct
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
# Optional 9 bytes per calendar date per point. 255 = unavailable.
TYPE=np.dtype([('rain','u1',(3,)),('solid','u1',(3,)),('both','u1',(3,))])
def build(pr,*,rain_duration=None,solid_duration=None,snowfall=None):
    pr=np.asarray(pr,float)
    if pr.shape!=(DAYS,) or not np.isfinite(pr).all() or not (pr>=0).all():raise ValueError('invalid totals')
    if rain_duration is not None and solid_duration is not None:
        a=np.asarray(rain_duration,float);b=np.asarray(solid_duration,float)
        if any(x.shape!=(DAYS,) or not np.isfinite(x).all() or not ((x>=0)&(x<=1)).all() for x in (a,b)):raise ValueError('invalid duration')
        rain=a>0;solid=b>0;kind='AgERA5 rain/solid occurrence; solid excludes hail'
    elif snowfall is not None:
        snow=np.asarray(snowfall,float)
        if snow.shape!=(DAYS,) or not np.isfinite(snow).all() or not ((snow>=0)&(snow<=pr+1e-5)).all():raise ValueError('incompatible same-source snowfall')
        rain=(pr-snow)>=.1;solid=snow>=.1;kind='ERA5 non-snow precipitation and snowfall (same source)'
    else:raise ValueError('precipitation phase unknown')
    result=np.zeros(365,dtype=TYPE)
    for m in range(1,13):
        g=_groups(pr,m)
        for k,(mm,dd) in enumerate(MD365):
            if mm!=m:continue
            # Reuse known date positions; both means co-occurring in the
            # same daily aggregation, not necessarily the same hour.
            from climate_baseline_batch import MD_INDEX
            ii=MD_INDEX[k];w=g[YEAR[ii]]
            for key,vals in [('rain',rain),('solid',solid),('both',rain&solid)]:
                result[key][k]=_pack_unsigned(vals[ii]@w/10,100,100)
    assert np.all(result['both']<=np.minimum(result['rain'],result['solid']))
    return result,kind
def main():
    from validate_island_netcdf import arrays
    report=json.loads((ROOT/'island-real'/'report_validated.json').read_text())
    out=ROOT/'binary-preview'/'types';out.mkdir(exist_ok=True,parents=True)
    for name,r in report.items():
        if name=='tiles':continue
        vals,p=arrays(ROOT/'island-real'/(name+'.nc'));tx,tn,pr,cloud,wet,solid,liquid=vals
        d,kind=build(pr,rain_duration=liquid,solid_duration=solid)
        file=out/(str(round(p[0]*100))+'_'+str(round(p[1]*100))+'.bin.gz')
        file.write_bytes(gzip.compress(b'MFPT'+bytes([1])+d.tobytes(),mtime=0))
        assert np.all(d['solid']==0) # verified source reports no solid duration for sampled island cells
        print(name,file.stat().st_size,kind)
if __name__=='__main__':main()
