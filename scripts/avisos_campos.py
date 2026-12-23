"""Recolha local de campos adicionais para avisos, por ciclo UTC e prazo."""

import argparse
import datetime as dt
import json
import pathlib
import tempfile
import urllib.request
from functools import lru_cache

import eccodes as ec
import numpy as np

AREAS = {
    "B": (-10, -6, 36.9, 42.2),
    "acores": (-31.75, -24.5, 36.5, 40),
    "madeira": (-17.75, -16, 32.25, 33.5),
}
MODELS = ("ifs", "aifs-single", "gfs", "icon")


def select(model, area, x, y):
    if model not in MODELS or (model not in ("ifs", "gfs", "icon") and area != "B"):
        raise ValueError("Modelo fora da área autorizada")
    w, e, s, n = AREAS[area]
    return (x >= w - 1e-8) & (x <= e + 1e-8) & (y >= s - 1e-8) & (y <= n + 1e-8)


def read(url, part=None):
    req = urllib.request.Request(url)
    if part:
        start, length = part
        req.add_header("Range", f"bytes={start}-{start+length-1}")
    with urllib.request.urlopen(req, timeout=100) as response:
        if part:
            expected = f"bytes {start}-{start+length-1}/"
            if response.status != 206 or not response.headers.get("Content-Range", "").startswith(expected):
                raise ValueError("Resposta Range não corresponde ao intervalo pedido")
        data = response.read()
        if part and len(data) != length:
            raise ValueError("Campo incompleto")
        return data


def dwd(cycle, field, lead):
    return read(
        f"https://opendata.dwd.de/weather/nwp/v1/m/icon/p/{field}/r/{cycle:%Y-%m-%dT%H:00}/s/PT{lead:03d}H00M.grib2"
    )


@lru_cache(maxsize=1)
def coords(cycle):
    arrays = []
    for field in ["CLON", "CLAT"]:
        g = ec.codes_new_from_message(dwd(cycle, field, 0))
        try:
            values = ec.codes_get_values(g)
            units = ec.codes_get(g, "units").lower()
            if units.startswith("rad"):
                values = np.degrees(values)
            elif not units.startswith("degree"):
                raise ValueError(units)
            arrays.append((ec.codes_get(g, "uuidOfHGrid"), values))
        finally:
            ec.codes_release(g)
    if arrays[0][0] != arrays[1][0]:
        raise ValueError("Grelhas ICON incompatíveis")
    return arrays[0][0], arrays[0][1], arrays[1][1]


FIELDS = {
    "ifs": ("mucape", "tprate", "tp"),
    "aifs-single": ("tp", "cp", "t850", "t700", "t500", "q850", "q700"),
    "gfs": ("PRATE", "CAPE", "ACPCP", "APCP"),
    "icon": ("CAPE_ML", "RAIN_CON", "TOT_PREC"),
}


@lru_cache(maxsize=256)
def index(url):
    # Only successful responses are cached, and only for this process.
    return read(url).decode().splitlines()


def gfs_precipitation_messages(cycle, lead):
    """Original APCP records for both normal 3/6h products and V16D.
    Preserve all windows and order including the duplicate +6 record.
    """
    url = (f"https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{cycle:%Y%m%d}/"
           f"{cycle:%H}/atmos/gfs.t{cycle:%H}z.pgrb2.0p25.f{lead:03d}")
    lines = index(url + ".idx")
    matches = [i for i, line in enumerate(lines) if ":APCP:surface:" in line and "acc fcst" in line]
    if not matches:
        raise ValueError("APCP inexistente")
    for i in matches:
        start = int(lines[i].split(":")[1])
        end = int(lines[i+1].split(":")[1])
        yield read(url, (start, end-start))


