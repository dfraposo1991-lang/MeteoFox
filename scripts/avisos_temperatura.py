"""AUTO V20. Local IFS charts only, after Pages validation.

IPMA SAM https://www.ipma.pt/pt/enciclopedia/otempo/sam/index.html?page=criterios.xml
Rows: cold <= yellow, <= orange, < red, heat >= yellow, >= orange, > red.
The local-day test and land coverage are experimental MeteoFox rules.
"""

import json
import sys
from datetime import datetime, time, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

# Direct execution by the Pages workflows must see the repository modules.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import numpy as np
import shapely as sh
from pyproj.enums import TransformDirection

from avisos_rajadas import highland, read, utc, zones

LIMITS = {
    "Viana do Castelo": (-1, -4, -5, 32, 37, 38),
    "Braga": (-1, -4, -5, 34, 37, 38),
    "Porto": (1, -2, -3, 32, 37, 38),
    "Vila Real": (-2, -4, -5, 34, 38, 39),
    "Bragança": (-4, -8, -10, 34, 37, 38),
    "Viseu": (-2, -5, -7, 35, 39, 40),
    "Guarda": (-3, -7, -10, 31, 34, 36),
    "Castelo Branco": (0, -3, -4, 37, 40, 41),
    "Aveiro": (3, 0, -1, 31, 36, 38),
    "Coimbra": (-1, -4, -5, 35, 39, 40),
    "Leiria": (-1, -4, -6, 31, 36, 40),
    "Lisboa": (3, 0, -1, 34, 38, 40),
    "Setúbal": (1, -3, -4, 35, 40, 42),
    "Santarém": (1, -2, -3, 38, 42, 43),
    "Portalegre": (1, -2, -5, 36, 40, 41),
    "Évora": (1, -2, -4, 37, 41, 43),
    "Beja": (1, -2, -4, 37, 41, 43),
    "Faro": (4, 0, -1, 33, 38, 41),
    "Açores": (8, 4, 0, 28, 30, 31),
    "Costa Norte": (8, 6, 5, 24, 27, 30),
    "Costa Sul": (11, 9, 8, 27, 30, 35),
    "Porto Santo": (11, 9, 8, 26, 28, 31),
    "Regiões Montanhosas": (-1, -2, -4, 25, 28, 29),
}
TZ = {"PT": "Europe/Lisbon", "Açores": "Atlantic/Azores", "Madeira": "Atlantic/Madeira"}
HOUR = timedelta(hours=1)


def days(run, region):
    """Only civil days with all scheduled 3-hour UTC samples, including DST."""
    tz = ZoneInfo(TZ[region])
    first = run.astimezone(tz).date()
    result = []
    for i in range(5):
        day = first + timedelta(days=i)
        start = datetime.combine(day, time(), tz).astimezone(timezone.utc)
        end = datetime.combine(day + timedelta(days=1), time(), tz).astimezone(
            timezone.utc
        )
        steps = [h for h in range(-24, 150, 3) if start <= run + h * HOUR < end]
        if steps and min(steps) >= 9 and max(steps) <= 93:
            result.append((day.isoformat(), start.isoformat(), end.isoformat(), steps))
    if len(result) < 2:
        raise ValueError("Insufficient complete local days")
    return result


def persistence(levels, dates=None):
    """Keep contiguous runs at each severity lasting at least 48 elapsed hours."""
    result = np.zeros(len(levels), dtype=int)
    for level in (1, 2, 3):
        start = 0
        for i in range(len(levels)):
            if levels[i] < level:
                start = i + 1
                continue
            if dates and i and utc(dates[i][1]) != utc(dates[i-1][2]):
                start = i
            duration = (utc(dates[i][2]) - utc(dates[start][1]) if dates
                        else (i - start + 1) * 24 * HOUR)
            if duration >= 48 * HOUR:
                result[start:i+1] = level
    return result.tolist()


def alerts(extreme, limits, heat, dates=None):
    yellow, orange, red = limits[:, 3:].T if heat else limits[:, :3].T
    hits = (
        (extreme >= yellow, extreme >= orange, extreme > red)
        if heat
        else (extreme <= yellow, extreme <= orange, extreme < red)
    )
    daily = np.zeros(len(extreme), dtype=int)
    for level, mask in enumerate(hits, 1):
        daily[mask.sum(axis=1) * 10 >= level * mask.shape[1]] = level
    return persistence(daily, dates)


