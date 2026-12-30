import numpy as np
def thermal_geometry(base,top,t500,t700,t850,t925):
 # Log-pressure environmental profile; calculate lower bound of below-freezing cloud thickness in metres.
 # Uses known pressure interval only (500–925 hPa), no extrapolation below 925 or above 500.
 ok=np.isfinite(base)&np.isfinite(top)&(top<=base)&(top>0)
 bp=np.log(np.where(ok,base,1));tp=np.log(np.where(ok,top,1))
 pp=np.log(np.array([50000,70000,85000,92500],float));T=[t500,t700,t850,t925]
 cold=np.zeros_like(base,'f4');topT=np.full(base.shape,np.nan,'f4')
 topT[ok&(top<50000)]=t500[ok&(top<50000)] # conservative warm-side proxy
 for j in range(3):
  lo,hi=pp[j:j+2]
  a=np.maximum(tp,lo);b=np.minimum(bp,hi)
  slope=(T[j+1]-T[j])/(hi-lo)
  ta=T[j]+slope*(a-lo);tb=T[j]+slope*(b-lo)
  inside=ok&(b>a)
  ta0=np.minimum(ta,273.15);tb0=np.minimum(tb,273.15)
  # fraction below freezing (T<273.15) of the actual clipped pressure segment.
  f=np.where((ta<273.15)&(tb<273.15),1.,0.)
  cross=((ta<273.15)&(tb>=273.15))|((tb<273.15)&(ta>=273.15))
  f=np.where(cross,np.divide(273.15-np.minimum(ta,tb),abs(tb-ta),out=np.zeros_like(ta),where=abs(tb-ta)>1e-8),f)
  # Hypsometric geometric thickness estimate using mean environmental temperature.
  cold+=np.where(inside,287.05*(ta0+tb0)/2/9.81*(b-a)*np.clip(f,0,1),0).astype('f4')
  m=ok&(tp>=lo)&(tp<=hi)
  topT[m]=(T[j]+slope*(tp-lo))[m]
 depth=np.where(ok,8000*np.log(np.divide(base,top,out=np.ones_like(base),where=ok)),0)
 return ok,cold,topT,depth

def enhance(pc, base, top, cold, topT, depth, gc, ic, rain):
    """C8 frozen on 2026-12-30. Only the convection map uses this score.
    No extra elevated risk can be created and the original score is retained.
    """
    pc = np.asarray(pc, dtype='u1')
    valid = np.isfinite(base) & np.isfinite(top) & (top <= base)
    deep = valid & (top <= 40000) & (top <= .67 * base)
    T = topT - 273.15
    core = valid & (top > 40000) & (top <= 80000) & (T <= -10) & (cold >= 1300) & (depth >= 1800)
    warm = np.nan_to_num(np.clip((-T-5)/10,0,1),nan=0)
    conv = np.sqrt((-np.expm1(-gc/.9))*(-np.expm1(-ic/.9)))
    score = 40*warm*(-np.expm1(-cold/2000))*conv*(.75+.25*(-np.expm1(-rain/.75)))
    return np.maximum(np.maximum(pc,np.where(deep,25,0)),np.where(core,score,0)).astype('u1')
