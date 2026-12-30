"""GFS 0.25 degree APCP for Area A, in mm per preceding hour."""
import datetime as dt
import json
import os
import sys
import time
from urllib.error import HTTPError
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import eccodes as ec
import numpy as np

from avisos_campos import index, read, select
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from meteofox_domains import AREA_A, AREA_A_REVISION, axes


def fetch(cycle, lead):
    start = (lead - 1) // 6 * 6
    path = (f"gfs.{cycle:%Y%m%d}/{cycle:%H}/atmos/"
            f"gfs.t{cycle:%H}z.pgrb2.0p25.f{lead:03d}")
    try:
        return fetch_field("https://noaa-gfs-bdp-pds.s3.amazonaws.com/" + path, cycle, lead, start)
    except HTTPError as exc:
        if exc.code != 404:
            raise
    # Same NOAA product, only for missing objects. Offsets belong to the mirror's index.
    print(f"GFS +{lead:03}: HTTP 404 no S3, consultar cópia GCS", flush=True)
    return fetch_field("https://storage.googleapis.com/global-forecast-system/" + path, cycle, lead, start)


def fetch_field(url, cycle, lead, start):
    lines = index(url + ".idx")
    key = f":APCP:surface:{start}-{lead} hour acc fcst:"
    pos = next((i for i, line in enumerate(lines) if key in line), None)
    if pos is None:
        raise ValueError(f"APCP em falta +{lead}")
    offset, end = [int(line.split(":")[1]) for line in lines[pos:pos+2]]
    gid = ec.codes_new_from_message(read(url, (offset, end-offset)))
    try:
        expected = dict(dataDate=int(cycle.strftime("%Y%m%d")), dataTime=cycle.hour*100,
                        stepType="accum", startStep=start, endStep=lead,
                        centre="kwbc", discipline=0, typeOfLevel="surface",
                        parameterCategory=1, parameterNumber=8, numberOfMissing=0)
        for key, value in expected.items():
            if ec.codes_get(gid, key) != value:
                raise ValueError((lead, key, ec.codes_get(gid, key)))
        lat = ec.codes_get_array(gid, "latitudes")
        lon = (ec.codes_get_array(gid, "longitudes") + 180) % 360 - 180
        w,e,s,n = AREA_A
        mask = (lat >= s) & (lat <= n) & (lon >= w) & (lon <= e)
        grid = np.column_stack((lat[mask], lon[mask]))
        values = ec.codes_get_values(gid)[mask]
        if len(values) != len(axes()[0])*len(axes()[1]) or not np.isfinite(values).all() or values.min() < 0:
            raise ValueError(f"Grelha inválida +{lead}")
        return grid, values
    finally:
        ec.codes_release(gid)


def retry(cycle, lead):
    for attempt in range(3):
        try:
            return fetch(cycle, lead)
        except Exception:
            if attempt == 2:
                raise
            time.sleep(3 * (attempt+1))


def hourly(records, horizon=120):
    frames = []
    for lead, (coords, total) in enumerate(records, 1):
        if lead == 1:
            grid = coords
        if not np.array_equal(grid, coords):
            raise ValueError("Grelhas incompatíveis")
        rain = total if lead % 6 == 1 else total - previous
        # Independently packed GRIBs can differ by a rounding increment.
        if rain.min() < -0.11:
            raise ValueError(f"Acumulado decrescente +{lead}: {rain.min()}")
        frames.append(np.maximum(0, rain).round(4).tolist())
        previous = total
    if horizon not in (54, 120) or len(frames) != horizon:
        raise ValueError("Série incompleta")
    return dict(grid=grid.tolist(), frames=frames)


