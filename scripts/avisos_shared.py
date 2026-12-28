"""Lossless handoff of fields already acquired by MeteoFox's normal producers.

No weather-provider requests here: export from the original GRIB before deletion,
and import only independently validated fields of the exact cycle and grid.
"""
import argparse
import datetime as dt
import json
from pathlib import Path
import re
import shutil

import eccodes as ec
import numpy as np
import avisos_recovery as r

MODEL = {"aifs_single": ("aifs-single", "0p25", "tp"),
         "gfs": ("gfs", "0p25", "APCP"),
         "icon_global": ("icon", "native", "TOT_PREC")}


def owned(task):
    """Fields exclusively owned by an existing, normal product collector."""
    if task.model == "ifs":
        return task.name == "tp" or (task.res == "0p25" and task.name == "mucape" and task.lead >= 9)
    if task.model == "aifs-single":
        return task.name == "tp"
    return (task.model == "gfs" and task.name == "APCP") or (task.lead % 3 == 0 and task.name == "TOT_PREC")


def shared_tasks(cycle):
    return [task for task in r.tasks(cycle) if owned(task)]


def capture(root, task, path):
    """Select the same raw message as V16D (GFS +6: last duplicate)."""
    if not owned(task):
        return False
    if r.complete(root, task) and (task.model != "icon" or all(
            r.complete_area(root, task, a) for a in r.ICON_REGIONS)):
        return False
    matches = []
    with Path(path).open("rb") as stream:
        while (g := ec.codes_grib_new_from_file(stream)) is not None:
            try:
                if ec.codes_get(g, "shortName") != r.SHORT_NAMES.get(task.name, task.name):
                    continue
                if ec.codes_get(g, "endStep") != task.lead:
                    continue
                if task.name in r.ACCUM and ec.codes_get(g, "startStep") != 0:
                    continue
                matches.append(ec.codes_get_message(g))
            finally:
                ec.codes_release(g)
    if task.model == "gfs" and task.lead == 6:
        matches = matches[-1:]
    if len(matches) != 1:
        raise ValueError(f"{task.key}: mensagem original não unívoca ({len(matches)})")
    g = ec.codes_new_from_message(matches[0])
    try:
        r.save_handle(root, task, g, allow_icon_download=False)
    finally:
        ec.codes_release(g)
    return True


def capture_icon_coordinates(root, coordinate_files):
    vectors, uuids = [], []
    for field in ("CLON", "CLAT"):
        with Path(coordinate_files[field]["file"]).open("rb") as stream:
            g = ec.codes_grib_new_from_file(stream)
            try:
                uuids.append(ec.codes_get(g, "uuidOfHGrid"))
                value = ec.codes_get_values(g)
                units = ec.codes_get(g, "units").lower()
                if units.startswith("rad"):
                    value = np.degrees(value)
                elif not units.startswith("degree"):
                    raise ValueError("Unidades de coordenadas ICON")
                vectors.append(value)
            finally:
                ec.codes_release(g)
    if uuids[0] != uuids[1] or not re.fullmatch(r"[a-fA-F0-9-]+", uuids[0]):
        raise ValueError("UUID ICON incompatível")
    x, y = vectors
    if len(x) != len(y) or not np.isfinite(x).all() or not np.isfinite(y).all():
        raise ValueError("Coordenadas ICON inválidas")
    x = (x + 180) % 360 - 180
    idx = r.icon_indices(x, y)
    if len(idx) < 500:
        raise ValueError("Grelha ICON incompleta")
    r.atomic_npz(root/"coordinates"/f"{uuids[0]}.npz", indices=idx, x=x[idx], y=y[idx], count=len(x))


def capture_multimodel(root, model, cycle, path):
    match = re.fullmatch(fr"{model}_{r.stamp(cycle)}_f(\d{{3}})_precipitation_(?:total|previous)\.grib2", Path(path).name)
    if match is None:
        return
    lead = int(match[1])
    if not 6 <= lead <= 54:
        return
    m, res, name = MODEL[model]
    capture(root, r.Task(cycle, m, res, lead, name), path)


def capture_ifs_tp(root, data):
    manifest = json.loads((data/"ultimo_run.json").read_text())
    cycle = dt.datetime.fromisoformat(manifest["run"].replace("Z", "+00:00"))
    folder = data/manifest["pasta"]
    for res, suffix in (("0p25", "025"), ("0p1", "01")):
        for lead in range(6, 55, 3):
            path = folder/f"step_{lead:03}_{suffix}.grib2"
            if path.exists():
                try:
                    capture(root, r.Task(cycle, "ifs", res, lead, "tp"), path)
                except Exception as exc:
                    print(f"Partilha IFS {res} +{lead}: {exc}", flush=True)


def import_fields(root, sources, cycles):
    """Revalidate all handoffs; missing producer fields are never downloaded by AUTO."""
    for source in sources:
        for cycle in cycles:
            from convection26 import FIELD_DIR
            relative = Path("fields") / r.stamp(cycle) / FIELD_DIR
            for item in (source / relative).glob("*.npz"):
                try:
                    dest = root / relative / item.name
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(item, dest)
                except OSError as exc:
                    print(f"V26 {item.name}: {exc}")
        for path in (source/"coordinates").glob("*.npz"):
            try:
                with np.load(path, allow_pickle=False) as data:
                    count = int(data["count"].item())
                    idx, x, y = r.icon_subset(source, cycles[0], path.stem, count, allow_download=False)
                dest = root/"coordinates"/path.name
                try:
                    cached, _, _ = r.icon_subset(root, cycles[0], path.stem, count, allow_download=False)
                    if len(idx) > len(cached):
                        r.atomic_npz(dest, indices=idx, x=x, y=y, count=count)
                except (ValueError, OSError):
                    r.atomic_npz(dest, indices=idx, x=x, y=y, count=count)
            except Exception as exc:
                print(f"Coordenadas partilhadas rejeitadas: {exc}", flush=True)
    imported = {}
    for cycle in cycles:
        for task in shared_tasks(cycle):
            for area in (("B", "acores", "madeira") if task.model in ("gfs","icon") else r.areas(task.model, task.res)):
                if r.complete_area(root, task, area):
                    continue
                for source in sources:
                    try:
                        x, y, value, meta = r.load_field(source, task, area)
                    except r.CACHE_ERRORS:
                        continue
                    meta.setdefault("origin", "producer_grib")
                    r.atomic_npz(task.path(root, area), x=x, y=y, value=value, metadata=json.dumps(meta))
                    imported.setdefault(r.stamp(cycle), set()).add(task.key)
                    break
    return {cycle: len(keys) for cycle, keys in imported.items()}


def prune(root, cycle):
    keep = {r.stamp(cycle-dt.timedelta(hours=h)) for h in (0, 6, 12, 18)}
    for directory in (root/"fields").glob("*"):
        if directory.is_dir() and re.fullmatch(r"\d{10}", directory.name) and directory.name not in keep:
            shutil.rmtree(directory)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--ifs-tp", type=Path, required=True)
    p.add_argument("--root", type=Path, required=True)
    a = p.parse_args()
    capture_ifs_tp(a.root, a.ifs_tp)
