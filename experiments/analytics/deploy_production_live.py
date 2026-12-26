"""Explicitly authorized activation of the dedicated collector only.

Runs after the same-commit synthetic fixture job, never on a push.
The public website remains inert until its separate reviewed publication.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
import urllib.error
import urllib.request
import deploy_fixture as cf
import deploy_production_disabled as prod

CONFIRM=os.environ.get("MF_ANALYTICS_CONFIRM","")
RUN=os.environ.get("GITHUB_RUN_ID","")
SHA=os.environ.get("GITHUB_SHA","")
URL="https://meteofox-analytics-private.meteofox-analytics.workers.dev/events"
SCRIPT="/workers/scripts/"+prod.COLLECTOR

def verify():
    if (CONFIRM!="activate-consented-only" or not cf.TOKEN or not prod.GITHUB_TOKEN
        or os.environ.get("GITHUB_REPOSITORY")!=prod.REPO
        or os.environ.get("GITHUB_REF")!="refs/heads/main"
        or not re.fullmatch(r"[a-f0-9]{32}",cf.ACCOUNT)
        or hashlib.sha256(cf.ACCOUNT.encode()).hexdigest()!=cf.EXPECTED_ACCOUNT_HASH
        or not re.fullmatch(r"[1-9][0-9]{5,15}",RUN)
        or not re.fullmatch(r"[a-f0-9]{40}",SHA)
        or not cf.WRANGLER.is_file()):
        raise RuntimeError("Explicit activation authorization or account verification missing")
    run=prod.gh("/actions/runs/"+RUN)
    expected=".github/workflows/meteofox_analytics_activate.yml"
    if (str(run.get("id"))!=RUN or run.get("path") not in (expected,expected+"@refs/heads/main")
        or run.get("event")!="workflow_dispatch" or run.get("head_branch")!="main"
        or run.get("head_sha")!=SHA or (run.get("head_repository") or {}).get("full_name")!=prod.REPO):
        raise RuntimeError("Activation workflow identity mismatch")
    attempt=run.get("run_attempt")
    if not isinstance(attempt,int) or attempt<1:
        raise RuntimeError("Activation workflow attempt missing")
    jobs=prod.gh("/actions/runs/"+RUN+"/attempts/"+str(attempt)+"/jobs").get("jobs",[])
    matches=[j for j in jobs if j.get("name")=="synthetic-fixture"]
    if len(matches)!=1 or matches[0].get("status")!="completed" or matches[0].get("conclusion")!="success":
        raise RuntimeError("Same-attempt synthetic fixture job has not passed")
    print("Explicit main activation and same-commit synthetic fixture verified.",flush=True)

def existing_prod_db(fixture):
    rows=cf.api("GET","/d1/database?name="+prod.PROD_DB)
    matches=[r for r in rows if r.get("name")==prod.PROD_DB]
    if len(matches)!=1:raise RuntimeError("Existing exact production database required")
    db=matches[0].get("uuid","")
    if not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}",db) or db==fixture:
        raise RuntimeError("Production DB identity mismatch")
    record=cf.api("GET","/d1/database/"+db)
    if record.get("uuid")!=db or record.get("name")!=prod.PROD_DB or record.get("jurisdiction")!="eu":
        raise RuntimeError("Not exact EU production database")
    return db

def assert_secret():
    values=cf.api("GET",SCRIPT+"/secrets")
    if not isinstance(values,list) or not any(v.get("name")=="ANALYTICS_HMAC_KEY" and v.get("type")=="secret_text" for v in values):
        raise RuntimeError("Existing production HMAC secret not confirmed")

def assert_state(db,enabled,public):
    settings=cf.api("GET",SCRIPT+"/settings")
    bindings=settings.get("bindings")
    if not isinstance(bindings,list):raise RuntimeError("Cannot verify collector bindings")
    values=[b for b in bindings if b.get("name")=="ENABLE_METRICS"]
    if len(values)!=1 or values[0].get("type")!="plain_text" or values[0].get("text")!=str(enabled).lower():
        raise RuntimeError("Collector activation state not confirmed")
    # Reuse the exact D1 and fixture-mode guards on a copy with normalized switch.
    safe={**settings,"bindings":[{**b,"text":"false"} if b.get("name")=="ENABLE_METRICS" else b for b in bindings]}
    prod.assert_disabled_settings(safe,db)
    route=cf.api("GET",SCRIPT+"/subdomain")
    if route.get("enabled") is not public or route.get("previews_enabled") is not False:
        raise RuntimeError("Unexpected public/preview route state")
    assert_secret()

def config_for(db,enabled,public):
    cfg=prod.make_config(db)
    cfg["workers_dev"]=public
    cfg["vars"]["ENABLE_METRICS"]=str(enabled).lower()
    return cfg

def http_status(method,body=None,origin="https://meteofox.pt"):
    # No valid analytics events ever sent to the production resource.
    req=urllib.request.Request(URL,data=None if body is None else body.encode(),method=method,
        headers={"Origin":origin,"Content-Type":"text/plain;charset=UTF-8","User-Agent":"MeteoFoxActivation/1.0"})
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args,**kwargs):return None
    try:
        with urllib.request.build_opener(NoRedirect).open(req,timeout=8) as resp:return resp.status
    except urllib.error.HTTPError as error:return error.code

def smoke(enabled,status=http_status,sleep=time.sleep):
    expected=(405,400,403) if enabled else (404,404,404)
    sleep(45)
    streak=0
    for _ in range(12):
        try:
            actual=(status("GET"),status("POST","{}"),status("POST","{}","https://example.invalid"))
            matched=actual==expected
        except (urllib.error.URLError,TimeoutError,OSError):matched=False
        streak=streak+1 if matched else 0
        if streak==3:return
        sleep(10)
    raise RuntimeError("Production collector negative checks did not stabilize")

def main():
    verify()
    os.environ["WRANGLER_SEND_METRICS"]="false"
    if cf.api("GET","/workers/subdomain").get("subdomain")!=prod.EXPECTED_SUBDOMAIN:
        raise RuntimeError("Dedicated account subdomain mismatch")
    fixture=prod.verified_fixture_db()
    db=existing_prod_db(fixture)
    prod.assert_existing_disabled(db,required=True)
    assert_secret()
    prod.empty_schema(db,True)
    with tempfile.TemporaryDirectory(prefix="meteofox-consented-collector-") as tmp:
        config=Path(tmp)/"wrangler.json"
        def deploy(enabled,public):
            config.write_text(json.dumps(config_for(db,enabled,public)),encoding="utf-8")
            cf.wrangle(config,"deploy")
            assert_state(db,enabled,public)
        try:
            # First expose kill switch, not ingestion, and verify 404 from public URL.
            deploy(False,True)
            smoke(False)
            prod.empty_schema(db,True)
            # Enable only after successful synthetic fixture + disabled public check.
            deploy(True,True)
            smoke(True)
            prod.empty_schema(db,True)
            print("PASS: verified exact EU analytics DB still empty; collector ready for consented web publication. No real or synthetic production records.",flush=True)
        except Exception:
            # Only reached after proving existing production was disabled, empty, exact.
            # No schema modifications, no data deletion, no HMAC rotation.
            deploy(False,False)
            print("Collector returned to disabled, no public or preview route.",file=sys.stderr,flush=True)
            raise

if __name__=="__main__":
    try:main()
    except Exception as error:
        print("ERROR: activation failed. Verify dedicated collector kill switch before publishing website.",file=sys.stderr)
        if isinstance(error,RuntimeError):print(str(error),file=sys.stderr)
        raise SystemExit(1)