def collect(cycle, directory, horizon=120):
    directory.mkdir(parents=True, exist_ok=True)
    x, y = axes()
    grid = np.array([(lat,lon) for lat in y[::-1] for lon in x])
    def cached(h):
        path = directory / f"{AREA_A_REVISION}-{cycle:%Y%m%d%H}-{h:03}.npy"
        if path.exists():
            try:
                values = np.load(path, allow_pickle=False)
                if values.shape == (len(grid),) and np.isfinite(values).all() and values.min() >= 0:
                    return grid, values
            except (OSError, ValueError, EOFError):
                pass
        coords, values = retry(cycle, h)
        order = np.lexsort((coords[:, 1], -coords[:, 0]))
        if not np.array_equal(grid, coords[order]):
            raise ValueError(f"Grelha incompatível +{h}")
        values = values[order]
        np.save(path, values)
        return grid, values

    with ThreadPoolExecutor(max_workers=4) as pool:
        return hourly(pool.map(cached, range(1, horizon + 1)), horizon)


def regional(data):
    coords = np.asarray(data["grid"])
    mask = select("gfs", "B", coords[:, 1], coords[:, 0])
    values = np.asarray(data["frames"])[:, mask]
    if values.shape not in ((54, 357), (120, 357)) or not np.isfinite(values).all() or values.min() < 0:
        raise ValueError("Série B inválida")
    return coords[mask], values


def share(cycle, data, root):
    import avisos_recovery as r
    import avisos_shared as shared
    stamp = r.stamp(cycle)
    folder = root / "shared"
    shared.prune(folder, cycle)
    grid = np.asarray(data["grid"])
    hourly_mm = np.asarray(data["frames"])
    from convection26 import regular, save
    total = np.zeros(len(grid))
    for h in range(3,55,3):
        total += hourly_mm[h-3:h].sum(axis=0)
        if h >= 6:
            save(folder,cycle,"APCP",h,regular(grid[:,1],grid[:,0],total))
    for area in ("B", "acores", "madeira"):
        mask = select("gfs", area, grid[:, 1], grid[:, 0])
        points = grid[mask]
        for lead, values in enumerate(hourly_mm[:, mask].cumsum(axis=0), 1):
            if not 6 <= lead <= 54:
                continue
            task = r.Task(cycle, "gfs", "0p25", lead, "APCP")
            meta = dict(identity=task.identity(area), grid_uuid=None, origin="gfs_hourly_A",
                        grib=dict(dataDate=int(stamp[:8]), dataTime=cycle.hour*100, centre="kwbc",
                                  shortName="tp", units="mm", stepType="accum", startStep=0,
                                  endStep=lead, method="sum_hourly_A"))
            r.atomic_npz(task.path(folder, area), x=points[:, 1], y=points[:, 0],
                         value=values.astype("f4"), metadata=json.dumps(meta))
            r.load_field(folder, task, area)
    for path in root.glob("B-*.json"):
        if not (folder/"fields"/path.stem[2:]).is_dir():
            path.unlink()

def export(cycle, data, root):
    import gzip
    import avisos_recovery as r
    coords, rain = regional(data)
    stamp = r.stamp(cycle)
    marker = root / "cycle54"
    # The short snapshot already contains all shared fields. Extending the
    # display to 120h must not rebuild them or advance AUTO a second time.
    if not marker.exists() or marker.read_text().strip() != stamp:
        share(cycle, data, root)
    region = dict(cycle=r.cycle_iso(cycle), grid=coords.tolist(), frames=rain.tolist())
    r.atomic_json(root/f"B-{stamp}.json", dict(region, cycle=stamp))
    (root/"regional.json.gz").write_bytes(gzip.compress(
        json.dumps(region, separators=(",", ":"), allow_nan=False).encode(),mtime=0))
    marker.write_text(stamp)
    if len(rain) == 54:
        return
    # Keep one compressed, self-contained file so a reader cannot mix cycles.
    payload = dict(cycle=r.cycle_iso(cycle), bounds=AREA_A, grid=data["grid"], frames=data["frames"])
    (root/"hourly.json.gz").write_bytes(gzip.compress(json.dumps(payload, separators=(",", ":"),
                                             allow_nan=False).encode(), compresslevel=5, mtime=0))
    (root/"cycle").write_text(stamp)


