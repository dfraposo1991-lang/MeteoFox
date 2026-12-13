#!/usr/bin/env python3
"""MeteoFox | 48h de chuva (3h) e rajadas | preserva as cartas aprovadas.

Ubuntu/WSL, pasta METEO FOX:
  python3 gerar_meteofox_48h.py

Requer, na mesma pasta:
  mapa_chuva_meteofox_v15_16W_6W_run.py
  mapa_rajadas_meteofox_v4.py
  dados_meteofox_48h/ultimo_run.json e GRIB2 descarregados

Produz grelhas ECMWF e, quando a Área B está completa, 32 cartas PNG a 0,1°.

"""
import hashlib
import shutil
import tempfile
from pathlib import Path
from meteofox_domains import AREA_A, AREA_B, restored
from datetime import datetime, timedelta, timezone
import importlib.util
import json
import numpy as np
from eccodes import codes_grib_new_from_file, codes_get, codes_get_array, codes_release

BASE = Path(__file__).resolve().parent
DATOS = BASE / "dados_meteofox_48h"
MANIFESTO = DATOS / "ultimo_run.json"
FONTE_CHUVA = BASE / "mapa_chuva_meteofox_v15_16W_6W_run.py"
FONTE_RAJADAS = BASE / "mapa_rajadas_meteofox_v4.py"
CAMPOS = {"tp", "10fg", "10u", "10v"}
CONV_KT = 1.9438444924406


def carregar_modulo(path, name):
    if not path.exists():
        raise FileNotFoundError(f"Falta o script aprovado: {path.name}")
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


GRIB_QUALITY = []


def ler_passo(path, bounds=AREA_A):
    west, east, south, north = bounds
    dados = {}
    inventory = []
    with path.open("rb") as f:
        while True:
            gid = codes_grib_new_from_file(f)
            if gid is None:
                break
            try:
                name = str(codes_get(gid, "shortName"))
                inventory.append((name, str(codes_get(gid, "paramId")), str(codes_get(gid, "stepRange"))))
                if name == "10fg3":
                    if int(codes_get(gid, "endStep")) != 93 or int(codes_get(gid, "startStep")) != 90 or codes_get(gid, "stepType") != "max":
                        raise RuntimeError(f"Intervalo inesperado de 10fg3 em {path.name}")
                    name = "10fg"
                if name not in CAMPOS:
                    continue
                unit = str(codes_get(gid, "units"))
                nx = int(codes_get(gid, "Ni"))
                ny = int(codes_get(gid, "Nj"))
                step = int(codes_get(gid, "step"))
                date = str(codes_get(gid, "dataDate"))
                hour = int(codes_get(gid, "dataTime"))
                # As grelhas globais são recortadas antes de qualquer desenho.
                lat = codes_get_array(gid, "latitudes").reshape(ny, nx)
                lon = codes_get_array(gid, "longitudes").reshape(ny, nx)
                val = codes_get_array(gid, "values").reshape(ny, nx)
                lon = np.where(lon > 180, lon-360, lon)
                # Selecionar colunas individualmente: o domínio cruza Greenwich.
                rows = np.flatnonzero((lat[:,0] >= south-1e-6) & (lat[:,0] <= north+1e-6))
                cols = np.flatnonzero((lon[0,:] >= west-1e-6) & (lon[0,:] <= east+1e-6))
                rows = rows[np.argsort(lat[rows,0])]
                cols = cols[np.argsort(lon[0,cols])]
                if len(rows)<2 or len(cols)<2:
                    raise RuntimeError(f"Domínio regional fora do GRIB: {name}")
                x = lon[0,cols].copy()
                y = lat[rows,0].copy()
                data = val[np.ix_(rows,cols)].astype(float).copy()
                if not (np.all(np.diff(x)>0) and np.all(np.diff(y)>0)):
                    raise RuntimeError("Grelha regional não monotónica")
                cycle = datetime.strptime(
                    f"{date}{hour:04d}", "%Y%m%d%H%M"
                ).replace(tzinfo=timezone.utc)
                if name == "tp":
                    if unit == "m":
                        data *= 1000.0
                    elif unit not in ("mm", "kg m**-2", "kg m-2"):
                        raise ValueError(f"Unidade inesperada para tp: {unit}")
                elif unit not in ("m s**-1", "m s-1", "m/s", "m s^-1"):
                    raise ValueError(f"Unidade inesperada para {name}: {unit}")
                GRIB_QUALITY.append({"file":path.name,"field":name,"cycle":cycle.isoformat(),"step":step,
                    "nx":nx,"ny":ny,"points":nx*ny,"dx":float(np.median(np.diff(x))),"dy":float(np.median(np.diff(y))),
                    "nonfinite":int(np.count_nonzero(~np.isfinite(data))),"unit":unit})
                dados[name] = {
                    "x": x, "y": y, "value": data,
                    "cycle": cycle, "step": step
                }
            finally:
                codes_release(gid)

    missing = CAMPOS - dados.keys()
    if missing:
        print(f"Inventário GRIB {path.name}: {inventory}", flush=True)
        if not (path.stem.endswith("_025") and missing == {"10fg"} and "093" not in path.stem):
            raise RuntimeError(f"Faltam parâmetros em {path.name}: {sorted(missing)}")
        print(f"Rajadas indisponíveis em {path.name}; sem substituição", flush=True)
    first = dados["tp"]
    for n, d in dados.items():
        if d["cycle"] != first["cycle"] or d["step"] != first["step"]:
            raise RuntimeError(f"Ciclo e prazo diferentes: {n} em {path.name}")
        if not (np.array_equal(d["x"], first["x"]) and
                np.array_equal(d["y"], first["y"])):
            raise RuntimeError(f"Grelha diferente em {n}: {path.name}")
    return dados