def land(region, features, offset):
    """Equal-area approximation using municipal land samples. No offshore buffer."""
    ids, polygons, project = zones(region)
    spacing = 1000 if region == "PT" else 250
    from avisos_geo import is_district, island_id
    owner, admin, island, limits, xs, ys = [], [], [], [], [], []
    districts = {
        features[int(i)]["properties"]["name"]: i for i in ids if int(i) < offset
    }
    for key, poly in zip(ids, polygons):
        if is_district(key, offset):
            continue
        props = features[int(key)]["properties"]
        area = props["district"]
        w, s, e, n = poly.bounds
        x, y = np.meshgrid(
            np.arange(w + spacing / 2, e, spacing),
            np.arange(s + spacing / 2, n, spacing),
        )
        sh.prepare(poly)
        inside = sh.contains_xy(poly, x, y)
        x, y = x[inside], y[inside]
        if not len(x):
            p = sh.point_on_surface(poly)
            x, y = np.array([p.x]), np.array([p.y])
        if region == "Madeira":
            name = props["name"]
            area = (
                "Porto Santo"
                if name == "Porto Santo"
                else (
                    "Costa Norte"
                    if name in ("Porto Moniz", "São Vicente", "Santana")
                    else "Costa Sul"
                )
            )
        local = np.tile(LIMITS[area], (len(x), 1))
        if region == "Madeira" and area != "Porto Santo":
            # Funchal includes the low-lying Selvagens, outside the terrain tile.
            _, lat = project(x, y, direction=TransformDirection.INVERSE)
            main = lat >= 32.25
            mountains = np.zeros(len(x), bool)
            mountains[main] = highland(region, sh.points(x[main], y[main]))
            local[mountains] = LIMITS["Regiões Montanhosas"]
        limits.append(local)
        owner.extend([key] * len(x))
        admin.extend([districts[props["district"]]] * len(x))
        island.extend([island_id(props["code"]) or ""] * len(x))
        xs.append(x)
        ys.append(y)
    lon, lat = project(
        np.concatenate(xs), np.concatenate(ys), direction=TransformDirection.INVERSE
    )
    groups = {}
    for labels in (np.array(owner), np.array(admin), np.array(island)):
        for key in np.unique(labels):
            if key:
                groups[str(key)] = np.flatnonzero(labels == key)
    return lon, lat, np.concatenate(limits), groups


def sample(frame, x, y):
    # Assign the value of the cell intersecting each land sample.
    d = frame["resolution"]
    matrix = np.asarray(frame["temperature"], float)
    ix = np.rint((x - frame["x"][0]) / d).astype(int)
    iy = np.rint((y - frame["y"][0]) / d).astype(int)
    good = (ix >= 0) & (ix < matrix.shape[1]) & (iy >= 0) & (iy < matrix.shape[0])
    result = np.full(len(x), np.nan)
    result[good] = matrix[iy[good], ix[good]]
    return result


def frame(folder, area, run, h):
    data = read(folder / f"forecast_{area}_temperature_{h:03}.json")
    f = data["frame"]
    if (
        utc(data["run_utc"]) != run
        or utc(f["valid_utc"]) != run + h * HOUR
        or f["step"] != h
        or f["parameter"] != "2t"
        or f["unit"] != "°C"
        or f["resolution"] != (0.25 if area == "A" else 0.1)
    ):
        raise ValueError("Invalid IFS temperature frame")
    return f


def land_grids():
    from avisos_geo import features as geography_features, LEGACY_DISTRICTS
    offset = LEGACY_DISTRICTS
    features = geography_features()
    grids = {region: land(region, features, offset) for region in TZ}
    return grids, offset


def build(folder, grids=None):
    run = utc(read(folder / "forecast_A_temperature_index.json")["run_utc"])
    b = folder / "forecast_B_temperature_index.json"
    fine = b.exists() and utc(read(b)["run_utc"]) == run
    if grids is None:
        grids, _ = land_grids()
    temperatures = {region: {} for region in TZ}
    for h in range(9, 94, 3):
        coarse = frame(folder, "A", run, h)
        local = frame(folder, "B", run, h) if fine and h <= 54 else None
        for region, (x, y, _, _) in grids.items():
            t = sample(coarse, x, y)
            if local and region == "PT":
                subset = sample(local, x, y)
                t = np.where(np.isfinite(subset), subset, t)
            if not np.isfinite(t).all():
                raise ValueError("Missing IFS temperature coverage")
            temperatures[region][h] = t
    output = dict(version=20, run=run.isoformat(), fine=fine, heat={}, cold={})
    for region, (_, _, limits, groups) in grids.items():
        dates = days(run, region)
        samples = [[temperatures[region][h] for h in hours] for _, _, _, hours in dates]
        for kind, reduce in (("heat", np.max), ("cold", np.min)):
            extreme = np.stack([reduce(day, axis=0) for day in samples])
            values = {
                key: alerts(extreme[:, idx], limits[idx], kind == "heat", dates)
                for key, idx in groups.items()
            }
            output[kind][region] = {
                "IFS": dict(
                    runs={"IFS": run.isoformat()},
                    dates=[d[0] for d in dates],
                    times=[d[1] for d in dates],
                    ends=[d[2] for d in dates],
                    values=values,
                    celsius={key: reduce(extreme[:, idx], axis=1).round(1).tolist()
                             for key, idx in groups.items()},
                )
            }
    return output


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    from avisos_neve import build_snow

    grids, offset = land_grids()
    data = {}
    if (folder / "forecast_A_temperature_index.json").exists():
        data = build(folder, grids)
        print("AUTO V20", data["run"], "B", data["fine"])
    if (folder / "forecast_A_snow_index.json").exists():
        try:
            snow = build_snow(folder, grids, offset)
            if snow:
                data["snow"] = snow
                print("AUTO V25", snow["run"])
        except (OSError, ValueError, KeyError, TypeError, AttributeError, IndexError) as exc:
            print("AUTO V25 unavailable", exc)
    if data:
        (folder / "avisos_temperatura.json").write_text(
            json.dumps(data, separators=(",", ":"), allow_nan=False)
        )
