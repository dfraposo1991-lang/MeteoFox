"""GFS Area A hourly precipitation primitives; no publication side effects."""
from pathlib import Path
import numpy as np
import eccodes as ec

AREA = (-49, 19, 22.5, 50.5)
POINTS = 30849


def capture(path, cache, cycle, lead):
    """Extract original accumulation windows before the shared GRIB is deleted."""
    cache = Path(cache) / cycle.strftime("%Y%m%d%H")
    cache.mkdir(parents=True, exist_ok=True)
    windows = {}
    with Path(path).open("rb") as stream:
        while (gid := ec.codes_grib_new_from_file(stream)) is not None:
            try:
                get = lambda key: ec.codes_get(gid, key)
                if (get("stepType") != "accum" or get("endStep") != lead
                        or get("dataDate") != int(cycle.strftime("%Y%m%d"))
                        or get("dataTime") != cycle.hour * 100
                        or get("units") not in ("kg m**-2", "mm")):
                    raise ValueError("Unexpected GFS accumulation metadata")
                x = (ec.codes_get_array(gid, "longitudes") + 180) % 360 - 180
                y = ec.codes_get_array(gid, "latitudes")
                w, e, s, n = AREA
                mask = (x >= w) & (x <= e) & (y >= s) & (y <= n)
                x, y = x[mask], y[mask]
                v = ec.codes_get_values(gid)[mask]
                order = np.lexsort((x, y))
                x, y, v = x[order], y[order], v[order]
                if len(v) != POINTS or not np.isfinite(v).all():
                    raise ValueError("Incomplete Area A grid")
                if not np.array_equal(x, np.tile(np.arange(w, e + .25, .25), 113)) or not np.array_equal(y, np.repeat(np.arange(s, n + .25, .25), 273)):
                    raise ValueError("Unexpected Area A coordinates")
                start = int(get("startStep"))
                quantum = 2.0 ** int(get("binaryScaleFactor")) * 10.0 ** (-int(get("decimalScaleFactor")))
                windows[f"v{start}"] = v
                windows[f"q{start}"] = quantum
            finally:
                ec.codes_release(gid)
    if not windows:
        raise ValueError("No accumulation windows")
    target = cache / f"f{lead:03d}.npz"
    temporary = target.with_suffix(".tmp")
    with temporary.open("wb") as stream:
        np.savez_compressed(stream, **windows)
    temporary.replace(target)
    return target


def hourly(cache, cycle, lead):
    """Return a true one-hour accumulation, using the shortest common window."""
    if not 9 <= lead <= 120:
        raise ValueError("Lead outside publication horizon")
    root = Path(cache) / cycle.strftime("%Y%m%d%H")
    with np.load(root / f"f{lead:03d}.npz", allow_pickle=False) as end:
        direct = f"v{lead-1}"
        if direct in end:
            values = end[direct].copy()
            bound = float(end[f"q{lead-1}"])
        else:
            with np.load(root / f"f{lead-1:03d}.npz", allow_pickle=False) as prev:
                starts = [int(k[1:]) for k in end.files if k.startswith("v") and k in prev]
                if not starts:
                    raise ValueError(f"No common accumulation window for +{lead}")
                start = max(starts)
                values = end[f"v{start}"] - prev[f"v{start}"]
                bound = float(end[f"q{start}"]) + float(prev[f"q{start}"])
    if values.shape != (POINTS,) or not np.isfinite(values).all() or values.min() < -bound - 1e-8:
        raise ValueError(f"Invalid hourly accumulation +{lead}")
    return np.maximum(values, 0), {"negative_points": int(np.count_nonzero(values < 0)), "quantization_bound": bound, "minimum_raw": float(values.min())}


def recover_hourly(cache, output, cycle):
    """Resume one cycle, fetching only missing original accumulation windows."""
    import csv
    import json
    import tempfile
    from avisos_campos import gfs_precipitation_messages

    cache = Path(cache)
    root = cache / cycle.strftime("%Y%m%d%H")
    output = Path(output) / cycle.strftime("%Y%m%d%H")
    output.mkdir(parents=True, exist_ok=True)
    steps = {}
    missing = {}
    downloaded = []
    w, e, s, n = AREA
    x = np.tile(np.arange(w, e + .25, .25), 113)
    y = np.repeat(np.arange(s, n + .25, .25), 273)

    def ensure(lead):
        target = root / f"f{lead:03d}.npz"
        if target.is_file():
            with np.load(target, allow_pickle=False) as data:
                if any(k.startswith("v") for k in data.files):
                    return
            raise ValueError(f"Invalid cached lead {lead}")
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp) / "apcp.grib2"
            with raw.open("wb") as stream:
                for message in gfs_precipitation_messages(cycle, lead):
                    stream.write(message)
            capture(raw, cache, cycle, lead)
        downloaded.append(lead)

    for lead in range(9, 121):
        target = output / f"f{lead:03d}.csv"
        try:
            ensure(lead)
            with np.load(root / f"f{lead:03d}.npz", allow_pickle=False) as data:
                direct = f"v{lead-1}" in data
            if not direct:
                ensure(lead - 1)
            values, audit = hourly(cache, cycle, lead)
            if not target.is_file():
                temporary = target.with_suffix(".tmp")
                with temporary.open("w", newline="", encoding="utf-8") as stream:
                    writer = csv.writer(stream)
                    writer.writerow(["latitude", "longitude", "value"])
                    writer.writerows(zip(y, x, values))
                temporary.replace(target)
            steps[str(lead)] = {"file": str(target), "points": POINTS,
                                "units": "mm", "start_step": lead-1,
                                "end_step": lead, **audit}
        except Exception as exc:
            missing[str(lead)] = str(exc)
    report = {"cycle": cycle.isoformat(), "area": "A", "steps": steps,
              "missing": missing, "downloaded_leads": downloaded,
              "complete": len(steps) == 112}
    temporary = output / "report.tmp"
    temporary.write_text(json.dumps(report, indent=2), encoding="utf-8")
    temporary.replace(output / "report.json")
    return report
