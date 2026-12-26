"""Manually dispatched, synthetic fixture-only Cloudflare deployment.
Never run for the production collector or the existing aviation account.
Secrets read from runner environment; no API response bodies or tokens printed.
"""
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

ROOT=Path(__file__).resolve().parent
EXPECTED_ACCOUNT_HASH="ea61a04dcec84d4316e5857a1415df2d8e08812d7a2bf2f74883b0791b3fb180"
FIXTURE_NAME="meteofox-analytics-fixture"
DB_NAME=FIXTURE_NAME+"-eu"
TOKEN=os.environ.get("CLOUDFLARE_API_TOKEN","")
ACCOUNT=os.environ.get("CLOUDFLARE_ACCOUNT_ID","").strip().lower()
CONFIRM=os.environ.get("MF_ANALYTICS_CONFIRM","")
BASE="https://api.cloudflare.com/client/v4/accounts/"
WRANGLER=ROOT.parent.parent/"node_modules"/"wrangler"/"bin"/"wrangler.js"

def verify():
    if CONFIRM!="fixture-only" or not TOKEN or not re.fullmatch(r"[a-f0-9]{32}",ACCOUNT):
        raise SystemExit("Required fixture authorization/config absent")
    if hashlib.sha256(ACCOUNT.encode()).hexdigest()!=EXPECTED_ACCOUNT_HASH:
        raise SystemExit("Account is not the verified dedicated analytics account")
    if not WRANGLER.is_file():
        raise SystemExit("Pinned Wrangler missing")

def api(method,path,body=None):
    if not path.startswith("/") or ".." in path:
        raise RuntimeError("Bad internal API path")
    data=None if body is None else json.dumps(body).encode()
    req=urllib.request.Request(BASE+ACCOUNT+path,data=data,method=method,headers={"Authorization":"Bearer "+TOKEN,"Content-Type":"application/json","User-Agent":"MeteoFoxAnalyticsFixture/1.0"})
    try:
        # Fixed Cloudflare API host. Redirects rejected; secrets never forwarded elsewhere.
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self,*args,**kwargs): return None
        with urllib.request.build_opener(NoRedirect).open(req,timeout=30) as resp:
            raw=resp.read(1024*1024+1)
        if len(raw)>1024*1024: raise RuntimeError("Unexpected API response size")
        result=json.loads(raw)
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"Cloudflare request denied ({error.code}); check scoped fixture permissions") from None
    if result.get("success") is not True:
        raise RuntimeError("Cloudflare API unsuccessful (response not logged)")
    return result.get("result")

def run(*argv, secret_input=None, quiet=False):
    # No shell interpolation, no printed command environment or secret input.
    if quiet:
        result=subprocess.run(argv,input=secret_input,text=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=180)
    else:
        result=subprocess.run(argv,timeout=180)
    if result.returncode:
        raise RuntimeError(f"Fixture command failed ({result.returncode})")

def wrangle(config,*args,secret_input=None):
    # Wrangler output may include config IDs, so avoid printing it. Account and token in environment.
    run("node", str(WRANGLER),*args,"--config",str(config),secret_input=secret_input,quiet=True)

def get_fixture_db():
    rows=api("GET","/d1/database?name="+DB_NAME)
    matches=[r for r in rows if r.get("name")==DB_NAME]
    if len(matches)>1:raise RuntimeError("Ambiguous fixture DB")
    candidate=matches[0] if matches else api("POST","/d1/database",{"name":DB_NAME,"jurisdiction":"eu"})
    db=candidate.get("uuid","")
    if not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}",db):raise RuntimeError("Invalid fixture database id")
    actual=api("GET","/d1/database/"+db)
    if actual.get("name")!=DB_NAME or actual.get("jurisdiction")!="eu" or actual.get("uuid")!=db:
        raise RuntimeError("Not the exact EU fixture database")
    return db

def query(db,sql,params=()):
    result=api("POST","/d1/database/"+db+"/query",{"sql":sql,"params":list(params)})
    if len(result)!=1 or result[0].get("success") is not True:
        raise RuntimeError("Fixture D1 query failed")
    return result[0].get("results",[])

def counts(db):
    session=query(db,"SELECT COALESCE(SUM(session_count),0) AS count FROM daily_sessions")[0]["count"]
    features=query(db,"SELECT COALESCE(SUM(session_count),0) AS count FROM daily_features")[0]["count"]
    return int(session),int(features)

def utcday():return dt.datetime.now(dt.timezone.utc).date().isoformat()

def cfg(config,db,enabled):
    config.write_text(json.dumps({
        "name":FIXTURE_NAME,"account_id":ACCOUNT,"main":str(ROOT/"worker.mjs"),
        "compatibility_date":"2026-12-26","workers_dev":True,"preview_urls":False,
        "logpush":False,"observability":{"enabled":False,"logs":{"enabled":False,"invocation_logs":False},"traces":{"enabled":False},"issues":{"enabled":False}},
        "vars":{"ENABLE_METRICS":"true" if enabled else "false","FIXTURE_ONLY":"true","FIXTURE_EXPIRES_AT":str(int((time.time()+600)*1000)) if enabled else "0"},
        "d1_databases":[{"binding":"ANALYTICS","database_name":DB_NAME,"database_id":db}],
        "triggers":{"crons":["0 * * * *"]}
    }),encoding="utf-8")

