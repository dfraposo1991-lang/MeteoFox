#!/usr/bin/env python3
"""Isolated access probe for ECMWF IFS/AIFS, NOAA GFS and DWD ICON.
Downloads and decodes 2m-temperature GRIB2 fields, recording Area B coverage.
No MeteoFox production data is touched.
"""
import csv, datetime as dt, hashlib, json, math, pathlib, sys, time, urllib.parse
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
                            "typeOfLevel", "level", "stepType", "startStep", "endStep", "stepRange",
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


def export_area_b_csv(path, output_path, latitudes=None, longitudes=None):
    """Export the decoded 2m-temperature values whose cell centres lie in Area B."""
    with path.open("rb") as f:
        gid = codes_grib_new_from_file(f)
        if gid is None:
            raise RuntimeError(f"Sem mensagem GRIB2 em {path.name}")
        try:
            values = codes_get_array(gid, "values")
            if latitudes is None:
                latitudes = codes_get_array(gid, "latitudes")
            if longitudes is None:
                longitudes = codes_get_array(gid, "longitudes")
        finally:
            codes_release(gid)
    if not (len(values) == len(latitudes) == len(longitudes)):
        raise RuntimeError(
            f"Dimensões incompatíveis ao exportar Área B: "
            f"values={len(values)}, lat={len(latitudes)}, lon={len(longitudes)}"
        )
    output_path.parent.mkdir(parents=True, exist_ok=True)
    selected = []
    with output_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["latitude", "longitude", "temperature_2m_K", "temperature_2m_C"])
        for lat, lon, value in zip(latitudes, longitudes, values):
            lat, lon, value = float(lat), ((float(lon) + 180) % 360) - 180, float(value)
            if (AREA["south"] <= lat <= AREA["north"]
                    and AREA["west"] <= lon <= AREA["east"]
                    and math.isfinite(value)):
                celsius = value - 273.15
                writer.writerow([f"{lat:.6f}", f"{lon:.6f}", f"{value:.3f}", f"{celsius:.3f}"])
                selected.append(celsius)
    if not selected:
        raise RuntimeError("A exportação da Área B não produziu pontos válidos.")
    return {
        "file": str(output_path),
        "points": len(selected),
        "temperature_C_min": round(min(selected), 2),
        "temperature_C_max": round(max(selected), 2),
        "temperature_C_mean": round(sum(selected) / len(selected), 2),
        "bytes": output_path.stat().st_size,
    }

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
            result["area_b_extract"] = export_area_b_csv(
                target, OUT / f"aifs_{run:%Y%m%d%H}_area_b_2t.csv"
            )
            result["download_seconds"] = round(time.time()-start, 1)
            result["resolution_note"] = "AIFS Single Open Data: 0.25° (original)"
            return result
        except Exception as e:
            errors.append(f"{run:%Y-%m-%d %H}Z: {type(e).__name__}: {e}")
            target.unlink(missing_ok=True)
    raise RuntimeError("Nenhum ciclo AIFS foi descarregado. " + " | ".join(errors[-4:]))


