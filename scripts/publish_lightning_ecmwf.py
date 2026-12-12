"""Publish the ECMWF OpenCharts 6-hour Lightning layer using its own colour bins."""
import hashlib
import io
import json
from datetime import timedelta
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import time

import numpy as np
from PIL import Image, PngImagePlugin

from publish_vis_europe import forecast_cycle, previous, publish_series, validate, v

PRODUCT = 'medium-lightning'
API = f'https://charts.ecmwf.int/opencharts-api/v1/products/{PRODUCT}/'
ROOT = 'lightning_ecmwf_europe'
BASE = f'https://dfraposo1991-lang.github.io/MeteoFox/data/{ROOT}/'
STEPS = list(range(12, 91, 6))
BOUNDS = [[22.5, -49], [50.5, 19]]
PREFIX = 'LGT'
PALETTE = [
    (201, 150, 160), (94, 11, 28), (165, 6, 35), (253, 6, 35),
    (253, 112, 4), (252, 160, 1), (254, 216, 1), (254, 249, 1), (241, 238, 182),
]


def overlay(source):
    with Image.open(io.BytesIO(source)) as image:
        if image.size != (2000, 1800):
            raise ValueError(f'Unexpected Lightning chart geometry: {image.size}')
        rgb = np.asarray(image.convert('RGB'))
    style = [tuple(rgb[1450, x]) for x in range(550, 1500, 111)]
    if style != PALETTE:
        raise ValueError('Unexpected Lightning colour scale')

    (south, west), (north, east) = BOUNDS
    width, height = 1200, 962
    longitude = np.deg2rad(west + (np.arange(width) + .5) * (east - west) / width)
    mercator = np.arcsinh(np.tan(np.deg2rad([north, south])))
    latitude = np.arctan(np.sinh(mercator[0] + (np.arange(height) + .5) * np.diff(mercator)[0] / height))
    # Europe chart graticule: Greenwich at x=805; the central 30/40/50/60/70° parallels
    # intersect at y≈1212/972/751/541/342, respectively.
    radius = 2171.70492 * np.tan(np.pi / 4 - latitude[:, None] / 2)
    x = np.rint(804.919552 + radius * np.sin(longitude)).astype(int)
    y = np.rint(-41.1061513 + radius * np.cos(longitude)).astype(int)
    inside = (x >= 11) & (x < 1989) & (y >= 255) & (y < 1243)
    sample = rgb[np.clip(y, 255, 1242), np.clip(x, 11, 1988)]
    rgba = np.zeros((height, width, 4), dtype=np.uint8)
    for colour in PALETTE:
        mask = inside & np.all(sample == colour, axis=-1)
        rgba[mask] = (*colour, 255)
    return Image.fromarray(rgba)


def generate(folder, run):
    directory = v.compact(run) + '-v2'
    target = folder / directory
    target.mkdir(parents=True)
    frames = []
    for step in STEPS:
        valid = run + timedelta(hours=step)
        params = dict(base_time=v.iso(run), valid_time=v.iso(valid), projection='opencharts_europe')
        raw, _ = v.get_bytes(API + '?' + v.urlencode(params))
        chart = json.loads(raw)['data']
        attributes = chart['attributes']
        chart_run, chart_valid, chart_step, area = v.parse_description(attributes['description'] + ' Channel:')
        if attributes['name'] != PRODUCT or (chart_run, chart_valid, chart_step, area.lower()) != (run, valid, step, 'europe'):
            raise ValueError('Unexpected Lightning product, area or validity')
        source_url = chart['link']['href']
        blob, _ = v.get_bytes(source_url, image=True)
        path = target / f'{PREFIX}_{step:03d}.png'
        metadata = PngImagePlugin.PngInfo()
        metadata.add_text('Source', f'ECMWF OpenCharts · CC BY 4.0 · {source_url}')
        overlay(blob).save(path, pnginfo=metadata)
        frames.append(dict(step=step, valid_utc=v.iso(valid), file=path.name,
                           sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
        if step != STEPS[-1]:
            time.sleep(5)
    return dict(product=PRODUCT, projection='EPSG:3857', bounds=BOUNDS, directory=directory,
                run_utc=v.iso(run), frames=frames, credit='ECMWF OpenCharts · CC BY 4.0')


def main(public):
    run = forecast_cycle(public)
    run -= timedelta(hours=run.hour % 12)
    target = public / 'data' / ROOT
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        old = root / 'old'
        try:
            manifest = previous(old, BASE, STEPS, PREFIX)
            old_run = validate(manifest, old, STEPS, PREFIX)
            if manifest.get('product') != PRODUCT or manifest.get('bounds') != BOUNDS:
                raise ValueError('Unexpected previous Lightning metadata')
            publish_series(target, old, manifest, STEPS, PREFIX)
        except Exception as exc:
            print('Previous ECMWF Lightning unavailable:', exc)
        else:
            if old_run >= run:
                return
        new = root / 'new'
        manifest = generate(new, run)
        publish_series(target, new, manifest, STEPS, PREFIX)
        print('ECMWF Lightning packaged:', manifest['run_utc'], len(manifest['frames']))


if __name__ == '__main__':
    main(Path(sys.argv[1]))