def stable_mode(url,enabled,request_status=None,sleep=time.sleep):
    """Wait for edge propagation with harmless GETs, never retry real events."""
    if request_status is None:
        def request_status():
            request=urllib.request.Request(url,method="GET",headers={"Origin":"https://meteofox.pt","User-Agent":"MeteoFoxFixture/1.0"})
            try:
                with urllib.request.urlopen(request,timeout=8) as response:return response.status
            except urllib.error.HTTPError as error:return error.code
    expected=405 if enabled else 404
    # Worker versions can alternate at edges for a while after deployment.
    # Initial settling time plus three successful consecutive checks over 20s.
    sleep(45)
    streak=0
    for _ in range(12):
        try: matched=request_status()==expected
        except (urllib.error.URLError,TimeoutError,OSError):matched=False
        streak=streak+1 if matched else 0
        if streak==3:return
        sleep(10)
    raise RuntimeError("Fixture edge deployment did not stabilize; no production activation")

def cap_test(db,url):
    day=utcday()
    rows=query(db,"SELECT mutations FROM daily_budget WHERE day=?",(day,))
    if len(rows)!=1:raise RuntimeError("Fixture budget missing after synthetic events")
    old=int(rows[0]["mutations"])
    if old>=5900:raise RuntimeError("Fixture budget too high; do not overwrite")
    snapshot=counts(db)
    query(db,"UPDATE daily_budget SET mutations=5999 WHERE day=?",(day,))
    try:
        event={"v":1,"kind":"feature","platform":"browser","session":secrets.token_hex(16),"feature":"map"}
        req=urllib.request.Request(url,data=json.dumps(event).encode(),method="POST",headers={"Origin":"https://meteofox.pt","Content-Type":"text/plain;charset=UTF-8","User-Agent":"MeteoFoxFixture/1.0 (+https://meteofox.pt)"})
        try:
            with urllib.request.urlopen(req,timeout=10) as response: status=response.status
        except urllib.error.HTTPError as error:status=error.code
        if status!=503 or counts(db)!=snapshot or query(db,"SELECT mutations FROM daily_budget WHERE day=?",(day,))[0]["mutations"]!=5999:
            raise RuntimeError("Live fixture cap/rollback validation failed")
        if utcday()!=day:raise RuntimeError("UTC changed during fixture cap test")
    finally:
        # Restore the fixture-only diagnostic counter if still exactly the test value.
        query(db,"UPDATE daily_budget SET mutations=? WHERE day=? AND mutations=5999",(old,day))

def main():
    verify()
    os.environ["WRANGLER_SEND_METRICS"]="false"
    subdomain=api("GET","/workers/subdomain").get("subdomain","")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}",subdomain):
        raise RuntimeError("Create the new account's workers.dev subdomain first")
    url="https://"+FIXTURE_NAME+"."+subdomain+".workers.dev/events"
    db=get_fixture_db()
    with tempfile.TemporaryDirectory(prefix="meteofox-fixture-") as tmp:
        config=Path(tmp)/"wrangler.json"
        cfg(config,db,False)
        wrangle(config,"d1","execute",DB_NAME,"--remote","--file",str(ROOT/"schema.sql"))
        wrangle(config,"deploy")
        # Fresh fixture-only secret; no production ID or credential in repository/log.
        wrangle(config,"secret","put","ANALYTICS_HMAC_KEY",secret_input=secrets.token_hex(32)+"\n")
        # Allow first deployment to propagate before validation.
        stable_mode(url,False)
        run("node",str(ROOT/"smoke_collector.mjs"),url,"disabled","--fixture-only")
        print("Dedicated account + EU fixture DB confirmed; collector disabled before test.",flush=True)
        baseline=counts(db)
        try:
            cfg(config,db,True)
            wrangle(config,"deploy")
            stable_mode(url,True)
            run("node",str(ROOT/"smoke_collector.mjs"),url,"synthetic","--fixture-only")
            after=counts(db)
            if (after[0]-baseline[0],after[1]-baseline[1])!=(1,2):
                raise RuntimeError("Fixture D1 aggregate mismatch")
            cap_test(db,url)
            print("PASS live fixture aggregate dedupe, country-only collection, atomic quota rollback.",flush=True)
        finally:
            # Even on a failed synthetic test, disable collection again; cleanup cron remains.
            cfg(config,db,False)
            wrangle(config,"deploy")
            stable_mode(url,False)
            run("node",str(ROOT/"smoke_collector.mjs"),url,"disabled","--fixture-only")
            print("Fixture collector disabled again. No production collector or dashboard deployment.",flush=True)
if __name__=="__main__":
    try:main()
    except Exception as error:
        # Only fixed generic messages/exceptions from internal validation. Never print HTTP response body.
        print("ERROR: fixture deployment/test incomplete. Verify fixture kill switch and exact isolated account.",file=sys.stderr)
        if isinstance(error,RuntimeError):print(str(error),file=sys.stderr)
        raise SystemExit(1)
