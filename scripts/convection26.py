"""Experimental Area A indices. All inputs are local producer handoffs."""

from base64 import b64encode, b64decode
from datetime import datetime, timezone, timedelta
from pathlib import Path
from itertools import product
import json
from hashlib import sha256
import tempfile

import numpy as np
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from meteofox_domains import AREA_A, AREA_A_REVISION, axes

STEPS = range(9, 55, 3)
X,Y = axes()
FIELD_DIR = "v26-" + AREA_A_REVISION
SHAPE = len(Y), len(X)
FILE = "convection-v26.json"
C8_FILE = "convection-c8.json"
THUNDER_FILE = "thunder-selective-eu.json"
COMBINED_FILE = "convection-thunder-v30.json"
# Retain only the cells near AUTO territories for late hourly handoffs.
STORM_MASK = (((X >= -11) & (X <= -5) & (Y[:, None] >= 36) & (Y[:, None] <= 43))
              | ((X >= -33) & (X <= -23) & (Y[:, None] >= 36) & (Y[:, None] <= 41))
              | ((X >= -19) & (X <= -15) & (Y[:, None] >= 29) & (Y[:, None] <= 34)))
FIELDS = {
    "ifs": ("tp", "mucape", "profile"),
    "icon": ("TOT_PREC", "RAIN_CON"),
    "gfs": ("APCP", "ACPCP"),
}


def clip(x):
    return np.clip(x, 0, 1)


def evidence(total, conv):
    fraction = np.divide(
        conv, total, out=np.zeros_like(total, dtype=float), where=total >= 0.2
    )
    return -np.expm1(-conv * np.sqrt(clip(fraction)) / 2)


def indices(cape, humidity, mixed, rain, gfs, icon):
    base = 100 * -np.expm1(-cape / 400) * clip((humidity - 35) / 40)
    c = np.sqrt((1 + evidence(*gfs)) * (1 + evidence(*icon))) - 1
    development = 0.2 + 0.8 * np.sqrt(-np.expm1(-rain / 3) * c)
    return base * (0.85 + 0.15 * c), base * development * (
        0.6 + 0.4 * clip((mixed - 50) / 40)
    )


def cloud_profile_mask(cape, gfs, icon):
    """V2c direct evidence only. A set bit is NOT a cloud or thunderstorm diagnosis."""
    def convective(total, conv):
        ratio = np.divide(conv, total, out=np.zeros_like(total, dtype=float), where=total > 0)
        return (np.isfinite(total) & np.isfinite(conv) & (total >= 1) &
                (conv >= 1) & (conv <= total + 0.11001) & (ratio >= 0.30))
    eligible = np.isfinite(cape) & (cape >= 500) & convective(*gfs) & convective(*icon)
    return b64encode(np.packbits(eligible.ravel(), bitorder="little").tobytes()).decode("ascii")


# V1 Síntese: exactly the level-one local AUTO gate before territorial aggregation.
# Only the already computed 3-hour rain of IFS/GFS/ICON is used here.
def thunder_gate(pc, pt, one_support, three_support):
    return (pc >= 45) & (pt >= 45) & ((pt >= 65) | one_support | three_support)


def pack_point_thunder(bits):
    return b64encode(np.packbits(np.asarray(bits, dtype=bool).ravel(), bitorder="little").tobytes()).decode("ascii")


def has_point_thunder3h(pair):
    return (pair.get("point_thunder3h_version") == 1 and bool(pair.get("frames")) and
            all(isinstance(f.get("point_thunder3h"), str) for f in pair["frames"]))


def without_point_thunder3h(pair):
    return {**{k: v for k, v in pair.items() if k != "point_thunder3h_version"},
            "frames": [{k: v for k, v in f.items() if k != "point_thunder3h"} for f in pair.get("frames", [])]}


def has_cloud_profile_mask(pair):
    frames = pair.get("frames", [])
    return (pair.get("cloud_profile_mask_version") == 1 and bool(frames) and
            all(isinstance(f.get("cloud_profile_mask"), str) for f in frames))


def without_cloud_profile_mask(pair):
    return {**{k: v for k, v in pair.items() if k != "cloud_profile_mask_version"},
            "frames": [{k: v for k, v in f.items() if k != "cloud_profile_mask"} for f in pair.get("frames", [])]}


