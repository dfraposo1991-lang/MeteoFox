"""Read-only health summary for MeteoFox Control (AUTO, never CIMFA)."""
import argparse
import datetime as dt
import json
from urllib.request import urlopen

BASE="https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/"
UTC=dt.timezone.utc


def diagnose(published, recovery, now=None):
    now=now or dt.datetime.now(UTC)
    run=dt.datetime.fromisoformat(published["run"])
    age=(now-run).total_seconds()/3600
    details={"published_run":run.isoformat(),"age_hours":round(age,2),"checked_utc":now.isoformat()}
    if published.get("version") in (17,19):
        details["regions"]={name:{key:view["runs"] for key,view in views.items()}
                            for name,views in published["regions"].items()}
        details["incomplete"]=(recovery or {}).get("incomplete",{})
        details["errors_v17"]=(recovery or {}).get("errors_v17",{})
    if not recovery or not recovery.get("last_attempt_utc"):
        return dict(details,state="unknown",detail="Sem checkpoint de recuperação; verificar Actions")
    last=dt.datetime.fromisoformat(recovery["last_attempt_utc"])
    details.update(last_attempt_utc=last.isoformat(),candidates=recovery.get("candidates",{}))
    if (now-last).total_seconds()>45*60:
        return dict(details,state="scheduler_or_runner_delay",detail="Sem nova tentativa em 45 min; verificar Actions para distinguir fila/agendamento")
    state=recovery.get("state")
    if state in {"validation_error","internal_error","publication_error"}:
        return dict(details,state=state)
    if state=="ready" and recovery.get("candidate_run") and dt.datetime.fromisoformat(recovery["candidate_run"])>run:
        return dict(details,state="publication_pending")
    if state=="waiting_for_first_cycle":
        return dict(details,state=state,not_before=recovery.get("not_before"))
    if state=="pending":
        errors=[err for candidate in details["candidates"].values() for err in candidate.get("errors",{}).values()]
        if errors and all(err["kind"]=="source_unavailable" for err in errors):
            return dict(details,state="source_unavailable")
        if any(err["kind"]=="validation_or_collection_error" for err in errors):
            return dict(details,state="validation_or_collection_error")
        return dict(details,state="recovering")
    return dict(details,state="validated" if state in {"published","current"} else "unknown")


def fetch(url):
    with urlopen(url,timeout=20) as response:
        return json.load(response)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.parse_args()
    published=fetch(BASE+"main/avisos_precipitacao.json")
    try:
        recovery=fetch(BASE+"meteofox-auto-v16d-data/status.json")
    except (OSError,ValueError):
        recovery=None
    print(json.dumps(diagnose(published,recovery),ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