def messages(model, cycle, lead, res, fields=None):
    wanted = set(FIELDS[model] if fields is None else fields)
    if not wanted <= set(FIELDS[model]):
        raise ValueError("Campo não autorizado")
    if model == "icon":
        for name in FIELDS[model]:
            if name in wanted:
                yield name, dwd(cycle, name, lead)
    elif model == "gfs":
        url = (
            f"https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{cycle:%Y%m%d}/"
            f"{cycle:%H}/atmos/gfs.t{cycle:%H}z.pgrb2.0p25.f{lead:03d}"
        )
        lines = index(url + ".idx")
        for name, token in {
            "PRATE": f":PRATE:surface:{lead} hour fcst:",
            "CAPE": ":CAPE:180-0 mb above ground:",
            "ACPCP": f":ACPCP:surface:0-{lead} hour acc fcst:",
            "APCP": f":APCP:surface:0-{lead} hour acc fcst:",
        }.items():
            if name not in wanted:
                continue
            tokens = [token]
            # wgrib2 renders whole-day leads in days (e.g. 0-2 day at +48).
            # GRIB step metadata is still checked in hours after decoding.
            if lead % 24 == 0:
                if name in ("ACPCP", "APCP"):
                    tokens.append(f":{name}:surface:0-{lead//24} day acc fcst:")
                elif name == "PRATE":
                    tokens.append(f":PRATE:surface:{lead//24} day fcst:")
            matches = [i for i, line in enumerate(lines) if any(t in line for t in tokens)]
            # GFS supplies two identical-window records at +6; retain the
            # choice made by V16D (the last record), never a different window.
            if lead == 6 and name in ("ACPCP", "APCP"):
                matches = matches[-1:]
            if len(matches) != 1:
                raise ValueError((name, lead, matches))
            i = matches[0]
            start, end = [int(lines[j].split(":")[1]) for j in (i, i + 1)]
            yield name, read(url, (start, end - start))
    else:
        suffix = "-sfc" if res == "0p1" else ""
        url = f"https://storage.googleapis.com/ecmwf-open-data/{cycle:%Y%m%d}/{cycle:%H}z/{model}/{res}/oper/{cycle:%Y%m%d%H}0000-{lead}h-oper-fc{suffix}"
        for row in map(json.loads, index(url + ".index")):
            key = row["param"] + str(row.get("levelist", ""))
            if key in wanted:
                yield key, read(url + ".grib2", (row["_offset"], row["_length"]))
                wanted.remove(key)
        if wanted:
            raise ValueError(wanted)


def collect(root, model, cycle, lead, res):
    areas = ["acores", "madeira"] if model == "ifs" and res == "0p25" else ["B"]
    files = {
        a: root / model / f"{cycle:%Y%m%d%H}" / f"{a}_{res}_{lead:03}.npz"
        for a in areas
    }
    if all(p.exists() for p in files.values()):
        return
    output = {a: {} for a in areas}
    metadata = {}
    for name, data in messages(model, cycle, lead, res):
        g = ec.codes_new_from_message(data)
        try:
            get = lambda k: ec.codes_get(g, k)
            if (get("dataDate"), get("dataTime"), get("endStep")) != (
                int(cycle.strftime("%Y%m%d")),
                cycle.hour * 100,
                lead,
            ):
                raise ValueError("Ciclo ou prazo incorreto")
            if model == "icon":
                uuid, x, y = coords(cycle)
                if uuid != get("uuidOfHGrid"):
                    raise ValueError("Grelha ICON incorreta")
            else:
                x, y = [ec.codes_get_array(g, k) for k in ("longitudes", "latitudes")]
                if (
                    model == "ifs"
                    and abs(
                        get("iDirectionIncrementInDegrees")
                        - float(res.replace("p", "."))
                    )
                    > 1e-6
                ):
                    raise ValueError("Resolução incorreta")
            x = (x + 180) % 360 - 180
            z = ec.codes_get_values(g)
            if get("bitmapPresent"):
                z[z == get("missingValue")] = np.nan
            key = name or f"{get('shortName')}_{get('typeOfLevel')}_{get('startStep')}"
            metadata[key] = {
                k: get(k)
                for k in (
                    "shortName",
                    "units",
                    "startStep",
                    "endStep",
                    "stepType",
                    "typeOfLevel",
                    "level",
                )
            }
            for a, out in output.items():
                mask = select(model, a, x, y)
                if model == "icon" and mask.sum() < 500:
                    raise ValueError("Cobertura ICON insuficiente")
                if not np.isfinite(z[mask]).any():
                    raise ValueError((key, a))
                if out and not (
                    np.array_equal(out["x"], x[mask])
                    and np.array_equal(out["y"], y[mask])
                ):
                    raise ValueError("Grelhas diferentes")
                out.update(x=x[mask], y=y[mask])
                out[key] = z[mask].astype("f4")
        finally:
            ec.codes_release(g)
    print(model, lead, list(metadata), flush=True)
    if not metadata:
        raise ValueError("Sem dados")
    for a, path in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
            np.savez_compressed(tmp, **output[a], metadata=json.dumps(metadata))
        pathlib.Path(tmp.name).replace(path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", choices=MODELS)
    parser.add_argument("cycle", type=lambda x: dt.datetime.strptime(x, "%Y%m%d%H"))
    parser.add_argument("leads", nargs="+", type=int)
    parser.add_argument(
        "--out", type=pathlib.Path, default=pathlib.Path("avisos_local")
    )
    args = parser.parse_args()
    step = {"ifs": 3, "aifs-single": 6}.get(args.model, 1)
    for h in args.leads:
        if h <= 0 or h % step:
            parser.error("Prazo inválido")
        for r in {
            "ifs": ["0p1", "0p25"],
            "aifs-single": ["0p25"],
            "gfs": ["0p25"],
            "icon": ["native"],
        }[args.model]:
            collect(args.out, args.model, args.cycle, h, r)
