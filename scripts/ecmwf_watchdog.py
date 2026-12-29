#!/usr/bin/env python3
"""Recover operational IFS products by comparing source availability with Pages."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
import urllib.error
import urllib.request

UTC = timezone.utc
def request_json(url: str, token: str, method="GET", payload=None):
    headers = {"Accept": "application/vnd.github+json",
               "Authorization": f"Bearer {token}",
               "X-GitHub-Api-Version": "2022-11-28",
               "User-Agent": "MeteoFox-ECMWF-Watchdog"}
    body = None if payload is None else json.dumps(payload).encode("utf-8")
    if body is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=body, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=25) as reply:
        return reply.status, reply.read()


PAGES = "https://dfraposo1991-lang.github.io/MeteoFox/"
# The 6 h frame provides the baseline for the first 3 h rainfall accumulation.
STEPS = range(6, 94, 3)
AREA_B_STEPS = range(9, 55, 3)
WIND_RAIN = {"tp", "10fg", "10u", "10v"}
REGIONAL_OPTIONAL = {"2t", "lcc"}
AREA_B_IMAGES = {f"{kind}_{step:03d}.png"
                 for kind in ("chuva", "rajadas") for step in AREA_B_STEPS}
EPOCH = datetime(1970, 1, 1, tzinfo=UTC)


def cycle_time(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")) if value else EPOCH


def public_json(name):
    stamp = int(datetime.now(UTC).timestamp() // 60)
    request = urllib.request.Request(f"{PAGES}{name}?watchdog={stamp}",
                                     headers={"Cache-Control": "no-cache"})
    try:
        with urllib.request.urlopen(request, timeout=12) as reply:
            return json.load(reply)
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return {}
        raise


def index_fields(cycle, step, resolution):
    stamp = cycle.strftime("%Y%m%d")
    hour = cycle.strftime("%H")
    suffixes = ("-sfc", "") if resolution == "0p1" else ("", "-sfc")
    for suffix in suffixes:
        url = (f"https://data.ecmwf.int/forecasts/{stamp}/{hour}z/ifs/{resolution}/oper/"
               f"{stamp}{hour}0000-{step}h-oper-fc{suffix}.index")
        try:
            with urllib.request.urlopen(url, timeout=8) as reply:
                return {json.loads(line).get("param") for line in reply if line.strip()}
        except urllib.error.HTTPError as error:
            if error.code != 404:
                return set()
        except (urllib.error.URLError, TimeoutError, ValueError):
            return set()
    return set()


def complete(cycle, resolution, read_index=index_fields):
    steps = STEPS if resolution == "0p25" else range(6, 55, 3)

    def has_fields(step):
        required = WIND_RAIN if step <= 90 else (WIND_RAIN - {"10fg"}) | {"10fg3"}
        if resolution == "0p1" and step in AREA_B_STEPS:
            required = required | REGIONAL_OPTIONAL
        return required <= read_index(cycle, step, resolution)

    # Bound requests for cycles that have not yet produced their final step.
    if not has_fields(steps[-1]):
        return False
    with ThreadPoolExecutor(max_workers=8) as pool:
        return all(pool.map(has_fields, steps[:-1]))


def short_ready(cycle, resolution, read_index=index_fields):
    """The AUTO baseline and +9..54 precipitation do not depend on wind at +93."""
    if resolution != "0p25":
        return complete(cycle, resolution, read_index)
    return rain_ready(cycle, resolution, read_index)


def rain_ready(cycle, resolution, read_index=index_fields):
    if "tp" not in read_index(cycle, 54, resolution):
        return False
    with ThreadPoolExecutor(max_workers=8) as pool:
        return all(pool.map(lambda h: "tp" in read_index(cycle, h, resolution), range(6,54,3)))


def producer_ready(cycle, resolution, delivered):
    if resolution != "0p25":
        return complete(cycle, resolution)
    if not short_ready(cycle, resolution):
        return False
    parts = delivered(cycle)
    if not {"tp54", "profiles54"} <= parts or complete(cycle, resolution):
        return True
    return "tpb54" not in parts and rain_ready(cycle, "0p1")


def delivered_parts(cycle, repo, token):
    parts = set()
    for part in ("tp54", "profiles54", "tpb54"):
        name = f"meteofox-v16d-ifs-{cycle:%Y%m%d%H}-{part}"
        _, raw = request_json(f"https://api.github.com/repos/{repo}/actions/artifacts?name={name}&per_page=100", token)
        if any(a.get("name") == name and not a.get("expired") and a.get("size_in_bytes",0) > 0
               and (a.get("workflow_run") or {}).get("head_branch") == "main"
               for a in json.loads(raw)["artifacts"]):
            parts.add(part)
    return parts


def published_cycles(manifest, report, cards):
    main_cycle = cycle_time(manifest.get("cycle_utc"))
    core_cycles = [cycle_time(report.get(product, {}).get("cycle_utc"))
                   for product in ("rain", "gust", "thetae")]
    regional = cycle_time(cards.get("cycle_utc"))
    valid_cards = (cards.get("complete_products") is True
                   and cards.get("area") == "B" and cards.get("resolution") == .1
                   and cards.get("directory") == regional.strftime("%Y%m%d%H")
                   and (cards.get("steps") == list(AREA_B_STEPS) if cards.get("schema") == 2
                        else set(cards.get("images", {})) == AREA_B_IMAGES))
    # Check the embedded grids independently of the archived Products panel.
    # Older reports lack region_b_cycle_utc; preserve their original contract.
    if valid_cards and regional == main_cycle:
        for name in ("rain", "gust", "cloud_rgb", "temperature"):
            product = report.get(name, {})
            if "region_b_cycle_utc" in product and cycle_time(product["region_b_cycle_utc"]) != regional:
                valid_cards = False
                break
    return min(main_cycle, *core_cycles), regional if valid_cards else EPOCH


def active_run(runs, target=None):
    for run in runs:
        if run.get("head_branch") != "main" or run.get("status") == "completed":
            continue
        # Only a strictly newer A may bypass a known regional recovery.
        title = run.get("display_title") or ""
        prefix = "MeteoFox | Completar Área B · "
        if title.startswith(prefix):
            if target is None:
                continue  # recheck after resolving the candidate
            try:
                stamp = datetime.strptime(title[len(prefix):], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC)
            except ValueError:
                return run
            if not target[1] and target[0] > stamp:
                continue
        return run
    return None


def recovery_target(now, published, is_complete=complete):
    # Four days of rolling Open Data, newest cycle first.
    cycle = now.replace(hour=now.hour // 6 * 6, minute=0, second=0, microsecond=0)
    main, regional = published
    for _ in range(16):
        if cycle <= min(main, regional):
            break
        # Always publish A first, even when both grids arrive together.
        # Once A is live, an outage of its source index must not block B.
        if cycle > main:
            if is_complete(cycle, "0p25"):
                return cycle, False
        elif cycle > regional and is_complete(cycle, "0p1"):
            if cycle == main or is_complete(cycle, "0p25"):
                return cycle, True
        cycle -= timedelta(hours=6)
    return None


def dispatch_inputs(cycle, regional):
    return {"cycle": cycle.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "only_025": str(not regional).lower(),
            "area_b_retry": str(regional).lower()}


def main():
    repo = os.environ["GITHUB_REPOSITORY"]
    token = os.environ["GITHUB_TOKEN"]
    base = f"https://api.github.com/repos/{repo}/actions/workflows/meteofox_ecmwf.yml"

    def runs():
        _, raw = request_json(base + "/runs?branch=main&per_page=100", token)
        return json.loads(raw)["workflow_runs"]

    def pages():
        return published_cycles(public_json("meteofox_ecmwf_manifest.json"),
                                public_json("forecast_products_status.json"),
                                public_json("produtos_area_b/manifest.json"))

    if match := active_run(runs()):
        print(f"ECMWF em curso ou na fila: #{match['id']}")
        return 0
    published = pages()
    print(f"Publicado A/C: {published[0]:%Y-%m-%d %HZ} | Área B: {published[1]:%Y-%m-%d %HZ}")
    def delivered(cycle):
        return delivered_parts(cycle, repo, token)

    target = recovery_target(datetime.now(UTC), published,
                             lambda cycle,res: producer_ready(cycle,res,delivered))
    if target is None:
        print("Nenhum ciclo completo mais recente disponível.")
        return 0
    if match := active_run(runs(), target):
        print(f"ECMWF entretanto iniciado: #{match['id']}")
        return 0
    cycle, regional = target
    current_main, current_regional = pages()
    if cycle <= (current_regional if regional else current_main):
        print("O ciclo candidato já foi publicado.")
        return 0
    stamp = cycle.strftime("%Y-%m-%dT%H:%M:%SZ")
    status, _ = request_json(base + "/dispatches", token, method="POST",
                             payload={"ref": "main", "inputs": dispatch_inputs(cycle, regional)})
    if status != 204:
        raise RuntimeError(f"Despacho ECMWF rejeitado (HTTP {status})")
    print(f"Recuperação solicitada: {stamp} | Área B completa na origem: {regional}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