def quality_report(run, regional, local, inventory):
    result = {"run_utc": run.isoformat(), "grib": inventory, "regions": {}, "overlap": [], "warnings": []}
    for region, frames, last, spacing in (("A", regional, 93, .25), ("B", local, 54, .1)):
        summary = {"expected_steps": list(range(9,last+1,3)), "fields": {}, "grids": []}
        for field in ("rain","gust","u","v"):
            summary["fields"][field] = {"available": [f["step"] for f in frames if f[field] is not None],
                "missing": [s for s in summary["expected_steps"] if not any(f["step"] == s and f[field] is not None for f in frames)]}
        for f in frames:
            x,y = np.asarray(f["x"]),np.asarray(f["y"])
            valid = bool(np.allclose(np.diff(x),spacing) and np.allclose(np.diff(y),spacing))
            summary["grids"].append({"step":f["step"],"nx":len(x),"ny":len(y),"points":len(x)*len(y),"spacing_valid":valid})
            if not valid: result["warnings"].append(f"Região {region} +{f['step']}h: resolução inesperada")
        for field, status in summary["fields"].items():
            if status["missing"]: result["warnings"].append(f"Região {region}: {field} indisponível em {status['missing']}")
        result["regions"][region] = summary
    by_step = {f["step"]:f for f in regional}
    for b in local:
        a = by_step.get(b["step"])
        if a is None: continue
        ax,ay,bx,by = map(np.asarray,(a["x"],a["y"],b["x"],b["y"]))
        if bx[0]<ax[0] or bx[-1]>ax[-1] or by[0]<ay[0] or by[-1]>ay[-1]: continue
        for field in ("rain","gust","u","v"):
            if a[field] is None or b[field] is None: continue
            coarse = np.asarray(a[field]); fine = np.asarray(b[field])
            interpolated = np.array([np.interp(bx,ax,row) for row in coarse])
            interpolated = np.array([np.interp(by,ay,col) for col in interpolated.T]).T
            diff = fine-interpolated
            edge = np.ones(diff.shape,dtype=bool); edge[1:-1,1:-1]=False
            result["overlap"].append({"step":b["step"],"field":field,"bias":float(diff.mean()),"mae":float(np.abs(diff).mean()),"max_abs":float(np.abs(diff).max()),"boundary_mae":float(np.abs(diff[edge]).mean())})
    return result


