#!/usr/bin/env python3
"""Keep one validated Area B cycle and one pending cycle per experimental model."""

import argparse
import datetime as dt
import json
from pathlib import Path
import shutil
import time

from requests import RequestException

import test_model_access_probe as access
import test_model_multifield_series as series


STATE = Path("model_probe/recovery")
CYCLE_FORMAT = "%Y-%m-%dT%HZ"


def read_json(path, default=None):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def forecast_hours(model, cycle):
    step = 6 if model == "aifs_single" else 3
    return [cycle + dt.timedelta(hours=lead) for lead in range(12 if step == 6 else 9, 55, step)]


def required_fields(model):
    base = (*series.DEFS[model]["fields"], "wind_speed_10m_derived")
    return base if model == "aifs_single" else (*base, "precipitation_3h")


def missing_fields(model, cycle, entry):
    if model == "gfs" and entry.get("rain_source") != "gfs_hourly_A":
        yield "gfs_hourly_A"
    required = required_fields(model)
    for valid in forecast_hours(model, cycle):
        key = valid.strftime(CYCLE_FORMAT)
        fields = entry.get("steps", {}).get(key, {}).get("fields", {})
        for field in required:
            data = fields.get(field, {})
            if data.get("status") != "success" or not Path(data["file"]).is_file():
                yield f"{key}/{field}"


def pending_models(models, cycle):
    stamp = cycle.strftime(CYCLE_FORMAT)
    for model in models:
        directory = STATE / model
        current = read_json(directory / "current" / "entry.json", {})
        status = read_json(directory / "status.json", {})
        valid = current.get("cycle", "")
        if stamp < valid or stamp < status.get("candidate_cycle", ""):
            continue
        if stamp != valid or any(missing_fields(model, cycle, current)):
            yield model


def promote(directory, pending, entry):
    """Update references only after the entire model cycle has been validated."""
    current = directory / "current"
    files = set()
    for step in entry["steps"].values():
        for field in step["fields"].values():
            name = Path(field["file"]).name
            files.add(name)
            if "_wind_max10_" in name:
                files.add(name.replace("_area_b.csv", "_islands.csv"))
            field["file"] = str(current / name)
    for path in pending.iterdir():
        if path.name not in files:
            path.unlink()
    write_json(pending / "entry.json", entry)
    shutil.rmtree(current, ignore_errors=True)
    pending.rename(current)


def collect_pending(model, cycle, pending):
    series.OUT = pending
    series.SHARED_ROOT = pending.parent / "shared"
    import avisos_shared
    avisos_shared.prune(series.SHARED_ROOT, cycle)
    stamp = cycle.strftime(CYCLE_FORMAT)
    entry = read_json(pending / "entry.json", {"cycle": stamp, "status": "success", "steps": {}})
    final_rain = pending / f"{model}_{cycle:%Y%m%d%H}_f054_precipitation_total.grib2"
    final_status = entry["steps"].get(forecast_hours(model, cycle)[-1].strftime(CYCLE_FORMAT), {})
    final_field = final_status.get("fields", {}).get("precipitation_total", {})
    if model != "gfs" and not final_rain.is_file() and not (
        final_field.get("status") == "success" and Path(final_field["file"]).is_file()
    ):
        series.download(model, cycle, 54, "precipitation_total", final_rain, attempts=1)

    icon_coords = None
    if model == "icon_global":
        coords_file = pending / "coordinates.json"
        coords = read_json(coords_file)
        if coords is None:
            access.OUT = pending
            coords = access.attempt_icon(cycle, attempts=1)["coordinate_files"]
            write_json(coords_file, coords)
        try:
            avisos_shared.capture_icon_coordinates(series.SHARED_ROOT, coords)
        except Exception as exc:
            print(f"Partilha coordenadas ICON: {exc}", flush=True)
        icon_coords = series.read_icon_coords({"models": {model: {"coordinate_files": coords}}})

    entry = series.collect_model(model, cycle, forecast_hours(model, cycle), icon_coords, entry, attempts=1)
    if model == "gfs":
        import gfs_hourly
        write_json(pending / "entry.json", entry)
        gfs_hourly.regional_fields(cycle, pending, entry)
    elif model != "aifs_single":
        for step in entry["steps"].values():
            fields = step["fields"]
            current = fields.get("precipitation_3h", {})
            if current.get("status") == "success" and Path(current["file"]).is_file():
                continue
            try:
                fields["precipitation_3h"] = series.collect_precipitation_3h(
                    model, cycle, step["lead_hours"], icon_coords, attempts=1
                )
            except Exception as error:
                fields["precipitation_3h"] = {"status": "failed", "error": str(error)}
    # Capture any existing sources (including prefetch +54 and +6 baseline).
    for path in pending.glob("*precipitation_*.grib2"):
        if model != "gfs":
            series.share_precipitation(model, cycle, path)
    write_json(pending / "entry.json", entry)
    coordinate_files = {Path(value["file"]) for value in (read_json(pending / "coordinates.json") or {}).values()}
    for path in pending.glob("*.grib2"):
        if path not in coordinate_files:
            path.unlink()
    return entry


