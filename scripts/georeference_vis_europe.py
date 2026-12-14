"""Reproject ECMWF Europe chart to Web Mercator Region A.
Calibration v2: spherical stereographic fit to original graticule and Natural Earth low-resolution Iberian boundaries.
"""
import argparse
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

LEGACY_BOUNDS = [[25, -40], [50, 0]]
AREA_A_SIZE = (2040, 1064)


def reproject(src, dst, bounds=LEGACY_BOUNDS, size=(1200, 962), *, classify=None, pnginfo=None):
    (south, west), (north, east) = bounds
    with Image.open(src) as im:
        if im.size != (2000,1800):
            raise ValueError(f'Unexpected source dimensions: {im.size}')
        rgb = np.asarray(im.convert('RGB'))
    pixels = classify(rgb) if classify else rgb
    order = 0 if classify else 1
    w,h=size
    lon=west+(np.arange(w)+.5)*(east-west)/w
    merc=lambda lat: np.arcsinh(np.tan(np.deg2rad(lat)))
    lat=np.rad2deg(np.arctan(np.sinh(merc(north)-(np.arange(h)+.5)*(merc(north)-merc(south))/h)))
    lam,phi=np.meshgrid(np.deg2rad(lon),np.deg2rad(lat))
    r=2171.70492*np.tan(np.pi/4-phi/2)
    x=804.919552+r*np.sin(lam)
    y=-48.1061513+r*np.cos(lam)
    valid=(x>=11)&(x<1989)&(y>=248)&(y<1237)
    out=np.zeros((h,w,4),dtype=np.uint8)
    for c in range(pixels.shape[2]):
        out[:,:,c]=map_coordinates(pixels[:,:,c], [y,x],order=order,mode='constant')
    if not classify:
        out[:,:,3]=valid*255
    out[~valid]=0
    Image.fromarray(out).save(dst, pnginfo=pnginfo)
    return float(valid.mean())

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('source',type=Path)
    p.add_argument('destination',type=Path)
    a=p.parse_args()
    a.destination.mkdir(parents=True,exist_ok=True)
    for step in range(9,94,3):
        name=f'VIS_{step:03d}.png'
        coverage=reproject(a.source/name,a.destination/name)
        print(name, f'coverage={coverage:.2%}')
