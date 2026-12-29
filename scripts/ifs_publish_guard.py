"""Compare the validated Pages package with live IFS metadata under the Pages lock."""
import json
import os
import sys
import time
from datetime import datetime
from pathlib import Path
from urllib.request import Request, urlopen

BASE = "https://dfraposo1991-lang.github.io/MeteoFox/"
PRODUCTS = {"rain", "gust", "thetae", "ceiling", "tcucb", "cloud_rgb",
            "temperature", "k_index", "snow"}


def cycle(value):
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if stamp.tzinfo is None:
        raise ValueError("Ciclo sem fuso horário")
    return stamp


def snapshot(read):
    products = read("forecast_products_status.json")
    if not PRODUCTS.issubset(products):
        raise ValueError("Estado IFS incompleto")
    return dict(main=read("meteofox_ecmwf_manifest.json")["cycle_utc"],
                archive=read("produtos_area_b/manifest.json")["cycle_utc"],
                products=products)


def check(candidate, live):
    for key in ("main", "archive"):
        if cycle(candidate[key]) < cycle(live[key]):
            raise ValueError(f"{key}: ciclo anterior ao publicado")
    for name, old in live["products"].items():
        if name in ("k_index", "tcucb") and candidate["products"].get(name, {}).get("status") == "external-v26":
            # Pair publication is monotonic under the AUTO snapshot lease.
            continue
        new = candidate["products"].get(name, {})
        if name == "ceiling" and new.get("status") == "external-gfs":
            continue
        if name == "ceiling" and old.get("status") == "external-gfs":
            raise ValueError("ceiling: regressão para diagnóstico IFS experimental")
        if old.get("status") == "unavailable":
            continue
        if new.get("status") == "unavailable" or not new.get("cycle_utc"):
            raise ValueError(f"{name}: perda do produto publicado")
        rank = {"legacy":0,"a2":1,"a3":2}
        if rank.get(old.get("area_geometry"),0) > rank.get(new.get("area_geometry"),0):
            raise ValueError(f"{name}: regressão da Área A alargada")
        before, after = cycle(old["cycle_utc"]), cycle(new["cycle_utc"])
        if after < before or new["missing_frames"] > old["missing_frames"]:
            raise ValueError(f"{name}: regressão de ciclo ou cobertura")
        fine = new.get("region_b_cycle_utc")
        if fine and cycle(fine) != after:
            raise ValueError(f"{name}: complemento regional incompatível")
        # A newer A supersedes the old overlay, but a rebuild of the same
        # cycle must never discard an already published fine grid.
        if after == before and old.get("region_b_cycle_utc") and not fine:
            raise ValueError(f"{name}: perda da Área B do mesmo ciclo")


def remote(name):
    req = Request(f"{BASE}{name}?guard={time.time_ns()}",
                  headers={"Cache-Control": "no-cache"})
    with urlopen(req, timeout=15) as response:
        return json.load(response)


def verify(candidate):
    for attempt in range(3):
        try:
            live = snapshot(remote)
            break
        except (OSError, ValueError, KeyError):
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)
    check(candidate, live)
    print("IFS validado antes da publicação:", candidate["main"])


if __name__ == "__main__":
    if len(sys.argv) == 2:
        root = Path(sys.argv[1])
        package = snapshot(lambda name: json.loads((root / name).read_bytes()))
        check(package, package)
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            print("package=" + json.dumps(package, separators=(",", ":")), file=out)
    else:
        verify(json.loads(os.environ["IFS_PACKAGE"]))
