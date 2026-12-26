"""Offline production activation guards: no network or credentials."""
import hashlib
import unittest
from unittest.mock import patch
import deploy_production_live as live
import deploy_production_disabled as prod
DB="11111111-1111-1111-1111-111111111111"
FIX="22222222-2222-2222-2222-222222222222"

class Tests(unittest.TestCase):
    def test_config_preserves_exact_target(self):
        for enabled,public in [(False,True),(True,True),(False,False)]:
            config=live.config_for(DB,enabled,public)
            self.assertEqual(config["name"],prod.COLLECTOR)
            self.assertEqual(config["vars"],{"ENABLE_METRICS":str(enabled).lower()})
            self.assertEqual(config["d1_databases"][0]["database_id"],DB)
            self.assertEqual(config["d1_databases"][0]["database_name"],prod.PROD_DB)
            self.assertEqual(config["workers_dev"],public)
            self.assertFalse(config["preview_urls"])
            self.assertFalse(config["observability"]["enabled"])
    def test_existing_prod_only(self):
        def api(method,path):
            self.assertEqual(method,"GET")
            if "?" in path:return [{"uuid":DB,"name":prod.PROD_DB}]
            return {"uuid":DB,"name":prod.PROD_DB,"jurisdiction":"eu"}
        with patch.object(live.cf,"api",side_effect=api):
            self.assertEqual(live.existing_prod_db(FIX),DB)
            with self.assertRaises(RuntimeError):live.existing_prod_db(DB)
        with patch.object(live.cf,"api",return_value=[]):
            with self.assertRaises(RuntimeError):live.existing_prod_db(FIX)
    def test_same_attempt_guard(self):
        run={"id":123456,"path":".github/workflows/meteofox_analytics_activate.yml","event":"workflow_dispatch",
             "head_branch":"main","head_sha":"b"*40,"head_repository":{"full_name":prod.REPO},"run_attempt":1}
        def fetch(path):
            if path.endswith("/jobs"):return {"jobs":[{"name":"synthetic-fixture","status":"completed","conclusion":"success"}]}
            return run
        env={"GITHUB_REPOSITORY":prod.REPO,"GITHUB_REF":"refs/heads/main"}
        with patch.dict(live.os.environ,env),patch.object(live,"CONFIRM","activate-consented-only"),patch.object(live,"RUN","123456"),patch.object(live,"SHA","b"*40),patch.object(live.cf,"TOKEN","fake"),patch.object(live.cf,"ACCOUNT","a"*32),patch.object(live.cf,"EXPECTED_ACCOUNT_HASH",hashlib.sha256(("a"*32).encode()).hexdigest()),patch.object(prod,"GITHUB_TOKEN","fake"),patch.object(live.cf.WRANGLER.__class__,"is_file",return_value=True),patch.object(prod,"gh",side_effect=fetch):
            live.verify()
            run["event"]="push"
            with self.assertRaises(RuntimeError):live.verify()
            run["event"]="workflow_dispatch"
            with patch.object(prod,"gh",side_effect=lambda path:{"jobs":[]} if path.endswith("/jobs") else run):
                with self.assertRaises(RuntimeError):live.verify()
    def test_edge_propagation_waits_for_streak(self):
        sleeps=[]
        sequence=iter([405,404,405,405,405])
        live.cf.stable_mode("fixture",True,request_status=lambda:next(sequence),sleep=sleeps.append)
        self.assertEqual(sleeps[0],45)
        self.assertEqual(sleeps[1:],[10]*4)
        with self.assertRaises(RuntimeError):
            live.cf.stable_mode("fixture",True,request_status=lambda:404,sleep=lambda _:None)
        # Production checks GET and two invalid POST bodies only.
        statuses=iter([405,400,403,404,404,404]+[405,400,403]*3)
        requests=[]
        def status(*args):
            requests.append(args);return next(statuses)
        live.smoke(True,status=status,sleep=lambda _:None)
        self.assertEqual(len(requests),15)
        self.assertTrue(all(x[0]=="GET" or x[1]=="{}" for x in requests))
    def test_rollback_only_after_guard(self):
        def api(method,path):
            self.assertEqual(method,"GET")
            return {"subdomain":prod.EXPECTED_SUBDOMAIN}
        for failure in (False,True):
            with patch.object(live,"verify"),patch.object(live.cf,"api",side_effect=api),patch.object(prod,"verified_fixture_db",return_value=FIX),patch.object(live,"existing_prod_db",return_value=DB),patch.object(prod,"assert_existing_disabled"),patch.object(live,"assert_secret"),patch.object(prod,"empty_schema"),patch.object(live,"assert_state") as state,patch.object(live.cf,"wrangle") as wrangle,patch.object(live,"smoke",side_effect=[None,RuntimeError("test")] if failure else [None,None]):
                if failure:
                    with self.assertRaises(RuntimeError):live.main()
                    self.assertEqual([x.args for x in state.call_args_list],[(DB,False,True),(DB,True,True),(DB,False,False)])
                else:
                    live.main()
                    self.assertEqual([x.args for x in state.call_args_list],[(DB,False,True),(DB,True,True)])
        with patch.object(live,"verify"),patch.object(live.cf,"api",side_effect=api),patch.object(prod,"verified_fixture_db",return_value=FIX),patch.object(live,"existing_prod_db",return_value=DB),patch.object(prod,"assert_existing_disabled",side_effect=RuntimeError("already live")),patch.object(live.cf,"wrangle") as wrangle:
            with self.assertRaises(RuntimeError):live.main()
            wrangle.assert_not_called()
if __name__=="__main__":unittest.main()
