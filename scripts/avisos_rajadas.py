"""Experimental gust alerts from local chart inputs only."""

import base64
import json
import sys
import zlib
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path

import numpy as np
import shapely as sh
import avisos_distritos as district
from pyproj import Transformer
from shapely.geometry import shape

LEADS = range(9, 55, 3)
REGIONS = {"PT": 3763, "Madeira": 32628, "Açores": 32626}
STEP = timedelta(hours=3)


def read(path):
    return json.loads(path.read_text())


def utc(value):
    t = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if t.tzinfo is None:
        raise ValueError("UTC required")
    return t.astimezone(timezone.utc)


@lru_cache(maxsize=32)
def chart_file(path):
    return read(path)


def chart(run, region, source):
    prefix = f"forecast_{source}_gust"
    frames = []
    for h in LEADS:
        data = chart_file(Path(f"public/{prefix}_{h:03}.json"))
        f = data["frame"]
        if (
            utc(data["run_utc"]) != run
            or f["step"] != h
            or utc(f["valid_utc"]) != run + timedelta(hours=h)
        ):
            raise ValueError("Mixed IFS cycle")
        x, y = np.meshgrid(f["x"], f["y"])
        west, east, south, north = {
            "PT": (-10, -6, 36.9, 42.2),
            "Madeira": (-18, -15.75, 32, 33.75),
            "Açores": (-32, -24.25, 36.25, 40.25),
        }[region]
        keep = (x >= west) & (x <= east) & (y >= south) & (y <= north)
        frames.append(
            np.column_stack(
                (y[keep], x[keep], np.array(f["gust"], float)[keep] * 1.852)
            )
        )
    return frames


def native(run, region, entry, icon):
    frames = []
    for h in LEADS:
        stamp = (run + timedelta(hours=h)).strftime("%Y-%m-%dT%HZ")
        field = entry["steps"][stamp]["fields"]["wind_max10" if icon else "wind_gust"]
        meta = field["grib_metadata"]
        if (
            field["status"] != "success"
            or field["units"] != "m/s"
            or field["parameter"] != ("VMAX_10M" if icon else "GUST")
            or meta["stepType"] != ("max" if icon else "instant")
            or int(meta["startStep"]) != h - int(icon)
            or int(meta["endStep"]) != h
            or int(meta["dataDate"]) != int(run.strftime("%Y%m%d"))
            or int(meta["dataTime"]) != run.hour * 100
        ):
            raise ValueError("Incompatible gust metadata")
        path = field["file"]
        if region != "PT":
            if not icon:
                raise ValueError("GFS mainland only")
            path = path.replace("_area_b.csv", "_islands.csv")
        a = np.loadtxt(path, delimiter=",", skiprows=1)
        if region != "PT":
            a = a[(a[:, 1] < -20) == (region == "Açores")]
        elif len(a) != field["points"]:
            raise ValueError("Truncated grid")
        a[:, 2] *= 3.6
        frames.append(a)
    return frames


@lru_cache
def zones(region):
    from avisos_geo import features as geography_features
    features = geography_features()
    project = Transformer.from_crs(4326, REGIONS[region], always_xy=True).transform
    selected = {
        str(i): shape(f["geometry"])
        for i, f in enumerate(features)
        if (
            f["properties"]["district"]
            if f["properties"]["district"] in REGIONS
            else "PT"
        )
        == region
    }
    polygons = sh.make_valid(
        sh.transform(list(selected.values()), project, interleaved=False)
    )
    return list(selected), polygons, project


def highland(region, points):
    if region == "Açores":
        return np.zeros(len(points), bool)
    data = read(Path(__file__).with_name("gust_terrain.json"))[region]
    bits = np.unpackbits(
        np.frombuffer(zlib.decompress(base64.b64decode(data["bits"])), dtype=np.uint8)
    )
    rows, cols = data["shape"]
    x, y = Transformer.from_crs(REGIONS[region], 4326, always_xy=True).transform(
        sh.get_x(points), sh.get_y(points)
    )
    col = (65536 * (180 + x) / 360).astype(int) - data["x"]
    row = (32768 * (1 - np.arcsinh(np.tan(np.radians(y))) / np.pi)).astype(int) - data[
        "y"
    ]
    return bits[: rows * cols].reshape(rows, cols)[row, col].astype(bool)