def render_area_b_cards(out, run, frames, run_folder, rain_module, wind_module):
    if [frame["step"] for frame in frames] != list(range(9, 55, 3)):
        print("Cartas da Área B: aguardar os 16 prazos a 0,1°", flush=True)
        return
    root = out / "produtos_area_b"
    directory = run.strftime("%Y%m%d%H")
    with tempfile.TemporaryDirectory(dir=out) as scratch:
        cards = Path(scratch) / directory
        cards.mkdir()
        rain_module.OESTE, rain_module.ESTE, rain_module.SUL, rain_module.NORTE = AREA_B
        wind_module.WEST, wind_module.EAST, wind_module.SOUTH, wind_module.NORTH = AREA_B
        images = {}
        for frame in frames:
            step = frame["step"]
            x, y = np.asarray(frame["x"]), np.asarray(frame["y"])
            valid = run + timedelta(hours=step)
            rain = np.asarray(frame["rain"])
            grib_file = run_folder / f"step_{step:03d}_01.grib2"
            rain_module.FICHEIRO_GRIB = grib_file
            wind_module.GRIB = grib_file
            rain_module.SAIDA = cards / f"chuva_{step:03d}.png"
            rain_module.ler_grib = lambda _, x=x, y=y, rain=rain, valid=valid, step=step: (x, y, rain, run, valid, step)
            rain_module.criar_mapa()
            wind = {key: dict(x=x, y=y, step=step, cycle=run, value=np.asarray(frame[field]) / factor)
                    for key, field, factor in (("10fg", "gust", CONV_KT), ("10u", "u", 1), ("10v", "v", 1))}
            wind_module.OUTPUT = cards / f"rajadas_{step:03d}.png"
            wind_module.read_fields = lambda _, wind=wind: wind
            wind_module.make_map()
        for image in cards.glob("*.png"):
            images[image.name] = hashlib.sha256(image.read_bytes()).hexdigest()
        if len(images) != 32:
            raise RuntimeError("Pacote de cartas Área B incompleto")
        root.mkdir(exist_ok=True)
        shutil.copytree(cards, root / directory, dirs_exist_ok=True)
        manifest = dict(cycle_utc=run.isoformat(), resolution=.1, area="B", bounds=list(AREA_B), directory=directory, images=images)
        (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")


def restored_wind_rain(out, region, steps):
    frames = []
    for step in steps:
        prefix = f"forecast_{region}_"
        rain, gust = [json.loads((out / f"{prefix}{product}_{step:03d}.json").read_text())["frame"]
                      for product in ("rain", "gust")]
        frames.append({**rain, **gust})
    return frames


def main():
    if not MANIFESTO.exists():
        raise FileNotFoundError("Primeiro executa descarregar_meteofox_48h.py no PowerShell.")
    manifest = json.loads(MANIFESTO.read_text(encoding="utf-8"))
    run = datetime.strptime(manifest["run"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    run_folder = DATOS / manifest["pasta"]
    steps = [int(v) for v in manifest["passos"]]
    rain_module = carregar_modulo(FONTE_CHUVA, "meteofx_chuva_aprovada")
    wind_module = carregar_modulo(FONTE_RAJADAS, "meteofx_rajadas_aprovadas")
    out = BASE / f"MeteoFox_48h_{run:%Y%m%d_%H}UTC"
    out.mkdir(exist_ok=True)
    if restored("A_rain", "A_gust"):
        interactive = restored_wind_rain(out, "A", steps)
    else:
        def path(p):
            return run_folder / f"step_{p:03d}_025.grib2"
        absent = [p for p in steps if not path(p).exists()]
        if absent:
            raise FileNotFoundError(f"Faltam os GRIB2 dos passos {absent}. Repete o descarregamento.")

        previous = ler_passo(path(6))["tp"]
        if previous["cycle"] != run or previous["step"] != 6:
            raise RuntimeError("Acumulado +6h inválido")
        interactive = []

        print(f"Run ECMWF: {run} | {len(steps)} passos")
        for step in steps:
            print(f"Passo +{step:02d} h: a ler GRIB2...", flush=True)
            grib_file = path(step)
            data = ler_passo(grib_file)
            current = data["tp"]
            if current["cycle"] != run or current["step"] != step:
                raise RuntimeError(f"Run ou passo diferente dentro de {grib_file.name}")
            for n in ("10fg", "10u", "10v"):
                if n not in data and n == "10fg" and step > 54:
                    continue
                if data[n]["cycle"] != run or data[n]["step"] != step:
                    raise RuntimeError(f"Diferenca de Run/passo em {grib_file.name} ({n})")

            # ECMWF operacional tp acumula desde o inicio do Run.
            # Diferença consecutiva = precipitação em cada intervalo de 3 h.
            if previous is None:
                rain_3h = np.maximum(current["value"], 0)
            else:
                if not (np.array_equal(current["x"], previous["x"]) and
                        np.array_equal(current["y"], previous["y"])):
                    raise RuntimeError("Grelha da precipitação alterou entre passos")
                rain_3h = np.maximum(current["value"] - previous["value"], 0)
            # Primeiro prazo sem acumulado anterior: não rotular como 3h.
            interactive.append(dict(step=step, resolution=0.25, valid_utc=(run+timedelta(hours=step)).isoformat(),
                x=current["x"].tolist(), y=current["y"].tolist(),
                rain=np.round(rain_3h,2).tolist() if previous is not None else None,
                gust=np.round(data["10fg"]["value"]*CONV_KT,2).tolist() if "10fg" in data else None,
                u=np.round(data["10u"]["value"],2).tolist(), v=np.round(data["10v"]["value"],2).tolist()))
            previous = current
    (out / "forecast_grid.json").write_text(json.dumps(dict(run_utc=run.isoformat(),frames=interactive),allow_nan=False,separators=(",",":")),encoding="utf-8")
    # Separate products while retaining the legacy file for older clients.
    for product, fields in (("rain", ("rain",)), ("gust", ("gust", "u", "v"))):
        keys = ("step", "resolution", "valid_utc", "x", "y") + fields
        payload = dict(run_utc=run.isoformat(), frames=[{k: frame[k] for k in keys} for frame in interactive])
        (out / f"forecast_A_{product}.json").write_text(json.dumps(payload, allow_nan=False, separators=(",", ":")), encoding="utf-8")
        index = dict(run_utc=payload["run_utc"], frames=[])
        for frame in payload["frames"]:
            name = f"forecast_A_{product}_{frame['step']:03d}.json"
            (out / name).write_text(json.dumps(dict(run_utc=payload["run_utc"], frame=frame), allow_nan=False, separators=(",", ":")), encoding="utf-8")
            index["frames"].append(dict(step=frame["step"], valid_utc=frame["valid_utc"], file=name))
        (out / f"forecast_A_{product}_index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    # Region B: separate same-cycle frames, never interpolate coarse data.
    reuse_b = restored("B_rain", "B_gust")
    local = restored_wind_rain(out, "B", range(9, 55, 3)) if reuse_b else []
    previous_b = None
    for step in ([] if reuse_b else range(6,55,3)):
        try:
            data_b = ler_passo(run_folder / f"step_{step:03d}_01.grib2", AREA_B)
            c = data_b["tp"]
            if c["cycle"] != run or c["step"] != step or not np.allclose(np.diff(c["x"]), .1) or not np.allclose(np.diff(c["y"]), .1):
                raise RuntimeError("Ciclo, prazo ou resolução B inválidos")
            if step >= 9 and previous_b is not None and previous_b["step"] == step-3:
                if not (np.array_equal(c["x"],previous_b["x"]) and np.array_equal(c["y"],previous_b["y"])):
                    raise RuntimeError("Grelha B alterada")
                local.append(dict(step=step,resolution=.1,valid_utc=(run+timedelta(hours=step)).isoformat(),
                    x=c["x"].tolist(),y=c["y"].tolist(),
                    rain=np.round(np.maximum(c["value"]-previous_b["value"],0),2).tolist(),
                    gust=np.round(data_b["10fg"]["value"]*CONV_KT,2).tolist(),
                    u=np.round(data_b["10u"]["value"],2).tolist(),v=np.round(data_b["10v"]["value"],2).tolist()))
            previous_b = c
        except Exception as exc:
            previous_b = None
            print(f"Região B +{step}h: {exc}",flush=True)
    for product, fields in (("rain",("rain",)),("gust",("gust","u","v"))):
        index = dict(run_utc=run.isoformat(),frames=[])
        for frame in local:
            name = f"forecast_B_{product}_{frame['step']:03d}.json"
            keys = ("step","resolution","valid_utc","x","y")+fields
            (out / name).write_text(json.dumps(dict(run_utc=run.isoformat(),frame={k:frame[k] for k in keys}),allow_nan=False,separators=(",",":")),encoding="utf-8")
            index["frames"].append(dict(step=frame["step"],valid_utc=frame["valid_utc"],file=name))
        (out / f"forecast_B_{product}_index.json").write_text(json.dumps(index,separators=(",",":")),encoding="utf-8")
    try:
        if not restored("cards"):
            render_area_b_cards(out, run, local, run_folder, rain_module, wind_module)
    except Exception as exc:
        print(f"Cartas Área B indisponíveis: {exc}", flush=True)
    quality = quality_report(run, interactive, local, GRIB_QUALITY)
    (out / "ecmwf_quality.json").write_text(json.dumps(quality,allow_nan=False,indent=2),encoding="utf-8")
    print("ECMWF QUALITY:", json.dumps({"run":quality["run_utc"],"warnings":quality["warnings"]}),flush=True)
    print("\nCONCLUÍDO")


if __name__ == "__main__":
    main()
