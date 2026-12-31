"""Experimental, display-only A+B selective and ICON-EU LPI.
Does not mutate source arrays. Not wired to operational output.
"""
import numpy as np

def score(pt, cape, rh, mixed, rain, gtotal, gconv, itotal, iconv, previous=None, geometry=None, eu=None):
    """Previous = (CAPE,RH,mixed) at start of same exact 3-hour interval.
    Geometry = (base Pa, top Pa, cold depth m, top K, total depth m, C8 score).
    EU = (mean of native hourly-maxima aggregated over 3h, valid region mask).
    Callers must verify source cycle, valid time and grid, before providing optional fields.
    """
    from convection26 import indices, clip
    base = np.asarray(pt).astype(np.float32)
    assert np.isfinite(base).all() and (base>=0).all() and (base<=100.001).all()
    if previous is None:
        return base.astype('u1'), 'V26:missing_previous'
    cape,rh,mixed,rain,gtotal,gconv,itotal,iconv = [np.asarray(x,dtype='f4') for x in (cape,rh,mixed,rain,gtotal,gconv,itotal,iconv)]
    cap0,rh0,mix0=[np.asarray(x,dtype='f4') for x in previous]
    assert all(x.shape==base.shape and np.isfinite(x).all() for x in (cape,rh,mixed,rain,gtotal,gconv,itotal,iconv,cap0,rh0,mix0))
    _,pt0=indices(cap0,rh0,mix0,rain,(gtotal,gconv),(itotal,iconv))
    cap=np.maximum(cape,cap0);mix=np.maximum(mixed,mix0)
    conv_both=np.sqrt((-np.expm1(-gconv/.6))*(-np.expm1(-iconv/.6)))
    gate=(cap>=40)&(cap<400)&(rain>=.3)&(gconv>=.2)&(iconv>=.2)&(mix>=30)
    B=40*(-np.expm1(-cap/80))*(-np.expm1(-rain/.8))*conv_both*(.65+.35*clip((mix-25)/35))*gate
    ab=np.maximum(np.maximum(base,pt0),B).astype('u1')
    sel=ab.copy()
    status='A+B'
    if geometry is not None:
        b,t,cold,topT,depth,c8=geometry
        assert all(g.shape==base.shape for g in geometry)
        strict=(np.isfinite(b)&np.isfinite(t)&(t<=b)&(topT<=253.15)&(cold>=2000)&(depth>=3000)&(cap>=200)&(mix>=55)&(rain>=1)&(gconv>=.75)&(iconv>=.75)&(c8>=25))
        sel=np.maximum(ab,np.where(strict,25,0).astype('u1'));status='A+B selective'
    if eu is not None:
        lpi,valid=eu
        assert lpi.shape==valid.shape==base.shape and valid.dtype==bool
        add=valid&np.isfinite(lpi)&(lpi>=5)&(rain>=1)&(gconv>=.5)&(iconv>=.5)&(cap>=80)
        combined=np.maximum(sel,np.where(add,25,0).astype('u1'))
        assert np.array_equal(combined[~valid],sel[~valid])
        assert np.array_equal(combined>=45,sel>=45)
        sel=combined;status+=' + ICON-EU'
    return sel,status