def classify(region, frames, spacing, footprints=None):
    if len(frames) != 16 or any(
        not np.array_equal(a[:, :2], frames[0][:, :2]) for a in frames
    ):
        raise ValueError("Incomplete or changing grid")
    speed = np.stack([a[:, 2] for a in frames])
    if not np.all(np.isfinite(speed) & (speed >= 0) & (speed < 500)):
        raise ValueError("Invalid gusts")
    ids, polygons, project = zones(region)
    lat, lon = frames[0][:, :2].T
    centers = sh.points(*project(lon, lat))
    if spacing:
        d = spacing / 2
        cells = sh.transform(
            sh.box(lon - d, lat - d, lon + d, lat + d), project, interleaved=False
        )
    else:
        cells = sh.voronoi_polygons(sh.multipoints(centers), ordered=True).geoms
        cells = sh.intersection(list(cells), sh.buffer(centers, 10500))
    z, c = sh.STRtree(centers).query(
        polygons, predicate="dwithin", distance=15000 if region == "Açores" else 10000
    )
    # Include coarse grid cells that intersect land even with their centre outside the margin.
    pairs = np.unique(
        np.hstack(
            (
                np.stack((z, c)),
                sh.STRtree(cells).query(polygons, predicate="intersects"),
            )
        ),
        axis=1,
    )
    z, c = pairs
    overlap = sh.intersection(polygons[z], cells[c])
    fraction = sh.area(overlap) / sh.area(polygons[z])
    land = fraction > 0
    elevated = np.zeros(len(z), bool)
    elevated[land] = highland(region, sh.point_on_surface(overlap[land]))
    yellow, orange = (85, 101) if region == "Açores" else (70, 91)
    thresholds = np.stack(
        [
            np.where(elevated, 90, yellow),
            np.where(elevated, 111, orange),
            np.full(len(c), 130.0),
        ]
    )
    result = {}
    districts = district.districts(region)
    for i, key in enumerate(ids):
        mask = z == i
        indices = c[mask]
        if not len(indices) or fraction[mask].sum() < 0.45:
            raise ValueError(f"Insufficient coverage {region} {key}")
        values = speed[:, indices]
        ratios = values[None, :, :] / thresholds[:, None, mask]
        # Red is strictly above 130. Retain the exact boundary through serialization.
        ratios[2] = np.where(values <= 130, np.minimum(ratios[2], 0.9999), ratios[2])
        local = ratios * land[mask]
        if footprints is not None and key in districts:
            on_land = land[mask]
            footprints[key] = district.pack(
                cells[indices[on_land]], (local[:, :, on_land] >= 1).sum(axis=0)
            )
        near = sh.distance(centers[indices, None], centers[indices]) <= (
            spacing * 151000 if spacing else 18000
        )
        np.fill_diagonal(near, False)
        # Highest ratio supported by neighbours or at least 10% of land.
        a, b = np.nonzero(np.triu(near))
        paired = np.minimum(local[:, :, a], local[:, :, b]).max(axis=2, initial=0)
        order = np.argsort(-local, axis=2)
        covered = np.cumsum(fraction[mask][order], axis=2) >= 0.1
        supported = np.maximum(
            paired,
            np.where(covered, np.take_along_axis(local, order, axis=2), 0).max(axis=2),
        )
        peak = ratios.max(axis=2)
        level = np.where(
            supported[2] >= 1,
            3,
            np.where(
                (supported[1] >= 1) | (local[2].max(axis=1) >= 1), 2, peak[0] >= 1
            ),
        )
        result[key] = np.column_stack(
            (level, peak[0], supported[1], supported[2], peak[2])
        ).tolist()
    return result


