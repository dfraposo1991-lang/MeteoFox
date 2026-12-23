"""Experimental V27. Same-cycle V26 and existing AUTO rain fields only."""
import json
from base64 import b64decode
from datetime import datetime, timedelta

import numpy as np

import avisos_recovery as recovery
from avisos_temperatura import land_grids
from convection26 import FILE, SHAPE, STEPS, STORM_MASK, X, Y, build


def cells(x, y):
    i = np.rint((x - X[0]) * 4).astype(int)
    j = np.rint((y - Y[0]) * 4).astype(int)
    if np.any((i < 0) | (i >= len(X)) | (j < 0) | (j >= len(Y))):
        raise ValueError("Outside V26")
    return j * len(X) + i


def hourly(root, cycle, area, model, resolution, name):
    """Peak actual 1h interval per V26 cell. No conversion of three-hour totals."""
    peaks = np.zeros((16, np.prod(SHAPE)))
    for h in range(6, 55):
        task = recovery.Task(cycle, model, resolution, h, name)
        x, y, z, _ = recovery.load_field(root, task, area)
        if h == 6:
            lon, lat, index = x, y, cells(x, y)
        else:
            if not np.array_equal(x, lon) or not np.array_equal(y, lat):
                raise ValueError("Changing grid")
            delta = z - previous
            if delta.min() < -0.11:
                raise ValueError("Hourly accumulation reset")
            np.maximum.at(peaks[(h-7)//3], index, delta)
        previous = z
    return peaks


def severity(pc, pt, one, three):
    # Model axis is IFS, GFS, ICON. A model counts once even if both windows hit.
    out = np.zeros_like(pt, dtype=int)
    for level, threshold in enumerate((45, 65, 85), 1):
        hits = (one >= (10, 20, 40)[level-1]) | (three >= (15, 30, 60)[level-1])
        support = hits.sum(axis=0) >= (2 if level == 3 else 1)
        if level == 1:
            support |= pt >= 65
        out[(pc >= threshold) & (pt >= threshold) & support] = level
    return out


def aggregate(levels, weights, district):
    result = np.zeros(len(levels), dtype=int)
    for level in (1, 2, 3):
        covered = (levels >= level) @ weights
        result[covered * (10 if district else 20) >= level * weights.sum()] = level
    return result.tolist()


def generate(root, pair):
    stamp = pair["run_utc"]
    cycle = datetime.fromisoformat(stamp)
    folder = root / "fields" / recovery.stamp(cycle)
    if [f["step"] for f in pair["frames"]] != list(STEPS) or pair["models"] != ["ifs","gfs","icon"]:
        raise ValueError("Incomplete V26")
    def scores(key):
        return np.stack([np.frombuffer(b64decode(f[key], validate=True), dtype="u1")
                         for f in pair["frames"]]).reshape(16, np.prod(SHAPE))
    pc, pt = scores("k_index"), scores("tcucb")
    cache = folder / "storm-rain.npz"
    if not cache.exists():
        # One-time upgrade for a pair produced before V27.
        rain = []
        if build(folder / "v26", rain) != pair:
            raise ValueError("V26 changed during migration")
        recovery.atomic_npz(cache, rain=np.asarray(rain))
    with np.load(cache, allow_pickle=False) as data:
        three = np.zeros((3, 16, np.prod(SHAPE)))
        three[:, :, STORM_MASK.ravel()] = data["rain"].transpose(1, 0, 2)
    grids, offset = land_grids()
    result = dict(version=27, run=stamp, regions={})
    for area, region in (("B","PT"), ("acores","Açores"), ("madeira","Madeira")):
        x, y, _, groups = grids[region]
        index = cells(x, y)
        if not STORM_MASK.ravel()[index].all():
            raise ValueError("Missing V26 land coverage")
        one = np.zeros_like(three)
        one[1] = hourly(root, cycle, area, "gfs", "0p25", "APCP")
        one[2] = hourly(root, cycle, area, "icon", "native", "TOT_PREC")
        levels = severity(pc, pt, one, three)
        view = dict(districtPolicy=21, runs=dict.fromkeys(("IFS","GFS","ICON"),stamp),
                    times=[(cycle+timedelta(hours=h-3)).isoformat() for h in STEPS],
                    values={}, score={}, mm1={}, mm3={})
        for key, positions in groups.items():
            cols, weights = np.unique(index[positions], return_counts=True)
            local = levels[:, cols]
            values = aggregate(local, weights, int(key) < offset)
            view["values"][key] = values
            if not any(values):
                continue
            active = (local >= np.array(values)[:, None]) & (np.array(values)[:, None] > 0)
            for name, signal in (("score",pt[:,cols]), ("mm1",one[:,:,cols].max(0)),
                                 ("mm3",three[:,:,cols].max(0))):
                view[name][key] = np.where(active, signal, 0).max(1).round(1).tolist()
        result["regions"][region] = {"combined":view}
    return result


def attach(root, published, output):
    old = json.loads(published.read_text())
    storm = old.get("thunder")
    try:
        pair = json.loads((root / FILE).read_text())
        if not storm or pair["run_utc"] > storm["run"]:
            storm = generate(root, pair)
            print("V27 ready", storm["run"])
    except Exception as exc:
        print("V27 pending", exc)
    if storm and (output.exists() or storm != old.get("thunder")):
        data = json.loads(output.read_text()) if output.exists() else old
        data["thunder"] = storm
        tmp = output.with_suffix(".v27.tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False))
        tmp.replace(output)
