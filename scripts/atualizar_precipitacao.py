"""Recover AUTO inputs independently; publish each validated regional series."""
import argparse
import datetime as dt
import json
from pathlib import Path
import os
import subprocess
import shutil
import sys

import avisos_recovery as recovery
import avisos_shared as shared
from functools import partial

UTC = dt.timezone.utc


def candidates(previous, now, explicit=None, not_before=None):
    def permitted(cycle):
        return cycle > previous and (not_before is None or cycle >= not_before)
    if explicit is not None:
        if explicit.hour not in (0, 6, 12, 18) or explicit > now:
            raise ValueError("Ciclo inválido")
        return [explicit] if permitted(explicit) else []
    eligible = now - dt.timedelta(hours=3)
    latest = eligible.replace(hour=eligible.hour//6*6, minute=0, second=0, microsecond=0)
    # Keep two candidate cycles; an unavailable newer cycle cannot erase the
    # partially recovered older one. A persistently unavailable older run
    # cannot block subsequent runs forever either.
    return [c for c in (latest-dt.timedelta(hours=6), latest) if permitted(c)]


def read_run(path):
    run = dt.datetime.fromisoformat(json.loads(path.read_text())["run"])
    if run.tzinfo is None or run.utcoffset() != dt.timedelta(0) or run.hour % 6 or run.minute or run.second or run.microsecond:
        raise ValueError("RUN publicado inválido")
    return run


def validate_output(path, cycle, limits=Path("avisos_limites.json")):
    data = json.loads(path.read_text())
    geo = json.loads(limits.read_text())
    features = geo["districts"] + geo["municipalities"]
    expected = [(cycle+dt.timedelta(hours=h)).isoformat() for h in range(9,54,3)]
    if data["run"] != cycle.isoformat() or data["times"] != expected:
        raise ValueError("RUN ou validade do AUTO incoerente")
    def valid(row):
        return isinstance(row,list) and len(row)==15 and all(type(v) is int and 0<=v<=3 for v in row)
    if len(data["values"]) != len(features) or not all(map(valid,data["values"])):
        raise ValueError("Cobertura/categorias dos avisos inválidas")
    if set(data["models"]) != {"IFS","AIFS","GFS","ICON"}:
        raise ValueError("Modelos em falta ou inesperados")
    continental = set()
    all_ids = {str(i) for i in range(len(features))}
    for i, f in enumerate(features):
        prop=f["properties"]
        if (prop.get("district") or prop["name"]) not in {"Açores","Madeira"}:
            continental.add(str(i))
    for m, rows in data["models"].items():
        if set(rows) != (all_ids if m == "IFS" else continental) or not all(map(valid,rows.values())):
            raise ValueError(f"Cobertura {m} incorreta")
    for i in all_ids-continental:
        if data["models"]["IFS"][i] != data["values"][int(i)]:
            raise ValueError("Ilhas não correspondem exclusivamente ao IFS")
    return data


def prune(root, cycles, previous):
    folder = root/"fields"
    keep = {recovery.stamp(c) for c in cycles} | {recovery.stamp(previous)}
    if folder.is_dir():
        for path in folder.iterdir():
            if path.is_dir() and len(path.name)==10 and path.name.isdigit() and path.name not in keep:
                shutil.rmtree(path)


def run(root, published, output, budget, explicit=None, reference=None, now=None, shared_roots=(), not_before=None):
    if output.resolve() == published.resolve():
        raise ValueError("A saída candidata deve ser independente da publicação")
    output.unlink(missing_ok=True)
    previous = read_run(published)
    now = now or dt.datetime.now(UTC)
    old = json.loads(published.read_text())
    # A model arriving later in the same cycle must still be considered.
    floor = dt.datetime.fromisoformat(old.get("recovery_floor",old["run"]))
    cycles = candidates(floor, now, explicit, not_before)
    prune(root, set(cycles) | set(candidates(floor, now, not_before=not_before)), previous)
    start = now.isoformat()
    producer_tasks = {t for c in cycles for t in shared.shared_tasks(c)}
    imported = shared.import_fields(root, shared_roots, cycles) if cycles else {}
    deferred = set(producer_tasks)
    if not recovery.icon_ready(root):
        deferred.update(t for c in cycles for t in recovery.tasks(c) if t.model == "icon")
    errors = recovery.recover(root, cycles, budget, exclude=deferred,
                              collect=partial(recovery.collect_field, allow_icon_download=False))
    # The producer may have finished while the independent model tasks ran.
    # Recheck only incomplete cycles. Never call recovery or providers twice.
    if os.getenv("IFS_LATE_IMPORT") == "1":
        pending = [c for c in cycles if any(
            t.model == "ifs" and t.cycle == c and not recovery.complete(root, t)
            for t in producer_tasks)]
        if pending:
            try:
                result = subprocess.run(
                    ["bash", "scripts/import_ifs_auto.sh", *map(recovery.stamp, pending)],
                    stdout=subprocess.PIPE, text=True, timeout=60, check=True)
                paths = [Path(p) for p in result.stdout.splitlines() if p]
                if paths:
                    for key, count in shared.import_fields(root, paths, pending).items():
                        imported[key] = imported.get(key, 0) + count
            except (OSError, subprocess.SubprocessError) as exc:
                print(f"V30 late import deferred: {exc}")
    status = {"schema":1,"last_attempt_utc": start,"published_run": previous.isoformat(),
              "state":("waiting_for_first_cycle" if not_before and previous < not_before else "current") if not cycles else "pending",
              "not_before":not_before.isoformat() if not_before else None, "candidates": {}, "expected_fields_per_cycle":len(recovery.tasks(previous))}
    for cycle in cycles:
        key = recovery.stamp(cycle)
        details = {"run": cycle.isoformat(), "models":{}, "errors":errors.get(key,{})}
        details["shared_required"] = sum(t.cycle == cycle for t in producer_tasks)
        details["shared_imported_this_attempt"] = imported.get(key, 0)
        details["shared_pending"] = []
        missing = []
        for task in recovery.tasks(cycle):
            group = details["models"].setdefault(task.group, {"required":0,"valid":0,"missing":[]})
            group["required"] += 1
            if recovery.complete(root,task):
                group["valid"] += 1
            else:
                group["missing"].append(task.key)
                missing.append(task.key)
                if task in producer_tasks:
                    details["shared_pending"].append(task.key)
        details["state"] = "pending" if missing else "fields_complete"
        details["aifs_reference"] = recovery.reference_aifs(root,cycle,reference)
        status["candidates"][key] = details
    if cycles:
        import avisos_v17
        # The previous cycle is read locally only, for the first mixed-run pair.
        eligible = set(cycles)
        if previous >= max(cycles)-dt.timedelta(hours=6):
            eligible.add(previous)
        data = avisos_v17.publish(root, eligible, old, status)
        if data:
            avisos_v17.validate(data,old)
            output.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"),allow_nan=False))
            status.update(state="ready",candidate_run=data["run"])
        elif status.get("errors_v17"):
            status["state"]="validation_error"
        elif all(c["state"]=="fields_complete" for c in status["candidates"].values()):
            status["state"]="current"
    status["finished_utc"] = dt.datetime.now(UTC).isoformat()
    recovery.atomic_json(root/"status.json", status)
    print(json.dumps({"state":status["state"],"published_run":status["published_run"],"candidate_run":status.get("candidate_run"),
                      "candidates":{k:{m:f"{v['valid']}/{v['required']}" for m,v in d['models'].items()} for k,d in status['candidates'].items()}},ensure_ascii=False),flush=True)
    return status


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--cache",type=Path,default=Path("avisos_cache"))
    p.add_argument("--published",type=Path,default=Path("avisos_precipitacao.json"))
    p.add_argument("--output",type=Path,default=Path("avisos_candidate.json"))
    p.add_argument("--budget-seconds",type=int,default=540)
    p.add_argument("--cycle",type=lambda x:dt.datetime.strptime(x,"%Y%m%d%H").replace(tzinfo=UTC))
    p.add_argument("--not-before",type=lambda x:dt.datetime.strptime(x,"%Y%m%d%H").replace(tzinfo=UTC),
                   help="Primeiro RUN autorizado; nunca recolher ciclos anteriores")
    p.add_argument("--aifs-reference",type=Path)
    p.add_argument("--shared-root",type=Path,action="append",default=[],
                   help="Snapshot do produtor; sem campos partilhados o AUTO aguarda")
    args=p.parse_args()
    if args.not_before and args.not_before.hour not in (0,6,12,18):
        p.error("Primeiro RUN inválido")
    if args.budget_seconds<1:
        p.error("Orçamento de tempo inválido")
    status=run(args.cache,args.published,args.output,args.budget_seconds,args.cycle,args.aifs_reference,shared_roots=args.shared_root,not_before=args.not_before)
    # Both maps read the pair from the existing leased AUTO snapshot.
    try:
        from convection26 import publish
        publish(args.cache)
    except Exception as exc:
        print(f"V26: {exc}", flush=True)
    from avisos_trovoada import attach
    attach(args.cache, args.published, args.output)
    if status["state"]=="validation_error":
        sys.exit(1)


if __name__=="__main__":
    main()
