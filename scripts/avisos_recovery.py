"""Independent, persistent and strictly cycle-keyed V16D field recovery.

Only validated raw fields enter the unchanged V16D equations. Progress is
checkpointed per field in small local NPZ files; no global GRIB is persisted.
"""
import csv
import datetime as dt
import json
from pathlib import Path
from dataclasses import dataclass
from collections import defaultdict, deque
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
import tempfile
import sys
import threading
import time
import urllib.error
import zipfile

import eccodes as ec
import numpy as np
from avisos_campos import AREAS, FIELDS, dwd, messages, select
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from meteofox_domains import AREA_A

SCHEMA = 1
UTC = dt.timezone.utc
MODELS = (("ifs", "0p1", 3), ("ifs", "0p25", 3), ("aifs-single", "0p25", 6),
          ("gfs", "0p25", 1), ("icon", "native", 1))
ACCUM = {"tp", "cp", "APCP", "ACPCP", "TOT_PREC", "RAIN_CON"}
RATE = {"tprate", "PRATE"}
CAPE = {"mucape", "CAPE", "CAPE_ML"}
CACHE_ERRORS = (OSError, ValueError, KeyError, TypeError, EOFError, zipfile.BadZipFile)
SHORT_NAMES = {"APCP":"tp", "ACPCP":"acpcp", "PRATE":"prate", "CAPE":"cape",
               "TOT_PREC":"tp", "RAIN_CON":"crr", "CAPE_ML":"CAPE_ML"}


def stamp(cycle):
    return cycle.strftime("%Y%m%d%H")


def cycle_iso(cycle):
    return cycle.astimezone(UTC).isoformat()


ICON_REGIONS = ("B", "acores", "madeira")


def icon_indices(x, y):
    w,e,s,n = AREA_A
    mask = (x >= w-.5) & (x <= e+.5) & (y >= s-.5) & (y <= n+.5)
    for area in ICON_REGIONS:
        mask |= select("icon", area, x, y)
    return np.flatnonzero(mask)


def icon_area_complete(x,y):
    w,e,s,n = AREA_A
    return np.histogram2d(y,x,bins=(round(n-s),round(e-w)),range=((s,n),(w,e)))[0].min() >= 10

def icon_ready(root):
    # Old mainland-only coordinates cannot crop a new global message for AUTO.
    for path in (root / "coordinates").glob("*.npz"):
        try:
            with np.load(path, allow_pickle=False) as data:
                count = int(data["count"].item())
            _, x, y = icon_subset(root, None, path.stem, count, allow_download=False)
            if all(select("icon", area, x, y).any() for area in ICON_REGIONS):
                return True
        except CACHE_ERRORS:
            pass
    return False


def areas(model, res):
    # Required provider tasks stay unchanged. Island subsets are opportunistic.
    return ("acores", "madeira") if (model, res) == ("ifs", "0p25") else ("B",)


@dataclass(frozen=True)
class Task:
    cycle: dt.datetime
    model: str
    res: str
    lead: int
    name: str

    @property
    def group(self):
        return f"{self.model}/{self.res}"

    @property
    def key(self):
        return f"{self.group}/+{self.lead:03}/{self.name}"

    def path(self, root, area):
        return root / "fields" / stamp(self.cycle) / self.model / self.res / f"{self.lead:03}" / area / (self.name + ".npz")

    def identity(self, area):
        # Do not mix the legacy 0–N GRIBs with hourly-derived totals on upgrade.
        schema = 2 if self.model == "gfs" and self.name == "APCP" else SCHEMA
        return dict(schema=schema, cycle=cycle_iso(self.cycle), model=self.model,
                    resolution=self.res, lead=self.lead, field=self.name, area=area)


def tasks(cycle):
    return [Task(cycle, m, r, lead, field) for m, r, step in MODELS
            for lead in range(6, 55, step) for field in FIELDS[m]]


