"""Build the rolling MeteoFox observations catalogue from OPERA and MTG LI."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import gzip
import json
import math
import os
from pathlib import Path
import re
import shutil
from tempfile import TemporaryDirectory
from urllib.parse import quote, urlencode
from urllib.request import urlopen
import xml.etree.ElementTree as ET
from zipfile import ZipFile

from check import radar_frame, li_frame

import h5py
import netCDF4
import numpy as np
from pyproj import CRS, Transformer
from rasterio.transform import from_bounds, from_origin
from rasterio.warp import Resampling, reproject

OPERA_ENDPOINTS = (("primary", "https://s3.r1.cloud.eumetsat.int/openradar-24h"), ("backup", "https://object-store.os-api.cci1.ecmwf.int/openradar-24h-backup"))
LI_COLLECTION = "EO:EUM:DAT:0691"
# OPERA NIMBUS RATE/ACRR composite covers the pan-European domain.
# Approximate corners: 70N 30W, 70N 50E, 32N 15W, 32N 30E.
BOUNDS = [[32, -30], [70, 50]]
LI_BOUNDS = [[27, -36], [51, 7]]
MERCATOR = CRS.from_epsg(3857)
PROJECT = Transformer.from_crs(4326, MERCATOR, always_xy=True)
LEFT, BOTTOM = PROJECT.transform(BOUNDS[0][1], BOUNDS[0][0])
RIGHT, TOP = PROJECT.transform(BOUNDS[1][1], BOUNDS[1][0])
# A 3 km projected sampling grid keeps the full European domain compact;
# RainViewer remains the high-detail visual radar layer.
GRID_RESOLUTION = 3000
WIDTH = math.ceil((RIGHT - LEFT) / GRID_RESOLUTION)
HEIGHT = math.ceil((TOP - BOTTOM) / GRID_RESOLUTION)
GRID_TRANSFORM = from_bounds(LEFT, BOTTOM, RIGHT, TOP, WIDTH, HEIGHT)
NODATA = np.uint16(65535)
GRID = dict(bounds=BOUNDS, width=WIDTH, height=HEIGHT, scale=0.01, nodata=int(NODATA))
PROFILE_NAME = re.compile(r"OPERA@(\d{8}T\d{4})@0@(RATE|ACRR)\.h5")


def utc(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)


def iso(value):
    return value.isoformat(timespec="seconds").replace("+00:00", "Z")


def entries(day, now):
    """Select the freshest OPERA catalogue; prefer primary on ties."""
    prefix = f"{day:%Y/%m/%d}/OPERA/COMP/"
    catalogues = []
    for priority, (name, base) in enumerate(OPERA_ENDPOINTS):
        query = {"prefix": prefix, "max-keys": 1000}
        try:
            keys_found = []
            while True:
                with urlopen(base + "?" + urlencode(query), timeout=20) as reply:
                    root = ET.parse(reply).getroot()
                error = root.find("{*}Error")
                if error is not None:
                    raise RuntimeError(f"S3 {error.findtext('{*}Code')}: {error.findtext('{*}Message')}")
                keys = [node.text for node in root.findall(".//{*}Key") if node.text]
                keys_found.extend(keys)
                if not keys or root.findtext("{*}IsTruncated") != "true":
                    break
                query["marker"] = root.findtext("{*}NextMarker") or keys[-1]
            products = []
            for key in keys_found:
                match = PROFILE_NAME.fullmatch(key.rsplit("/", 1)[-1])
                if match:
                    stamp, product = match.groups()
                    products.append((datetime.strptime(stamp, "%Y%m%dT%H%M").replace(tzinfo=timezone.utc), product, key))
            latest = max((item[0] for item in products), default=None)
            age = (now - latest).total_seconds() / 60 if latest else None
            print(f"OPERA catálogo {name} {day}: {len(keys_found)} objetos, {len(products)} RATE/ACRR, último={iso(latest) if latest else '—'}, atraso_min={round(age, 1) if age is not None else '—'}", flush=True)
            if products:
                catalogues.append((latest, -priority, name, base, products))
        except Exception as error:
            print(f"OPERA catálogo {name} {day}: {type(error).__name__}: {error}", flush=True)
    if not catalogues:
        raise RuntimeError(f"Catálogo OPERA indisponível nos dois servidores para {day}")
    latest, _, name, base, products = max(catalogues, key=lambda item: (item[0], item[1]))
    print(f"OPERA fonte selecionada {day}: {name}, último={iso(latest)}", flush=True)
    for stamp, product, key in products:
        yield stamp, product, (base, key)


def download_radar(source_ref, destination):
    base, key = source_ref
    with urlopen(base + "/" + quote(key, safe="/@"), timeout=30) as reply, destination.open("wb") as out:
        shutil.copyfileobj(reply, out)


def radar_grid(path, product, stamp):
    with h5py.File(path) as hdf:
        quantity = hdf["dataset1/data1/what"].attrs
        if quantity["quantity"].decode() != product:
            raise ValueError(f"Produto OPERA inesperado: {product}")
        period = hdf["dataset1/what"].attrs
        start, end = [
            datetime.strptime(period[k + "date"].decode() + period[k + "time"].decode(), "%Y%m%d%H%M%S")
            .replace(tzinfo=timezone.utc) for k in ("start", "end")
        ]
        if end != stamp or (product == "ACRR" and end - start != timedelta(hours=1)):
            raise ValueError(f"Período OPERA inesperado: {start}, {end}")
        where = hdf["where"].attrs
        src_crs = CRS.from_user_input(where["projdef"].decode())
        transform = Transformer.from_crs(4326, src_crs, always_xy=True)
        origin = transform.transform(where["UL_lon"], where["UL_lat"])
        src_transform = from_origin(*origin, where["xscale"], where["yscale"])
        raw = hdf["dataset1/data1/data"][:]
        for corner, column, row in (("UR", raw.shape[1], 0), ("LL", 0, raw.shape[0]), ("LR", raw.shape[1], raw.shape[0])):
            actual = transform.transform(where[f"{corner}_lon"], where[f"{corner}_lat"])
            if math.dist(actual, src_transform * (column, row)) > max(where["xscale"], where["yscale"]):
                raise ValueError("Geometria ODIM incompatível com os cantos da grelha.")
        levels = raw.astype(np.float32) * quantity["gain"] + quantity["offset"]
        values = np.full(raw.shape, NODATA, dtype="<u2")
        valid = np.isfinite(levels) & (levels >= 0) & (raw != quantity["nodata"]) & (raw != quantity["undetect"])
        observed = levels[valid]
        rounded = np.rint(observed / GRID["scale"])
        values[valid] = np.clip(rounded, (observed > 0).astype(np.uint8), int(NODATA) - 1).astype("<u2")
        values[raw == quantity["undetect"]] = 0

    result = np.full((HEIGHT, WIDTH), NODATA, dtype="<u2")
    reproject(values, result, src_transform=src_transform, src_crs=src_crs.to_wkt(),
              dst_transform=GRID_TRANSFORM, dst_crs=MERCATOR.to_wkt(),
              src_nodata=int(NODATA), dst_nodata=int(NODATA), resampling=Resampling.nearest)
    return result, start, end


def write_radar(out, stamp, product, source_ref):
    stem = f"{stamp:%Y%m%dT%H%MZ}"
    binary = f"radar-{stem}-{product.lower()}.bin.gz"
    with TemporaryDirectory() as work:
        source = Path(work) / "radar.h5"
        download_radar(source_ref, source)
        samples, period_start, period_end = radar_grid(source, product, stamp)
    pending = out / (binary + ".tmp")
    pending.write_bytes(gzip.compress(samples.tobytes(), compresslevel=5, mtime=0))
    pending.replace(out / binary)
    if product == "RATE":
        return {"rate": binary, "rate_start": iso(period_start), "rate_end": iso(period_end)}
    return {"accumulation": binary,
            "accumulation_start": iso(period_start), "accumulation_end": iso(period_end)}


def radar(out, previous, now, since):
    keys = {}
    for day in sorted({since.date(), now.date()}):
        try:
            for stamp, product, source_ref in entries(day, now):
                if since <= stamp <= now:
                    keys.setdefault(stamp, {})[product] = source_ref
        except Exception as error:
            print(f"OPERA {day}: {type(error).__name__}", flush=True)
    frames = {utc(f["time"]): {k: v for k, v in f.items() if k != "image"} for f in previous if utc(f["time"]) >= since}
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = {}
        for stamp, products in sorted(keys.items()):
            if "RATE" not in products:
                continue
            frame = frames.setdefault(stamp, {"time": iso(stamp)})
            for product, source_ref in products.items():
                fields = (("rate", "rate_start", "rate_end") if product == "RATE"
                          else ("accumulation", "accumulation_start", "accumulation_end"))
                if not (all(name in frame for name in fields) and (out / frame[fields[0]]).is_file()):
                    for name in fields:
                        frame.pop(name, None)
                    jobs[stamp, product] = pool.submit(write_radar, out, stamp, product, source_ref)
        for (stamp, product), job in jobs.items():
            try:
                frames[stamp].update(job.result())
            except (OSError, ValueError, KeyError, RuntimeError) as error:
                print(f"OPERA {iso(stamp)} {product}: {type(error).__name__}: {error}", flush=True)
    valid = [f for _, f in sorted(frames.items())
             if "rate" in f and (out / f["rate"]).is_file()]
    if not valid:
        raise RuntimeError("Nenhuma grelha numérica OPERA RATE válida nos últimos quatro horas.")
    return valid


def atomic_json(path, value):
    pending = path.with_suffix(".tmp")
    pending.write_text(json.dumps(value, separators=(",", ":")), encoding="utf-8")
    pending.replace(path)


def li_interval(product):
    match = re.search(r"_OPE_(\d{14})_(\d{14})_", str(product))
    if not match:
        raise ValueError("Produto LI sem período reconhecível.")
    return tuple(datetime.strptime(value, "%Y%m%d%H%M%S").replace(tzinfo=timezone.utc) for value in match.groups())


def flash_rows(path):
    with netCDF4.Dataset(path) as data:
        time = data["flash_time"]
        epoch = netCDF4.num2date(0, time.units, getattr(time, "calendar", "standard"))
        if not time.units.lower().startswith("seconds since"):
            raise ValueError("Unidade de tempo LI desconhecida.")
        origin = datetime.fromisoformat(epoch.isoformat()).replace(tzinfo=timezone.utc).timestamp()
        arrays = [np.ma.asarray(data[name][:]) for name in ("flash_time", "latitude", "longitude", "flash_id")]
        valid = ~np.logical_or.reduce([np.ma.getmaskarray(array) for array in arrays])
        times, latitude, longitude, identifiers = [array.data for array in arrays]
        valid &= (np.isfinite(times) & np.isfinite(latitude) & np.isfinite(longitude)
                  & (latitude >= LI_BOUNDS[0][0]) & (latitude <= LI_BOUNDS[1][0])
                  & (longitude >= LI_BOUNDS[0][1]) & (longitude <= LI_BOUNDS[1][1]))
        return [[round((origin + float(t)) * 1000), round(float(lat), 4), round(float(lon), 4), int(i)]
                for t, lat, lon, i in zip(times[valid], latitude[valid], longitude[valid], identifiers[valid])]


def write_lightning(out, product, start, end):
    rows = []
    with TemporaryDirectory() as work:
        scratch = Path(work)
        archive = scratch / "li.zip"
        with product.open() as reply, archive.open("wb") as target:
            shutil.copyfileobj(reply, target)
        with ZipFile(archive) as source:
            members = [name for name in source.namelist() if "BODY" in name and name.endswith(".nc")]
            if not members:
                raise ValueError("Produto LI sem ficheiro de flashes.")
            for member in members:
                path = scratch / Path(member).name
                with source.open(member) as reply, path.open("wb") as target:
                    shutil.copyfileobj(reply, target)
                rows.extend(flash_rows(path))
    name = f"flashes-{start:%Y%m%dT%H%M%SZ}.json"
    atomic_json(out / name, {"start": iso(start), "end": iso(end), "flashes": sorted(rows)})
    return {"start": iso(start), "end": iso(end), "file": name}


def lightning(out, previous, now, since):
    import eumdac

    keys = tuple(os.environ.get(key) for key in ("EUMETSAT_CONSUMER_KEY", "EUMETSAT_CONSUMER_SECRET"))
    if not all(keys):
        raise ValueError("Credenciais EUMETSAT em falta.")
    collection = eumdac.DataStore(eumdac.AccessToken(keys)).get_collection(LI_COLLECTION)
    frames = {f["start"]: f.copy() for f in previous if utc(f["end"]) > since and (out / f["file"]).is_file()}
    products = {}
    for product in collection.search(dtstart=since, dtend=now):
        start, end = li_interval(product)
        if since < end <= now and (iso(start) not in products or str(product) > str(products[iso(start)][0])):
            products[iso(start)] = product, start, end
    for key, (product, start, end) in sorted(products.items()):
        if key in frames and utc(frames[key]["end"]) == end:
            continue
        try:
            frames[key] = write_lightning(out, product, start, end)
        except Exception as error:
            print(f"LI {key}: {type(error).__name__}", flush=True)
    return [f for _, f in sorted(frames.items())]


def validated_frames(folder, frames, source):
    """Keep good frames only. A damaged optional ACRR must not discard RATE."""
    result = []
    for frame in frames:
        try:
            if source == "radar":
                frame = {k: v for k, v in frame.items() if k != "image"}
                try:
                    radar_frame(folder, GRID, frame)
                except Exception:
                    frame = {k: v for k, v in frame.items() if not k.startswith("accumulation")}
                    radar_frame(folder, GRID, frame)
            else:
                li_frame(folder, frame)
            result.append(frame)
        except Exception as error:
            print(f"{source}: fotograma rejeitado ({type(error).__name__})", flush=True)
    return result


def frame_files(frames):
    return {value for f in frames for key, value in f.items()
            if key in {"rate", "accumulation", "file"}}


def refresh_source(source, collector, out, stage, previous, now, since, enabled=True):
    """Stage each source separately; never overwrite the fallback on a failed refresh."""
    stage.mkdir()
    previous = validated_frames(out, previous, source)
    for name in frame_files(previous):
        os.link(out / name, stage / name)
    field = "time" if source == "radar" else "end"
    latest = lambda frames: max((utc(frame[field]) for frame in frames), default=None)
    if enabled:
        try:
            fresh = validated_frames(stage, collector(stage, previous, now, since), source)
            # If no newer observation arrived, retain the previous valid snapshot.
            # An equal latest timestamp can still repair missing products/intervals.
            if fresh and (not previous or latest(fresh) >= latest(previous)) and latest(fresh) >= since:
                if fresh != previous and (not previous or latest(fresh) > latest(previous) or set(frame_files(fresh)) - set(frame_files(previous))):
                    return fresh, stage, "updated" if not previous or latest(fresh) > latest(previous) else "retained"
        except Exception as error:
            print(f"{source}: {type(error).__name__}", flush=True)
    return previous, out, "retained" if previous else "unavailable"


def collect(out, now, radar_only=False):
    out.mkdir(parents=True, exist_ok=True)
    source = out / "observations.json"
    previous = json.loads(source.read_text()) if source.exists() else {}
    since = now - timedelta(hours=4)
    old_radar = previous.get("radar", {})
    previous_radar = old_radar.get("frames", []) if old_radar.get("grid") == GRID else []
    previous_li = previous.get("lightning", {}).get("frames", [])
    with TemporaryDirectory(dir=out.parent) as work:
        work = Path(work)
        with ThreadPoolExecutor(max_workers=2) as pool:
            radar_task = pool.submit(refresh_source, "radar", radar, out, work / "radar", previous_radar, now, since)
            li_task = pool.submit(refresh_source, "lightning", lightning, out, work / "li", previous_li, now, since, not radar_only)
            radar_frames, radar_dir, radar_status = radar_task.result()
            li_frames, li_dir, li_status = li_task.result()
        if not radar_frames and not li_frames:
            raise SystemExit("Nenhuma observação válida disponível.")
        keep = {source.name}
        for frames, staged in ((radar_frames, radar_dir), (li_frames, li_dir)):
            names = frame_files(frames)
            if staged != out:
                for name in names:
                    (staged / name).replace(out / name)
            keep.update(names)
        publication = {
            "version": 1,
            "radar": {"grid": GRID, "frames": radar_frames, "status": radar_status},
            "lightning": {"bounds": LI_BOUNDS, "frames": li_frames, "status": li_status},
        }
        atomic_json(source, publication)
        for path in out.iterdir():
            if path.name.startswith(("radar-", "flashes-")) and path.name not in keep:
                path.unlink()
    print(f"OPERA: {radar_status}, {len(radar_frames)} prazos, {sum('accumulation' in f for f in radar_frames)} com acumulado. "
          f"LI: {li_status}, {len(li_frames)} períodos de observação.", flush=True)
    return publication


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--radar-only", action="store_true")
    args = parser.parse_args()
    collect(args.out, datetime.now(timezone.utc), args.radar_only)


if __name__ == "__main__":
    main()
