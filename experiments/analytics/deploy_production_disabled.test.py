"""No Cloudflare/GitHub network requests. Validate disabled-only provisioning guards."""
from pathlib import Path
import base64
import contextlib
import io
import json
import os
import unittest
from unittest.mock import patch
import deploy_production_disabled as prod

DB="12345678-1234-1234-1234-123456789abc"
FIXTURE_DB="87654321-4321-4321-4321-cba987654321"
RUN="51958360911"
SHA="a"*40

class MockAPI:
    def __init__(self):
        self.db_created=False
        self.deployed=False
        self.tables=set()
        self.existing_secret=False
        self.live=False
        self.route=False
        self.nonempty=False
        self.writes=[]
    def api(self,method,path,body=None):
        if method=="GET" and path=="/workers/subdomain":
            return {"subdomain":"meteofox-analytics"}
        if method=="GET" and path=="/workers/scripts":
            return [{"id":prod.COLLECTOR}] if self.deployed else []
        if method=="GET" and path=="/workers/scripts/"+prod.COLLECTOR+"/settings":
            return {"bindings":[{"type":"plain_text","name":"ENABLE_METRICS","text":"true" if self.live else "false"},{"type":"d1","name":"ANALYTICS","database_id":DB}]}
        if method=="GET" and path=="/workers/scripts/"+prod.COLLECTOR+"/subdomain":
            return {"enabled":self.route,"previews_enabled":False}
        if method=="GET" and path=="/workers/scripts/"+prod.COLLECTOR+"/secrets":
            return [{"name":"ANALYTICS_HMAC_KEY","type":"secret_text"}] if self.existing_secret else []
        if method=="GET" and path=="/d1/database?name="+prod.cf.DB_NAME:
            return [{"name":prod.cf.DB_NAME,"uuid":FIXTURE_DB}]
        if method=="GET" and path=="/d1/database/"+FIXTURE_DB:
            return {"name":prod.cf.DB_NAME,"uuid":FIXTURE_DB,"jurisdiction":"eu"}
        if method=="GET" and path=="/d1/database?name="+prod.PROD_DB:
            return [{"name":prod.PROD_DB,"uuid":DB}] if self.db_created else []
        if method=="POST" and path=="/d1/database":
            assert body=={"name":prod.PROD_DB,"jurisdiction":"eu"}
            self.writes.append("create-prod-db")
            self.db_created=True
            return {"name":prod.PROD_DB,"uuid":DB}
        if method=="GET" and path=="/d1/database/"+DB:
            return {"name":prod.PROD_DB,"uuid":DB,"jurisdiction":"eu"}
        raise AssertionError("Unexpected CF API call "+method+" "+path)
    def query(self,db,sql,params=()):
        assert db==DB
        if sql.startswith("SELECT name FROM sqlite_master"):
            return [{"name":t} for t in self.tables]
        if sql.startswith("SELECT COUNT(*) AS n FROM "):
            assert sql.split()[-1] in prod.TABLES
            return [{"n":1 if self.nonempty else 0}]
        raise AssertionError("Unexpected SQL "+sql)
    def wrangle(self,config,*args,secret_input=None):
        cfg=json.loads(Path(config).read_text())
        assert cfg["name"]==prod.COLLECTOR
        assert cfg["workers_dev"] is False
        assert cfg["preview_urls"] is False
        assert cfg["vars"]=={"ENABLE_METRICS":"false"}
        assert cfg["d1_databases"]==[{"binding":"ANALYTICS","database_name":prod.PROD_DB,"database_id":DB}]
        assert cfg["logpush"] is False and cfg["observability"]["enabled"] is False
        self.writes.append(" ".join(args[:2]))
        if args[:2]==("d1","execute"):
            assert args[2]==prod.PROD_DB
            self.tables=set(prod.TABLES)
        elif args==("deploy",):self.deployed=True
        elif args==("secret","put","ANALYTICS_HMAC_KEY"):
            assert len(secret_input.strip())==64 and all(c in "0123456789abcdef" for c in secret_input.strip())
            self.existing_secret=True
        else:raise AssertionError("Unexpected Wrangler command "+str(args))

