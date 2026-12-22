"""GFS 0.25 degree APCP for Area B, in mm per preceding hour."""
import datetime as dt
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import eccodes as ec
import numpy as np

from avisos_campos import index, read, select


def fetch(cycle, lead):
    start = (lead - 1) // 6 * 6
    url = (f"https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{cycle:%Y%m%d}/"
           f"{cycle:%H}/atmos/gfs.t{cycle:%H}z.pgrb2.0p25.f{lead:03d}")
    lines = index(url + ".idx")
    key = f":APCP:surface:{start}-{lead} hour acc fcst:"
    pos = next(i for i, line in enumerate(lines) if key in line)
    offset, end = [int(line.split(":")[1]) for line in lines[pos:pos+2]]
    gid = ec.codes_new_from_message(read(url, (offset, end-offset)))
    try:
        expected = dict(dataDate=int(cycle.strftime("%Y%m%d")), dataTime=cycle.hour*100,
                        stepType="accum", startStep=start, endStep=lead,
                        parameterCategory=1, parameterNumber=8, numberOfMissing=0)
        for key, value in expected.items():
            if ec.codes_get(gid, key) != value:
                raise ValueError((lead, key, ec.codes_get(gid, key)))
        lat = ec.codes_get_array(gid, "latitudes")
        lon = (ec.codes_get_array(gid, "longitudes") + 180) % 360 - 180
        mask = select("gfs", "B", lon, lat)
        grid = np.column_stack((lat[mask], lon[mask]))
        values = ec.codes_get_values(gid)[mask]
        if len(values) != 357 or not np.isfinite(values).all() or values.min() < 0:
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


def hourly(records):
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
    if len(frames) != 120:
        raise ValueError("Série incompleta")
    return dict(grid=grid.tolist(), frames=frames)


if __name__ == "__main__":
    cycle = dt.datetime.strptime(sys.argv[1], "%Y%m%d%H").replace(tzinfo=dt.timezone.utc)
    last = retry(cycle, 120)
    with ThreadPoolExecutor(max_workers=4) as pool:
        data = hourly(pool.map(lambda h: last if h == 120 else retry(cycle, h), range(1, 121)))
    data["cycle"] = cycle.isoformat()
    Path("hourly.json").write_text(json.dumps(data, separators=(",", ":"), allow_nan=False))
