"""Reproject the ECMWF Europe chart from polar stereographic to Web Mercator."""
import argparse
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

LEGACY_BOUNDS = [[25, -40], [50, 0]]
AREA_A_SIZE = (2178, 1904)
PREVIOUS_AREA_A_SIZE = (2040, 1743)
LEGACY_AREA_A_SIZE = (2040, 1064)

# Scale and projection origin in source pixels, followed by the plot window.
SATELLITE_CALIBRATION = (2171.70492, 804.919552, -48.1061513, (11, 248, 1989, 1237))
# Fit the visibility chart's 0° meridian and its 30–70° N parallels.
VISIBILITY_CALIBRATION = (2172.153, 804.18, -41.244, (11, 255, 1989, 1244))


def reproject(src, dst, bounds=LEGACY_BOUNDS, size=(1200, 962), *, calibration=SATELLITE_CALIBRATION, order=1, pnginfo=None):
    (south, west), (north, east) = bounds
    with Image.open(src) as im:
        if im.size != (2000,1800):
            raise ValueError(f'Unexpected source dimensions: {im.size}')
        rgb = np.asarray(im.convert('RGB'))
    w,h=size
    lon=west+(np.arange(w)+.5)*(east-west)/w
    merc=lambda lat: np.arcsinh(np.tan(np.deg2rad(lat)))
    lat=np.rad2deg(np.arctan(np.sinh(merc(north)-(np.arange(h)+.5)*(merc(north)-merc(south))/h)))
    lam,phi=np.meshgrid(np.deg2rad(lon),np.deg2rad(lat))
    scale, origin_x, origin_y, (left, top, right, bottom) = calibration
    r = scale * np.tan(np.pi/4 - phi/2)
    x = origin_x + r * np.sin(lam)
    y = origin_y + r * np.cos(lam)
    valid = (x >= left) & (x < right) & (y >= top) & (y < bottom)
    out=np.zeros((h,w,4),dtype=np.uint8)
    for c in range(3):
        out[:,:,c]=map_coordinates(rgb[:,:,c], [y,x],order=order,mode='constant')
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
