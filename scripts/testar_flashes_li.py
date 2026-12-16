"""Read one recent authenticated EUMETSAT LI Flash product in a temporary directory."""
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from zipfile import ZipFile, is_zipfile

import eumdac
import netCDF4
import numpy as np


COLLECTION = "EO:EUM:DAT:0691"
REQUIRED = ("flash_id", "flash_time", "latitude", "longitude")
OPTIONAL = ("flash_duration", "flash_footprint", "number_of_events", "number_of_groups",
            "radiance", "flash_filter_confidence", "l1b_geolocation_warning", "l1b_radiometric_warning")


def inspect(path):
    with netCDF4.Dataset(path) as nc:
        if not all(name in nc.variables for name in REQUIRED):
            return None
        fields = {name: nc[name][:] for name in REQUIRED}
        if not fields["latitude"].size:
            return None
        if not all(v.ndim == 1 and v.shape == fields["flash_id"].shape for v in fields.values()):
            raise ValueError("Campos por flash com dimensões incompatíveis.")
        latitude = fields["latitude"]
        longitude = fields["longitude"]
        mask = np.logical_or.reduce([np.ma.getmaskarray(f) for f in fields.values()])
        valid = (~mask & np.isfinite(latitude.data) & np.isfinite(longitude.data)
                 & np.isfinite(fields["flash_time"].data)
                 & (abs(latitude.data) <= 90) & (abs(longitude.data) <= 180))
        if not valid.any():
            return None
        regional = (valid & (latitude.data >= 29) & (latitude.data <= 44)
                    & (longitude.data >= -33) & (longitude.data <= -6))
        i = int(np.flatnonzero(regional if regional.any() else valid)[0])
        stamp = nc["flash_time"]
        time = netCDF4.num2date(fields["flash_time"][i], stamp.units,
                               getattr(stamp, "calendar", "standard"))
        result = {
            "ficheiro": path.name,
            "formato": nc.data_model,
            "periodo_inicio": getattr(nc, "time_coverage_start", None),
            "periodo_fim": getattr(nc, "time_coverage_end", None),
            "registos": int(latitude.size),
            "registos_com_coordenadas_hora_e_id": int(valid.sum()),
            "registos_janela_portugal_atlantico": int(regional.sum()),
            "amostra": {"flash_id": int(fields["flash_id"][i]),
                        "hora_utc": time.isoformat() + "Z",
                        "latitude": round(float(latitude[i]), 4),
                        "longitude": round(float(longitude[i]), 4)},
            "campos": {},
        }
        for name in (*REQUIRED, *OPTIONAL):
            if name in nc.variables:
                var = nc[name]
                meta = {"unidade": getattr(var, "units", None), "tipo": str(var.dtype)}
                if name in OPTIONAL and var.shape == latitude.shape:
                    value = var[i]
                    if not np.ma.is_masked(value) and np.isfinite(value):
                        result["amostra"][name] = float(value)
                result["campos"][name] = meta
        return result


def read_product(product, directory):
    zip_path = directory / "produto.zip"
    with product.open() as stream, zip_path.open("wb") as target:
        shutil.copyfileobj(stream, target)
    if is_zipfile(zip_path):
        with ZipFile(zip_path) as archive:
            members = [name for name in archive.namelist()
                       if name.lower().endswith(".nc") and "BODY" in name.upper()]
            for member in members:
                src = directory / Path(member).name
                with archive.open(member) as stream, src.open("wb") as target:
                    shutil.copyfileobj(stream, target)
                result = inspect(src)
                src.unlink()
                if result:
                    return result, zip_path.stat().st_size
    else:
        result = inspect(zip_path)
        if result:
            return result, zip_path.stat().st_size
    return None, zip_path.stat().st_size


def main():
    keys = tuple(os.environ.get(name) for name in ("EUMETSAT_CONSUMER_KEY", "EUMETSAT_CONSUMER_SECRET"))
    if not all(keys):
        raise SystemExit("Credenciais EUMETSAT em falta no runner.")
    now = datetime.now(timezone.utc)
    try:
        collection = eumdac.DataStore(eumdac.AccessToken(keys)).get_collection(COLLECTION)
        products = sorted(collection.search(dtstart=now-timedelta(hours=2), dtend=now),
                          key=str, reverse=True)
    except Exception as exc:
        response = getattr(exc, "response", None)
        print(f"Erro na pesquisa autenticada: {type(exc).__name__} (HTTP {getattr(response, 'status_code', 'n/d')}).")
        return 1
    print(f"Coleção {COLLECTION}: {len(products)} produtos recentes.", flush=True)
    for product in products[:5]:
        try:
            with TemporaryDirectory() as tmp:
                result, size = read_product(product, Path(tmp))
            print(f"{product}: descarregados {size} bytes.", flush=True)
            if result:
                print(json.dumps(result, ensure_ascii=False), flush=True)
                return 0
            print("Sem uma amostra de flashes utilizável neste produto.", flush=True)
        except Exception as exc:
            response = getattr(exc, "response", None)
            print(f"{product}: {type(exc).__name__} (HTTP {getattr(response, 'status_code', 'n/d')}).", flush=True)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