def attempt_ifs():
    errors = []
    aifs_cycle = report.get("models", {}).get("aifs_single", {}).get("cycle")
    gfs_cycle = report.get("models", {}).get("gfs", {}).get("cycle")
    preferred_run = None
    if aifs_cycle and aifs_cycle == gfs_cycle:
        preferred_run = dt.datetime.strptime(aifs_cycle, "%Y-%m-%dT%HZ").replace(tzinfo=dt.timezone.utc)
    candidate_runs = ([preferred_run] if preferred_run else [])
    candidate_runs += [r for r in cycles()[:8] if r != preferred_run]
    for run in candidate_runs:
        target = OUT / f"ifs_{run:%Y%m%d%H}_f006_2t_0p1.grib2"
        try:
            client = Client(source="ecmwf", model="ifs", resol="0p1")
            start = time.time()
            client.retrieve(date=run.strftime("%Y%m%d"), time=run.hour,
                            stream="oper", type="fc", levtype="sfc",
                            param="2t", step=6, target=str(target))
            result = inspect_grib(target, "ECMWF IFS 0.1°", run)
            result["area_b_extract"] = export_area_b_csv(
                target, OUT / f"ifs_{run:%Y%m%d%H}_area_b_2t_0p1.csv"
            )
            result["download_seconds"] = round(time.time()-start, 1)
            result["resolution_note"] = "ECMWF IFS Open Data: 0.1° (single-level fields)"
            return result
        except Exception as e:
            errors.append(f"{run:%Y-%m-%d %H}Z: {type(e).__name__}: {e}")
            target.unlink(missing_ok=True)
    raise RuntimeError("Nenhum ciclo IFS 0.1° foi descarregado. " + " | ".join(errors[-4:]))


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
            result["area_b_extract"] = export_area_b_csv(
                target, OUT / f"gfs_{run:%Y%m%d%H}_area_b_2t.csv"
            )
            result["download_seconds"] = round(time.time()-start, 1)
            result["requested_area"] = AREA
            return result
        except Exception as e:
            errors.append(f"{run:%Y-%m-%d %H}Z: {type(e).__name__}: {e}")
            target.unlink(missing_ok=True)
    raise RuntimeError("Nenhum ciclo GFS foi descarregado. " + " | ".join(errors[-4:]))


def read_icon_coordinate_field(path):
    """Read one ICON CLAT/CLON field; coordinates are stored as field values."""
    with path.open("rb") as f:
        gid = codes_grib_new_from_file(f)
        if gid is None:
            raise RuntimeError(f"Sem mensagem GRIB2 em {path.name}")
        try:
            values = codes_get_array(gid, "values")
            try:
                grid_uuid = str(codes_get(gid, "uuidOfHGrid"))
            except Exception:
                grid_uuid = None
            try:
                short_name = str(codes_get(gid, "shortName"))
            except Exception:
                short_name = None
            return values, grid_uuid, short_name
        finally:
            codes_release(gid)

