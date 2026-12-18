#!/usr/bin/env python3
"""Read-only, independent availability probes for MeteoFox model runs.

This first test phase records source availability only. It does not download
forecast fields, trigger generators, update snapshots, or publish products.
"""
from __future__ import annotations

import json
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

UTC = timezone.utc
TIMEOUT = 15
RETRIES = 2
NOW = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)


def candidate_cycles(hours_back=18):
    for age in range(0, hours_back + 1, 6):
        yield NOW - timedelta(hours=age)


def probe(url):
    error = None
    for attempt in range(RETRIES + 1):
        request = Request(url, method="HEAD", headers={
            "User-Agent": "MeteoFox-Model-Run-Monitor/1.0",
            "Cache-Control": "no-cache",
        })
        try:
            with urlopen(request, timeout=TIMEOUT) as response:
                return response.status == 200, response.status, None
        except HTTPError as exc:
            error = f"HTTP {exc.code}"
            if exc.code not in (403, 405, 429, 500, 502, 503, 504) or attempt == RETRIES:
                return False, exc.code, error
        except (URLError, TimeoutError, OSError) as exc:
            error = str(exc)
            if attempt == RETRIES:
                return False, None, error
        time.sleep(2 ** attempt)
    return False, None, error


def ecmwf_probe(model, resolution):
    last_error = None
    for cycle in candidate_cycles():
        stamp = cycle.strftime("%Y%m%d/%H")
        url = f"https://data.ecmwf.int/forecasts/{stamp}z/{model}/{resolution}/oper/"
        ok, code, error = probe(url)
        if ok:
            return {"cycle_utc": cycle.isoformat().replace("+00:00", "Z"),
                    "status": "source_available", "http_status": code, "url": url}
        last_error = error
    return {"cycle_utc": None, "status": "not_detected", "detail": last_error}


def gfs_probe():
    last_error = None
    for cycle in candidate_cycles():
        day, hour = cycle.strftime("%Y%m%d"), cycle.strftime("%H")
        url = (f"https://nomads.ncep.noaa.gov/pub/data/nccf/com/gfs/prod/"
               f"gfs.{day}/{hour}/atmos/gfs.t{hour}z.pgrb2.0p25.f000")
        ok, code, error = probe(url)
        if ok:
            return {"cycle_utc": cycle.isoformat().replace("+00:00", "Z"),
                    "status": "source_available", "http_status": code, "url": url}
        last_error = error
    return {"cycle_utc": None, "status": "not_detected", "detail": last_error}


def icon_probe():
    last_error = None
    for cycle in candidate_cycles():
        hour = cycle.strftime("%H")
        url = f"https://opendata.dwd.de/weather/nwp/icon/grib/{hour}/"
        ok, code, error = probe(url)
        if ok:
            return {"cycle_utc": cycle.isoformat().replace("+00:00", "Z"),
                    "status": "directory_available", "http_status": code, "url": url,
                    "note": "A directory response is only a preliminary signal, not proof of a complete run."}
        last_error = error
    return {"cycle_utc": None, "status": "not_detected", "detail": last_error}


def main():
    probes = {
        "ecmwf_ifs_025": lambda: ecmwf_probe("ifs", "0p25"),
        "ecmwf_ifs_010": lambda: ecmwf_probe("ifs", "0p1"),
        "ecmwf_aifs": lambda: ecmwf_probe("aifs", "0p25"),
        "noaa_gfs": gfs_probe,
        "dwd_icon": icon_probe,
    }
    models = {}
    with ThreadPoolExecutor(max_workers=5) as executor:
        futures = {executor.submit(fn): name for name, fn in probes.items()}
        for future in as_completed(futures):
            name = futures[future]
            try:
                models[name] = future.result()
            except Exception as exc:
                models[name] = {"cycle_utc": None, "status": "probe_error", "detail": str(exc)}
    report = {
        "schema": 1,
        "checked_at": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "mode": "read_only_probe",
        "generation_triggered": False,
        "models": models,
    }
    with open("model_run_watch.json", "w", encoding="utf-8") as output:
        json.dump(report, output, ensure_ascii=False, indent=2)
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