def humidity_layers(sp, levels, thermo):
    """Pressure-weighted means. Integrate linear segments clipped to each layer.
    thermo contains surface then pressure samples from the existing meteogram.
    """
    t, rh = thermo
    p0, t0, r0 = sp, t[0], rh[0]
    h = np.zeros_like(sp, float)
    m = h.copy()
    thickness = h.copy()
    for j, p in enumerate(levels, 1):
        above = p < p0
        dp = np.where(above, p0 - p, 0.0)
        den = np.where(above, dp, 1.0)
        dr = rh[j] - r0
        if p >= 500:
            start = clip((p0 - 850) / den)
            h += dp * (1 - start) * (r0 + dr * (1 + start) / 2)
        # Intersections with -20 and -10 C, including inversions/isothermal layers.
        dt = t[j] - t0
        slope = np.where(dt == 0, 1.0, dt)
        a, b = clip((-20 - t0) / slope), clip((-10 - t0) / slope)
        part = np.where(dt == 0, ((t0 >= -20) & (t0 <= -10)).astype(float), abs(b - a))
        weight = dp * part
        m += weight * (r0 + dr * (a + b) / 2)
        thickness += weight
        p0, t0, r0 = (
            np.where(above, p, p0),
            np.where(above, t[j], t0),
            np.where(above, rh[j], r0),
        )
    if np.any(sp <= 500):
        raise ValueError("Insufficient profile depth")
    return h / (np.minimum(850, sp) - 500), np.divide(
        m, thickness, out=np.zeros_like(m), where=thickness > 0
    )


def save(root, cycle, name, lead, values, grid="", error=0.0):
    stamp = cycle.strftime("%Y%m%d%H")
    folder = Path(root) / "fields" / stamp / FIELD_DIR
    folder.mkdir(parents=True, exist_ok=True)
    a = np.asarray(values, dtype="f4")
    if not np.isfinite(a).all() or a.min() < -0.001:
        raise ValueError(f"Invalid {name} +{lead}")
    with tempfile.NamedTemporaryFile(dir=folder, delete=False) as f:
        np.savez_compressed(
            f,
            value=a.clip(0),
            cycle=stamp,
            lead=lead,
            name=name,
            grid=grid,
            error=error,
        )
    Path(f.name).replace(folder / f"{name}-{lead:03}.npz")


def profile(root, run, step, sp, levels, packed, thermo):
    if step not in STEPS:
        return
    required = np.stack([np.ones_like(sp, bool)] + [sp >= p * 100 for p in levels])
    if not np.all((packed[required] & 2047) > 0):
        raise ValueError("Missing IFS profile samples")
    t = (thermo[..., 0].astype("u2") + 256 * thermo[..., 1].astype("u2")).view(
        "i2"
    ) / 10.0
    save(
        root,
        run,
        "profile",
        step,
        humidity_layers(sp / 100, levels, (t, thermo[..., 2].astype(float))),
    )


def regular(x, y, z):
    keep = (x >= X[0]) & (x <= X[-1]) & (y >= Y[0]) & (y <= Y[-1])
    i, j = np.rint((x[keep] - X[0]) * 4).astype(int), np.rint(
        (y[keep] - Y[0]) * 4
    ).astype(int)
    a = np.full(SHAPE, np.nan)
    a[j, i] = z[keep]
    if not (
        np.allclose(X[i], x[keep])
        and np.allclose(Y[j], y[keep])
        and np.isfinite(a).all()
    ):
        raise ValueError("Incomplete Area A")
    return a


def capture(root, task, x, y, z, packing_error=0.0):
    if (
        task.lead not in range(6, 55, 3)
        or task.name not in FIELDS.get(task.model, ())
        or (task.model == "ifs" and task.res != "0p25")
    ):
        return
    if task.model == "icon":
        # Native points plus a margin for the boundary cells.
        mask = (x >= X[0]-.5) & (x <= X[-1]+.5) & (y >= Y[0]-.5) & (y <= Y[-1]+.5)
        mesh = np.stack((x[mask], y[mask])).astype("<f4")
        if mesh.shape[1] < 50000 or np.histogram2d(mesh[1],mesh[0],bins=(round(Y[-1]-Y[0]),round(X[-1]-X[0])),range=((Y[0],Y[-1]),(X[0],X[-1])))[0].min()<10:
            raise ValueError("Waiting for full ICON coordinates")
        # Only the mesh digest travels with each field. Coordinates are already
        # shared by the ICON producer and checked against the native GRIB UUID.
        save(root, task.cycle, task.name, task.lead, z[mask], sha256(mesh).hexdigest())
        return
    else:
        a = regular(x, y, z)
        if task.name == "tp":
            a *= 1000
    save(root, task.cycle, task.name, task.lead, a, error=1000 * packing_error)