def attempt_icon():
    errors = []
    # Prefer the common AIFS/GFS cycle so the three models can be compared
    # at identical valid times whenever DWD has that ICON cycle available.
    aifs_cycle = report.get("models", {}).get("aifs_single", {}).get("cycle")
    gfs_cycle = report.get("models", {}).get("gfs", {}).get("cycle")
    preferred_run = None
    if aifs_cycle and aifs_cycle == gfs_cycle:
        preferred_run = dt.datetime.strptime(aifs_cycle, "%Y-%m-%dT%HZ").replace(tzinfo=dt.timezone.utc)
    candidate_runs = ([preferred_run] if preferred_run else [])
    candidate_runs += [r for r in cycles()[:8] if r != preferred_run]
    for run in candidate_runs:
        run_id = run.strftime("%Y-%m-%dT%H:00")
        directory = (
            "https://opendata.dwd.de/weather/nwp/v1/m/icon/"
            f"p/T_2M/r/{run_id}/s/"
        )
        url = directory + "PT006H00M.grib2"
        target = OUT / f"icon_global_{run:%Y%m%d%H}_f006_2t.grib2"
        try:
            start = time.time()
            response = session.get(url, timeout=(20, 180))
            response.raise_for_status()
            if not response.content.startswith(b"GRIB"):
                raise RuntimeError(
                    f"Previsão ICON não é GRIB2: {len(response.content)} bytes; "
                    f"Content-Type={response.headers.get('Content-Type')}; URL={response.url}"
                )
            target.write_bytes(response.content)
            result = inspect_grib(target, "DWD ICON Global", run)
            field = result["fields"][0]
            expected_points = field["numberOfPoints"]
            with target.open("rb") as forecast_file:
                forecast_gid = codes_grib_new_from_file(forecast_file)
                if forecast_gid is None:
                    raise RuntimeError("Não foi possível reler a mensagem ICON.")
                try:
                    try:
                        forecast_uuid = str(codes_get(forecast_gid, "uuidOfHGrid"))
                    except Exception:
                        forecast_uuid = None
                finally:
                    codes_release(forecast_gid)

            # ICON's unstructured grid stores cell-centre coordinates in separate
            # invariant CLAT/CLON fields. Try the forecast cycle first, then recent
            # available cycles; only accept a pair with matching point counts.
            coordinate_pair = None
            coordinate_errors = []
            coordinate_runs = [run] + [r for r in cycles()[:8] if r != run]
            for coord_run in coordinate_runs:
                coord_id = coord_run.strftime("%Y-%m-%dT%H:00")
                base = "https://opendata.dwd.de/weather/nwp/v1/m/icon/p/"
                clat_path = OUT / f"icon_clat_{coord_run:%Y%m%d%H}.grib2"
                clon_path = OUT / f"icon_clon_{coord_run:%Y%m%d%H}.grib2"
                try:
                    for short_name, path in (("CLAT", clat_path), ("CLON", clon_path)):
                        coord_url = (
                            base + short_name + f"/r/{coord_id}/s/PT000H00M.grib2"
                        )
                        if not path.exists():
                            coord_response = session.get(coord_url, timeout=(20, 180))
                            coord_response.raise_for_status()
                            if not coord_response.content.startswith(b"GRIB"):
                                raise RuntimeError(
                                    f"{short_name} não é GRIB2 ({len(coord_response.content)} bytes)"
                                )
                            path.write_bytes(coord_response.content)
                    lat_values, lat_uuid, lat_name = read_icon_coordinate_field(clat_path)
                    lon_values, lon_uuid, lon_name = read_icon_coordinate_field(clon_path)
                    if len(lat_values) != expected_points or len(lon_values) != expected_points:
                        raise RuntimeError(
                            f"Dimensão CLAT/CLON ({len(lat_values)}/{len(lon_values)}) "
                            f"não coincide com previsão ({expected_points})"
                        )
                    if lat_uuid and lon_uuid and lat_uuid != lon_uuid:
                        raise RuntimeError("UUID de grelha CLAT e CLON não coincidem")
                    if forecast_uuid and lat_uuid and forecast_uuid != lat_uuid:
                        raise RuntimeError("UUID da grelha de previsão não coincide com CLAT")
                    coordinate_pair = (
                        lat_values, lon_values, coord_run, lat_uuid or lon_uuid,
                        clat_path, clon_path
                    )
                    break
                except Exception as coord_error:
                    coordinate_errors.append(
                        f"{coord_run:%Y-%m-%d %H}Z: {type(coord_error).__name__}: {coord_error}"
                    )
                    clat_path.unlink(missing_ok=True)
                    clon_path.unlink(missing_ok=True)

            if coordinate_pair is None:
                raise RuntimeError(
                    "Previsão GRIB2 descodificada, mas não foi possível associar "
                    "coordenadas CLAT/CLON: " + " | ".join(coordinate_errors[-4:])
                )

            lats, lons, coord_run, coord_uuid, clat_path, clon_path = coordinate_pair
            norm_lons = [((float(x) + 180) % 360) - 180 for x in lons]
            lat_min, lat_max = float(min(lats)), float(max(lats))
            lon_min, lon_max = float(min(norm_lons)), float(max(norm_lons))
            inside = [
                1 for lat, lon in zip(lats, norm_lons)
                if AREA["south"] <= lat <= AREA["north"]
                and AREA["west"] <= lon <= AREA["east"]
            ]
            field.update({
                "coordinate_source": "DWD ICON Global CLAT/CLON GRIB2",
                "coordinate_cycle": coord_run.strftime("%Y-%m-%dT%HZ"),
                "uuidOfHGrid": forecast_uuid,
                "coordinate_uuidOfHGrid": coord_uuid,
                "lat_min": lat_min,
                "lat_max": lat_max,
                "lon_min": lon_min,
                "lon_max": lon_max,
                "area_b_intersects": bool(inside),
                "area_b_points": len(inside),
                "area_b": AREA,
            })
            field.pop("coordinate_check_error", None)
            result["area_b_extract"] = export_area_b_csv(
                target, OUT / f"icon_global_{run:%Y%m%d%H}_area_b_2t.csv",
                latitudes=lats, longitudes=lons
            )
            result["coordinate_files"] = {
                "CLAT": {"file": str(clat_path), "bytes": clat_path.stat().st_size},
                "CLON": {"file": str(clon_path), "bytes": clon_path.stat().st_size},
            }
            result["grid_note"] = (
                "Grelha ICON Global não regular; coordenadas dos centros das células "
                "associadas por CLAT/CLON e filtradas diretamente para a Área B."
            )
            result["download_seconds"] = round(time.time()-start, 1)
            result["source_url"] = url
            return result
        except Exception as e:
            errors.append(f"{run:%Y-%m-%d %H}Z: {type(e).__name__}: {e}")
            target.unlink(missing_ok=True)
    raise RuntimeError("Nenhum ciclo ICON foi validado na Área B. " + " | ".join(errors[-4:]))

