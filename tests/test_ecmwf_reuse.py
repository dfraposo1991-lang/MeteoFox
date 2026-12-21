import os
import runpy
import shutil
from types import ModuleType
from unittest.mock import Mock
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts.reuse_ecmwf import restore
from scripts.ecmwf_watchdog import AREA_B_STEPS, EPOCH, cycle_time, published_cycles
from meteofox_domains import restored


class ReuseTests(unittest.TestCase):
    def test_restore_only_complete_native_cycle(self):
        for hour in (0, 6, 12, 18):
            cycle = datetime(2026, 12, 13, hour, tzinfo=timezone.utc)
            steps = range(9, 94, 3)
            files = {}
            rows = []
            for step in steps:
                name = f"forecast_A_rain_{step:03d}.json"
                valid = (cycle + timedelta(hours=step)).isoformat()
                rows.append(dict(step=step, file=name, valid_utc=valid))
                files[name] = dict(run_utc=cycle.isoformat(), frame=dict(step=step,
                    valid_utc=valid, resolution=.25, x=[0,.25], y=[0,.25], rain=[[0,1],[2,3]]))
            files["forecast_A_rain_index.json"] = dict(run_utc=cycle.isoformat(), frames=rows)
            with TemporaryDirectory() as tmp, patch("scripts.validate_pages_assets.AREA_A", (0,.25,0,.25)):
                out = Path(tmp)
                self.assertEqual(restore(out, cycle, files.get), ["A_rain"])
                self.assertEqual(restore(out, cycle + timedelta(hours=6), files.get), [])
                del files[rows[-1]["file"]]
                self.assertEqual(restore(out, cycle, files.get), [])

    def test_monitor_accepts_a_complete_area_b_grid_bundle(self):
        stamp = "2026-12-13T06:00:00+00:00"
        cycle = cycle_time(stamp)
        report = {name: dict(cycle_utc=stamp) for name in ("rain", "gust", "thetae")}
        bundle = dict(schema=2, cycle_utc=stamp, directory="2026121306", area="B", resolution=.1,
                      steps=list(AREA_B_STEPS), complete_products=True)
        manifest = {"cycle_utc": stamp}
        self.assertEqual(published_cycles(manifest, report, bundle), (cycle, cycle))
        bundle["steps"].pop()
        self.assertEqual(published_cycles(manifest, report, bundle), (cycle, EPOCH))

    def test_download_requests_only_missing_resolution(self):
        module = ModuleType("ecmwf.opendata")
        module.Client = Mock()

        def retrieve(**request):
            Path(request["target"]).write_bytes(bytes(100001))

        module.Client.return_value.retrieve.side_effect = retrieve
        env = {"ECMWF_EXPECTED_RUN_UTC": "2026-12-13T06:00:00Z",
               "ECMWF_RESTORED": "A_rain,A_gust", "ECMWF_ONLY_025": "false"}
        with TemporaryDirectory() as tmp, patch.dict(os.environ, env), patch.dict(
                "sys.modules", {"ecmwf.opendata": module}):
            script = Path(tmp) / "descarregar_meteofox_48h.py"
            shutil.copyfile(Path(__file__).resolve().parents[1] / script.name, script)
            download = runpy.run_path(str(script))["descarregar"]
            download()
            self.assertEqual([call.kwargs["resol"] for call in module.Client.call_args_list], ["0p1"])
            self.assertEqual([call.kwargs["step"] for call in module.Client.return_value.retrieve.call_args_list],
                             list(range(6,55,3)))
            module.Client.reset_mock()
            os.environ["ECMWF_RESTORED"] += ",B_rain,B_gust"
            download()
            module.Client.assert_not_called()

    def test_resolution_pairs(self):
        with patch.dict(os.environ, {"ECMWF_RESTORED":"A_rain,A_gust,B_temperature"}):
            self.assertTrue(restored("A_rain","A_gust"))
            self.assertFalse(restored("B_rain","B_gust"))

    def test_reuse_independent_area_b_archive_when_root_absent(self):
        cycle = datetime(2026, 12, 21, 6, tzinfo=timezone.utc)
        directory = '2026122106'
        prefix = f'produtos_area_b/{directory}/'
        files = {'produtos_area_b/manifest.json': dict(cycle_utc=cycle.isoformat(), directory=directory,
                 resolution=.1, area='B', complete_products=True, steps=list(range(9,55,3)))}
        frames = []
        for step in range(9,55,3):
            name=f'forecast_B_rain_{step:03d}.json'
            valid=(cycle+timedelta(hours=step)).isoformat()
            frames.append(dict(step=step,file=name,valid_utc=valid))
            files[prefix+name]=dict(run_utc=cycle.isoformat(),frame=dict(step=step,valid_utc=valid,
                         resolution=.1,x=[0,.1],y=[0,.1],rain=[[1,2],[3,4]]))
        files[prefix+'forecast_B_rain_index.json']=dict(run_utc=cycle.isoformat(),frames=frames)
        with TemporaryDirectory() as tmp, patch('scripts.validate_pages_assets.AREA_B',(0,.1,0,.1)):
            self.assertEqual(restore(Path(tmp),cycle,files.get), ['B_rain'])
            self.assertEqual(len(list(Path(tmp).glob('forecast_B_rain_*.json'))),17)
            self.assertEqual(restore(Path(tmp),cycle+timedelta(hours=6),files.get), [])
