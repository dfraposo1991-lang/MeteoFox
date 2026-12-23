"""Precipitação V16D. As linhas de saída seguem a ordem de avisos_limites.json."""

import json, sys
from pathlib import Path
import numpy as np
import shapely as sh
from pyproj import Transformer
from functools import lru_cache
import datetime as dt


H = np.arange(9, 54, 3)
def configure(directory, stamp, area, features):
    global root, cycle, d, project, zones
    root, cycle, d = Path(directory), stamp, int(stamp[:8])
    load.cache_clear()
    epsg = {"B": 3763, "acores": 32626, "madeira": 32628}[area]
    project = Transformer.from_crs(4326, epsg, always_xy=True).transform
    zones = {i: proj(sh.geometry.shape(f["geometry"])) for i,f in enumerate(features)
             if region(f) == area}
    return zones


def region(feature):
    prop = feature["properties"]
    return {"Açores":"acores", "Madeira":"madeira"}.get(prop.get("district") or prop["name"], "B")


def proj(g):
    return sh.transform(g, project, interleaved=False)



@lru_cache(None)
def load(m, h, area="B"):
    resolution = {"ifs": "0p1" if area == "B" else "0p25",
                  "aifs-single": "0p25", "gfs": "0p25", "icon": "native"}[m]
    f = root / m / cycle / f"{area}_{resolution}_{h:03}.npz"
    with np.load(f, allow_pickle=False) as data:
        a = dict(data)
    if m == "ifs":
        a["tp"] *= 1000
        a["tprate"] *= 3600
    if m == "gfs":
        a["PRATE"] *= 3600
    return a


def ifs(area):
    z = [load("ifs", h, area) for h in range(6, 55, 3)]
    a = np.maximum(0, np.diff([i["tp"] for i in z], axis=0))
    r = np.array([i["tprate"] for i in z])
    l = r[1:-1]
    u = r[2:]
    v = a[1:]
    p = (
        0.401917 * v
        + 0.228255 * abs(l - v / 3)
        + 0.249771 * abs(u - v / 3)
        - 0.000868 * abs(l - u)
    ).clip(v / 3, v)
    return z[0], p, a[1:] + a[:-1]


def ext(w):
    h = np.pad(w, ((1, 1), (0, 0)))
    return np.maximum.reduce([h[i : i + len(w)] for i in range(3)])


def hourly(x, r):
    assert np.isfinite(r).all()
    a = np.maximum(0, r)
    p = a[3:].reshape(-1, 3, len(x)).max(1, initial=0)
    rolls = np.array([a[i : i + 6].sum(0) for i in range(len(a) - 5)])
    mobile = np.stack(
        [rolls[max(0, i - 2) : i + 1].max(0) for i in range(0, len(rolls), 3)]
    )
    return p, mobile