report = {
    "created_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
    "area_b": AREA,
    "purpose": "Acesso de leitura e descodificação; não publica nem altera dados MeteoFox.",
    "models": {}
}
for key, fn in (("aifs_single", attempt_aifs), ("gfs", attempt_gfs), ("ifs", attempt_ifs), ("icon_global", attempt_icon)):
    try:
        report["models"][key] = {"status": "success", **fn()}
    except Exception as e:
        report["models"][key] = {"status": "failed", "error": str(e)}
        print(f"\n[{key}] FALHOU: {e}", flush=True)
    else:
        m = report["models"][key]
        print(f"\n[{key}] OK — {m['cycle']} — {m['bytes']} bytes — {m['grib_messages']} mensagem(ns)", flush=True)


def export_generic_area_b(path, output_path, latitudes=None, longitudes=None, message_index=0):
    """Export one selected GRIB message to a coordinate/value CSV for Area B."""
    with path.open("rb") as f:
        gid = None
        for _ in range(message_index + 1):
            if gid is not None:
                codes_release(gid)
            gid = codes_grib_new_from_file(f)
            if gid is None:
                raise RuntimeError(
                    f"Mensagem GRIB2 {message_index + 1} inexistente em {path.name}"
                )
        try:
            values = codes_get_array(gid, "values")
            if latitudes is None:
                latitudes = codes_get_array(gid, "latitudes")
            if longitudes is None:
                longitudes = codes_get_array(gid, "longitudes")
            metadata = {}
            for key in ("shortName", "name", "units", "typeOfLevel", "level",
                        "stepType", "startStep", "endStep", "stepRange",
                        "forecastTime", "dataDate", "dataTime"):
                try:
                    metadata[key] = codes_get(gid, key)
                except Exception:
                    pass
        finally:
            if gid is not None:
                codes_release(gid)
    if not (len(values) == len(latitudes) == len(longitudes)):
        raise RuntimeError(
            f"Dimensões incompatíveis em {path.name}: "
            f"values={len(values)}, lat={len(latitudes)}, lon={len(longitudes)}"
        )
    output_path.parent.mkdir(parents=True, exist_ok=True)
    selected = []
    with output_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["latitude", "longitude", "value"])
        for lat, lon, value in zip(latitudes, longitudes, values):
            lat = float(lat)
            lon = ((float(lon) + 180) % 360) - 180
            value = float(value)
            if (AREA["south"] <= lat <= AREA["north"]
                    and AREA["west"] <= lon <= AREA["east"]
                    and math.isfinite(value)):
                writer.writerow([f"{lat:.6f}", f"{lon:.6f}", f"{value:.6f}"])
                selected.append(value)
    if not selected:
        raise RuntimeError(f"{path.name}: nenhum ponto válido na Área B.")
    return {
        "file": str(output_path),
        "points": len(selected),
        "minimum": round(min(selected), 4),
        "maximum": round(max(selected), 4),
        "mean": round(sum(selected) / len(selected), 4),
        "metadata": metadata,
        "bytes": output_path.stat().st_size,
        "values_sha256": hashlib.sha256(values.tobytes()).hexdigest(),
    }


