"""Vectorized historical climate summaries for bounded chunks of land cells.
Validated against single-point implementation. Input dimensions (day, cell),
strict complete 1991–2020. Process fixed chunks to bound RAM independently
of total mainland grid size. No downloaded data or forecast here.
"""
import numpy as np
from climate_baseline import DATES,DAYS,MONTH,DAY,YEAR,MD365,DTYPE,_pack_unsigned,build
import calendar,time,json
from pathlib import Path
MD_INDEX=[np.flatnonzero((MONTH==m)&(DAY==d)) for m,d in MD365]
YEAR_MONTH_SLICES={m:[np.flatnonzero((MONTH==m)&(YEAR==y)) for y in range(30)] for m in range(1,13)}
def rank_weights(totals):
    # totals: 30 years x n cells. All 10 rank positions in each tercile have
    # equal membership; a tie spanning a threshold receives fractional weights.
    n=totals.shape[1];r=np.zeros((30,n,3))
    order=np.argsort(totals,axis=0,kind='stable')
    rank=np.arange(30)
    for c in range(n):
        pos=order[:,c];v=totals[pos,c]
        # no ties: scatter groups directly
        if not np.any(np.isclose(v[1:],v[:-1],rtol=0,atol=1e-10)):
            r[pos,c,rank//10]=1.;continue
        start=0
        while start<30:
            end=start+1
            while end<30 and np.isclose(v[end],v[start],rtol=0,atol=1e-10):end+=1
            r[pos[start:end],c,:]=np.bincount(rank[start:end]//10,minlength=3)/(end-start)
            start=end
    assert np.allclose(r.sum(axis=0),10)
    return r
def build_many(tx,tn,pr,cloud,snow=None):
    tx,tn,pr,cloud=[np.asarray(x,dtype=np.float64) for x in (tx,tn,pr,cloud)]
    if not(tx.ndim==2 and tx.shape[0]==DAYS and all(a.shape==tx.shape and np.isfinite(a).all() for a in (tx,tn,pr,cloud))):raise ValueError('incomplete historical chunk')
    if not np.all((tx>=tn)&(tn>=-95)&(tx<=65)&(pr>=0)&(cloud>=0)&(cloud<=1)):raise ValueError('physical values out of bounds')
    if snow is not None:
        snow=np.asarray(snow,np.float64)
        if snow.shape!=tx.shape or not np.isfinite(snow).all() or not np.all((snow>=0)&(snow<=pr+1e-5)):raise ValueError('invalid snowfall water equivalent')
    n=tx.shape[1];out=np.zeros((n,365),dtype=DTYPE);out['snow_freq']=255;out['snow_water']=65535
    for m in range(1,13):
        seq=YEAR_MONTH_SLICES[m]
        tg=rank_weights(np.stack([((tx[ii]+tn[ii])/2).mean(axis=0) for ii in seq]))
        pg=rank_weights(np.stack([pr[ii].sum(axis=0) for ii in seq]))
        for k,(mm,dd) in enumerate(MD365):
            if mm!=m:continue
            ii=MD_INDEX[k]
            t=tg[YEAR[ii]];p=pg[YEAR[ii]]
            tm=lambda a:np.einsum('ic,icg->cg',a[ii],t)/10
            pm=lambda a:np.einsum('ic,icg->cg',a[ii],p)/10
            out['tx'][:,k]=np.rint(tm(tx)*10)
            out['tn'][:,k]=np.rint(tm(tn)*10)
            out['pr'][:,k]=_pack_unsigned(pm(pr),100)
            out['wet'][:,k]=_pack_unsigned(pm(pr>=1),100,100)
            out['cloud'][:,k]=_pack_unsigned(cloud[ii].mean(axis=0),100,100)
            if snow is not None:
                out['snow_freq'][:,k]=_pack_unsigned(pm(snow>=.1),100,100)
                out['snow_water'][:,k]=_pack_unsigned(pm(snow),100)
    assert np.all(out['tx']>=out['tn'])
    return out
def main():
    root=Path(__file__).resolve().parents[1]
    files=sorted((root/'pilot-real').glob('*-daily.json'))
    rows=[json.loads(p.read_text()) for p in files]
    fields=[np.array([[v[k] for v in x] for x in rows]).T for k in ('tmax_c','tmin_c','precipitation_mm','cloud_fraction')]
    s=time.monotonic();batch=build_many(*fields);elapsed=time.monotonic()-s
    for i,p in enumerate(files):
        expected=build(*(a[:,i] for a in fields))
        for key in DTYPE.names:
            diff=np.max(np.abs(batch[key][i].astype('int32')-expected[key].astype('int32')))
            # identical except theoretically exact tie at half quantization,
            # which may differ by one integer due to summation order
            assert diff<=1,(p,key,diff)
            if key in ('snow_freq','snow_water'):assert diff==0
        print(p.name,'validated',flush=True)
    # Test dry ties and actual snowfall distinct from total precipitation.
    shape=(DAYS,3);t=np.full(shape,10.);rain=np.zeros(shape);rain[::17,1]=5
    snow=np.zeros(shape);snow[::17,1]=2
    data=build_many(t,t-5,rain,np.ones(shape)/2,snow)
    assert np.all(data['pr'][0]==0) and np.all(data['snow_freq'][0]==0)
    assert np.any(data['snow_freq'][1]>0)
    # Benchmark fixed 128-column chunk using existing validated sample replay.
    t0=time.monotonic();test=build_many(*(np.tile(a,(1,32)) for a in fields));runtime=time.monotonic()-t0
    assert test.shape==(128,365)
    print('Four cells',round(elapsed,3),'sec; 128 cells',round(runtime,3),'sec; estimated 21652 cell summarization minutes',round(runtime*21652/128/60,1))
if __name__=='__main__':main()
