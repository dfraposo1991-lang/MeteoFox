"""Compress a complete 1991–2020 daily series into climatology only.
The fixed historical baseline is independent of the year and monthly forecasts.
Tercile means are historical conditional averages, not calibrated daily predictions.
No external calls. Missing snowfall/thunder must never be treated as zero.
"""
from pathlib import Path
import numpy as np
import datetime as dt, json, calendar, gzip
FIRST=dt.date(1991,1,1); LAST=dt.date(2020,12,31); DAYS=(LAST-FIRST).days+1
DATES=[FIRST+dt.timedelta(days=i) for i in range(DAYS)]
MD=np.array([(d.month,d.day) for d in DATES])
YEAR=np.array([d.year-FIRST.year for d in DATES])
MONTH=MD[:,0];DAY=MD[:,1]
# 365 with Feb29 explicit interpolated from surrounding daily normals in leap years.
MD365=[(d.month,d.day) for d in (dt.date(2001,1,1)+dt.timedelta(days=i) for i in range(365))]
# 3 temperature Tmax/Tmin means (tenths °C), 3 precipitation means
# (hundredths mm), 3 wet frequencies percent, cloud percentage,
# snowfall conditional frequencies percent (255 unknown) and snowfall means
# (hundredths mm water equivalent; 65535 unknown).
DTYPE=np.dtype([('tx','<i2',(3,)),('tn','<i2',(3,)),('pr','<u2',(3,)),('wet','u1',(3,)),('cloud','u1'),('snow_freq','u1',(3,)),('snow_water','<u2',(3,))])
def _groups(values,month):
    # Stable equal-size historical terciles; identical monthly values in ties
    # are not arbitrarily separated: assign equal fractional membership across
    # every rank occupied by the tied values.
    totals=np.array([values[(MONTH==month)&(YEAR==y)].sum() for y in range(30)])
    if not np.isfinite(totals).all():raise ValueError('Nonfinite monthly values')
    order=np.argsort(totals,kind='stable')
    result=np.zeros((30,3))
    start=0
    while start<30:
        end=start+1
        while end<30 and np.isclose(totals[order[end]],totals[order[start]],rtol=0,atol=1e-10):end+=1
        counts=np.bincount(np.arange(start,end)//10,minlength=3)/(end-start)
        result[order[start:end]]=counts
        start=end
    assert np.allclose(result.sum(axis=0),10)
    return result
def _pack_unsigned(x,scale,maxval=65534):
    x=np.rint(x*scale)
    if not np.all((x>=0)&(x<=maxval)):raise ValueError('Value outside compact encoding')
    return x
def build(tx,tn,pr,cloud,snow=None):
    tx,tn,pr,cloud=[np.asarray(x,float) for x in (tx,tn,pr,cloud)]
    if not all(x.shape==(DAYS,) and np.isfinite(x).all() for x in (tx,tn,pr,cloud)):raise ValueError('Incomplete series')
    if not np.all((tx>=tn)&(tn>=-95)&(tx<=65)&(pr>=0)&(cloud>=0)&(cloud<=1)):raise ValueError('Physical values out of bounds')
    # snow means actual falling-snow water equivalent, supplied from separately
    # validated ERA5 snowfall only (never AgERA5 snow depth/solid fraction).
    if snow is not None:
        snow=np.asarray(snow,float)
        if snow.shape!=(DAYS,) or not np.isfinite(snow).all() or not np.all((snow>=0)&(snow<=pr+1e-5)):raise ValueError('Invalid snowfall water equivalent')
    out=np.zeros(365,dtype=DTYPE)
    out['snow_freq']=255;out['snow_water']=65535
    mid=(tx+tn)/2
    # Compare monthly means, not sums of temperature, to avoid leap-day bias.
    norm=np.array([calendar.monthrange(d.year,d.month)[1] for d in DATES])
    for m in range(1,13):
        tg=_groups(mid/norm,m);pg=_groups(pr,m)
        for k,(mm,dd) in enumerate(MD365):
            if mm!=m:continue
            sel=(MONTH==m)&(DAY==dd)
            assert sel.sum()==30
            t=tg[YEAR[sel]];r=pg[YEAR[sel]]
            tm=lambda a: a[sel]@t/10
            pm=lambda a: a[sel]@r/10
            out['tx'][k]=np.rint(tm(tx)*10)
            out['tn'][k]=np.rint(tm(tn)*10)
            out['pr'][k]=_pack_unsigned(pm(pr),100)
            out['wet'][k]=_pack_unsigned(pm(pr>=1),100,100)
            out['cloud'][k]=_pack_unsigned(cloud[sel].mean(),100,100)
            if snow is not None:
                out['snow_freq'][k]=_pack_unsigned(pm(snow>=.1),100,100)
                out['snow_water'][k]=_pack_unsigned(pm(snow),100)
    assert np.all(out['tx']>=out['tn'])
    return out
def scenario(summary,temperature_probs,precip_probs):
    pt=np.asarray(temperature_probs,float);pp=np.asarray(precip_probs,float)
    if pt.shape!=(12,3) or pp.shape!=(12,3):raise ValueError('Expected monthly terciles')
    if not all(np.isfinite(p).all() and (p>=0).all() and np.allclose(p.sum(axis=1),1,atol=.002) for p in (pt,pp)):raise ValueError('Invalid probabilities')
    pt=pt/pt.sum(axis=1,keepdims=True);pp=pp/pp.sum(axis=1,keepdims=True)
    mi=np.array([m-1 for m,d in MD365])
    tr=pt[mi];pr=pp[mi]
    result={'tmax':np.sum(summary['tx']*tr,axis=1)/10,'tmin':np.sum(summary['tn']*tr,axis=1)/10,'precipitation_mm':np.sum(summary['pr']*pr,axis=1)/100,'wet_frequency':np.sum(summary['wet']*pr,axis=1)/100,'cloud_fraction':summary['cloud']/100}
    if np.all(summary['snow_freq']!=255) and np.all(summary['snow_water']!=65535):
        result.update(snowfall_frequency=np.sum(summary['snow_freq']*pr,axis=1)/100,snowfall_water_mm=np.sum(summary['snow_water']*pr,axis=1)/100)
    return result
if __name__=='__main__':
    root=Path(__file__).resolve().parents[1]
    for path in sorted((root/'pilot-real').glob('*-daily.json')):
        rows=json.loads(path.read_text())
        data=build(*([r[k] for r in rows] for k in ('tmax_c','tmin_c','precipitation_mm','cloud_fraction')))
        neutral=scenario(data,np.full((12,3),1/3),np.full((12,3),1/3))
        # Verify neutral terciles reproduce ordinary 30-year daily means.
        for field,k,tol in [('tmax','tmax_c',.051),('tmin','tmin_c',.051),('precipitation_mm','precipitation_mm',.0051)]:
            means=np.array([np.mean([r[k] for r in rows if r['date'][5:]==f'{m:02}-{d:02}']) for m,d in MD365])
            assert np.max(np.abs(means-neutral[field]))<tol
        assert 'snowfall_frequency' not in neutral
        raw=data.tobytes();packed=gzip.compress(raw,mtime=0)
        print(path.name,'verified',len(raw),'bytes; gzip',len(packed),'bytes')
        (root/'calendar-real'/(path.stem+'.baseline.gz')).write_bytes(packed)
    # Entirely dry month with tied values must have identical weighted means.
    data=build(np.full(DAYS,15.),np.full(DAYS,5.),np.zeros(DAYS),np.zeros(DAYS))
    assert np.all(data['pr']==0) and np.all(data['snow_freq']==255)
    assert np.all(data['tx']==150)
    print('Dry/tied validation passed')