def regional_fields(cycle, pending, entry):
    import test_model_multifield_series as series
    stamp = cycle.strftime("%Y%m%d%H")
    path = pending/f"B-{stamp}.json"
    local = os.environ.get("GFS_HOURLY_DIR")
    if local:
        # The coordinator has already validated and staged this exact cycle.
        raw = (Path(local) / path.name).read_bytes()
    elif path.exists():
        raw = path.read_bytes()
    else:
        raw = read(f"https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/meteofox-gfs-hourly/{path.name}")
    data = json.loads(raw)
    if data["cycle"] != stamp:
        raise ValueError("Ciclo GFS incorreto")
    grid, rain = regional(data)
    import avisos_recovery as r
    r.check_grid(r.Task(cycle, "gfs", "0p25", 6, "APCP"), "B", grid[:, 1], grid[:, 0], rain[0])
    path.write_bytes(raw)
    for step in entry["steps"].values():
        lead = step["lead_hours"]
        for hours, name in [(3, "precipitation_3h"), (6, "precipitation_total")]:
            start = lead-hours
            if not 0 <= start < lead <= len(rain):
                raise ValueError("Intervalo GFS inválido")
            values = rain[start:lead].sum(axis=0)
            output = pending/f"gfs_{stamp}_f{lead:03d}_precipitation_total_interval_{hours}h.csv"
            step["fields"][name] = {
                "status":"success", "units":"mm", "parameter":"APCP",
                "temporal":dict(start_step=start, end_step=lead, step_type="accum",
                                label=f"{start}–{lead} h acumulados", method="Soma horária GFS A"),
                **series.write_value_map(output, dict(zip(map(tuple, grid), values)))}
        core = ("precipitation_total", "cloud_low", "cloud_medium", "cloud_high",
                "cloud_total", "wind_speed_10m_derived")
        step["core_products_success"] = sum(step["fields"].get(k, {}).get("status") == "success" for k in core)
    entry["rain_source"] = "gfs_hourly_A"


def update(cycle, root, horizon):
    stamp=cycle.strftime('%Y%m%d%H')
    marker=root/('cycle54' if horizon==54 else 'cycle')
    complete=marker.is_file() and marker.read_text().strip()==stamp
    if not complete:
        export(cycle, collect(cycle, root/"pending", horizon), root)
    else:
        if not (root/f"B-{stamp}.json").is_file():raise ValueError('GFS published receipt without regional data')
    # The same Python process shares the already cached GRIB indices with APCP.
    # VIS is a supplementary field of the *same* GFS RUN; its absence must not
    # prevent the +54 handoff, forecasts or warnings from publication.
    try:
        from gfs_visibility import publish
        publish(cycle,root/'visibility',horizon,root/'pending'/'visibility')
    except Exception as exc:
        print(f'GFS VIS +{horizon} pending: {exc}',flush=True)
    try:
        from gfs_ceiling import publish
        publish(cycle,root/'ceiling',horizon,root/'pending'/'ceiling')
    except Exception as exc:
        print(f'GFS CEIL +{horizon} pending: {exc}',flush=True)
    # C8 uses supplementary geometry from the very same GFS cycle. A failure
    # never blocks the already published normal products.
    if horizon == 120:
        try:
            from gfs_c8 import collect as collect_c8
            collect_c8(cycle,root,horizon)
        except Exception as exc:
            print(f'GFS C8 pending: {exc}',flush=True)


if __name__ == "__main__":
    cycle = dt.datetime.strptime(sys.argv[1], "%Y%m%d%H").replace(tzinfo=dt.timezone.utc)
    root = Path(sys.argv[2])
    horizon = int(sys.argv[3]) if len(sys.argv)>3 else 120
    if horizon not in (54,120):
        raise ValueError("Invalid horizon")
    update(cycle, root, horizon)