def download_additional_fields(report, run):
    """Download wind, gust/max-wind, precipitation and cloud fields per provider."""
    definitions = {
        "ifs": {
            "provider": "ifs",
            "fields": {
                "wind_u10": ("10u", None, "10 m U wind component"),
                "wind_v10": ("10v", None, "10 m V wind component"),
                "wind_gust": ("10fg", None, "Maximum 10 m wind gust since previous post-processing"),
                "precipitation_total": ("tp", None, "Total precipitation"),
                "cloud_low": ("lcc", None, "Low cloud cover"),
                "cloud_medium": ("mcc", None, "Medium cloud cover"),
                "cloud_high": ("hcc", None, "High cloud cover"),
                "cloud_total": ("tcc", None, "Total cloud cover"),
            },
        },
        "aifs_single": {
            "provider": "aifs",
            "fields": {
                "wind_u10": ("10u", None, "10 m U wind component"),
                "wind_v10": ("10v", None, "10 m V wind component"),
                "wind_gust": ("10fg", None, "Maximum 10 m wind gust since previous post-processing"),
                "precipitation_total": ("tp", None, "Total precipitation"),
                "cloud_low": ("lcc", None, "Low cloud cover"),
                "cloud_medium": ("mcc", None, "Medium cloud cover"),
                "cloud_high": ("hcc", None, "High cloud cover"),
                "cloud_total": ("tcc", None, "Total cloud cover"),
            },
        },
        "gfs": {
            "provider": "gfs",
            "fields": {
                "wind_u10": ("UGRD", "10_m_above_ground", "10 m U wind component"),
                "wind_v10": ("VGRD", "10_m_above_ground", "10 m V wind component"),
                "wind_gust": ("GUST", "surface", "Wind gust"),
                "precipitation_total": ("APCP", "surface", "Total accumulated precipitation"),
                "cloud_total": ("TCDC", "entire_atmosphere", "Total cloud cover"),
                "cloud_low": ("LCDC", "low_cloud_layer", "Low cloud cover"),
                "cloud_medium": ("MCDC", "middle_cloud_layer", "Middle cloud cover"),
                "cloud_high": ("HCDC", "high_cloud_layer", "High cloud cover"),
            },
        },
        "icon_global": {
            "provider": "icon",
            "fields": {
                "wind_u10": ("U_10M", None, "10 m U wind component"),
                "wind_v10": ("V_10M", None, "10 m V wind component"),
                "wind_max10": ("VMAX_10M", None, "10 m maximum wind"),
                "precipitation_total": ("TOT_PREC", None, "Total accumulated precipitation"),
                "cloud_total": ("CLCT", None, "Total cloud cover"),
                "cloud_low": ("CLCL", None, "Low cloud cover"),
                "cloud_medium": ("CLCM", None, "Medium cloud cover"),
                "cloud_high": ("CLCH", None, "High cloud cover"),
            },
        },
    }

    result = {
        "cycle": run.strftime("%Y-%m-%dT%HZ"),
        "forecast_step_hours": 6,
        "area": AREA,
        "models": {},
        "notes": {
            "aifs_gust": "Não consta como variável de rajada na lista oficial AIFS Single Open Data consultada.",
            "icon_wind_max": "VMAX_10M é máximo do vento a 10 m; não assumir equivalência temporal exata com GFS GUST.",
            "precipitation": "Verificar stepType/startStep/endStep em cada GRIB antes de comparar acumulados.",
            "cloud_layers": "A disponibilidade e o significado das camadas devem ser confirmados pelos metadados GRIB.",
        },
    }

    # ICON coordinates are reused from the validated invariant CLAT/CLON files.
    icon_coords = None
    icon_model = report["models"].get("icon_global", {})
    if icon_model.get("status") == "success":
        try:
            coord_files = icon_model["coordinate_files"]
            lats, _, _ = read_icon_coordinate_field(pathlib.Path(coord_files["CLAT"]["file"]))
            lons, _, _ = read_icon_coordinate_field(pathlib.Path(coord_files["CLON"]["file"]))
            icon_coords = (lats, lons)
        except Exception as e:
            result["models"]["icon_global"] = {"status": "failed_coordinates", "error": str(e)}

    for model_key, definition in definitions.items():
        base_status = report["models"].get(model_key, {}).get("status")
        if base_status != "success":
            result["models"][model_key] = {"status": "skipped", "reason": "O teste base do modelo não passou."}
            continue
        model_run = dt.datetime.strptime(report["models"][model_key]["cycle"], "%Y-%m-%dT%HZ").replace(tzinfo=dt.timezone.utc)
        model_result = {"status": "success", "cycle": model_run.strftime("%Y-%m-%dT%HZ"), "fields": {}}
        result["models"][model_key] = model_result
        for field_key, (parameter, level, description) in definition["fields"].items():
            safe_name = f"{model_key}_{field_key}"
            target = OUT / f"{safe_name}_{model_run:%Y%m%d%H}_f006.grib2"
            csv_path = OUT / f"{safe_name}_{model_run:%Y%m%d%H}_area_b.csv"
            try:
                started = time.time()
                if definition["provider"] == "aifs":
                    client = Client(source="ecmwf", model="aifs-single")
                    client.retrieve(
                        date=model_run.strftime("%Y%m%d"), time=model_run.hour,
                        stream="oper", type="fc", param=parameter, step=6,
                        target=str(target)
                    )
                elif definition["provider"] == "ifs":
                    client = Client(source="ecmwf", model="ifs", resol="0p1")
                    client.retrieve(
                        date=model_run.strftime("%Y%m%d"), time=model_run.hour,
                        stream="oper", type="fc", levtype="sfc",
                        param=parameter, step=6, target=str(target)
                    )
                elif definition["provider"] == "gfs":
                    fname = f"gfs.t{model_run:%H}z.pgrb2.0p25.f006"
                    query = {
                        "file": fname,
                        f"lev_{level}": "on",
                        f"var_{parameter}": "on",
                        "subregion": "",
                        "leftlon": "350", "rightlon": "354",
                        "toplat": "42.2", "bottomlat": "36.9",
                        "dir": f"/gfs.{model_run:%Y%m%d}/{model_run:%H}/atmos",
                    }
                    url = "https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_0p25.pl?" + urllib.parse.urlencode(query)
                    response = session.get(url, timeout=(20, 180))
                    response.raise_for_status()
                    if not response.content.startswith(b"GRIB"):
                        raise RuntimeError(
                            f"Resposta não GRIB2 ({len(response.content)} bytes; "
                            f"Content-Type={response.headers.get('Content-Type')}; URL={response.url})"
                        )
                    target.write_bytes(response.content)
                else:
                    url = (
                        "https://opendata.dwd.de/weather/nwp/v1/m/icon/p/"
                        f"{parameter}/r/{model_run:%Y-%m-%dT%H:00}/s/PT006H00M.grib2"
                    )
                    response = session.get(url, timeout=(20, 180))
                    response.raise_for_status()
                    if not response.content.startswith(b"GRIB"):
                        raise RuntimeError(
                            f"Resposta não GRIB2 ({len(response.content)} bytes; "
                            f"Content-Type={response.headers.get('Content-Type')}; URL={response.url})"
                        )
                    target.write_bytes(response.content)

                field_report = inspect_grib(target, model_key, model_run)
                if definition["provider"] == "icon":
                    if icon_coords is None:
                        raise RuntimeError("Coordenadas ICON CLAT/CLON indisponíveis.")
                    coordinates = {"latitudes": icon_coords[0], "longitudes": icon_coords[1]}
                else:
                    coordinates = {}

                # NOAA NOMADS may return more than one GRIB message for a
                # requested parameter/level (notably APCP and cloud layers).
                # Preserve and decode every message instead of rejecting the
                # whole field or silently selecting the first one.
                message_extracts = []
                duplicate_messages = []
                seen_signatures = set()
                for message_index, message_metadata in enumerate(field_report["fields"]):
                    message_csv = csv_path.with_name(
                        csv_path.stem + "_msg" + str(message_index + 1).zfill(2) + csv_path.suffix
                    )
                    extracted = export_generic_area_b(
                        target, message_csv, message_index=message_index, **coordinates
                    )
                    signature = (
                        message_metadata.get("shortName"),
                        message_metadata.get("typeOfLevel"),
                        message_metadata.get("level"),
                        message_metadata.get("stepType"),
                        message_metadata.get("startStep"),
                        message_metadata.get("endStep"),
                        extracted["values_sha256"],
                    )
                    if signature in seen_signatures:
                        duplicate_messages.append({
                            "message_index": message_index + 1,
                            "duplicate_of": next(
                                item["message_index"] for item in message_extracts
                                if item["signature"] == signature
                            ),
                            "reason": "Metadados temporais e valores idênticos.",
                        })
                        message_csv.unlink(missing_ok=True)
                        continue
                    seen_signatures.add(signature)
                    message_extracts.append({
                        "message_index": message_index + 1,
                        "signature": signature,
                        "grib_metadata": message_metadata,
                        "area_b_extract": extracted,
                    })

                if field_key == "precipitation_total":
                    candidates = [
                        item for item in message_extracts
                        if item["grib_metadata"].get("stepType") == "accum"
                        and int(item["grib_metadata"].get("startStep", -1)) == 0
                        and int(item["grib_metadata"].get("endStep", -1)) == 6
                    ]
                    selection_rule = "stepType=accum; startStep=0; endStep=6"
                elif field_key.startswith("cloud_"):
                    candidates = [
                        item for item in message_extracts
                        if item["grib_metadata"].get("stepType") == "instant"
                    ]
                    selection_rule = "stepType=instant; exclude period averages"
                else:
                    candidates = list(message_extracts)
                    selection_rule = "primeira mensagem não duplicada"
                selected = candidates[0] if candidates else None

                for item in message_extracts:
                    item.pop("signature", None)

                model_result["fields"][field_key] = {
                    "status": "success" if selected else "ambiguous",
                    "parameter": parameter,
                    "description": description,
                    "grib": field_report,
                    "message_count": field_report["grib_messages"],
                    "unique_message_count": len(message_extracts),
                    "duplicate_messages": duplicate_messages,
                    "messages": message_extracts,
                    "selected_message_index": selected["message_index"] if selected else None,
                    "selection_rule": selection_rule,
                    "area_b_extract": selected["area_b_extract"] if selected else None,
                    "download_seconds": round(time.time() - started, 2),
                }
            except Exception as e:
                model_result["fields"][field_key] = {
                    "status": "failed",
                    "parameter": parameter,
                    "description": description,
                    "error": f"{type(e).__name__}: {e}",
                }
                target.unlink(missing_ok=True)
                csv_path.unlink(missing_ok=True)

        # Derive scalar 10 m wind speed from the downloaded U/V components.
        try:
            u_info = model_result["fields"]["wind_u10"]
            v_info = model_result["fields"]["wind_v10"]
            if u_info["status"] == "success" and v_info["status"] == "success":
                def read_scalar_csv(info):
                    with pathlib.Path(info["area_b_extract"]["file"]).open(newline="", encoding="utf-8") as f:
                        return {
                            (round(float(row["latitude"]), 6), round(float(row["longitude"]), 6)): float(row["value"])
                            for row in csv.DictReader(f)
                        }
                u_values, v_values = read_scalar_csv(u_info), read_scalar_csv(v_info)
                if set(u_values) != set(v_values):
                    raise RuntimeError("Grelhas U10 e V10 não coincidem.")
                speed_values = [math.hypot(u_values[k], v_values[k]) for k in u_values]
                speed_path = OUT / f"{model_key}_wind_speed_10m_{run:%Y%m%d%H}_area_b.csv"
                with speed_path.open("w", newline="", encoding="utf-8") as f:
                    writer = csv.writer(f)
                    writer.writerow(["latitude", "longitude", "wind_speed_10m_ms"])
                    for key in sorted(u_values):
                        writer.writerow([f"{key[0]:.6f}", f"{key[1]:.6f}", f"{math.hypot(u_values[key], v_values[key]):.6f}"])
                model_result["fields"]["wind_speed_10m_derived"] = {
                    "status": "success",
                    "method": "sqrt(U10^2 + V10^2)",
                    "units": "m/s",
                    "points": len(speed_values),
                    "minimum": round(min(speed_values), 3),
                    "maximum": round(max(speed_values), 3),
                    "mean": round(sum(speed_values) / len(speed_values), 3),
                    "file": str(speed_path),
                }
        except Exception as e:
            model_result["fields"]["wind_speed_10m_derived"] = {
                "status": "failed", "error": f"{type(e).__name__}: {e}"
            }

    return result


