"""Offline checks for routing, including old dispatch payloads and partial cycles."""
import datetime as dt
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import yaml

ROOT = Path(__file__).resolve().parents[1]
WF = ROOT / ".github/workflows"


def workflow(name):
    return yaml.load((WF / (name + ".yml")).read_text(), Loader=yaml.BaseLoader)


class Coordinator(unittest.TestCase):
    jobs = workflow("meteofox_multimodel_recovery")["jobs"]

    def test_isolation(self):
        for job in ("ifs", "auto", "schedule_next"):
            self.assertNotIn("needs", self.jobs[job])
        self.assertEqual(self.jobs["recover"]["strategy"]["fail-fast"], "false")
        self.assertEqual(self.jobs["auto"]["uses"], "./.github/workflows/avisos_precipitacao.yml")
        self.assertEqual(set(workflow("avisos_precipitacao")["on"]), {"workflow_call", "pull_request"})
        monitor = workflow("meteofox_model_run_watch_supervisor")
        self.assertEqual(set(monitor["on"]), {"workflow_dispatch"})
        self.assertNotIn("recover_models", monitor["jobs"])
        self.assertFalse((WF / "gfs_hourly.yml").exists())
        clock = self.jobs["schedule_next"]["steps"][0]["run"]
        self.assertIn("now / 900", clock)
        self.assertNotIn("inputs[cycle]", clock)

    def plan(self, hour, valid, gust=True, full="2026122312"):
        run = valid[:-1] + ":00:00+00:00"
        views = {m: {"runs": {m: run}} for m in ("ICON", "GFS")}
        data = {"regions": {r: views for r in ("PT", "Açores", "Madeira")}} if gust else {}
        fake = """
        gh() {
          if [[ "$*" == *visibility/manifest.json* || "$*" == *ceiling/manifest.json* ]]; then printf '{"runs":[{"directory":"%s-gfs1"}]}\n' "$FULL"; elif [[ "$*" == *meteofox-gfs-hourly* ]]; then echo "$FULL"; elif [[ "$*" == *avisos_rajadas* ]]; then echo "$GUST"; else echo "$STATUS"; fi
        }
        date() {
          if [[ "$*" == "-u +%s" ]]; then echo "$NOW"; else command date "$@"; fi
        }
        """
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)/"outputs"
            env = dict(os.environ, GITHUB_OUTPUT=str(out), GITHUB_REPOSITORY="test/unit",
                       NOW=str(int(dt.datetime(2026,12,23,hour,tzinfo=dt.timezone.utc).timestamp())),
                       AUTO_TICK="1", CYCLE="2026-12-22T00Z", MODELS='["gfs"]',
                       STATUS=json.dumps({"valid_cycle":valid}), GUST=json.dumps(data), FULL=full)
            subprocess.run(["bash","-c",fake+self.jobs["plan"]["steps"][0]["run"]],check=True,env=env)
            result = dict(line.split("=",1) for line in out.read_text().splitlines())
            return result["cycle"], json.loads(result["models"])

    def test_rollover(self):
        self.assertEqual(self.plan(15,"2026-12-23T06Z"),("2026-12-23T12Z",["aifs_single","gfs","icon_global"]))
        self.assertEqual(self.plan(16,"2026-12-23T06Z")[1],["aifs_single","gfs","icon_global"])
        self.assertEqual(self.plan(16,"2026-12-23T12Z")[1],[])
        self.assertEqual(self.plan(16,"2026-12-23T12Z",False)[1],["gfs","icon_global"])

        self.assertEqual(self.plan(16,"2026-12-23T12Z",full="2026122306")[1],["gfs"])

    def test_missing_local_rain_never_refetched(self):
        import sys
        sys.path.insert(0,str(ROOT/"scripts"))
        import gfs_hourly
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, GFS_HOURLY_DIR=tmp), \
                patch.object(gfs_hourly,"read") as read:
            with self.assertRaises(FileNotFoundError):
                gfs_hourly.regional_fields(dt.datetime(2026,12,23,12),Path(tmp),{})
            read.assert_not_called()