def collect_lpi_optional(directory, cycle):
    try:
        from icon_eu_lpi import collect_optional
        collect_optional(directory, cycle)
    except Exception as exc:
        print(f"ICON-EU LPI pending: {exc}", flush=True)


def recover(model, cycle, *, collect=collect_pending, sleep=time.sleep):
    directory = STATE / model
    directory.mkdir(parents=True, exist_ok=True)
    current = read_json(directory / "current" / "entry.json", {})
    status_file = directory / "status.json"
    previous = read_json(status_file, {})
    stamp = cycle.strftime(CYCLE_FORMAT)

    if stamp < current.get("cycle", "") or stamp < previous.get("candidate_cycle", ""):
        return
    upgrading = stamp == current.get("cycle", "")
    if upgrading and not any(missing_fields(model, cycle, current)):
        if model == "icon_global":
            collect_lpi_optional(directory, cycle)
        return
    pending = directory / "pending"
    first_attempt = previous.get("candidate_cycle") != stamp
    if first_attempt:
        shutil.rmtree(pending, ignore_errors=True)
    pending.mkdir(exist_ok=True)
    if upgrading and not (pending / "entry.json").exists():
        for step in current["steps"].values():
            for field in step["fields"].values():
                source = Path(field["file"])
                destination = pending / source.name
                if source.is_file():
                    shutil.copy2(source, destination)
                    if "_wind_max10_" in source.name:
                        islands = source.with_name(source.name.replace("_area_b.csv", "_islands.csv"))
                        if islands.exists():
                            shutil.copy2(islands, pending / islands.name)
                field["file"] = str(destination)
        write_json(pending / "entry.json", current)
    status = {
        "candidate_cycle": stamp,
        "valid_cycle": current.get("cycle"),
        "attempts": 0 if first_attempt else previous["attempts"],
    }
    # Finish the three initial attempts even if a previous run stopped midway.
    attempts = max(1, 3 - status["attempts"])
    for index in range(attempts):
        if index:
            sleep(300)
        status["attempts"] += 1
        status["last_attempt_utc"] = dt.datetime.now(dt.timezone.utc).isoformat()
        try:
            entry = collect(model, cycle, pending)
            missing = list(missing_fields(model, cycle, entry))
            if not missing:
                if model == "icon_global":
                    # Never re-request a field or block B if A is incomplete.
                    try:
                        import icon_area_a
                        icon_area_a.publish(pending, cycle)
                    except Exception as exc:
                        print(f"::warning::ICON A conservada — {exc}")
                promote(directory, pending, entry)
                status.update(valid_cycle=stamp, state="validated")
                write_json(status_file, status)
                print(f"{model}: ciclo {stamp} validado.", flush=True)
                if model == "icon_global":
                    collect_lpi_optional(directory, cycle)
                return
            status.update(state="pending", missing=missing)
        except (RuntimeError, ValueError, OSError, RequestException) as error:
            status.update(state="pending", error=str(error))
        write_json(status_file, status)
        detail = status.get("error") or f"{len(status['missing'])} campos em falta"
        print(f"{model}: {stamp} pendente, tentativa {status['attempts']} · {detail}", flush=True)
        status.pop("error", None)
        status.pop("missing", None)


def bundle():
    models = {}
    statuses = {}
    for model in series.DEFS:
        directory = STATE / model
        statuses[model] = read_json(directory / "status.json", {"state": "unavailable"})
        models[model] = read_json(directory / "current" / "entry.json", {
            "status": "unavailable", "steps": {},
        })
    cycle, products, errors = series.load_published_ifs()
    data = {"models": models}
    if cycle is not None:
        series.populate_ifs(cycle, products, forecast_hours("ifs", cycle), data, {})
    else:
        models["ifs"] = {"status": "unavailable", "reason": str(errors), "steps": {}}
    data["display_valid_times"] = sorted({key for entry in models.values() for key in entry["steps"]})
    data["recovery"] = statuses
    series.OUT.mkdir(parents=True, exist_ok=True)
    write_json(series.OUT / "manifest.json", data)
    write_json(series.ROOT / "report.json", {"models": {
        key: {"cycle": entry.get("cycle"), "status": entry["status"]} for key, entry in models.items()
    }})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", choices=(*series.DEFS, "bundle", "pending"))
    parser.add_argument("--cycle", type=lambda stamp: dt.datetime.strptime(stamp, CYCLE_FORMAT).replace(tzinfo=dt.timezone.utc))
    parser.add_argument("--models", type=json.loads, default=list(series.DEFS))
    args = parser.parse_args()
    if args.model == "bundle":
        bundle()
    elif args.model == "pending":
        print(json.dumps(list(pending_models(args.models, args.cycle or access.latest_cycle()))))
    else:
        recover(args.model, args.cycle or access.latest_cycle())


if __name__ == "__main__":
    main()
