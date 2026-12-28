"""Subset already decoded ICON TOT_PREC. There is deliberately no network client."""
import gzip
import hashlib
import struct
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from meteofox_domains import AREA_A, AREA_A_REVISION

LEADS = range(6, 55, 3)
OUTPUT = "icon-rain-3h.bin.gz"


def capture(folder, cycle, lead, lat, lon, values):
    """Persist just the native subset during partial retries. Keep a fringe for interpolation."""
    if lead not in LEADS:
        return
    prefix = f"rainA-{AREA_A_REVISION}-{cycle:%Y%m%d%H}"
    path = folder / f"{prefix}-{lead:03}.npz"
    if path.exists():
        return
    w, e, s, n = AREA_A
    keep = (lat >= s-.5) & (lat <= n+.5) & (lon >= w-.5) & (lon <= e+.5)
    grid = np.stack((lat[keep], lon[keep])).astype("<f4")
    rain = values[keep].astype("<f4")
    if not np.isfinite(rain).all() or rain.min() < 0 or rain.max() > 5000:
        raise ValueError("Invalid ICON precipitation")
    grid_path = folder / f"{prefix}.npy"
    if not grid_path.exists():
        np.save(grid_path, grid)
    np.savez_compressed(path, rain=rain, grid=hashlib.sha256(grid).hexdigest())


def publish(folder, cycle):
    prefix = f"rainA-{AREA_A_REVISION}-{cycle:%Y%m%d%H}"
    grid = np.load(folder / f"{prefix}.npy")
    signature = hashlib.sha256(grid).hexdigest()
    lat, lon = grid
    w, e, s, n = AREA_A
    coverage = np.histogram2d(lat, lon, bins=(round(n-s),round(e-w)), range=((s,n),(w,e)))[0]
    if coverage.min() < 10 or not np.isfinite(grid).all():
        raise ValueError("Incomplete ICON coverage")
    # One atomic payload. Little-endian header, latitude, longitude and
    # sixteen 3-hour fields in native cell order, all arrays float32.
    payload = bytearray(struct.pack("<4sII", b"IC04", int(cycle.timestamp()), len(lat)))
    payload.extend(grid.astype("<f4").tobytes())
    previous = None
    for lead in LEADS:
        with np.load(folder / f"{prefix}-{lead:03}.npz") as data:
            total = data["rain"]
            if data["grid"].item() != signature or total.shape != lat.shape or not np.isfinite(total).all():
                raise ValueError(f"Different ICON grid or invalid data +{lead}")
        if previous is not None:
            delta = total - previous
            if delta.min() < -.1:
                raise ValueError(f"Decreasing ICON total +{lead}")
            payload.extend(np.maximum(delta, 0).astype("<f4").tobytes())
        previous = total
    output = folder.parent / OUTPUT
    temporary = output.with_suffix(".tmp")
    temporary.write_bytes(gzip.compress(payload, compresslevel=4, mtime=0))
    temporary.replace(output)
    print(f"ICON A {cycle}: 16 x 3 h, {len(lat)} cells, {output.stat().st_size} bytes")
