#!/usr/bin/env python3
"""Isolated access probe for AIFS Single, NOAA GFS and DWD ICON.
Downloads one 2m-temperature GRIB2 forecast field per provider, decodes it,
and records metadata/Area B coverage. No MeteoFox production data is touched.
"""
import datetime as dt, json, pathlib, sys, time, urllib.parse
import requests
from eccodes import codes_grib_new_from_file, codes_get, codes_get_array, codes_release
from ecmwf.opendata import Client

OUT = pathlib.Path("model_probe")
OUT.mkdir(exist_ok=True)
AREA = {"west": -10.0, "east": -6.0, "south": 36.9, "north": 42.2}
session = requests.Session()
session.headers["User-Agent"] = "MeteoFox-model-access-probe/1.0"

def cycles():
    now = dt.datetime.now(dt.timezone.utc)
    # Start with the latest cycle expected to be published; walk back to cover delays.
    candidates = []
    for day_offset in (0, 1, 2):
        day = (now - dt.timedelta(days=day_offset)).date()
        for hour in (18, 12, 6, 0):
            run = dt.datetime.combine(day, dt.time(hour), tzinfo=dt.timezone.utc)
            if run <= now - dt.timedelta(hours=3):
                candidates.append(run)
    return candidates

def inspect_grib(path, provider, run):
    messages = []
    with path.open("rb") as f:
        while True:
            gid = codes_grib_new_from_file(f)
            if gid is None:
                break
            try:
                item = {
                    "shortName": str(codes_get(gid, "shortName")),
                    "name": str(codes_get(gid, "name")),
                    "units": str(codes_get(gid, "units")),
                    "gridType": str(codes_get(gid, "gridType")),
                    "numberOfPoints": int(codes_get(gid, "numberOfPoints")),
                }
                for key in ("Ni", "Nj", "latitudeOfFirstGridPointInDegrees",
                            "longitudeOfFirstGridPointInDegrees",
                            "latitudeOfLastGridPointInDegrees",
                            "longitudeOfLastGridPointInDegrees",
                            "forecastTime", "dataDate", "dataTime"):
                    try: item[key] = codes_get(gid, key)
                    except Exception: pass
                try:
                    lats = codes_get_array(gid, "latitudes")
                    lons = codes_get_array(gid, "longitudes")
                    item["lat_min"] = float(min(lats))
                    item["lat_max"] = float(max(lats))
                    # Longitudes are normalized to -180..180 for the coverage test.
                    norm = [((float(x) + 180) % 360) - 180 for x in lons]
                    item["lon_min"] = float(min(norm))
                    item["lon_max"] = float(max(norm))
                    item["area_b_intersects"] = (
                        item["lat_max"] >= AREA["south"] and item["lat_min"] <= AREA["north"]
                        and item["lon_max"] >= AREA["west"] and item["lon_min"] <= AREA["east"]
                    )
                    item["area_b_points"] = sum(
                        1 for lat, lon in zip(lats, norm)
                        if AREA["south"] <= lat <= AREA["north"] and AREA["west"] <= lon <= AREA["east"]
                    )
                except Exception as e:
                    item["coordinate_check_error"] = str(e)
                messages.append(item)
            finally:
                codes_release(gid)
    if not messages:
        raise RuntimeError("O ficheiro não contém mensagens GRIB2 legíveis.")
    return {"provider": provider, "cycle": run.strftime("%Y-%m-%dT%HZ"),
            "file": str(path), "bytes": path.stat().st_size,
            "grib_messages": len(messages), "fields": messages}

def attempt_aifs():
    errors = []
    for run in cycles()[:8]:
        target = OUT / f"aifs_{run:%Y%m%d%H}_f006_2t.grib2"
        try:
            client = Client(source="ecmwf", model="aifs-single")
            start = time.time()
            client.retrieve(date=run.strftime("%Y%m%d"), time=run.hour,
                            stream="oper", type="fc", param="2t", step=6,
                            target=str(target))
            result = inspect_grib(target, "ECMWF AIFS Single", run)
            result["download_seconds"] = round(time.time()-start, 1)
            result["resolution_note"] = "AIFS Single Open Data: 0.25° (original)"
            return result
        except Exception as e:
            errors.append(f"{run:%Y-%m-%d %H}Z: {type(e).__name__}: {e}")
            target.unlink(missing_ok=True)
    raise RuntimeError("Nenhum ciclo AIFS foi descarregado. " + " | ".join(errors[-4:]))