def atomic_npz(path, **data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        temp = Path(f.name)
        try:
            np.savez_compressed(f, **data)
        except BaseException:
            temp.unlink(missing_ok=True)
            raise
    temp.replace(path)


def atomic_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False, encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        temp = Path(f.name)
    temp.replace(path)


def unit_key(value):
    return str(value).lower().replace(" ", "").replace("**", "").replace("^", "")


def check_metadata(task, meta):
    if (meta["dataDate"], meta["dataTime"], meta["endStep"]) != (
        int(task.cycle.strftime("%Y%m%d")), task.cycle.hour * 100, task.lead
    ):
        raise ValueError("Ciclo/prazo GRIB incorreto")
    centre = {"ifs":"ecmf", "aifs-single":"ecmf", "gfs":"kwbc", "icon":"edzw"}[task.model]
    if meta.get("centre") != centre:
        raise ValueError("Centro de produção GRIB incorreto")
    n = task.name
    expected_short = SHORT_NAMES.get(n, n[0] if n in {"t850","t700","t500","q850","q700"} else n)
    if meta["shortName"] != expected_short:
        raise ValueError(f"Parâmetro inesperado para {n}: {meta['shortName']}")
    if n in ACCUM:
        if meta["stepType"] != "accum" or meta["startStep"] != 0:
            raise ValueError(f"{n}: necessário acumulado desde 0 até +{task.lead}h")
        units = {"m"} if task.model == "ifs" else {"kgm-2", "mm"}
        # DWD ICON RAIN_CON (confirmed 0/1/76, edzw) is accumulated
        # convective rain, although ecCodes labels it crr / rate. Preserve
        # V16D's native numeric accumulation ONLY for this exact identity.
        if task.model == "icon" and n == "RAIN_CON" and (
            meta.get("centre"), meta.get("discipline"), meta.get("parameterCategory"),
            meta.get("parameterNumber"), meta.get("shortName")
        ) == ("edzw", 0, 1, 76, "crr"):
            units.add("kgm-2s-1")
    else:
        if meta["stepType"] != "instant" or meta["startStep"] != task.lead:
            raise ValueError(f"{n}: campo não instantâneo")
        if n in RATE:
            units = {"kgm-2s-1", "mms-1"}
        elif n in CAPE:
            units = {"jkg-1", "m2s-2"}
        elif n.startswith("t"):
            units = {"k"}
        else:
            units = {"kgkg-1", "1", "(0-1)"}
    if unit_key(meta["units"]) not in units:
        raise ValueError(f"{n}: unidade {meta['units']} inesperada")
    if task.model == "ifs" and n == "tp":
        # The IFS GRIB uses packed accumulations; explicit packing precision
        # is essential to differentiate a tiny numerical decrease from a reset.
        error = float(meta["packingError"])
        if not np.isfinite(error) or not 0 <= error <= 0.0005:
            raise ValueError("Precisão GRIB IFS inesperada")
    if n in {"t850", "t700", "t500", "q850", "q700"}:
        if meta["typeOfLevel"] != "isobaricInhPa" or int(meta["level"]) != int(n[1:]):
            raise ValueError(f"{n}: nível de pressão incorreto")


def check_grid(task, area, x, y, z):
    if x.ndim != 1 or y.shape != x.shape or z.shape != x.shape or not len(x):
        raise ValueError("Dimensões de grelha incorretas")
    if not all(np.isfinite(v).all() for v in (x, y, z)) or not select(task.model, area, x, y).all():
        raise ValueError("Cobertura/dados inválidos")
    if task.name in ACCUM | RATE | CAPE and np.min(z) < -1e-5:
        raise ValueError("Campo fisicamente negativo")
    if task.res == "native":
        if len(x) < {"B":500, "acores":500, "madeira":60}[area] or len(set(zip(x, y))) != len(x):
            raise ValueError("Cobertura ICON insuficiente ou repetida")
        return
    step = float(task.res.replace("p", "."))
    w, e, s, n = AREAS[area]
    xx, yy = [np.rint(a / step).astype(int) for a in (x, y)]
    if not np.allclose(x, xx * step, atol=1e-7, rtol=0) or not np.allclose(y, yy * step, atol=1e-7, rtol=0):
        raise ValueError("Resolução/posição de grelha incorreta")
    expected = {(i, j) for i in range(int(np.ceil(w/step-1e-7)), int(np.floor(e/step+1e-7))+1)
                for j in range(int(np.ceil(s/step-1e-7)), int(np.floor(n/step+1e-7))+1)}
    if len(x) != len(expected) or set(zip(xx, yy)) != expected:
        raise ValueError("Grelha regular incompleta")


def load_field(root, task, area):
    path = task.path(root, area)
    with np.load(path, allow_pickle=False) as data:
        meta = json.loads(data["metadata"].item())
        if meta["identity"] != task.identity(area):
            raise ValueError("Identidade do cache incorreta")
        check_metadata(task, meta["grib"])
        x, y, z = (data[key] for key in ("x", "y", "value"))
        if z.dtype != np.float32:
            raise ValueError("Precisão de campo incorreta")
        check_grid(task, area, x, y, z)
        if task.res == "native" and not meta.get("grid_uuid"):
            raise ValueError("UUID ICON em falta")
        return x, y, z, meta


def complete_area(root, task, area):
    try:
        load_field(root, task, area)
        return True
    except CACHE_ERRORS:
        return False


def complete(root, task):
    try:
        for area in areas(task.model, task.res):
            load_field(root, task, area)
        return True
    except CACHE_ERRORS:
        return False


_coord_lock = threading.Lock()
_coord_errors = {}


def icon_subset(root, cycle, uuid, count, *, allow_download=True):
    """Retain only exact native indexes/coordinates; fallback to invariant grids
    from earlier cycles is allowed exclusively when UUID and dimensions match.
    """
    if not uuid or not all(c in "0123456789abcdefABCDEF-" for c in uuid):
        raise ValueError("UUID ICON inválido")
    path = root / "coordinates" / f"{uuid}.npz"
    with _coord_lock:
        try:
            with np.load(path, allow_pickle=False) as data:
                idx, x, y = [data[k] for k in ("indices", "x", "y")]
                if data["count"].item() == count and len(idx) == len(x) == len(y) and len(idx) >= 500 and np.all(np.diff(idx)>0) and idx[0]>=0 and idx[-1]<count:
                    if (len(icon_indices(x, y)) == len(x) and select("icon", "B", x, y).sum() >= 500
                            and (select("icon", "B", x, y).all() or all(
                                select("icon", area, x, y).sum() >= minimum
                                for area, minimum in (("acores", 500), ("madeira", 60))))):
                        return idx, x, y
        except CACHE_ERRORS:
            pass
        if not allow_download:
            raise ValueError("A aguardar coordenadas ICON partilhadas do produtor")
        key = (str(root), stamp(cycle), uuid)
        if key in _coord_errors:
            raise RuntimeError(_coord_errors[key])
        errors = []
        for offset in (0, 6, 12, 18, 24):
            try:
                vectors = []
                for name in ("CLON", "CLAT"):
                    g = ec.codes_new_from_message(dwd(cycle-dt.timedelta(hours=offset), name, 0))
                    try:
                        if ec.codes_get(g, "uuidOfHGrid") != uuid:
                            raise ValueError("UUID de coordenadas divergente")
                        v = ec.codes_get_values(g)
                        units = ec.codes_get(g, "units").lower()
                        if units.startswith("rad"):
                            v = np.degrees(v)
                        elif not units.startswith("degree"):
                            raise ValueError("Unidades de coordenadas ICON")
                        if len(v) != count or not np.isfinite(v).all():
                            raise ValueError("Dimensão de coordenadas ICON incorreta")
                        vectors.append(v)
                    finally:
                        ec.codes_release(g)
                x, y = vectors
                x = (x + 180) % 360 - 180
                idx = icon_indices(x, y)
                if len(idx) < 500:
                    raise ValueError("Cobertura ICON insuficiente")
                atomic_npz(path, indices=idx, x=x[idx], y=y[idx], count=count)
                return idx, x[idx], y[idx]
            except Exception as exc:
                errors.append(str(exc))
        _coord_errors[key] = "Coordenadas ICON indisponíveis: " + "; ".join(errors)
        raise RuntimeError(_coord_errors[key])


def collect_field(root, task, *, allow_icon_download=True):
    missing = []
    for area in areas(task.model, task.res):
        try:
            load_field(root, task, area)
        except CACHE_ERRORS:
            missing.append(area)
    if not missing:
        return
    found = list(messages(task.model, task.cycle, task.lead, task.res, [task.name]))
    if len(found) != 1 or found[0][0] != task.name:
        raise ValueError("Campo GRIB não encontrado/unívoco")
    g = ec.codes_new_from_message(found[0][1])
    try:
        # Crop all regions from the same message. Never refetch a mainland
        # message just to backfill a pre-V17 island crop.
        if task.model == "gfs":
            missing.extend(["acores", "madeira"])
        save_handle(root, task, g, missing, allow_icon_download=allow_icon_download)
    finally:
        ec.codes_release(g)


def save_handle(root, task, g, missing=None, *, allow_icon_download=True):
    """Same lossless decoder for both existing producer GRIBs and extra fields."""
    if missing is None:
        regions = ICON_REGIONS if task.model == "icon" else areas(task.model, task.res)
        missing = [a for a in regions if not complete_area(root, task, a)]
    if not missing:
        return
    get = lambda key: ec.codes_get(g, key)
    meta = {k: get(k) for k in ("shortName", "units", "startStep", "endStep", "stepType",
                                "typeOfLevel", "level", "dataDate", "dataTime", "centre", "discipline", "parameterCategory", "parameterNumber")}
    if task.model == "ifs" and task.name == "tp":
        meta["packingError"] = float(get("packingError"))
    check_metadata(task, meta)
    z = ec.codes_get_values(g)
    if get("bitmapPresent"):
        z[z == get("missingValue")] = np.nan
    uuid = None
    if task.res == "native":
        uuid = get("uuidOfHGrid")
        idx, x, y = icon_subset(root, task.cycle, uuid, len(z), allow_download=allow_icon_download)
        outputs = {}
        for region in ICON_REGIONS:
            mask = select("icon", region, x, y)
            if mask.any() and (region in missing or not complete_area(root, task, region)):
                outputs[region] = (x[mask], y[mask], z[idx[mask]])
        missing = list(outputs)
    else:
        if abs(float(get("iDirectionIncrementInDegrees"))-float(task.res.replace("p", "."))) > 1e-6:
            raise ValueError("Resolução GRIB incorreta")
        x, y = [ec.codes_get_array(g, k) for k in ("longitudes", "latitudes")]
        x = (x + 180) % 360 - 180
        outputs = {}
        for area in missing:
            mask = select(task.model, area, x, y)
            outputs[area] = (x[mask], y[mask], z[mask])
    # Optional projection from this very message. Never retry a GRIB for V26.
    if task.name in ("RAIN_CON", "TOT_PREC", "ACPCP", "tp", "mucape"):
        try:
            from convection26 import capture
            capture(root, task, x, y, z if uuid is None else z[idx], meta.get("packingError", 0.))
        except Exception as exc:
            print(f"V26 {task.key}: {exc}", flush=True)
    for area in missing:
        x, y, value = outputs[area]
        value = value.astype("f4")
        check_grid(task, area, x, y, value)
        metadata = dict(identity=task.identity(area), grib=meta, grid_uuid=uuid)
        atomic_npz(task.path(root, area), x=x, y=y, value=value, metadata=json.dumps(metadata))

def pending(root, cycles, *, exclude=()):
    queues = defaultdict(deque)
    for cycle in cycles:
        for task in tasks(cycle):
            if task not in exclude and not complete(root, task):
                queues[(cycle, task.group)].append(task)
    # Interleave models and cycles, even if an IFS lead is absent.
    while queues:
        for key in list(queues):
            yield queues[key].popleft()
            if not queues[key]:
                del queues[key]


def recover(root, cycles, budget, workers=4, collect=collect_field, *, exclude=()):
    errors = defaultdict(dict)
    queue = iter(pending(root, cycles, exclude=exclude))
    stop = time.monotonic() + budget
    with ThreadPoolExecutor(workers) as pool:
        active = {}
        while True:
            while len(active) < workers and time.monotonic() < stop:
                task = next(queue, None)
                if task is None:
                    break
                active[pool.submit(collect, root, task)] = task
            if not active:
                break
            done, _ = wait(active, return_when=FIRST_COMPLETED)
            for future in done:
                task = active.pop(future)
                try:
                    future.result()
                    print(stamp(task.cycle), task.key, "OK", flush=True)
                except Exception as exc:
                    unavailable = isinstance(exc, (urllib.error.URLError, TimeoutError, ConnectionError))
                    if isinstance(exc, urllib.error.HTTPError):
                        unavailable = exc.code in (404, 408, 429, 500, 502, 503, 504)
                    kind = "source_unavailable" if unavailable else "validation_or_collection_error"
                    errors[stamp(task.cycle)][task.key] = {"kind": kind, "error": str(exc)[:500]}
                    print(stamp(task.cycle), task.key, kind, str(exc)[:200], flush=True)
    return dict(errors)


def assemble(root, destination, cycle, subset=None):
    """Rebuild the legacy input exactly; reject different grids or accumulations.
    The V16D computation itself is untouched.
    """
    grids = {}
    cumulative = {}
    for model, res, step in MODELS:
        if subset and (model, res) != subset[:2]:
            continue
        for lead in range(6, 55, step):
            for area in ([subset[2]] if subset else areas(model, res)):
                out, meta = {}, {}
                grid_key = model, res, area
                for name in FIELDS[model]:
                    task = Task(cycle, model, res, lead, name)
                    x, y, value, metadata = load_field(root, task, area)
                    if grid_key not in grids:
                        grids[grid_key] = x, y, metadata["grid_uuid"]
                    gx, gy, uuid = grids[grid_key]
                    if not (np.array_equal(x, gx) and np.array_equal(y, gy) and uuid == metadata["grid_uuid"]):
                        raise ValueError(f"Grelhas diferentes: {task.key}/{area}")
                    if name in ACCUM:
                        key = grid_key, name
                        if key in cumulative:
                            # Validate in mm; preserve original values for V16D.
                            factor = 1000 if model == "ifs" else 1
                            prev_value, prev_meta = cumulative[key]
                            tolerance = 0.1
                            if model == "ifs" and name == "tp":
                                # Bound on the error of subtracting two packed values
                                # (metres -> mm). Never allow a large accumulation reset.
                                tolerance = min(0.5, max(0.1, 1000*(prev_meta["packingError"]+metadata["grib"]["packingError"])))
                            if np.min((value-prev_value)*factor) < -tolerance-1e-5:
                                raise ValueError(f"Acumulado diminuiu: {task.key}/{area}")
                        cumulative[key] = (value, metadata["grib"])
                    out[name] = value
                    meta[name] = metadata["grib"]
                atomic_npz(destination/model/stamp(cycle)/f"{area}_{res}_{lead:03}.npz",
                           x=gx, y=gy, **out, metadata=json.dumps(meta))


def reference_aifs(root, cycle, reference):
    """Compare already recovered 6h AIFS intervals against exact V16D raw fields.
    CSV rounding is not silently treated as an equivalent input. Report only.
    """
    if reference is None or not (reference/"current/entry.json").is_file():
        return {"state": "unavailable"}
    try:
        manifest = json.loads((reference/"current/entry.json").read_text())
        expected = cycle.strftime("%Y-%m-%dT%HZ")
        if manifest["cycle"] != expected or manifest["status"] != "success":
            return {"state": "different_cycle"}
        checked = exact = 0
        max_error = 0.
        for lead in range(12, 55, 6):
            valid = (cycle+dt.timedelta(hours=lead)).strftime("%Y-%m-%dT%HZ")
            entry = manifest["steps"][valid]
            field = entry["fields"]["precipitation_total"]
            temporal = field["temporal"]
            if (entry["cycle"], entry["lead_hours"], entry["valid_time"], field["status"], field["units"],
                temporal["start_step"], temporal["end_step"], temporal["step_type"]) != (expected, lead, valid, "success", "mm", lead-6, lead, "accum"):
                raise ValueError("Referência AIFS temporalmente incompatível")
            before = Task(cycle, "aifs-single", "0p25", lead-6, "tp")
            after = Task(cycle, "aifs-single", "0p25", lead, "tp")
            if not (complete(root, before) and complete(root, after)):
                continue
            x,y,a,_ = load_field(root, before, "B")
            xx,yy,b,_ = load_field(root, after, "B")
            if not (np.array_equal(x,xx) and np.array_equal(y,yy)):
                raise ValueError("Grelhas AIFS incompatíveis")
            with (reference/"current"/Path(field["file"]).name).open() as f:
                data = {(round(float(row["longitude"]),6),round(float(row["latitude"]),6)):float(row["value"]) for row in csv.DictReader(f)}
            keys = [(round(float(i),6),round(float(j),6)) for i,j in zip(x,y)]
            if set(keys) != set(data):
                raise ValueError("Cobertura da referência AIFS incompatível")
            raw = (b-a).clip(0)
            other = np.asarray([data[k] for k in keys], dtype="f4")
            if not np.isfinite(other).all() or np.min(other)<0:
                raise ValueError("Referência AIFS inválida")
            max_error = max(max_error,float(np.max(np.abs(raw-other))))
            exact += int(np.array_equal(raw,other))
            checked += 1
        return {"state": "compared" if checked == 8 else "pending", "intervals_checked": checked,
                "exact_intervals": exact, "maximum_difference_mm": max_error,
                "used_for_v16d": False}
    except (OSError, ValueError, KeyError, TypeError) as exc:
        return {"state": "invalid_reference", "error": str(exc)}
