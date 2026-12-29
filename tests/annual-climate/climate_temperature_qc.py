"""Conservative QC for rare inverted AgERA5 Tmax/Tmin pairs.
Never swap temperatures or fill gaps. Jointly exclude the invalid pair from
both temperature averages only. Other complete observations remain unchanged.
"""
import numpy as np
import calendar,itertools
from climate_baseline import DATES,DAYS,MONTH,DAY,YEAR,MD365,DTYPE,_groups,_pack_unsigned,build
from climate_baseline_batch import rank_weights

def build_qc(tx,tn,pr,cloud):
    tx,tn,pr,cloud=[np.asarray(a,dtype=float) for a in (tx,tn,pr,cloud)]
    if not all(a.shape==(DAYS,) and np.isfinite(a).all() for a in (tx,tn,pr,cloud)):raise ValueError('incomplete core observations')
    if not ((tn>=-95)&(tx<=65)&(tx>=-95)&(tn<=65)&(pr>=0)&(cloud>=0)&(cloud<=1)).all():raise ValueError('core values outside physical bounds')
    valid=tx>=tn;invalid=int((~valid).sum())
    if not invalid:return build(tx,tn,pr,cloud),{'excluded_temperature_pairs':0,'min_daily_valid_years':30,'min_monthly_coverage':1.,'maximum_missing_days_per_month':0,'maximum_consecutive_missing_in_month':0,'minimum_tercile_weight':10.,'method':'complete baseline'}
    if invalid>DAYS*.02:raise ValueError('temperature exclusion exceeds 2%')
    out=np.zeros(365,dtype=DTYPE);out['snow_freq']=255;out['snow_water']=65535
    mid=(tx+tn)/2;coverage=[];counts=[];weights=[];monthly_missing=[];consecutive_missing=[]
    for m in range(1,13):
        means=[]
        for y in range(30):
            sel=(MONTH==m)&(YEAR==y);ok=sel&valid;ratio=float(ok.sum()/sel.sum());coverage.append(ratio)
            # IPMA and stricter WMO 3/5 rule for monthly means: no more than 5
            # missing observations and no more than 3 consecutive missing.
            bad=~valid[sel];missing=int(bad.sum());run=max([len(list(g)) for k,g in itertools.groupby(bad) if k] or [0]);monthly_missing.append(missing);consecutive_missing.append(run)
            if missing>5 or run>3:raise ValueError('monthly temperature coverage fails 3/5 rule')
            means.append(mid[ok].mean())
        tg=rank_weights(np.asarray(means)[:,None])[:,0,:];pg=_groups(pr,m)
        for k,(mm,dd) in enumerate(MD365):
            if mm!=m:continue
            sel=(MONTH==m)&(DAY==dd);ok=sel&valid;count=int(ok.sum());counts.append(count)
            if count<26:raise ValueError('calendar day valid years below 26')
            t=tg[YEAR[ok]];den=t.sum(axis=0);weights.extend(den.tolist())
            if (den<7-1e-10).any():raise ValueError('temperature tercile effective sample below seven years')
            out['tx'][k]=np.rint((tx[ok]@t/den)*10);out['tn'][k]=np.rint((tn[ok]@t/den)*10)
            r=pg[YEAR[sel]];pm=lambda a:a[sel]@r/10
            out['pr'][k]=_pack_unsigned(pm(pr),100);out['wet'][k]=_pack_unsigned(pm(pr>=1),100,100);out['cloud'][k]=_pack_unsigned(cloud[sel].mean(),100,100)
    assert np.all(out['tx']>=out['tn'])
    return out,{'excluded_temperature_pairs':invalid,'excluded_temperature_pair_dates':[str(DATES[i]) for i in np.flatnonzero(~valid)],'min_daily_valid_years':min(counts),'min_monthly_coverage':min(coverage),'maximum_missing_days_per_month':max(monthly_missing),'maximum_consecutive_missing_in_month':max(consecutive_missing),'minimum_tercile_weight':min(weights),'method':'jointly excluded inverted pairs, weighted valid temperature observations only; precipitation/cloud unchanged'}
if __name__=='__main__':
    # Synthetic tests exercise the exact QC, not any real forecast product.
    tx=np.full(DAYS,15.);tn=np.full(DAYS,5.);pr=np.arange(DAYS,dtype=float)%6;cloud=np.full(DAYS,.5)
    baseline=build(tx,tn,pr,cloud);out,report=build_qc(tx,tn,pr,cloud);assert np.array_equal(baseline,out)
    original_tx=tx.copy();original_tn=tn.copy();tx[8]=0;tn[8]=20;tx[1000]=0;tn[1000]=20
    r,report=build_qc(tx,tn,pr,cloud);assert report['excluded_temperature_pairs']==2 and report['min_daily_valid_years']==29
    assert np.all(r['tx']==150) and np.all(r['tn']==50)
    for k in ('pr','wet','cloud','snow_freq','snow_water'):assert np.array_equal(r[k],baseline[k]),k
    assert tx[8]==0 and tn[8]==20 # source not changed/swapped
    partial=original_tx.copy();lower=original_tn.copy();indices=np.flatnonzero((MONTH==1)&(YEAR==0));partial[indices[[0,5,10,15,20]]]=0;lower[indices[[0,5,10,15,20]]]=20
    a,q=build_qc(partial,lower,pr,cloud);assert q['maximum_missing_days_per_month']==5 and q['maximum_consecutive_missing_in_month']==1;assert np.array_equal(a['pr'],baseline['pr'])
    bad=tx.copy();bad[(MONTH==1)&(YEAR==0)]=0
    try:build_qc(bad,tn,pr,cloud);raise AssertionError('excessive gaps accepted')
    except ValueError:pass
    print('Temperature QC contract passed; pairs excluded, precipitation/cloud exact, unacceptable gaps rejected.')