def remap(lon, lat):
    """Conservative overlap of native Voronoi polygons and IFS pixel boxes.
    Build polygons in a local metric projection and measure in equal area.
    """
    import shapely as sh
    from pyproj import Transformer

    x, y = np.meshgrid(X, Y)
    if (
        np.histogram2d(lat, lon, bins=(round(Y[-1]-Y[0]),round(X[-1]-X[0])), range=((Y[0],Y[-1]),(X[0],X[-1])))[
            0
        ].min()
        < 10
    ):
        raise ValueError("Incomplete ICON mesh")
    # Mercator is locally conformal. Use cylindrical equal area for weights.
    project = Transformer.from_crs(4326, 3857, always_xy=True).transform
    equal = Transformer.from_crs(3857, 6933, always_xy=True).transform
    points = sh.points(*project(lon, lat))
    cells = sh.get_parts(sh.voronoi_polygons(sh.multipoints(points), ordered=True))
    boxes = sh.box(
        *project(x.ravel() - 0.125, y.ravel() - 0.125),
        *project(x.ravel() + 0.125, y.ravel() + 0.125),
    )
    dst, src = sh.STRtree(cells).query(boxes, predicate="intersects")
    intersections = sh.intersection(boxes[dst], cells[src])
    areas = sh.area(sh.transform(intersections, equal, interleaved=False))
    expected = sh.area(sh.transform(boxes, equal, interleaved=False))
    if not np.allclose(np.bincount(dst, areas), expected, rtol=1e-5):
        raise ValueError("Incomplete remapping")
    weights = areas / expected[dst]
    return lambda v: np.bincount(dst, v[src] * weights).reshape(SHAPE)


