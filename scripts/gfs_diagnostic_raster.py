"""Smooth scalar rendering of native GFS diagnostic grids.

Use the same geographic bilinear interpolation and Mercator pixel centres as
the precipitation renderer. Colour only AFTER interpolation; keep published
meteorological classification thresholds and finite/no-ceiling/missing states.
Native data remain unchanged in point tiles, with no new provider requests.
"""
from functools import lru_cache
import numpy as np
from PIL import Image
from meteofox_domains import AREA_A, axes

SIZE = (2400, 1800)


@lru_cache(maxsize=4)
def weights(size=SIZE):
    w,e,s,n=AREA_A; W,H=size
    x,y=axes()
    # North-to-south source rows (the same sampling geometry as rain, reversed).
    eastward=((w+(np.arange(W)+.5)*(e-w)/W)-w)*4
    merc=lambda latitude:np.arcsinh(np.tan(np.deg2rad(latitude)))
    lat=np.rad2deg(np.arctan(np.sinh(merc(n)-(np.arange(H)+.5)*(merc(n)-merc(s))/H)))
    southward=(n-lat)*4
    ix=np.clip(np.floor(eastward).astype('int32'),0,len(x)-2)
    iy=np.clip(np.floor(southward).astype('int32'),0,len(y)-2)
    return ix,iy,np.clip(eastward-ix,0,1),np.clip(southward-iy,0,1)


def colour_indices(values, limits, transparent, *, clear=None, missing=None, size=SIZE):
    """Output an indexed map. Preserve exact category colours; smooth geography.

    An absent ceiling is a mask, not a 0 ft or 65,000 ft numerical value.
    Interpolate only supported finite cloud heights (>= 50% local support);
    missing source cells never supply a numerical value or bridge a gap.
    """
    ix,iy,tx,ty=weights(size)
    W,H=size
    pixels=np.full((H,W),transparent,dtype='uint8')
    source=np.asarray(values,dtype='float64')
    shape=(len(axes()[1]),len(axes()[0]))
    if source.shape!=shape:raise ValueError('Grelha GFS inválida')
    for start in range(0,H,64):
        end=min(start+64,H); j=iy[start:end,None];t=ty[start:end,None]
        a=source[j,ix];b=source[j,ix+1];c=source[j+1,ix];d=source[j+1,ix+1]
        if clear is None:
            v=(a+(b-a)*tx)*(1-t)+(c+(d-c)*tx)*t
            valid=np.isfinite(v)&(v>=0)
        else:
            support=np.zeros(a.shape);total=np.zeros(a.shape);unknown=np.zeros(a.shape,bool)
            for raw,weight in ((a,(1-t)*(1-tx)),(b,(1-t)*tx),(c,t*(1-tx)),(d,t*tx)):
                finite=np.isfinite(raw)&(raw>=0)&(raw<clear)
                unknown|=(~np.isfinite(raw)|(raw==missing))&(weight>1e-12)
                support+=weight*finite;total+=weight*np.where(finite,raw,0)
            valid=(support>=.5-1e-12)&~unknown
            v=np.divide(total,support,out=np.zeros_like(total),where=support>0)
        band=np.searchsorted(limits,v,side='right').astype('uint8')
        pixels[start:end]=np.where(valid,band,transparent)
    return pixels


def render(values,path,limits,palette,*,clear=None,missing=None):
    palette=np.asarray(palette,dtype='uint8')
    if clear is None:
        transparent=len(palette)-1
    else:
        transparent=len(palette)
        palette=np.vstack((palette,[0,0,0,0])).astype('uint8')
    pixels=colour_indices(values,limits,transparent,clear=clear,missing=missing)
    image=Image.fromarray(pixels,mode='P')
    image.putpalette(palette[:,:3].ravel().tolist()+[0]*(768-len(palette)*3))
    # Every class has its original colour/opacity. No antialiasing of the
    # already coloured PNG; the contour geometry follows the interpolated field.
    image.save(path,transparency=transparent,optimize=True)
