"""Secondary QC for cells with some invalid monthly temperature means.
Use IPMA/WMO stricter 3/5 monthly completeness and >=80% of 30 years.
Regime weights are assigned only to valid month-years. If one calendar day
has insufficient conditional membership, retain its valid unadjusted daily
normal (not an invented value), record that date and omit seasonal adjustment
for it. Rain/cloud remain all original valid observations.
"""
import itertools,numpy as np
from climate_baseline import DATES,DAYS,MONTH,DAY,YEAR,MD365,DTYPE,_groups,_pack_unsigned

def rank_available(means,eligible):
    n=len(eligible);vals=np.asarray(means);order=np.argsort(vals,kind='stable');rank=np.zeros((n,3))
    for i in range(n):
        for g in range(3):rank[i,g]=max(0.,min(i+1.,(g+1)*n/3)-max(float(i),g*n/3))
    result=np.zeros((30,3));start=0
    while start<n:
        end=start+1
        while end<n and np.isclose(vals[order[end]],vals[order[start]],rtol=0,atol=1e-10):end+=1
        result[np.asarray(eligible)[order[start:end]]]=rank[start:end].mean(axis=0)
        start=end
    assert np.allclose(result.sum(axis=0),n/3)
    return result

def build_eligible(tx,tn,pr,cloud):
    tx,tn,pr,cloud=[np.asarray(a,float) for a in (tx,tn,pr,cloud)]
    if not all(a.shape==(DAYS,) and np.isfinite(a).all() for a in (tx,tn,pr,cloud)):raise ValueError('incomplete core observations')
    if not ((tn>=-95)&(tx<=65)&(tx>=-95)&(tn<=65)&(pr>=0)&(cloud>=0)&(cloud<=1)).all():raise ValueError('core values outside physical bounds')
    valid=tx>=tn;invalid=int((~valid).sum());mid=(tx+tn)/2
    if invalid>DAYS*.05:raise ValueError('more than 5% inverted temperatures; reject source cell')
    out=np.zeros(365,dtype=DTYPE);out['snow_freq']=255;out['snow_water']=65535
    monthcounts=[];dailycounts=[];conditionalcounts=[];weights=[];excludedmonths=[];unadjusted=[]
    for m in range(1,13):
        elig=[];means=[]
        for y in range(30):
            sel=(MONTH==m)&(YEAR==y);bad=~valid[sel];missing=int(bad.sum());run=max([len(list(g)) for k,g in itertools.groupby(bad) if k] or [0]);ok=sel&valid
            if missing>5 or run>3:excludedmonths.append({'year':1991+y,'month':m,'invalid_pairs':missing,'max_consecutive':run});continue
            elig.append(y);means.append(mid[ok].mean())
        if len(elig)<24:raise ValueError('monthly valid years below 24')
        monthcounts.append(len(elig));tg=rank_available(means,elig);pg=_groups(pr,m)
        for k,(mm,dd) in enumerate(MD365):
            if mm!=m:continue
            sel=(MONTH==m)&(DAY==dd);ok=sel&valid;count=int(ok.sum());dailycounts.append(count)
            if count<24:raise ValueError('calendar day valid years below 24')
            conditional=ok&np.isin(YEAR,elig);c=int(conditional.sum());conditionalcounts.append(c);t=tg[YEAR[conditional]];den=t.sum(axis=0);weights.extend(den.tolist())
            if c>=24 and (den>=6-1e-10).all():
                out['tx'][k]=np.rint((tx[conditional]@t/den)*10);out['tn'][k]=np.rint((tn[conditional]@t/den)*10)
            else:
                # Same actual observed unconditional mean in each tercile,
                # hence NOAA probabilities do not invent a conditioned value.
                out['tx'][k]=np.rint(tx[ok].mean()*10);out['tn'][k]=np.rint(tn[ok].mean()*10);unadjusted.append(f'{m:02}-{dd:02}')
            r=pg[YEAR[sel]];pm=lambda a:a[sel]@r/10
            out['pr'][k]=_pack_unsigned(pm(pr),100);out['wet'][k]=_pack_unsigned(pm(pr>=1),100,100);out['cloud'][k]=_pack_unsigned(cloud[sel].mean(),100,100)
    if len(unadjusted)>36:raise ValueError('more than 10% of days lack adequate conditional temperature samples')
    assert np.all(out['tx']>=out['tn'])
    return out,{'excluded_temperature_pairs':invalid,'excluded_temperature_pair_dates':[str(DATES[i]) for i in np.flatnonzero(~valid)],'excluded_month_years':excludedmonths,'min_monthly_valid_years':min(monthcounts),'min_daily_valid_years':min(dailycounts),'min_conditional_daily_years':min(conditionalcounts),'minimum_tercile_weight':min(weights),'unadjusted_temperature_dates':unadjusted,'method':'3/5 monthly coverage, at least 24 valid years, conditional temperature only from valid month-years, unconditional observed daily mean on flagged dates; precipitation/cloud unchanged'}
if __name__=='__main__':
    # Synthetic test: one rejected month-year, no made-up temperatures.
    from climate_baseline import build
    tx=np.full(DAYS,15.);tn=np.full(DAYS,5.);pr=np.arange(DAYS,dtype=float)%6;cloud=np.full(DAYS,.5);good=build(tx,tn,pr,cloud)
    ix=np.flatnonzero((MONTH==1)&(YEAR==0));tx[ix[:6]]=0;tn[ix[:6]]=20
    r,q=build_eligible(tx,tn,pr,cloud);assert q['min_monthly_valid_years']==29 and q['min_daily_valid_years']==29 and len(q['excluded_month_years'])==1
    assert np.all(r['tx']==150) and np.all(r['tn']==50)
    for k in ('pr','wet','cloud','snow_freq','snow_water'):assert np.array_equal(r[k],good[k])
    print('Eligible-month QC test PASS')
