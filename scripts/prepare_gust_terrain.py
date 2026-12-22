"""One-off 800 m mask. AWS Terrain Tiles (Mapzen Terrarium, zoom 8).
https://github.com/tilezen/joerd/blob/master/docs/attribution.md
"""

import base64
import io
import json
import math
import zlib
from pathlib import Path
from urllib.request import urlopen

import numpy as np
from PIL import Image


def tile(x, y):
    path = Path(f"/tmp/terrain8-{x}-{y}.png")
    if not path.exists():
        url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/8/{x}/{y}.png"
        path.write_bytes(urlopen(url, timeout=25).read())
    a = np.asarray(Image.open(io.BytesIO(path.read_bytes())).convert("RGB"), float)
    return a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768


def xy(lon, lat):
    return int(256 * (180 + lon) / 360), int(
        128 * (1 - math.asinh(math.tan(math.radians(lat))) / math.pi)
    )


if __name__ == "__main__":
    result = {}
    for name, w, e, s, n in [
        ("PT", -10, -6, 36.9, 42.2),
        ("Madeira", -17.75, -16, 32.25, 33.5),
    ]:
        x0, y0 = xy(w, n)
        x1, y1 = xy(e, s)
        a = np.block(
            [[tile(x, y) for x in range(x0, x1 + 1)] for y in range(y0, y1 + 1)]
        )
        mask = a >= 800
        print(name, mask.sum(), a.max())
        result[name] = dict(
            x=x0 * 256,
            y=y0 * 256,
            shape=a.shape,
            bits=base64.b64encode(zlib.compress(np.packbits(mask).tobytes())).decode(),
        )
    Path("scripts/gust_terrain.json").write_text(json.dumps(result))