def attempt_gfs():
    errors = []
    for run in cycles()[:8]:
        fname = f"gfs.t{run:%H}z.pgrb2.0p25.f006"
        query = {
            "file": fname, "lev_2_m_above_ground": "on", "var_TMP": "on",
            "subregion": "", "leftlon": "350", "rightlon": "354",
            "toplat": "42.2", "bottomlat": "36.9",
            "dir": f"/gfs.{run:%Y%m%d}/{run:%H}/atmos",
        }
        url = "https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_0p25.pl?" + urllib.parse.urlencode(query)
        target = OUT / f"gfs_{run:%Y%m%d%H}_f006_2t.grib2"
        try:
            start = time.time()
            response = session.get(url, timeout=(20, 180))
            response.raise_for_status()
            if not response.content.startswith(b"GRIB"):
                preview = repr(response.content[:80])
                content_type = response.headers.get("Content-Type", "desconhecido")
                raise RuntimeError(
                    f"Resposta não é GRIB2: {len(response.content)} bytes; "
                    f"Content-Type={content_type}; início={preview}; URL={response.url}"
                )
            target.write_bytes(response.content)
            result = inspect_grib(target, "NOAA GFS 0.25°", run)
            result["download_seconds"] = round(time.time()-start, 1)
            result["requested_area"] = AREA
            return result
        except Exception as e:
            errors.append(f"{run:%Y-%m-%d %H}Z: {type(e).__name__}: {e}")
            target.unlink(missing_ok=True)
    raise RuntimeError("Nenhum ciclo GFS foi descarregado. " + " | ".join(errors[-4:]))

def attempt_icon():
    errors = []
    for run in cycles()[:8]:
        # DWD retirou a antiga estrutura /weather/nwp/icon/grib/... em 30-11-2026.
        # A nova estrutura separa modelo, parâmetro, ciclo e passo de previsão.
        run_id = run.strftime("%Y-%m-%dT%H:00")
        directory = (
            "https://opendata.dwd.de/weather/nwp/v1/m/icon/"
            f"p/T_2M/r/{run_id}/s/"
        )
        fname = "PT006H00M.grib2"
        url = directory + fname
        target = OUT / f"icon_global_{run:%Y%m%d%H}_f006_2t.grib2"
        try:
            start = time.time()
            response = session.get(url, timeout=(20, 180))
            response.raise_for_status()
            if not response.content.startswith(b"GRIB"):
                preview = repr(response.content[:80])
                content_type = response.headers.get("Content-Type", "desconhecido")
                raise RuntimeError(
                    f"Resposta DWD não é GRIB2: {len(response.content)} bytes; "
                    f"Content-Type={content_type}; início={preview}; URL={response.url}"
                )
            target.write_bytes(response.content)
            result = inspect_grib(target, "DWD ICON Global", run)
            result["download_seconds"] = round(time.time()-start, 1)
            result["grid_note"] = (
                "ICON Global: grelha nativa não regular; validar remapeamento "
                "antes de integrar na grelha MeteoFox."
            )
            result["source_url"] = url
            return result
        except Exception as e:
            errors.append(f"{run:%Y-%m-%d %H}Z: {type(e).__name__}: {e}")
            target.unlink(missing_ok=True)
    raise RuntimeError("Nenhum ciclo ICON foi descarregado. " + " | ".join(errors[-4:]))

report = {
    "created_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
    "area_b": AREA,
    "purpose": "Acesso de leitura e descodificação; não publica nem altera dados MeteoFox.",
    "models": {}
}
for key, fn in (("aifs_single", attempt_aifs), ("gfs", attempt_gfs), ("icon_global", attempt_icon)):
    try:
        report["models"][key] = {"status": "success", **fn()}
    except Exception as e:
        report["models"][key] = {"status": "failed", "error": str(e)}
        print(f"\n[{key}] FALHOU: {e}", flush=True)
    else:
        m = report["models"][key]
        print(f"\n[{key}] OK — {m['cycle']} — {m['bytes']} bytes — {m['grib_messages']} mensagem(ns)", flush=True)
(OUT / "report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
successes = sum(v.get("status") == "success" for v in report["models"].values())
print(f"\nRESULTADO: {successes}/3 modelos com download e descodificação GRIB2.")
sys.exit(0 if successes == 3 else 1)