def view(group, region=None):
    runs = {m: s["run"] for m, s in group.items()}
    start = max(map(utc, runs.values())) + 3 * STEP
    end = min(map(utc, runs.values())) + 18 * STEP
    times = [start + i * STEP for i in range((end - start) // STEP + 1)]
    values, divergence, kmh = {}, {}, {}
    for key in next(iter(group.values()))["data"]:
        rows = []
        for s in group.values():
            offset = (start - utc(s["run"])) // STEP - 3
            rows.append(s["data"][key][offset : offset + len(times)])
        a = np.array(rows)
        # Last cached ratio uses a fixed 130 km/h denominator for all cells.
        kmh[key] = (130 * a[:, :, 4].max(axis=0)).round(1).tolist()
        levels = a[:, :, 0].astype(int)
        if len(rows) == 1:
            values[key] = levels[0].tolist()
            continue
        out = (levels.max(axis=0) > 0).astype(int)
        for level in (1, 2, 3):
            r = a[:, :, level]
            sustained = r >= 0.9
            sustained &= np.pad(sustained[:, 1:], ((0, 0), (0, 1))) | np.pad(
                sustained[:, :-1], ((0, 0), (1, 0))
            )
            close = sustained.sum(axis=0) >= 2
            if level > 1:
                close &= ((r >= 1.1) & sustained).any(axis=0)
            hits = levels >= level
            adjacent = (
                hits
                | np.pad(hits[:, 1:], ((0, 0), (0, 1)))
                | np.pad(hits[:, :-1], ((0, 0), (1, 0)))
            )
            confirmed = hits.any(axis=0) & (adjacent.sum(axis=0) >= 2)
            out[confirmed | close] = level
        # Bridge only a single dip, and only with two near-threshold signals.
        for level in (1, 2, 3):
            bridge = (
                (out[:-2] >= level)
                & (out[2:] >= level)
                & ((a[:, 1:-1, level] >= 0.9).sum(axis=0) >= 2)
            )
            out[1:-1] = np.where(bridge, np.maximum(out[1:-1], level), out[1:-1])
        values[key] = out.tolist()
        lone = np.flatnonzero(((a[:, :, 4] >= 1).sum(axis=0) == 1) & (out < 3))
        if len(lone):
            divergence[key] = lone.tolist()
    result = dict(
        runs=runs,
        times=[t.isoformat() for t in times],
        values=values,
        divergence=divergence,
        kmh=kmh,
    )

    if region is not None:
        district.apply(
            result,
            region,
            [(s["land"], (start - utc(s["run"])) // STEP - 3) for s in group.values()],
        )
    return result


def update(cache, published, model, region, run, source, loader):
    state = cache.setdefault(region, {})
    old = state.get(model)
    if old:
        previous = utc(old["run"])
        upgrade = source == "B" and old["source"] != "B"
        downgrade = source != "B" and old["source"] == "B"
        # Recompute the same run once from local charts when migrating V18.
        current_layout = region == "PT" or set(old["data"]) == set(zones(region)[0])
        if run < previous or (
            run == previous and (downgrade or ("land" in old and not upgrade and current_layout))
        ):
            return
    land = {}
    data = classify(
        region, loader(), {"A": 0.25, "B": 0.1, "GFS": 0.25, "ICON": None}[source], land
    )
    item = dict(run=run.isoformat(), source=source, data=data, land=land)
    single = view({model: item}, region)
    views = published.setdefault(region, {})
    state[model] = item
    views[model] = single
    newest = max(utc(s["run"]) for s in state.values())
    group = {
        m: s for m, s in sorted(state.items()) if newest - utc(s["run"]) <= 2 * STEP
    }
    if len(group) >= 2 and all("land" in s and set(s["data"]) == set(data) for s in group.values()):
        views["combined"] = view(group, region)
    elif "combined" in views:
        views["combined"]["retained"] = True


def main(directory, mode):
    path = directory / "avisos_rajadas.json"
    state = directory / "signals.json"
    cache = read(state) if state.exists() else {}
    published = read(path)["regions"] if path.exists() else {}
    for region in REGIONS:
        for name, old in list(published.get(region, {}).items()):
            group = {m: s for m, s in cache.get(region, {}).items()
                     if s["run"] == old["runs"].get(m) and "land" in s}
            if ("kmh" not in old and group and group.keys() == old["runs"].keys()
                    and (region == "PT" or all(set(s["data"]) == set(zones(region)[0]) for s in group.values()))):
                enriched = view(group, region)
                if old["values"] == enriched["values"]:
                    old.update(kmh=enriched["kmh"], coverage=enriched["coverage"])
        for model in (
            ["IFS"]
            if mode == "ifs"
            else ["ICON", "GFS"] if region == "PT" else ["ICON"]
        ):
            if mode in ("icon_global", "gfs") and model != {"icon_global":"ICON","gfs":"GFS"}[mode]:
                continue
            try:
                if model == "IFS":
                    run = utc(
                        read(Path("public/forecast_A_gust_index.json"))["run_utc"]
                    )
                    b = Path("public/forecast_B_gust_index.json")
                    source = (
                        "B"
                        if region == "PT"
                        and b.exists()
                        and utc(read(b)["run_utc"]) == run
                        else "A"
                    )
                    update(
                        cache,
                        published,
                        model,
                        region,
                        run,
                        source,
                        lambda: chart(run, region, source),
                    )
                else:
                    icon = model == "ICON"
                    if mode in ("icon_global", "gfs"):
                        entry = read(Path("model_probe/recovery") / mode / "current/entry.json")
                    else:
                        entry = read(Path("model_probe/series/manifest.json"))["models"][
                            "icon_global" if icon else "gfs"
                        ]
                    run = utc(entry["cycle"])
                    update(
                        cache,
                        published,
                        model,
                        region,
                        run,
                        model,
                        lambda: native(run, region, entry, icon),
                    )
                print(region, model, run)
            except Exception as exc:
                print(f"::warning::{region} {model} — {exc}")
    newest = max(s["run"] for group in cache.values() for s in group.values())
    for target, data in [
        (state, cache),
        (path, dict(version=18, run=newest, regions=published)),
    ]:
        target.write_text(
            json.dumps(data, separators=(",", ":"), allow_nan=False, sort_keys=True)
        )


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2])
