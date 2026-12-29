"""Same-source ERA5-Land snowfall and non-snow precipitation historical statistics."""
import numpy as np
from climate_baseline import DATES,DAYS,MD365,MONTH,YEAR,_groups,_pack_unsigned
from climate_baseline_batch import MD_INDEX
DTYPE=np.dtype([('snow_freq','u1',(3,)),('snow_water','<u2',(3,)),('non_snow_freq','u1',(3,)),('both','u1',(3,)),('total_water','<u2',(3,))])
def build(tp,sf):
 tp=np.asarray(tp,float);sf=np.asarray(sf,float)
 assert tp.shape==sf.shape==(DAYS,) and np.isfinite(tp).all() and np.isfinite(sf).all()
 if (tp<-.001).any() or (sf<-.001).any() or (sf>tp+.001).any():raise ValueError('Meaningful inconsistent daily precipitation')
 # Tiny signed floating point residuals only (source diagnostic max < .00006 mm).
 tp=np.maximum(0,tp);sf=np.clip(sf,0,tp);ns=tp-sf
 out=np.zeros(365,dtype=DTYPE)
 for month in range(1,13):
  g=_groups(tp,month)
  for k,(m,d) in enumerate(MD365):
   if m!=month:continue
   ix=MD_INDEX[k];w=g[YEAR[ix]]
   for name,v,scale,limit in [('snow_freq',sf>=.1,100,100),('snow_water',sf,100,65534),('non_snow_freq',ns>=.1,100,100),('both',(sf>=.1)&(ns>=.1),100,100),('total_water',tp,100,65534)]:
    out[name][k]=_pack_unsigned(v[ix]@w/10,scale,limit)
 assert (out['snow_water']<=out['total_water']).all() and (out['both']<=np.minimum(out['snow_freq'],out['non_snow_freq'])).all()
 return out
if __name__=='__main__':
 a=build(np.ones(DAYS),np.ones(DAYS)*.2);assert (a['snow_freq']==100).all() and (a['non_snow_freq']==100).all() and (a['snow_water']==20).all()
 print('same-source phase contract passed')