def calc(radius, only=None, footprints=None):
    native = {}
    results = {}
    raw = {}
    spatial = {}
    gates = {}
    rad = [0, 5, 10, radius // 1000]

    def run(m, x, y, p, q):
        dist = np.stack(
            [sh.distance(z, sh.points(*project(x, y))) for z in zones.values()]
        )

        if d >= 20250000:
            xy = np.array(project(x, y)).T
            intensity = np.maximum(p / 10, q / (25 if len(zones) == 3 else 30))
            near = []
            moving = []
            for u in dist:
                band = (u > 0) & (u <= 30000)
                near.append((intensity[:, band] >= 0.8).any(1))
                move = np.zeros(len(H), bool)
                for t, k in zip(*np.where((intensity >= 0.8) & band)):
                    if u[k] <= 20000:
                        continue
                    ix = t + 1
                    if m == "AIFS" and ix < len(H) and H[ix] // 6 == H[t] // 6:
                        ix += 1
                    if ix >= len(H):
                        continue
                    loc = np.linalg.norm(xy - xy[k], axis=1) <= 75000
                    a, b = intensity[[t, ix]][:, loc].clip(0) ** 2
                    if b.max() >= 0.5 and np.average(
                        u[loc], weights=b
                    ) + 5000 < np.average(u[loc], weights=a):
                        move[t] = True
                moving.append(move)
            gates[m, d] = np.stack([np.stack(near, 1), np.stack(moving, 1)])
        hits = np.maximum(
            (p >= 10) * 1 + (p >= 21) + (p > 40), (q >= 30) * 1 + (q >= 41) + (q > 60)
        )
        a, b, c, e = [
            np.stack([hits[:, v <= r * 1000].max(1, initial=0) for v in dist], 1)
            for r in rad
        ]

        def ext(w):
            return w
            h = np.pad(w, ((1, 1), (0, 0)))
            return np.maximum.reduce([h[i : i + len(w)] for i in range(3)])

        pts = sh.points(*project(x, y))
        if m == "ICON":
            cells = sh.get_parts(sh.voronoi_polygons(sh.multipoints(pts), ordered=True))
        else:
            h = 0.05 if m == "IFS" else 0.125
            cells = proj(sh.box(x - h, y - h, x + h, y + h))
        if footprints is not None:
            # Bound outer Voronoi cells to the ICON grid footprint.
            native[m] = (sh.intersection(cells, sh.buffer(pts,10500)) if m=="ICON" else cells, hits)
        ii, jj = sh.STRtree(cells).query(cells, predicate="touches")
        keep = ii < jj
        ii, jj = ii[keep], jj[keep]
        side = sh.length(sh.intersection(cells[ii], cells[jj])) > 1
        ii, jj = ii[side], jj[side]
        if m == "ICON":
            X, Y = project(x, y)
            near = np.hypot(X[ii] - X[jj], Y[ii] - Y[jj]) < 18000
            ii, jj = ii[near], jj[near]
        if m != "ICON":
            dx = np.abs(x[:, None] - x)
            dy = np.abs(y[:, None] - y)
            ii, jj = np.where(
                np.triu(
                    (np.isclose(dx, 2 * h) & np.isclose(dy, 0))
                    | (np.isclose(dy, 2 * h) & np.isclose(dx, 0)),
                    1,
                )
            )
        A = []
        B = []
        C = []
        D = []
        for z, u in zip(zones.values(), dist):
            ok = u <= radius
            A.append(hits[:, ok].max(1, initial=0))
            edges = ok[ii] & ok[jj]
            B.append(
                np.minimum(hits[:, ii[edges]], hits[:, jj[edges]]).max(1, initial=0)
            )
            mask = sh.intersects(cells, z)
            weights = sh.area(sh.intersection(cells[mask], z)) / z.area
            assert weights.sum() <= 1.0001
            frac = np.stack(
                [(hits[:, mask] >= level) @ (weights * ok[mask]) for level in [1, 2, 3]]
            )
            C.append((frac >= 0.05).sum(0))
            D.append((frac >= 0.10).sum(0))
        A, B, C, D = [ext(np.stack(t, 1)) for t in (A, B, C, D)]
        assert (
            np.array_equal(A, ext(e))
            and np.all(D <= C)
            and np.all(C <= A)
            and np.all(B <= A)
        )
        E = np.maximum(A > 0, D)

        def orange(field, lim):
            vals = []
            for z, u in zip(zones.values(), dist):
                ok = u <= radius
                edges = ok[ii] & ok[jj]
                mask = sh.intersects(cells, z)
                weights = sh.area(sh.intersection(cells[mask], z)) / z.area
                f = field >= lim
                adj = (f[:, ii[edges]] & f[:, jj[edges]]).any(1)
                area = f[:, mask] @ (weights * ok[mask]) >= 0.1
                vals.append((adj | area, field[:, ok].max(1, initial=0)))
            return [ext(np.stack(t, 1)) for t in zip(*vals)]

        hp, ph = orange(p, 21)
        hq, qh = orange(q, 41)
        pairs = [(u, v) for u in [25, 30, 35] for v in [45, 50, 55]]
        pred = np.stack(
            [A, E]
            + [np.maximum(E, 2 * (hp | hq | (ph >= u) | (qh >= v))) for u, v in pairs]
        )
        assert np.all((pred > 0) == (A > 0))
        spatial[m, d] = D
        raw[m, d] = (ph, qh)
        results[m, d] = pred

    if only in (None, "IFS"):
        f, p, q = ifs("B")
        run("IFS", f["x"], f["y"], p, q)
    if only in (None, "AIFS"):
        f = load("aifs-single", 6)
        q = np.stack(
            [
                load("aifs-single", h // 6 * 6 + 6)["tp"]
                - load("aifs-single", h // 6 * 6)["tp"]
                for h in H
            ]
        ).clip(0)
        run("AIFS", f["x"], f["y"], q * 0.33, q)
    for m, k, label in [("gfs", "APCP", "GFS"), ("icon", "TOT_PREC", "ICON")]:
        if only not in (None, label):
            continue
        f = load(m, 6)
        run(
            label,
            f["x"],
            f["y"],
            *hourly(f["x"], np.diff([load(m, h)[k] for h in range(6, 55)], axis=0)),
        )
    ids = {"IFS": 1, "ICON": 6, "GFS": 0, "AIFS": 0}
    ms = [m for m in ids if (m, d) in results]
    P = np.stack([results[m, d][ids[m]] for m in ms])
    ph, qh = np.array([raw[m, d] for m in ms]).transpose(1, 0, 2, 3)

    def dew(q, p):
        e = q * p / (0.622 + 0.378 * q)
        l = np.log(e / 6.112)
        return 243.5 * l / (17.67 - l)

    def K(z):
        return (
            z["t850"]
            - z["t500"]
            + dew(z["q850"], 850)
            - (z["t700"] - 273.15 - dew(z["q700"], 700))
        )

    votes = {}
    for model, m in {
        "IFS": "ifs",
        "AIFS": "aifs-single",
        "GFS": "gfs",
        "ICON": "icon",
    }.items():
        if model not in ms:
            continue
        z = load(m, 6)
        mask = np.stack(
            [
                sh.distance(v, sh.points(*project(z["x"], z["y"]))) <= radius
                for v in zones.values()
            ]
        )
        vv = []
        convection = []
        for h in H:
            if m == "aifs-single":
                j = h // 6 * 6
                z = load(m, j)
                ok = (K(z) >= 20) & (load(m, j + 6)["cp"] - z["cp"] >= 2)
            elif m == "ifs":
                z = load(m, h)
                y = load(m, h + 3)
                ok = (
                    (z["mucape"] >= 200)
                    & (y["tp"] - z["tp"] >= 2)
                    & (np.maximum(z["tprate"], y["tprate"]) >= 2)
                )
            elif m == "gfs":
                z = load(m, h)
                ok = (
                    (z["CAPE"] >= 200)
                    & (load(m, h + 3)["ACPCP"] - z["ACPCP"] >= 2)
                    & (np.max([load(m, i)["PRATE"] for i in range(h, h + 4)], 0) >= 1)
                )
            else:
                w = np.diff(
                    [load(m, i)["RAIN_CON"] for i in range(h, h + 4)], axis=0
                ).clip(0)
                ok = (load(m, h)["CAPE_ML"] >= 200) & (w.sum(0) >= 2) & (w.max(0) >= 1)
            vv.append((mask & ok).any(1))
            if footprints is not None:
                convection.append(ok)
        if footprints is not None:
            import avisos_distritos
            cells, hits = native[model]
            footprints.update(avisos_distritos.rain("PT",cells,hits,np.stack(convection)))
        votes[model] = np.asarray(vv)
    signals = {m: (P[i], votes[m], gates[m,d][1], ph[i], qh[i], spatial[m,d])
               for i,m in enumerate(ms)}
    if only:
        return signals[only]
    return combine(signals)


def combine(signals):
    ms = list(signals)
    if not 3 <= len(ms) <= 4:
        raise ValueError("O combinado continental exige três ou quatro modelos")
    P, votes, moving, ph, qh, spatial = [np.stack(column) for column in zip(*signals.values())]
    X = np.stack([ext(w) for w in P])
    def vote(Z):
        return np.maximum(Z.max(0) > 0, np.sort(Z, axis=0)[-2])

    base = vote(X)
    core = vote(P)
    support = (X > 0).sum(0) >= 2
    paired = np.maximum.reduce(
        [np.minimum(P[i], X[j]) for i in range(len(P)) for j in range(len(P)) if i != j]
    )
    dv = np.maximum(base > 0, ext(paired))
    a = np.where(support, dv, core)

    near = ((ph >= 8).sum(0) >= 2) | ((qh >= 24).sum(0) >= 2)
    c = np.maximum(a, near)

    orig = np.maximum(c, np.sum(votes, 0) >= 2)
    out = [orig.copy() for i in range(5)]
    for lev, u, v in [(2, 21, 41), (3, 40, 60)]:
        ratio = np.maximum(ph / u, qh / v)
        top = np.sort(ratio, axis=0)[::-1]
        aa = (top[0] >= 1.2) & (top[1] >= 0.8)
        bb = top[2] >= 0.8
        cc = (top[0] >= 1.5) & (top[2] >= 0.6)
        cand = aa | bb | cc
        adjacent = np.zeros_like(cand)
        adjacent[1:] |= cand[:-1]
        adjacent[:-1] |= cand[1:]
        dd = cand & adjacent & np.any(spatial >= lev, axis=0)
        for w, rule in zip(out[1:], [aa, bb, cc, dd]):
            w[(orig > 0) & rule] = lev
    # Each independent forecast uses only its own rain, movement and instability.
    individual = {
        m: (np.maximum(P[i], votes[i]), moving[i], ph[i : i + 1], qh[i : i + 1])
        for i, m in enumerate(ms)
    }
    return out[4], np.any(moving, 0), ph, qh, individual


def final(base, p, q, islands=False, az=False):
    def extend(x, repeat, ratio):
        y = x.copy()
        for t in range(1, len(x)):
            prev = y[t - 1] if repeat else x[t - 1]
            for k, h, s in [(1, 10, 25 if az else 30), (2, 21, 41), (3, 40, 60)]:
                support = ((p[:, t] >= h * ratio) | (q[:, t] >= s * ratio)).sum(0)
                y[t] = np.where(
                    (prev >= k) & (support >= (1 if islands or k == 1 else 2)),
                    np.maximum(y[t], k),
                    y[t],
                )
        return y

    def bridge(x):
        y = x.copy()
        y[1:-1] = np.where(x[1:-1] == 0, np.minimum(x[:-2], x[2:]), x[1:-1])
        return y

    a = extend(base, False, 0.70)
    c = extend(base, True, 0.80)
    d = extend(bridge(a), True, 0.80)

    return d


if __name__ == "__main__":
    cycle = sys.argv[1]
    geo = json.loads(Path("avisos_limites.json").read_text())
    features = geo["districts"] + geo["municipalities"]
    values = [None] * len(features)
    models = {m: {} for m in ["IFS", "AIFS", "GFS", "ICON"]}
    for area, epsg in [("B", 3763), ("acores", 32626), ("madeira", 32628)]:
        configure(sys.argv[2], cycle, area, features)
        if area == "B":
            w, _, p, q, local = calc(20000)
            far, moving, _, _, expanded = calc(30000)
            for model, (near, _, mph, mqh) in local.items():
                distant, toward, _, _ = expanded[model]
                single = final(np.where(toward, distant, near), mph, mqh, True)
                for j, i in enumerate(zones):
                    models[model][i] = single[:, j].astype(int).tolist()
            levels = final(np.where(moving, far, w), p, q)
        else:
            f, pp, qq = ifs(area)
            az = area == "acores"
            pts = sh.points(*project(f["x"], f["y"]))
            mask = [sh.distance(g, pts) <= 20000 for g in zones.values()]
            if not all(ix.any() for ix in mask):
                raise ValueError(area)
            p, q = [np.stack([a[:, ix].max(1) for ix in mask], 1) for a in [pp, qq]]
            conv = np.stack(
                [
                    (
                        (load("ifs", h, area)["mucape"] >= 200)
                        & (load("ifs", h + 3, area)["tp"] - load("ifs", h, area)["tp"] >= 2)
                        & (
                            np.maximum(
                                load("ifs", h + 3, area)["tprate"],
                                load("ifs", h, area)["tprate"],
                            )
                            >= 2
                        )
                    )
                    for h in H
                ]
            )
            vote = np.stack([conv[:, ix].any(1) for ix in mask], 1)
            base = np.maximum(
                (p >= 10) * 1 + (p >= 21) + (p > 40),
                (q >= (25 if az else 30)) * 1 + (q >= 41) + (q > 60),
            )

            levels = final(np.maximum(base, vote), p[None], q[None], True, az)
        for j, i in enumerate(zones):
            values[i] = levels[:, j].astype(int).tolist()
            if area != "B":
                models["IFS"][i] = values[i]
        print(area, len(zones), flush=True)
    assert all(row and len(row) == len(H) for row in values)
    start = dt.datetime.strptime(cycle, "%Y%m%d%H").replace(tzinfo=dt.timezone.utc)
    Path(sys.argv[3] if len(sys.argv) > 3 else "avisos_precipitacao.json").write_text(
        json.dumps(
            dict(
                run=start.isoformat(),
                times=[(start + dt.timedelta(hours=int(h))).isoformat() for h in H],
                values=values,
                models=models,
            ),
            separators=(",", ":"),
        )
    )