def alignment(runs):
    if set(runs) != set(FIELDS):
        raise ValueError("IFS, GFS and ICON required")
    latest = max(runs.values())
    if any(t.utcoffset() != timedelta(0) or t.hour % 6 or t.minute or t.second or t.microsecond
           for t in runs.values()) or latest - min(runs.values()) > timedelta(hours=6):
        raise ValueError("Incompatible V29 cycles")
    offsets = {m: (latest-t)//timedelta(hours=1) for m,t in runs.items()}
    return latest, offsets, range(9, 55-max(offsets.values()), 3)


def cycles(pair):
    return {m: datetime.fromisoformat(t) for m,t in
            pair.get("runs", dict.fromkeys(FIELDS, pair["run_utc"])).items()}


def pack_gfs_profile_bounds(geometry, cscore, ifs_rain):
    """Sparse optional display-only pressure geometry; reuse existing C8 inputs."""
    if geometry is None:
        return ""
    base, top, cold, topT, depth = (np.asarray(x).ravel() for x in geometry[:5])
    pc, rain = np.asarray(cscore).ravel(), np.asarray(ifs_rain).ravel()
    n = int(np.prod(SHAPE))
    if n > 65535 or any(len(x) != n for x in (base, top, cold, topT, depth, pc, rain)):
        raise ValueError("Invalid GFS profile geometry")
    valid = (np.isfinite(base) & np.isfinite(top) & (top > 0) & (top < base) &
             (base <= 110000) & (topT <= 253.15) & (cold >= 2000) & (depth >= 3000) &
             (pc >= 20) & (rain >= 1))
    idx = np.flatnonzero(valid)
    b, t = np.rint(base[idx]/10), np.rint(top[idx]/10)
    safe = (t > 0) & (t < b)
    rows = np.column_stack((idx[safe], b[safe], t[safe])).astype("<u2")
    return b64encode(rows.tobytes()).decode("ascii")


def validate_gfs_profile_bounds(value, n):
    raw = b64decode(value, validate=True)
    if len(raw) % 6:
        raise ValueError("Incomplete GFS profile bounds")
    triplets = np.frombuffer(raw, "<u2").reshape(-1,3)
    idx, base, top = triplets.T.astype(int)
    if np.any(np.diff(idx) <= 0) or np.any(idx >= n) or np.any(base > 11000) or np.any(top <= 0) or np.any(top >= base):
        raise ValueError("Invalid GFS profile bounds")
    return triplets


def pack_profile_thunder65_exclusions(legacy_pt, new_pt):
    """Only crossings of the pre-existing V2b/V2c scientific PT >=65 gate.
    Keeps cloud/icing physics unchanged without publishing old score grids.
    """
    old = np.asarray(legacy_pt, dtype="u1").ravel()
    new = np.asarray(new_pt, dtype="u1").ravel()
    if old.shape != new.shape or len(old) != int(np.prod(SHAPE)) or len(old) > 65535:
        raise ValueError("Invalid cloud-profile compatibility indices")
    if np.any(new < old):
        raise ValueError("Selective thunder decreased")
    return b64encode(np.flatnonzero((old < 65) & (new >= 65)).astype("<u2").tobytes()).decode("ascii")


def validate_profile_thunder65_exclusions(value, n):
    raw = b64decode(value, validate=True)
    if len(raw) % 2:
        raise ValueError("Incomplete cloud-profile compatibility indices")
    idx = np.frombuffer(raw, "<u2").astype(int)
    if np.any(np.diff(idx) <= 0) or np.any(idx >= n):
        raise ValueError("Invalid cloud-profile compatibility indices")
    return idx


def rain_digest(rain):
    a = np.asarray(rain, dtype="<f8", order="C")
    if a.ndim != 3 or a.shape[1:] != (3, int(STORM_MASK.sum())) or not np.isfinite(a).all() or a.min() < 0:
        raise ValueError("Invalid aligned storm rain")
    return sha256(a.tobytes()).hexdigest()


def validate_combined(pair):
    """Reject partial, mismatched or corrupt cohorts before any consumer uses them."""
    if (pair.get("version") != 30 or pair.get("bounds") != list(AREA_A) or
        pair.get("models") != ["ifs", "gfs", "icon"] or not has_cloud_profile_mask(pair) or
        not has_point_thunder3h(pair) or pair.get("conv_version") != "C8" or
        pair.get("thunder_version") != "A+B selective + ICON-EU"):
        raise ValueError("Invalid combined product contract")
    runs = cycles(pair)
    latest, _, steps = alignment(runs)
    if pair.get("run_utc") != latest.isoformat() or pair.get("icon_eu_run") != pair["runs"]["icon"]:
        raise ValueError("Invalid combined RUN")
    if [f["step"] for f in pair["frames"]] != list(steps):
        raise ValueError("Incomplete combined product")
    for key in ("rain_digest", "source_signature"):
        if not isinstance(pair.get(key), str) or len(pair[key]) != 64 or any(c not in "0123456789abcdef" for c in pair[key]):
            raise ValueError(f"Invalid {key}")
    # Optional display-only GFS bounds cannot invalidate core warning scores.
    n = int(np.prod(SHAPE))
    for f in pair["frames"]:
        if f.get("source") not in ("A+B selective", "A+B selective + ICON-EU", "V26:missing_previous"):
            raise ValueError("Unvalidated combined thunder source")
        for key in ("k_index", "tcucb"):
            a = np.frombuffer(b64decode(f[key], validate=True), dtype="u1")
            if len(a) != n or a.max() > 100:
                raise ValueError("Invalid combined grid")
        for key in ("cloud_profile_mask", "point_thunder3h"):
            a = np.frombuffer(b64decode(f[key], validate=True), dtype="u1")
            if len(a) != (n+7)//8 or np.unpackbits(a[-1:], bitorder="little")[n%8 or 8:].any():
                raise ValueError("Invalid combined mask")
    return pair


def combined_package(pair, combined_frames, rain, signature):
    # Validate that consolidation cannot silently change the established algorithms.
    if len(combined_frames) != len(pair["frames"]):
        raise ValueError("Incomplete canonical handoff")
    for legacy, new in zip(pair["frames"], combined_frames):
        if new["step"] != legacy["step"] or new["cloud_profile_mask"] != legacy["cloud_profile_mask"]:
            raise ValueError("Canonical step or scientific mask changed")
        pc, p0, pt, t0 = [np.frombuffer(b64decode(value, validate=True), dtype="u1") for value in
                          (new["k_index"], legacy["k_index"], new["tcucb"], legacy["tcucb"])]
        if (pc < p0).any() or (((pc >= 45) | (p0 >= 45)) & (pc != p0)).any() or (pt < t0).any():
            raise ValueError("Canonical score violates C8 or selective invariants")
        if new["source"].startswith("V26:") and not np.array_equal(pt,t0):
            raise ValueError("Invalid explicit thunder fallback")
    candidate = {k: v for k,v in pair.items() if k != "frames"}
    candidate.update(version=30, conv_version="C8", thunder_version="A+B selective + ICON-EU",
                     icon_eu_run=pair["runs"]["icon"], source_signature=signature,
                     rain_digest=rain_digest(rain), frames=combined_frames)
    try:
        for f in combined_frames:
            validate_gfs_profile_bounds(f["gfs_convective_bounds"], int(np.prod(SHAPE)))
        candidate["gfs_convective_bounds_version"] = 1
    except (ValueError, KeyError, TypeError) as exc:
        # Never compromise the required package because of optional display geometry.
        print("GFS profile geometry pending", exc)
        candidate["frames"] = [{k:v for k,v in f.items() if k != "gfs_convective_bounds"} for f in combined_frames]
    for old,new in zip(pair["frames"],candidate["frames"]):
        expected = pack_profile_thunder65_exclusions(
            np.frombuffer(b64decode(old["tcucb"],validate=True),"u1"),
            np.frombuffer(b64decode(new["tcucb"],validate=True),"u1"))
        if new["profile_thunder65_exclusions"] != expected:
            raise ValueError("Cloud-profile compatibility gate changed")
    candidate["profile_thunder65_exclusions_version"] = 1
    return validate_combined(candidate)


def build(folder, storm_rain=None, runs=None, include_cloud_mask=False, include_point_thunder=False, c8_frames=None, thunder_frames=None, combined_frames=None):
    if runs is None:
        runs = dict.fromkeys(FIELDS, datetime.strptime(folder.parent.name, "%Y%m%d%H").replace(tzinfo=timezone.utc))
    cycle, offsets, steps = alignment(runs)
    folders = {m: folder.parents[1] / t.strftime("%Y%m%d%H") / FIELD_DIR for m,t in runs.items()}
    owners = {name:m for m,names in FIELDS.items() for name in names}
    with np.load(folders["icon"] / f"TOT_PREC-{6+offsets['icon']:03}.npz", allow_pickle=False) as baseline:
        digest = baseline["grid"].item()
    for path in (folder.parents[2] / "coordinates").glob("*.npz"):
        with np.load(path, allow_pickle=False) as data:
            x, y = data["x"], data["y"]
            mask = (x >= X[0]-.5) & (x <= X[-1]+.5) & (y >= Y[0]-.5) & (y <= Y[-1]+.5)
            mesh = np.stack((x[mask], y[mask])).astype("<f4")
            if sha256(mesh).hexdigest() == digest:
                break
    else:
        raise ValueError("No matching ICON coordinates")

    errors = {}

    def read(name, h):
        model = owners[name]
        lead = h + offsets[model]
        stamp = folders[model].parent.name
        with np.load(folders[model] / f"{name}-{lead:03}.npz", allow_pickle=False) as f:
            a = f["value"].astype(float)
            if (
                f["cycle"].item() != stamp
                or f["name"].item() != name
                or f["lead"].item() != lead
                or not np.isfinite(a).all()
                or a.min() < 0
            ):
                raise ValueError("Field mismatch")
            if name in FIELDS["icon"]:
                if a.shape != mesh[0].shape or f["grid"].item() != digest:
                    raise ValueError("ICON grid")
            elif a.shape != ((2, *SHAPE) if name == "profile" else SHAPE):
                raise ValueError("IFS/GFS grid")
            if name == "tp":
                errors[h] = float(f["error"])
                if not 0 <= errors[h] <= 0.5:
                    raise ValueError("Invalid IFS packing")
            return a

    interpolate = remap(*mesh)
    names = ("tp", "APCP", "ACPCP", "TOT_PREC", "RAIN_CON")
    prior = {n: read(n, 6) for n in names}
    frames = []
    for h in steps:
        rain = {}
        for n in names:
            current = read(n, h)
            delta = current - prior[n]
            tolerance = (
                min(0.5, max(0.1, errors[h] + errors[h - 3])) if n == "tp" else 0.11
            )
            if delta.min() < -tolerance - 1e-5:
                raise ValueError(f"Reset {n} +{h} {delta.min()}")
            rain[n] = (
                interpolate(delta.clip(0)) if n in FIELDS["icon"] else delta.clip(0)
            )
            prior[n] = current
        if storm_rain is not None:
            storm_rain.append(np.stack([rain[n][STORM_MASK] for n in ("tp", "APCP", "TOT_PREC")]))
        cape = read("mucape", h)
        pc, pt = indices(
            cape,
            *read("profile", h),
            rain["tp"],
            (rain["APCP"], rain["ACPCP"]),
            (rain["TOT_PREC"], rain["RAIN_CON"]),
        )

        def pack(a):
            if not np.isfinite(a).all() or a.min() < 0 or a.max() > 100.001:
                raise ValueError("Invalid score")
            return b64encode(a.astype("u1").tobytes()).decode("ascii")

        frame = dict(step=h, k_index=pack(pc), tcucb=pack(pt))
        # Optional separate display product, using the exact same aligned GFS
        # geometry and 3-hour rain. Never affect V26, its masks or AUTO gates.
        candidate_geometry = None
        if c8_frames is not None:
            try:
                from gfs_c8 import load as load_geometry
                from convection_c8 import enhance
                geometry = load_geometry(folders["gfs"] / f"c8-{h+offsets['gfs']:03}.npz",
                                         runs["gfs"], h+offsets["gfs"])
                c8 = enhance(pc.astype("u1"), *geometry, rain["ACPCP"], rain["RAIN_CON"], rain["tp"])
                c8_frames.append(dict(step=h, k_index=pack(c8)))
                candidate_geometry = (*geometry, c8)
            except Exception as exc:
                print(f"C8 +{h} pending: {exc}")
                c8_frames.clear()
                c8_frames = None
        if thunder_frames is not None:
            # Display-only candidate: no effect on the V26 pair or local warning masks.
            try:
                from thunder_candidate import score
                previous = None
                try:
                    previous = (read("mucape", h-3), *read("profile", h-3))
                except (OSError,ValueError,KeyError):
                    pass
                if candidate_geometry is None:
                    try:
                        from gfs_c8 import load as load_geometry
                        from convection_c8 import enhance
                        geometry = load_geometry(folders["gfs"] / f"c8-{h+offsets['gfs']:03}.npz",
                                                 runs["gfs"], h+offsets["gfs"])
                        c8_value = enhance(pc.astype("u1"), *geometry, rain["ACPCP"], rain["RAIN_CON"], rain["tp"])
                        candidate_geometry = (*geometry,c8_value)
                    except (OSError,ValueError,KeyError):
                        pass
                eu = None
                try:
                    from icon_eu_lpi import load as load_lpi
                    eu = load_lpi(folders["icon"] / f"icon-eu-lpi-{h+offsets['icon']:03}.npz",
                                  runs["icon"], h+offsets["icon"])
                except (OSError,ValueError,KeyError):
                    pass
                value, source = score(pt, cape, *read("profile", h), rain["tp"], rain["APCP"], rain["ACPCP"],
                                      rain["TOT_PREC"], rain["RAIN_CON"], previous, candidate_geometry, eu)
                thunder_frames.append(dict(step=h,tcucb=pack(value),source=source))
            except Exception as exc:
                print(f"Selective thunder +{h} fallback: {exc}")
                thunder_frames.append(dict(step=h,tcucb=frame["tcucb"],source="V26:error"))
        if include_cloud_mask:
            frame["cloud_profile_mask"] = cloud_profile_mask(cape, (rain["APCP"], rain["ACPCP"]),
                                                                    (rain["TOT_PREC"], rain["RAIN_CON"]))
        if include_point_thunder:
            # V27 consumes uint8 scores, not the pre-quantization floats.
            three_support = np.maximum.reduce([rain[n] for n in ("tp", "APCP", "TOT_PREC")]) >= 15
            signal = thunder_gate(pc.astype("u1"), pt.astype("u1"), False, three_support)
            frame["point_thunder3h"] = pack_point_thunder(signal)
        if combined_frames is not None:
            # One calculation per validity: canonical outputs reuse the C8 and thunder scores.
            # Existing scientific profile mask remains independent. Recompute the local
            # three-hour warning gate from the new scores before territorial aggregation.
            if (c8_frames is None or thunder_frames is None or not include_cloud_mask or
                not include_point_thunder or len(c8_frames) != len(frames)+1 or
                len(thunder_frames) != len(frames)+1):
                combined_frames.clear()
                combined_frames = None
            else:
                conv = c8_frames[-1]
                thunder = thunder_frames[-1]
                cscore = np.frombuffer(b64decode(conv["k_index"]), dtype="u1").reshape(SHAPE)
                tscore = np.frombuffer(b64decode(thunder["tcucb"]), dtype="u1").reshape(SHAPE)
                signal = thunder_gate(cscore, tscore, False, three_support)
                try:
                    bounds = pack_gfs_profile_bounds(candidate_geometry, cscore, rain["tp"])
                except (ValueError, TypeError) as exc:
                    print(f"GFS profile +{h} pending: {exc}")
                    bounds = None
                combined_frames.append(dict(step=h, k_index=conv["k_index"], tcucb=thunder["tcucb"],
                    source=thunder["source"], cloud_profile_mask=frame["cloud_profile_mask"],
                    point_thunder3h=pack_point_thunder(signal),
                    gfs_convective_bounds=bounds,
                    profile_thunder65_exclusions=pack_profile_thunder65_exclusions(pt.astype("u1"), tscore)))
        frames.append(frame)
    pair = dict(
        version=26,
        bounds=list(AREA_A),
        run_utc=cycle.isoformat(),
        runs={m:t.isoformat() for m,t in runs.items()},
        models=["ifs", "gfs", "icon"],
        frames=frames,
    )
    if include_cloud_mask:
        pair["cloud_profile_mask_version"] = 1
    if include_point_thunder:
        pair["point_thunder3h_version"] = 1
    return pair


def thunder_signature(folders, runs, offsets, steps):
    """Fingerprint optional exact handoffs. Late additions rebuild the display only."""
    hsh=sha256(b"thunder-selective-eu-v1")
    for h in steps:
        paths=[
            folders[runs["ifs"]] / f"mucape-{h+offsets['ifs']-3:03}.npz",
            folders[runs["ifs"]] / f"profile-{h+offsets['ifs']-3:03}.npz",
            folders[runs["gfs"]] / f"c8-{h+offsets['gfs']:03}.npz",
            folders[runs["icon"]] / f"icon-eu-lpi-{h+offsets['icon']:03}.npz",
        ]
        for path in paths:
            hsh.update(path.name.encode())
            try:
                if path.is_file():hsh.update(sha256(path.read_bytes()).digest())
            except OSError:
                hsh.update(b"unreadable")
    return hsh.hexdigest()


def publish(root):
    target = root / FILE
    previous = json.loads(target.read_text()) if target.exists() else {}
    prior = cycles(previous) if previous else {}
    c8_target = root / C8_FILE
    try:
        c8_previous = json.loads(c8_target.read_text())
    except (OSError, ValueError):
        c8_previous = {}
    thunder_target = root / THUNDER_FILE
    try:
        thunder_previous = json.loads(thunder_target.read_text())
    except (OSError, ValueError):
        thunder_previous = {}
    combined_target = root / COMBINED_FILE
    try:
        combined_previous = validate_combined(json.loads(combined_target.read_text()))
    except (OSError, ValueError, KeyError, TypeError):
        combined_previous = {}
    folders = {datetime.strptime(p.parent.name, "%Y%m%d%H").replace(tzinfo=timezone.utc):p
               for p in (root/"fields").glob("??????????/"+FIELD_DIR)}
    available = {t:{f.name for f in p.glob("*.npz")} for t,p in folders.items()}
    # Prefer the newest cohort, then the most up-to-date inputs. Never roll back
    # a model when a newer cycle is incomplete, including same-reference upgrades.
    options = sorted(product(folders, repeat=3), key=lambda ts:(max(ts),sorted(ts),ts), reverse=True)
    for times in options:
        runs = dict(zip(FIELDS, times))
        core_current = runs == prior and has_cloud_profile_mask(previous) and has_point_thunder3h(previous)
        if any(runs[m] < t for m,t in prior.items()):
            continue
        try:
            latest, offsets, steps = alignment(runs)
        except ValueError:
            continue
        # Only rebuild an already-complete cohort when its independent C8
        # geometry handoff is complete and the C8 display is still missing.
        ready_c8 = all(f"c8-{h+offsets['gfs']:03}.npz" in available[runs["gfs"]] for h in steps)
        signature = thunder_signature(folders,runs,offsets,steps)
        thunder_current = (thunder_previous.get("runs")==previous.get("runs") and
                           thunder_previous.get("source_signature")==signature and
                           len(thunder_previous.get("frames", []))==len(steps))
        combined_current = (combined_previous.get("runs") == previous.get("runs") and
                            combined_previous.get("source_signature") == signature and
                            combined_previous.get("gfs_convective_bounds_version") == 1 and
                            combined_previous.get("profile_thunder65_exclusions_version") == 1 and
                            len(combined_previous.get("frames", [])) == len(steps))
        if core_current and thunder_current and (combined_current or not ready_c8) and (not ready_c8 or (c8_previous.get("runs")==previous.get("runs") and
                len(c8_previous.get("frames", []))==len(previous["frames"]))):
            continue
        missing = [f"{name}-{h+offsets[m]:03}.npz"
                   for m,names in FIELDS.items() for name in names
                   for h in range(6, steps.stop, 3)
                   if (h >= 9 or name not in ("profile","mucape"))
                   and f"{name}-{h+offsets[m]:03}.npz" not in available[runs[m]]]
        stamp = [t.strftime("%Y%m%d%H") for t in times]
        if missing:
            print("V29 pending", stamp, len(missing), missing[:3])
            continue
        folder = folders[latest]
        try:
            rain = []
            c8_frames = [] if ready_c8 else None
            thunder_frames=[]
            combined_frames = [] if ready_c8 else None
            pair = build(folder, rain, runs, include_cloud_mask=True, include_point_thunder=True,
                         c8_frames=c8_frames, thunder_frames=thunder_frames, combined_frames=combined_frames)
            if runs == prior:
                # Same-cohort upgrade must preserve every existing field, including the cloud mask.
                legacy = pair
                previous_legacy = previous
                if not has_point_thunder3h(previous):
                    legacy = without_point_thunder3h(legacy)
                    previous_legacy = without_point_thunder3h(previous_legacy)
                if not has_cloud_profile_mask(previous):
                    legacy = without_cloud_profile_mask(legacy)
                    previous_legacy = without_cloud_profile_mask(previous_legacy)
                if "runs" not in previous:
                    legacy.pop("runs", None)
                if legacy != previous_legacy:
                    raise ValueError("V26 existing fields changed during mask upgrade")
            if not core_current or (combined_frames and not combined_current):
                from avisos_recovery import atomic_npz
                atomic_npz(folder.parent / ("storm-rain-"+AREA_A_REVISION+".npz"), rain=np.asarray(rain),
                           runs=json.dumps(pair["runs"], sort_keys=True))
        except Exception as exc:
            print("V29 rejected", stamp, exc)
            continue
        if not core_current:
            tmp = target.with_suffix(".tmp")
            tmp.write_text(json.dumps(pair, separators=(",", ":"), allow_nan=False))
            tmp.replace(target)
            print("V26 published", stamp)
        if c8_frames is not None and len(c8_frames) == len(pair["frames"]):
            try:
                display = {k:pair[k] for k in ("bounds","run_utc","runs","models")}
                display.update(version=1, base_version=26, frames=c8_frames)
                tmp = c8_target.with_suffix(".tmp")
                tmp.write_text(json.dumps(display,separators=(",",":"),allow_nan=False))
                tmp.replace(c8_target)
                print("C8 display published", stamp)
            except Exception as exc:
                print(f"C8 display pending: {exc}")
        if len(thunder_frames)==len(pair["frames"]):
            try:
                display={k:pair[k] for k in ("bounds","run_utc","runs","models")}
                display.update(version=1,base_version=26,source_signature=signature,
                               icon_eu_run=pair["runs"]["icon"],frames=thunder_frames)
                tmp=thunder_target.with_suffix(".tmp")
                tmp.write_text(json.dumps(display,separators=(",",":"),allow_nan=False))
                tmp.replace(thunder_target)
                print("Selective thunder display published", stamp)
            except Exception as exc:
                print(f"Selective thunder display pending: {exc}")
        if combined_frames and len(combined_frames) == len(pair["frames"]):
            try:
                payload = combined_package(pair, combined_frames, rain, signature)
                if combined_previous and any(runs[m] < t for m,t in cycles(combined_previous).items()):
                    raise ValueError("Combined RUN rollback")
                tmp = combined_target.with_suffix(".tmp")
                tmp.write_text(json.dumps(payload, separators=(",", ":"), allow_nan=False))
                tmp.replace(combined_target)
                print("Combined convection + thunder V30 published", stamp)
            except Exception as exc:
                print(f"Combined V30 pending: {exc}")
        return