class Tests(unittest.TestCase):
    def fixture_response(self,request_path,**changes):
        if request_path=="/actions/runs/"+RUN:
            return {"id":int(RUN),"path":".github/workflows/meteofox_analytics_fixture.yml",
                "head_branch":"main","event":"workflow_dispatch","head_repository":{"full_name":prod.REPO},"status":"completed","conclusion":"success","head_sha":SHA,**changes}
        for filename in prod.FILES:
            if request_path==f"/contents/experiments/analytics/{filename}?ref={SHA}":
                return {"type":"file","encoding":"base64","content":base64.b64encode((prod.ROOT/filename).read_bytes()).decode()}
        raise AssertionError(request_path)
    def test_exact_fixture(self):
        with contextlib.redirect_stdout(io.StringIO()):
            prod.verify_fixture(self.fixture_response,run_id=RUN)
        for kwargs in ({"conclusion":"failure"},{"event":"push"},{"head_branch":"other"},
                       {"path":".github/workflows/not_fixture.yml"},{"id":1},{"head_sha":"bad"}):
            with self.assertRaises(RuntimeError):
                prod.verify_fixture(lambda path:self.fixture_response(path,**kwargs),run_id=RUN)
        def changed(path):
            result=self.fixture_response(path)
            if path.startswith("/contents/"):result["content"]=base64.b64encode(b"wrong").decode()
            return result
        with self.assertRaises(RuntimeError):prod.verify_fixture(changed,run_id=RUN)
    def test_binding_guard(self):
        good={"bindings":[{"name":"ENABLE_METRICS","type":"plain_text","text":"false"},{"name":"ANALYTICS","type":"d1","id":DB}]}
        prod.assert_disabled_settings(good,DB)
        prod.assert_disabled_settings({"bindings":[good["bindings"][0],{"name":"ANALYTICS","type":"d1","database_id":DB}]},DB)
        for bad in ({"bindings":[]},{"bindings":[{"name":"ENABLE_METRICS","type":"plain_text","text":"true"}]},
                    {"bindings":[{"name":"ENABLE_METRICS","type":"plain_text","text":"false"},{"name":"ANALYTICS","type":"d1","id":"fixture"}]},
                    {"bindings":[good["bindings"][0],{"name":"ANALYTICS","type":"d1","database_id":DB,"id":"fixture"}]}):
            with self.assertRaises(RuntimeError):prod.assert_disabled_settings(bad,DB)
        for route in ({"enabled":True},{"enabled":False,"previews_enabled":True},{}):
            with self.assertRaises(RuntimeError):prod.assert_disabled_route(route)
    def test_wrong_account_never_passes(self):
        with patch.object(prod,"CONFIRM","production-disabled-only"),patch.object(prod,"GITHUB_TOKEN","test"),patch.object(prod,"RUN_ID",RUN),patch.object(prod.cf,"TOKEN","test"),patch.object(prod.cf,"ACCOUNT","a"*32),patch.dict(os.environ,{"GITHUB_REPOSITORY":prod.REPO,"GITHUB_REF":"refs/heads/main"}):
            with self.assertRaisesRegex(RuntimeError,"not the verified dedicated"):
                prod.verify_config()
    def deploy_mock(self,m):
        with patch.object(prod,"verify_config"),patch.object(prod,"verify_fixture"),patch.object(prod.cf,"api",m.api),patch.object(prod.cf,"query",m.query),patch.object(prod.cf,"wrangle",m.wrangle),patch.object(prod.cf,"ACCOUNT","a"*32),patch.object(prod,"empty_schema",lambda db,full=False:real_empty(db,full,m.query)),contextlib.redirect_stdout(io.StringIO()):
            prod.main()
    def test_initial_and_retry(self):
        m=MockAPI()
        self.deploy_mock(m)
        self.assertTrue(m.db_created and m.deployed and m.existing_secret)
        self.assertEqual(m.writes,["create-prod-db","d1 execute","deploy","secret put"])
        self.deploy_mock(m)
        self.assertEqual(m.writes.count("create-prod-db"),1)
        self.assertEqual(m.writes.count("secret put"),1)
    def test_existing_live_or_public_guard(self):
        for mode in ("live","route"):
            m=MockAPI();m.deployed=True;setattr(m,mode,True)
            with self.assertRaises(RuntimeError):self.deploy_mock(m)
            self.assertEqual(m.writes,[])
    def test_nonempty_production_db_never_mutated(self):
        m=MockAPI();m.db_created=True;m.tables=set(prod.TABLES);m.nonempty=True
        with self.assertRaises(RuntimeError):self.deploy_mock(m)
        self.assertEqual(m.writes,[])

real_empty=prod.empty_schema
if __name__=="__main__":unittest.main()
