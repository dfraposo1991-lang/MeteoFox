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
from scripts.ecmwf_watchdog import missing_products, AREA_B_FIELDS
from scripts.reuse_ecmwf import PRODUCTS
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

    def test_monitor_all_regions_and_cards(self):
        cycle = "2026-12-13T06:00:00+00:00"
        report = {name: dict(cycle_utc=cycle, region_b_cycle_utc=cycle)
                  for name in PRODUCTS["A"]}
        cards = dict(cycle_utc=cycle, directory="2026121306", area="B", resolution=.1,
                     images={f"{kind}_{step:03d}.png": "hash" for kind in ("chuva","rajadas")
                             for step in range(9,55,3)})
        self.assertEqual(missing_products(cycle, [], report, cards), [])
        self.assertEqual(missing_products(cycle, [], report, {}), ["cartas Área B"])
        del report["thetae"]
        report["rain"]["region_b_cycle_utc"] = None
        self.assertCountEqual(missing_products(cycle, [], report, cards,
                                               lambda run, step: AREA_B_FIELDS["rain"]), ["rain","thetae"])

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
            os.environ["ECMWF_RESTORED"] += ",B_rain,B_gust,cards"
            download()
            module.Client.assert_not_called()

    def test_resolution_pairs(self):
        with patch.dict(os.environ, {"ECMWF_RESTORED":"A_rain,A_gust,B_temperature,cards"}):
            self.assertTrue(restored("A_rain","A_gust"))
            self.assertFalse(restored("B_rain","B_gust"))
            self.assertTrue(restored("cards"))
