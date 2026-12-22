"""One native IFS GRIB message per cycle, resolution, lead, variable and level."""
from collections import defaultdict
from datetime import datetime, timezone
from hashlib import sha256
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace


def Client(**options):
    from ecmwf.opendata import Client as Provider
    provider = Provider(**options)
    root = os.getenv("IFS_FIELD_CACHE")
    if not root or options.get("model") != "ifs":
        return provider
    return FieldStore(provider, Path(root), options["resol"])


def as_list(value):
    return value if isinstance(value, (tuple, list)) else [value]


class FieldStore:
    def __init__(self, provider, root, resolution):
        self.provider = provider
        self.root = root
        self.resolution = resolution
        self.spacing = {"0p25": .25, "0p1": .1}[resolution]

    def decode(self, path, cycle, step, kind):
        import eccodes as ec
        with path.open("rb") as stream:
            while (g := ec.codes_grib_new_from_file(stream)) is not None:
                try:
                    def get(name):
                        return ec.codes_get(g, name)
                    if (get("centre") != "ecmf" or get("dataDate") != int(cycle.strftime("%Y%m%d"))
                            or get("dataTime") != cycle.hour*100 or get("endStep") != step
                            or get("gridType") != "regular_ll"
                            or any(abs(get(axis+"DirectionIncrementInDegrees")-self.spacing)>1e-6
                                   for axis in ("i","j"))):
                        raise ValueError("Ciclo, origem, prazo ou grelha IFS incompatível")
                    pressure = get("typeOfLevel") == "isobaricInhPa"
                    if pressure != (kind == "pl"):
                        raise ValueError("Nível IFS incompatível")
                    name = get("shortName")
                    if name == "tp" and (get("startStep") != 0 or get("stepType") != "accum"):
                        raise ValueError("Precipitação IFS sem acumulado desde a origem")
                    raw = ec.codes_get_message(g)
                    if not raw.endswith(b"7777") or len(raw) != get("totalLength"):
                        raise ValueError("Mensagem GRIB truncada")
                    yield (name, get("level") if pressure else None), raw
                finally:
                    ec.codes_release(g)

    def retrieve(self, *, target, **args):
        if "date" not in args or args.get("stream") != "oper" or args.get("type") != "fc":
            return self.provider.retrieve(target=target, **args)
        import fcntl
        cycle = datetime.strptime(str(args["date"]), "%Y%m%d").replace(
            hour=int(args["time"]), tzinfo=timezone.utc)
        expected = os.getenv("ECMWF_EXPECTED_RUN_UTC")
        if expected and datetime.fromisoformat(expected.replace("Z","+00:00")) != cycle:
            raise ValueError("Pedido IFS de outro ciclo")
        kind, step = args["levtype"], int(args["step"])
        levels = as_list(args["levelist"]) if kind == "pl" else [None]
        params = as_list(args["param"])
        if kind not in ("sfc","pl") or not all(p.isalnum() for p in params):
            raise ValueError("Campo IFS inválido")
        directory = self.root / cycle.strftime("%Y%m%d%H") / self.resolution / str(step) / kind
        directory.mkdir(parents=True, exist_ok=True)
        paths = {(p,l): directory / f"{p}-{l}.grib2" for p in params for l in levels}
        with (directory/".lock").open("a") as lock, TemporaryDirectory() as tmp:
            fcntl.flock(lock, fcntl.LOCK_EX)
            # Request only missing combinations, even for overlapping pressure profiles.
            groups = defaultdict(list)
            for p in params:
                missing = tuple(l for l in levels if not valid(paths[p,l]))
                if missing:
                    groups[missing].append(p)
            missing_count = sum(len(subset)*len(names) for subset, names in groups.items())
            print(f"IFS {cycle:%Y%m%d%H} {self.resolution} +{step:03} {kind}: "
                  f"{len(paths)-missing_count} reutilizados, {missing_count} em falta", flush=True)
            for subset, names in groups.items():
                request = dict(args, param=names)
                if kind == "pl":
                    request["levelist"] = list(subset)
                response = Path(tmp)/"fields.grib2"
                response.unlink(missing_ok=True)
                self.provider.retrieve(target=str(response), **request)
                needed = {(p,l) for p in names for l in subset}
                for key, raw in self.decode(response, cycle, step, kind):
                    if key not in needed:
                        raise ValueError(f"Campo inesperado ou duplicado: {key}")
                    needed.remove(key)
                    path = paths[key]
                    partial = path.with_suffix(".part")
                    partial.write_bytes(raw)
                    partial.replace(path)
                    path.with_suffix(".sha256").write_text(sha256(raw).hexdigest())
                    (self.root.parent / ".ifs-updated").touch()
                if needed:
                    raise ValueError(f"IFS +{step}: faltam {needed}")
            target = Path(target)
            stage = target.with_name(target.name+".assembling")
            with stage.open("wb") as output:
                for path in paths.values():
                    output.write(path.read_bytes())
            stage.replace(target)
        return SimpleNamespace(datetime=cycle, target=str(target), size=target.stat().st_size)


def valid(path):
    try:
        return path.with_suffix(".sha256").read_text() == sha256(path.read_bytes()).hexdigest()
    except (OSError, UnicodeError):
        return False
