"""Manually dispatched preparation of the real analytics DB and DISABLED collector.

The only Cloudflare resources this can create/update are the dedicated analytics
EU production database and collector Worker, initially empty and without a public
route. No fixture mutations, dashboard Worker, Access, DNS, frontend, paid plan
or actual ingestion are enabled. Future activation is intentionally not an input.
"""
from pathlib import Path
import base64
import hashlib
import json
import os
import re
import secrets
import sys
import tempfile
import urllib.error
import urllib.request
import deploy_fixture as cf

ROOT=Path(__file__).resolve().parent
REPO="dfraposo1991-lang/MeteoFox"
PROD_DB="meteofox-analytics-eu"
COLLECTOR="meteofox-analytics-private"
EXPECTED_SUBDOMAIN="meteofox-analytics"
FILES=("worker.mjs","analytics_policy.cjs","schema.sql")
TABLES=("daily_budget","daily_sessions","daily_features","sessions_today","features_seen_today")
GITHUB_TOKEN=os.environ.get("GITHUB_TOKEN","")
CONFIRM=os.environ.get("MF_ANALYTICS_CONFIRM","")
RUN_ID=os.environ.get("MF_ANALYTICS_FIXTURE_RUN_ID","")

def verify_config():
    if (CONFIRM!="production-disabled-only" or not cf.TOKEN or not GITHUB_TOKEN
        or os.environ.get("GITHUB_REPOSITORY")!=REPO
        or os.environ.get("GITHUB_REF")!="refs/heads/main"
        or not re.fullmatch(r"[a-f0-9]{32}",cf.ACCOUNT)
        or not re.fullmatch(r"[1-9][0-9]{5,15}",RUN_ID)):
        raise RuntimeError("Explicit disabled preparation authorization/config missing")
    if hashlib.sha256(cf.ACCOUNT.encode()).hexdigest()!=cf.EXPECTED_ACCOUNT_HASH:
        raise RuntimeError("Account is not the verified dedicated analytics account")
    if not cf.WRANGLER.is_file():
        raise RuntimeError("Pinned Wrangler missing")

def gh(path):
    if not path.startswith("/") or ".." in path:raise RuntimeError("Bad GitHub API path")
    url=f"https://api.github.com/repos/{REPO}"+path
    req=urllib.request.Request(url,headers={
        "Authorization":"Bearer "+GITHUB_TOKEN,
        "Accept":"application/vnd.github+json","User-Agent":"MeteoFoxAnalyticsPreparation/1.0",
        "X-GitHub-Api-Version":"2022-11-28"})
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args,**kwargs):return None
    try:
        with urllib.request.build_opener(NoRedirect).open(req,timeout=25) as resp:
            body=resp.read(1024*1024+1)
        if len(body)>1024*1024:raise RuntimeError("Unexpected GitHub response size")
        return json.loads(body)
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"GitHub fixture verification failed ({error.code})") from None

def verify_fixture(fetch=gh,root=ROOT,run_id=RUN_ID):
    run=fetch("/actions/runs/"+run_id)
    workflow=run.get("path","")
    expected=".github/workflows/meteofox_analytics_fixture.yml"
    sha=run.get("head_sha","")
    if (str(run.get("id"))!=run_id or workflow not in (expected,expected+"@refs/heads/main")
        or run.get("head_branch")!="main" or run.get("event")!="workflow_dispatch"
        or (run.get("head_repository") or {}).get("full_name")!=REPO
        or run.get("status")!="completed" or run.get("conclusion")!="success"
        or not re.fullmatch(r"[a-f0-9]{40}",sha)):
        raise RuntimeError("Fixture workflow not verified successful on main")
    for filename in FILES:
        item=fetch(f"/contents/experiments/analytics/{filename}?ref={sha}")
        if item.get("type")!="file" or item.get("encoding")!="base64":
            raise RuntimeError("Cannot verify exact fixture source")
        # GitHub contents API uses standard base64 with line breaks.
        prior=base64.b64decode(item.get("content","").replace("\n",""),validate=True)
        if prior!=(root/filename).read_bytes():
            raise RuntimeError("Production collector/policy/schema differs from tested fixture; rerun fixture")
    print("Successful fixture workflow and exact collector/policy/schema verified.",flush=True)

def verified_fixture_db():
    rows=cf.api('GET','/d1/database?name='+cf.DB_NAME)
    matches=[r for r in rows if r.get('name')==cf.DB_NAME]
    if len(matches)!=1:raise RuntimeError('Exact tested fixture DB not found')
    db=matches[0].get('uuid','')
    if not re.fullmatch(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',db):raise RuntimeError('Invalid fixture database id')
    actual=cf.api('GET','/d1/database/'+db)
    if actual.get('uuid')!=db or actual.get('name')!=cf.DB_NAME or actual.get('jurisdiction')!='eu':
        raise RuntimeError('Fixture D1 metadata mismatch')
    return db

def get_prod_db(fixture_db):
    rows=cf.api("GET","/d1/database?name="+PROD_DB)
    matches=[r for r in rows if r.get("name")==PROD_DB]
    if len(matches)>1:raise RuntimeError("Ambiguous production analytics DB")
    candidate=matches[0] if matches else cf.api("POST","/d1/database",{"name":PROD_DB,"jurisdiction":"eu"})
    db=candidate.get("uuid","")
    if not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}",db):
        raise RuntimeError("Invalid production database id")
    actual=cf.api("GET","/d1/database/"+db)
    if db==fixture_db or actual.get("name")!=PROD_DB or actual.get("jurisdiction")!="eu" or actual.get("uuid")!=db:
        raise RuntimeError("Not the exact production EU analytics database")
    return db

