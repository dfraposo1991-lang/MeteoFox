"""Experimental AUTO V25. Local IFS snowfall in mm water equivalent."""
from datetime import timedelta
import numpy as np
from avisos_geo import is_district
from avisos_rajadas import read, utc
from meteofox_domains import AREA_A, LEGACY_AREA_A, PREVIOUS_AREA_A, axes


def classify(windows, district):
    levels = np.zeros(len(windows[6]), dtype=int)
    for hours, limits in ((6, (2, 5, 10)), (24, (5, 10, 20))):
        for level, threshold in enumerate(limits, 1):
            coverage = (windows[hours] >= threshold).mean(axis=1)
            levels[coverage >= level * (10 if district else 5) / 100] = level
    return levels.tolist()


def windows(series):
    result = {}
    for hours in (6, 24):
        count = hours // 3
        sums = np.full_like(series, np.nan, dtype=float)
        for i in range(count - 1, len(series)):
            sums[i] = series[i-count+1:i+1].sum(axis=0).round(2)
        result[hours] = sums
    return result


def build_snow(folder, grids, offset):
    index = read(folder / "forecast_A_snow_index.json")
    run = utc(index["run_utc"])
    steps = range(9, 94, 3)
    valid = lambda h: run + timedelta(hours=h)
    listed = {item["step"]: item for item in index["frames"]}
    cells = {}
    for region, (x, y, _, _) in grids.items():
        ix = np.rint((x - AREA_A[0]) * 4).astype(int)
        iy = np.rint((y - AREA_A[2]) * 4).astype(int)
        cells[region] = np.unique(iy * len(axes()[0]) + ix, return_inverse=True)
    series = {r: np.full((len(steps), len(c[0])), np.nan) for r, c in cells.items()}
    for i, h in enumerate(steps):
        if h not in listed:
            continue
        try:
            item = listed[h]
            data = read(folder / f"forecast_A_snow_{h:03d}.json")
            frame = data["frame"]
            a = np.asarray(frame["snow"], float)
            if (utc(data["run_utc"]) != run or frame["step"] != h
                    or utc(item["valid_utc"]) != valid(h)
                    or utc(frame["valid_utc"]) != valid(h)
                    or frame["resolution"] != .25 or a.shape != (len(frame["y"]),len(frame["x"]))
                    or not any(np.array_equal(frame["x"],axes(b)[0]) and np.array_equal(frame["y"],axes(b)[1]) for b in (AREA_A,PREVIOUS_AREA_A,LEGACY_AREA_A))
                    or not np.isfinite(a).all() or a.min() < 0):
                raise ValueError("Invalid snowfall frame")
            for r, (ids, _) in cells.items():
                j,i2 = np.divmod(ids,len(axes()[0]))
                # Translate canonical geographic cells to the actual frame origin.
                j += round((AREA_A[2]-frame["y"][0])*4)
                i2 += round((AREA_A[0]-frame["x"][0])*4)
                if (j<0).any() or (j>=a.shape[0]).any() or (i2<0).any() or (i2>=a.shape[1]).any():
                    raise ValueError("Snow cells outside frame")
                series[r][i] = a[j,i2]
        except (OSError, KeyError, ValueError, TypeError, AttributeError) as exc:
            print("AUTO snow unavailable", h, exc)

    regions = {}
    for region, (_, _, _, groups) in grids.items():
        sums = windows(series[region])
        ok = np.isfinite(sums[6][:, 0])
        if not ok.any():
            continue
        # The final 3-hour interval carries the trailing 6h and 24h totals.
        view = dict(runs={"IFS": run.isoformat()}, districtPolicy=21,
                    times=[valid(h-3).isoformat() for h, good in zip(steps, ok) if good],
                    values={}, mm6={}, mm24={})
        for key, idx in groups.items():
            samples = cells[region][1][idx]
            local = {hours: a[ok][:, samples] for hours, a in sums.items()}
            view["values"][key] = classify(local, is_district(key, offset))
            for hours, a in local.items():
                view[f"mm{hours}"][key] = [
                    float(v) if np.isfinite(v) else None for v in a.max(axis=1)
                ]
        regions[region] = {"IFS": view}
    if regions:
        return dict(version=25, run=run.isoformat(), regions=regions)
