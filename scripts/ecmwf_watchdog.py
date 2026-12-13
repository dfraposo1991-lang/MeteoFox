#!/usr/bin/env python3
"""Vigia ECMWF MeteoFox. Deteta ciclos sem workflow iniciado e recupera uma vez.

Sem pacotes externos: usa apenas GitHub REST, GITHUB_TOKEN do próprio workflow.
Cada janela cron tem uma correspondência fixa para o ciclo ECMWF (UTC).
A verificação deve acontecer depois de 70+ minutos de tolerância.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
import urllib.error
import urllib.request

UTC = timezone.utc
# (hora, minuto da verificação ECMWF original, ciclo de referência)
WINDOWS = ((2, 40, 18), (9, 45, 0), (14, 40, 6), (21, 45, 12))
GRACE = timedelta(minutes=70)
MAX_AGE = timedelta(hours=3)


def latest_window(now: datetime):
    """Devolve (hora nominal, ciclo) da janela mais recente em UTC."""
    now = now.astimezone(UTC)
    windows = []
    for offset in (0, -1):
        date = now.date() + timedelta(days=offset)
        for hour, minute, cycle_hour in WINDOWS:
            nominal = datetime(date.year, date.month, date.day, hour, minute, tzinfo=UTC)
            if nominal > now:
                continue
            cycle_date = date - timedelta(days=1) if (hour == 2) else date
            cycle = datetime(cycle_date.year, cycle_date.month, cycle_date.day,
                             cycle_hour, tzinfo=UTC)
            windows.append((nominal, cycle))
    return max(windows, key=lambda pair: pair[0])


def evaluate(now: datetime, runs: list[dict]):
    """Decide sem executar efeitos: fora da janela, coberto ou recuperar."""
    nominal, cycle = latest_window(now)
    elapsed = now - nominal
    cycle_text = cycle.strftime("%Y-%m-%dT%H:%M:%SZ")
    if elapsed < GRACE or elapsed > MAX_AGE:
        return ("outside", nominal, cycle_text, None)
    # Uma execução agendada ou manual já iniciada desde esta janela basta.
    # Nunca lançar uma segunda enquanto a primeira está em curso/na fila,
    # mesmo que demore a publicar.
    for run in runs:
        if run.get("event") not in ("schedule", "workflow_dispatch"):
            continue
        if run.get("display_title") == "MeteoFox | ECMWF antecipado 0,25°":
            continue
        if run.get("head_branch") != "main":
            continue
        created_raw = run.get("created_at") or ""
        try:
            created = datetime.fromisoformat(created_raw.replace("Z", "+00:00"))
        except (ValueError, TypeError):
            continue
        if nominal - timedelta(minutes=2) <= created <= now:
            return ("covered", nominal, cycle_text, run)
    return ("recover", nominal, cycle_text, None)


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


AREA_B_NAME = "MeteoFox | Completar Área B"
AREA_B_STEPS = range(9, 55, 3)
WIND_RAIN_FIELDS = {"tp", "10fg", "10u", "10v"}
AREA_B_FIELDS = {
    "rain": WIND_RAIN_FIELDS,
    "gust": WIND_RAIN_FIELDS,
    "cloud_rgb": {"lcc", "mcc", "hcc"},
    "temperature": {"2t", "2d"},
    "ceiling": {"2t", "2d", "lcc"},
}


def public_json(url):
    request = urllib.request.Request(url, headers={"Cache-Control": "no-cache"})
    with urllib.request.urlopen(request, timeout=12) as reply:
        return json.load(reply)


def index_fields(cycle, step):
    stamp = cycle.strftime("%Y%m%d")
    hour = cycle.strftime("%H")
    url = (f"https://data.ecmwf.int/forecasts/{stamp}/{hour}z/ifs/0p1/oper/"
           f"{stamp}{hour}0000-{step}h-oper-fc-sfc.index")
    try:
        with urllib.request.urlopen(url, timeout=8) as reply:
            return {json.loads(line).get("param") for line in reply if line.strip()}
    except (urllib.error.URLError, TimeoutError, ValueError):
        return set()


def missing_products(cycle_text, runs, report, cards, read_index=index_fields):
    title = f"{AREA_B_NAME} · {cycle_text}"
    if any(run.get("display_title") == title or run.get("status") != "completed"
           for run in runs if run.get("head_branch") == "main"):
        return []
    cycle = datetime.fromisoformat(cycle_text.replace("Z", "+00:00"))
    stamp = cycle.isoformat()
    # Do not recover an older run after the regional base has advanced.
    if any(report.get(p, {}).get("cycle_utc", "") > stamp for p in ("rain", "gust")):
        return []
    regional = [p for p in ("rain", "gust", "cloud_rgb", "temperature", "ceiling",
                            "k_index", "tcucb", "snow", "thetae")
                if report.get(p, {}).get("cycle_utc") != stamp]
    expected = {f"{kind}_{step:03d}.png" for kind in ("chuva", "rajadas") for step in AREA_B_STEPS}
    have_cards = (cards.get("cycle_utc", "").replace("Z", "+00:00") == stamp
                  and cards.get("directory") == cycle.strftime("%Y%m%d%H")
                  and cards.get("resolution") == .1 and cards.get("area") == "B"
                  and set(cards.get("images", {})) == expected)
    if not have_cards and all(report.get(p, {}).get("region_b_cycle_utc") == stamp for p in ("rain", "gust")):
        regional.append("cartas Área B")
    missing = {
        name for name in AREA_B_FIELDS
        if (row := report.get(name, {})).get("cycle_utc") == cycle.isoformat()
        and row.get("region_b_cycle_utc") != cycle.isoformat()
    }
    if not missing:
        return regional
    with ThreadPoolExecutor(max_workers=4) as executor:
        fields = list(executor.map(lambda step: read_index(cycle, step), AREA_B_STEPS))
    common = set.intersection(*fields)
    if "rain" in missing and WIND_RAIN_FIELDS <= common:
        if not WIND_RAIN_FIELDS <= read_index(cycle, 6):
            missing.discard("rain")
    return regional + sorted(name for name in missing if AREA_B_FIELDS[name] <= common)


def main():
    repo = os.environ["GITHUB_REPOSITORY"]
    token = os.environ["GITHUB_TOKEN"]
    now = datetime.now(UTC)
    base = f"https://api.github.com/repos/{repo}"
    status, raw = request_json(
        base + "/actions/workflows/meteofox_ecmwf.yml/runs?per_page=100", token)
    assert status == 200, "GitHub API não devolveu 200"
    runs = json.loads(raw)["workflow_runs"]
    decision, nominal, cycle, matched = evaluate(now, runs)
    print(f"Janela ECMWF {nominal.isoformat()} | ciclo {cycle}", flush=True)
    print(f"Vigia: {decision}", flush=True)
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write("### MeteoFox — controlo do agendamento ECMWF\n")
            f.write(f"- Janela nominal: `{nominal:%Y-%m-%d %H:%M} UTC`\n")
            f.write(f"- Ciclo esperado: `{cycle}`\n")
            f.write(f"- Decisão: **{decision}**\n")
    if decision == "covered":
        delay = (datetime.fromisoformat(matched["created_at"].replace("Z", "+00:00"))
                 - nominal).total_seconds() / 60
        print(f"Execução #{matched['id']} ({matched['status']}) | desvio {delay:+.1f} minutos")
        if summary:
            with open(summary, "a", encoding="utf-8") as f:
                f.write(f"- Execução existente: [#{matched['id']}]({matched['html_url']})"
                        f" | atraso {delay:+.1f} minutos | estado `{matched['status']}`\n")
        if matched["status"] == "completed":
            try:
                report = public_json("https://dfraposo1991-lang.github.io/MeteoFox/forecast_products_status.json")
            except (urllib.error.URLError, TimeoutError, ValueError) as error:
                print(f"Área B: estado publicado indisponível: {error}")
            else:
                try:
                    cards = public_json("https://dfraposo1991-lang.github.io/MeteoFox/produtos_area_b/manifest.json")
                except urllib.error.HTTPError as error:
                    if error.code != 404:
                        raise
                    cards = {}
                ready = missing_products(cycle, runs, report, cards)
                if ready:
                    status, _ = request_json(
                        base + "/actions/workflows/meteofox_ecmwf.yml/dispatches", token, method="POST",
                        payload={"ref": "main", "inputs": {"cycle": cycle, "area_b_retry": "true"}})
                    if status != 204:
                        raise RuntimeError(f"Despacho Área B rejeitado (HTTP {status})")
                    print(f"Área B: complemento solicitado para {cycle}: {', '.join(ready)}", flush=True)
                else:
                    print("Área B: sem complemento pronto ou já solicitado", flush=True)
    elif decision == "recover":
        # GitHub devolve HTTP 204 quando o despacho foi aceite.
        status, _ = request_json(
            base + "/actions/workflows/meteofox_ecmwf.yml/dispatches",
            token, method="POST",
            payload={"ref": "main", "inputs": {"cycle": cycle}})
        if status != 204:
            raise RuntimeError(f"Despacho de recuperação rejeitado (HTTP {status})")
        print(f"RECUPERAÇÃO DISPARADA: ciclo {cycle}", flush=True)
        if summary:
            with open(summary, "a", encoding="utf-8") as f:
                f.write(f"- **Recuperação acionada** para o ciclo `{cycle}`\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