def compare_area_b_exports(report):
    """Compare same-cycle Area B CSVs; ICON uses nearest native cell to AIFS nodes."""
    if not all(report["models"].get(k, {}).get("status") == "success"
               for k in ("aifs_single", "gfs", "icon_global")):
        return {"status": "not_run", "reason": "Nem todos os modelos passaram."}

    cycles_by_model = {k: report["models"][k].get("cycle") for k in ("aifs_single", "gfs", "icon_global")}
    if len(set(cycles_by_model.values())) != 1:
        return {
            "status": "not_comparable",
            "reason": "Os ciclos dos três modelos não coincidem; não comparar campos de horas válidas diferentes.",
            "cycles": cycles_by_model,
        }

    def read_rows(key):
        path = pathlib.Path(report["models"][key]["area_b_extract"]["file"])
        with path.open(newline="", encoding="utf-8") as f:
            return [
                {
                    "lat": float(row["latitude"]),
                    "lon": float(row["longitude"]),
                    "temp": float(row["temperature_2m_C"]),
                }
                for row in csv.DictReader(f)
            ]

    aifs = read_rows("aifs_single")
    gfs = read_rows("gfs")
    icon = read_rows("icon_global")
    coord_key = lambda p: (round(p["lat"], 6), round(p["lon"], 6))
    aifs_by_coord = {coord_key(p): p["temp"] for p in aifs}
    gfs_by_coord = {coord_key(p): p["temp"] for p in gfs}
    if set(aifs_by_coord) != set(gfs_by_coord):
        raise RuntimeError("AIFS e GFS não têm os mesmos pontos na grelha da Área B.")

    def metrics(differences):
        return {
            "bias_C": round(sum(differences) / len(differences), 3),
            "mae_C": round(sum(abs(x) for x in differences) / len(differences), 3),
            "rmse_C": round(math.sqrt(sum(x*x for x in differences) / len(differences)), 3),
            "max_abs_difference_C": round(max(abs(x) for x in differences), 3),
            "points_compared": len(differences),
        }

    gfs_minus_aifs = [
        gfs_by_coord[k] - aifs_by_coord[k] for k in aifs_by_coord
    ]

    # Spherical haversine distance avoids longitude wrap-around issues.
    earth_radius_km = 6371.0
    icon_minus_aifs = []
    nearest_distances = []
    for point in aifs:
        best_distance = None
        best_icon = None
        p_lat = math.radians(point["lat"])
        for candidate in icon:
            c_lat = math.radians(candidate["lat"])
            d_lat = c_lat - p_lat
            d_lon = math.radians(candidate["lon"] - point["lon"])
            h = (math.sin(d_lat / 2) ** 2
                 + math.cos(p_lat) * math.cos(c_lat) * math.sin(d_lon / 2) ** 2)
            distance = 2 * earth_radius_km * math.asin(math.sqrt(min(1.0, h)))
            if best_distance is None or distance < best_distance:
                best_distance, best_icon = distance, candidate
        nearest_distances.append(best_distance)
        icon_minus_aifs.append(best_icon["temp"] - point["temp"])

    return {
        "status": "success",
        "valid_cycle": report["models"]["aifs_single"]["cycle"],
        "forecast_step_hours": 6,
        "gfs_minus_aifs_same_grid": metrics(gfs_minus_aifs),
        "icon_minus_aifs_nearest_cell": {
            **metrics(icon_minus_aifs),
            "nearest_cell_distance_km_mean": round(sum(nearest_distances) / len(nearest_distances), 2),
            "nearest_cell_distance_km_max": round(max(nearest_distances), 2),
            "method": "Nearest ICON native cell to each AIFS 0.25° point; diagnostic only.",
        },
        "caution": "Diferenças entre modelos, não validação contra observações.",
    }

report["area_b_additional_fields"] = download_additional_fields(report, cycles()[0])
report["area_b_comparison"] = compare_area_b_exports(report)
(OUT / "report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
successes = sum(v.get("status") == "success" for v in report["models"].values())
print(f"\nRESULTADO: {successes}/4 modelos com download e descodificação GRIB2.")
sys.exit(0 if successes >= 3 else 1)