def collector_exists():
    workers=cf.api("GET","/workers/scripts")
    if not isinstance(workers,list):
        raise RuntimeError("Cannot verify existing Workers")
    matches=[w for w in workers if w.get("id")==COLLECTOR or w.get("name")==COLLECTOR]
    if len(matches)>1:raise RuntimeError("Ambiguous existing collector")
    return bool(matches)

def assert_disabled_settings(settings,db=None):
    bindings=settings.get("bindings")
    if not isinstance(bindings,list):raise RuntimeError("Cannot verify collector bindings")
    values=[b for b in bindings if b.get("name")=="ENABLE_METRICS"]
    if len(values)!=1 or values[0].get("type")!="plain_text" or values[0].get("text")!="false":
        raise RuntimeError("Existing collector not confirmed disabled; do not overwrite")
    if db is not None:
        bound=[b for b in bindings if b.get("name")=="ANALYTICS"]
        if len(bound)!=1 or bound[0].get("type")!="d1":
            raise RuntimeError("Collector does not reference exact production analytics D1")
        ids=[bound[0][key] for key in ("database_id","id") if key in bound[0]]
        if not ids or any(value!=db for value in ids):
            raise RuntimeError("Collector does not reference exact production analytics D1")
    if any(b.get("name")=="FIXTURE_ONLY" for b in bindings):
        raise RuntimeError("Unexpected fixture mode on production collector")

def assert_disabled_route(route):
    if route.get("enabled") is not False or route.get("previews_enabled") is not False:
        raise RuntimeError("Collector already has public/preview route; do not overwrite")

def assert_existing_disabled(db=None,required=False):
    exists=collector_exists()
    if required and not exists:raise RuntimeError('Collector not found after deployment')
    if exists:
        assert_disabled_settings(cf.api("GET","/workers/scripts/"+COLLECTOR+"/settings"),db)
        assert_disabled_route(cf.api("GET","/workers/scripts/"+COLLECTOR+"/subdomain"))

def empty_schema(db,full=False,query=cf.query):
    rows=query(db,"SELECT name FROM sqlite_master WHERE type='table' AND name NOT GLOB '_cf_*' AND name NOT GLOB 'sqlite_*'")
    present={r.get("name") for r in rows}
    if not present.issubset(TABLES) or (full and present!=set(TABLES)):
        raise RuntimeError("Unexpected production analytics schema; do not overwrite")
    for table in sorted(present):
        count=query(db,"SELECT COUNT(*) AS n FROM "+table)[0]["n"]
        if count!=0:raise RuntimeError("Production analytics DB already contains records; do not overwrite")

def make_config(db):
    return {
        "name":COLLECTOR,"account_id":cf.ACCOUNT,"main":str(ROOT/"worker.mjs"),
        "compatibility_date":"2026-12-26","workers_dev":False,"preview_urls":False,
        "logpush":False,
        "observability":{"enabled":False,"logs":{"enabled":False,"invocation_logs":False},"traces":{"enabled":False},"issues":{"enabled":False}},
        "vars":{"ENABLE_METRICS":"false"},
        "d1_databases":[{"binding":"ANALYTICS","database_name":PROD_DB,"database_id":db}],
        "triggers":{"crons":["0 * * * *"]}
    }

def main():
    verify_config()
    verify_fixture()
    os.environ["WRANGLER_SEND_METRICS"]="false"
    actual=cf.api("GET","/workers/subdomain").get("subdomain","")
    if actual!=EXPECTED_SUBDOMAIN:
        raise RuntimeError("Account does not have the confirmed analytics subdomain")
    # Check before creating or touching a production DB. Never disable a later live collector.
    assert_existing_disabled()
    fixture_db=verified_fixture_db()
    db=get_prod_db(fixture_db)
    assert_existing_disabled(db)
    empty_schema(db)
    with tempfile.TemporaryDirectory(prefix="meteofox-prod-disabled-") as tmp:
        config=Path(tmp)/"wrangler.json"
        config.write_text(json.dumps(make_config(db)),encoding="utf-8")
        cf.wrangle(config,"d1","execute",PROD_DB,"--remote","--file",str(ROOT/"schema.sql"))
        empty_schema(db,True)
        cf.wrangle(config,"deploy")
        assert_existing_disabled(db,required=True)
        bindings=cf.api("GET","/workers/scripts/"+COLLECTOR+"/secrets")
        if not isinstance(bindings,list):raise RuntimeError("Cannot verify collector secret bindings")
        # Distinct key from fixture. Preserve an existing production key on safe retry.
        if not any(b.get("name")=="ANALYTICS_HMAC_KEY" for b in bindings):
            cf.wrangle(config,"secret","put","ANALYTICS_HMAC_KEY",secret_input=secrets.token_hex(32)+"\n")
        after=cf.api("GET","/workers/scripts/"+COLLECTOR+"/secrets")
        if not any(b.get("name")=="ANALYTICS_HMAC_KEY" and b.get("type")=="secret_text" for b in after):
            raise RuntimeError("Production HMAC secret not confirmed")
        assert_existing_disabled(db,required=True)
        empty_schema(db,True)
    # No ID or secret is logged: owner can find the uniquely named production DB in D1 dashboard.
    print("PASS: verified dedicated account, EU production analytics D1 empty, distinct HMAC secret present, production collector disabled and public/preview routes off. No dashboard Worker, no activation, no real data.",flush=True)

if __name__=="__main__":
    try:main()
    except Exception as error:
        print("ERROR: disabled preparation incomplete. No activation was attempted; verify the collector settings in the dedicated account.",file=sys.stderr)
        if isinstance(error,RuntimeError):print(str(error),file=sys.stderr)
        raise SystemExit(1)
