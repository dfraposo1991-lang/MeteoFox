"""V21. Apply an area ceiling after all existing temporal and model rules."""

import base64
import json
import zlib
from functools import lru_cache
from pathlib import Path

import numpy as np
import shapely as sh
from pyproj import Transformer
from shapely.geometry import shape


@lru_cache
def districts(region):
    epsg = {"PT": 3763, "Açores": 32626, "Madeira": 32628}[region]
    project = Transformer.from_crs(4326, epsg, always_xy=True).transform
    features = json.loads(Path("avisos_limites.json").read_text())["districts"]
    result = {}
    for i, feature in enumerate(features):
        name = feature["properties"]["name"]
        if (name if name in ("Açores", "Madeira") else "PT") == region:
            geometry = shape(feature["geometry"])
            result[str(i)] = sh.make_valid(
                sh.transform(geometry, project, interleaved=False)
            )
    return result


def pack(cells, hits):
    """Keep contours in the existing model cache, never in the map response."""
    result = []
    for row in hits:
        contours = []
        for level in (1, 2, 3):
            selected = cells[row >= level]
            if not len(selected):
                break
            polygon = sh.union_all(selected)
            contours.append(
                base64.b64encode(zlib.compress(sh.to_wkb(polygon))).decode()
            )
        result.append(contours)
    return result


def rain(region, cells, hits, convective):
    # A convective signal can only contribute to yellow.
    levels = np.maximum(hits, convective)
    result = {}
    for key, polygon in districts(region).items():
        indices = sh.intersects(cells, polygon)
        result[key] = pack(cells[indices], levels[:, indices])
    return result


@lru_cache(maxsize=256)
def unpack(value):
    return sh.from_wkb(zlib.decompress(base64.b64decode(value)))


def affected(series, i, level):
    def field(rows, j):
        if 0 <= j < len(rows) and len(rows[j]) >= level:
            return unpack(rows[j][level - 1])
        return None

    current = [field(rows, i) for rows in series]
    if len(series) == 1 or level == 1:
        return sh.union_all(current)
    # Require spatial agreement, anchored at this validity. Never count
    # a model twice, even if its own forecast is persistent.
    pieces = []
    for m, footprint in enumerate(current):
        if footprint is None:
            continue
        for n, rows in enumerate(series):
            if m == n:
                continue
            for j in (i - 1, i, i + 1):
                other = field(rows, j)
                if other is not None:
                    pieces.append(sh.intersection(footprint, other))
    return sh.union_all(pieces)


def cap(zone, original, series, coverage=None):
    result = []
    for i, level in enumerate(original):
        if coverage is not None:
            target = level or 1
            fraction = sh.intersection(zone, affected(series, i, target)).area / zone.area
            coverage.append([int(target), round(100 * fraction, 2)])
        while level:
            land = sh.intersection(zone, affected(series, i, level))
            if land.area / zone.area + 1e-10 >= level / 10:
                break
            level -= 1
        result.append(level)
    return result


def apply(view, region, sources):
    """Sources have already been aligned to the same UTC validity range."""
    for key, zone in districts(region).items():
        rows = [
            item[key][offset : offset + len(view["times"])] for item, offset in sources
        ]
        if not rows or any(len(row) != len(view["times"]) for row in rows):
            raise ValueError("Incomplete district coverage")
        view["values"][key] = cap(zone, view["values"][key], rows, view.setdefault("coverage", {}).setdefault(key, []))
    view["districtPolicy"] = 21
    return view
