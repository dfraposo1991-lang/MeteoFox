#!/usr/bin/env python3
"""Select a complete IFS cycle using ECMWF indexes before generating maps."""

# Full-cycle retry after separating the generation queue from Pages publication.
# This check is intentionally part of the ECMWF producer trigger.

import argparse
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import time

from scripts.ecmwf_watchdog import complete, short_ready, cycle_time, public_json, published_cycles

UTC = timezone.utc

# Expected UTC windows only determine how long to keep checking for a new cycle.
CHECKS = ((21, 45, 12), (14, 40, 6), (9, 45, 0), (2, 40, 18))
EARLY_CHECKS = ((19, 49, 12), (12, 42, 6), (7, 49, 0), (0, 42, 18))


def expected_cycle(now, *, early=False):
    now = now.astimezone(UTC)
    for hour, minute, cycle_hour in EARLY_CHECKS if early else CHECKS:
        if (now.hour, now.minute) >= (hour, minute):
            day = now - timedelta(days=1) if cycle_hour == 18 else now
            return day.replace(hour=cycle_hour, minute=0, second=0, microsecond=0)
    return (now - timedelta(days=1)).replace(hour=12, minute=0, second=0, microsecond=0)


def published_reference():
    manifest = public_json("meteofox_ecmwf_manifest.json")
    if not manifest.get("cycle_utc"):
        raise ValueError("Manifesto ECMWF público sem ciclo de referência.")
    # Match the watchdog: a new manifest alone does not prove that the
    # validated products were replaced instead of falling back to older data.
    report = public_json("forecast_products_status.json")
    if not report:
        raise ValueError("Relatório de produtos IFS indisponível")
    return published_cycles(manifest, report, public_json("produtos_area_b/manifest.json"))


def select_cycle(now, published, regional, *, early=False, requested=None, regional_retry=False,
                 is_complete=complete):
    """Use the latest complete cycle, or finish the published cycle's Area B."""
    if requested is not None:
        if regional_retry:
            if requested <= regional or not is_complete(requested, "0p1"):
                return None
            return requested if requested == published or is_complete(requested, "0p25") else None
        if requested < published:
            return None
        if requested > published:
            coarse_ready = is_complete(requested, "0p25")
            fine_ready = early or is_complete(requested, "0p1")
            return requested if coarse_ready and fine_ready else None
        return requested if not early and requested > regional and is_complete(requested, "0p1") else None

    cycle = now.replace(hour=now.hour // 6 * 6, minute=0, second=0, microsecond=0)
    for _ in range(16):
        if cycle <= published:
            break
        if is_complete(cycle, "0p25"):
            # O modo completo só avança com o conjunto regional 0,1° pronto.
            # O modo antecipado publica apenas 0,25° e não deve esperar pela Área B.
            if early or is_complete(cycle, "0p1"):
                return cycle
        cycle -= timedelta(hours=6)

    if not early and published > regional and is_complete(published, "0p1"):
        return published
    return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tries", type=int, default=10)
    parser.add_argument("--interval", type=int, default=600, help="segundos entre verificações")
    parser.add_argument("--cycle", type=cycle_time, help="ciclo UTC fixado pela recuperação")
    parser.add_argument("--area-b-retry", action="store_true", help="complementar a Área B de um ciclo específico")
    args = parser.parse_args()
    if args.tries < 1 or args.interval < 0:
        parser.error("tries deve ser >=1 e interval >=0")
    if args.cycle and (args.cycle.hour not in (0, 6, 12, 18) or args.cycle.minute or args.cycle.second):
        parser.error("ciclo inválido")

    early = os.environ.get("ECMWF_ONLY_025") == "true"
    for attempt in range(1, args.tries + 1):
        now = datetime.now(UTC)
        print(f"Verificação {attempt}/{args.tries} em {now:%H:%M:%S} UTC", flush=True)
        try:
            published, regional = published_reference()
            cycle = select_cycle(now, published, regional, early=early, requested=args.cycle,
                                 regional_retry=args.area_b_retry,
                                 is_complete=short_ready if early and not args.area_b_retry else complete)
        except (OSError, ValueError) as error:
            print(f"Falha na verificação ECMWF: {error}", flush=True)
            if attempt == args.tries:
                return 1
        else:
            if cycle is not None:
                value = cycle.strftime("%Y-%m-%dT%H:%M:%SZ")
                print(f"Ciclo público {published:%Y-%m-%d %HZ} · Ciclo confirmado para produção: {value}", flush=True)
                for variable, entry in (("GITHUB_ENV", f"ECMWF_EXPECTED_RUN_UTC={value}"),
                                        ("GITHUB_OUTPUT", f"cycle={value}")):
                    if path := os.environ.get(variable):
                        with Path(path).open("a", encoding="utf-8") as handle:
                            print(entry, file=handle)
                return 0
            wait_for = args.cycle or expected_cycle(now, early=early)
            regional_pending = not early and regional < wait_for and (
                args.area_b_retry or wait_for == published)
            # A execução agendada pode chegar fora da janela prevista. Não
            # abandonar as tentativas se já existe um ciclo nominal mais novo.
            nominal = now.replace(hour=now.hour // 6 * 6, minute=0, second=0, microsecond=0)
            pending = (args.cycle or nominal) > published or regional_pending
            if attempt == args.tries or (wait_for <= published and not pending):
                print(f"Sem atualização completa. Manter a publicação de {published:%Y-%m-%d %HZ}.", flush=True)
                if path := os.environ.get("GITHUB_STEP_SUMMARY"):
                    with Path(path).open("a", encoding="utf-8") as handle:
                        print("### Sem novo ciclo completo — nenhuma publicação efetuada.", file=handle)
                return 0
        time.sleep(args.interval)


if __name__ == "__main__":
    raise SystemExit(main())
