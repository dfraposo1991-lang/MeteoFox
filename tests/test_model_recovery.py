import datetime as dt
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import recover_model_series as recovery


class ModelRecoveryTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        state = patch.object(recovery, "STATE", self.root)
        state.start()
        self.addCleanup(state.stop)
        self.cycle = dt.datetime(2026, 12, 16, 12, tzinfo=dt.timezone.utc)
        self.next_cycle = self.cycle + dt.timedelta(hours=6)
        lpi = patch.object(recovery, "collect_lpi_optional")
        self.lpi = lpi.start()
        self.addCleanup(lpi.stop)

    def complete(self, model, cycle, pending):
        fields = {}
        for name in recovery.required_fields(model):
            path = pending / f"{name}.csv"
            path.write_text("latitude,longitude,value\n39,-8,1\n", encoding="utf-8")
            fields[name] = {"status": "success", "file": str(path)}
        return {
            "cycle": cycle.strftime(recovery.CYCLE_FORMAT),
            "rain_source": "gfs_hourly_A",
            "status": "success",
            "steps": {valid.strftime(recovery.CYCLE_FORMAT): {"fields": {
                key: value.copy() for key, value in fields.items()
            }} for valid in recovery.forecast_hours(model, cycle)},
        }

    def test_aifs_requires_only_native_six_hour_steps_and_no_gust(self):
        valid = recovery.forecast_hours("aifs_single", self.cycle)
        self.assertEqual([int((t - self.cycle).total_seconds() // 3600) for t in valid],
                         list(range(12, 55, 6)))
        self.assertNotIn("wind_gust", recovery.series.DEFS["aifs_single"]["fields"])
        self.assertNotIn("wind_max10", recovery.series.DEFS["aifs_single"]["fields"])

    def test_partial_cycle_preserves_previous_and_next_check_recovers_same_cycle(self):
        recovery.recover("aifs_single", self.cycle, collect=self.complete)
        current = self.root / "aifs_single" / "current" / "entry.json"
        original = current.read_bytes()

        def partial(model, cycle, pending):
            entry = self.complete(model, cycle, pending)
            next(iter(entry["steps"].values()))["fields"].pop("precipitation_total")
            return entry

        collect = Mock(side_effect=partial)
        sleep = Mock()
        recovery.recover("aifs_single", self.next_cycle, collect=collect, sleep=sleep)
        self.assertEqual(collect.call_count, 3)
        self.assertEqual(sleep.call_count, 2)
        self.assertEqual(current.read_bytes(), original)
        status = recovery.read_json(current.parents[1] / "status.json")
        self.assertEqual(status["state"], "pending")
        self.assertEqual(len(status["missing"]), 1)

        recovery.recover("aifs_single", self.next_cycle, collect=self.complete)
        updated = recovery.read_json(current)
        self.assertEqual(updated["cycle"], self.next_cycle.strftime(recovery.CYCLE_FORMAT))
        for step in updated["steps"].values():
            self.assertTrue(all(Path(item["file"]).is_file() for item in step["fields"].values()))

    def test_provider_failure_never_rewinds_or_blocks_another_model(self):
        failed = Mock(side_effect=RuntimeError("provider unavailable"))
        recovery.recover("aifs_single", self.next_cycle, collect=failed, sleep=Mock())
        recovery.recover("aifs_single", self.cycle, collect=failed, sleep=Mock())
        recovery.recover("gfs", self.next_cycle, collect=self.complete)
        recovery.recover("icon_global", self.next_cycle, collect=self.complete)
        self.assertEqual(failed.call_count, 3)
        self.assertTrue(all(call.args[1] == self.next_cycle for call in failed.call_args_list))
        self.assertFalse((self.root / "aifs_single" / "current").exists())
        self.assertTrue((self.root / "gfs" / "current" / "entry.json").is_file())
        self.assertTrue((self.root / "icon_global" / "current" / "entry.json").is_file())

    def test_upgrade_keeps_saved_cycle_until_three_hour_precipitation_is_validated(self):
        directory = self.root / "gfs"
        current = directory / "current"
        current.mkdir(parents=True)
        old = self.complete("gfs", self.cycle, current)
        for step in old["steps"].values():
            step["fields"].pop("precipitation_3h")
        recovery.write_json(current / "entry.json", old)
        original = (current / "entry.json").read_bytes()
        unavailable = Mock(side_effect=RuntimeError("GRIB ainda incompleto"))
        recovery.recover("gfs", self.cycle, collect=unavailable, sleep=Mock())
        self.assertEqual((current / "entry.json").read_bytes(), original)
        recovery.recover("gfs", self.cycle, collect=self.complete, sleep=Mock())
        entry = recovery.read_json(current / "entry.json")
        self.assertEqual(entry["cycle"], old["cycle"])
        self.assertTrue(all("precipitation_3h" in step["fields"] for step in entry["steps"].values()))

    def test_already_validated_cycle_does_not_download(self):
        recovery.recover("gfs", self.cycle, collect=self.complete)
        collect = Mock()
        recovery.recover("gfs", self.cycle, collect=collect)
        recovery.recover("gfs", self.cycle - dt.timedelta(hours=6), collect=collect)
        collect.assert_not_called()

    def test_icon_lpi_retry_does_not_recollect_global(self):
        recovery.recover("icon_global", self.cycle, collect=self.complete)
        collect=Mock()
        recovery.recover("icon_global", self.cycle, collect=collect)
        collect.assert_not_called()
        self.assertEqual(self.lpi.call_count, 2)
        self.assertTrue(all(call.args[1] == self.cycle for call in self.lpi.call_args_list))

    def test_follow_up_only_includes_models_missing_products(self):
        recovery.recover("gfs", self.cycle, collect=self.complete)
        recovery.recover("icon_global", self.cycle, collect=self.complete)
        models = list(recovery.series.DEFS)
        self.assertEqual(list(recovery.pending_models(models, self.cycle)), ["aifs_single"])
        recovery.recover("aifs_single", self.cycle, collect=self.complete)
        self.assertEqual(list(recovery.pending_models(models, self.cycle)), [])
        self.assertEqual(list(recovery.pending_models(["gfs"], self.next_cycle)), ["gfs"])
        recovery.recover("aifs_single", self.next_cycle, collect=self.complete)
        self.assertEqual(list(recovery.pending_models(models, self.cycle)), [])

    def test_three_hour_precipitation_reuses_downloaded_source(self):
        series = recovery.series
        lead = 12
        metadata = {
            "stepType": "accum", "dataDate": 20261216,
            "dataTime": 1200, "startStep": 9, "endStep": lead, "units": "mm",
        }
        source = self.root / "gfs_2026121612_f012_precipitation_total.grib2"
        with patch.object(series, "OUT", self.root), patch.object(
                series, "download", side_effect=lambda *args: source.touch()) as download, \
                patch.object(series, "grib_messages", return_value=[metadata]), \
                patch.object(series, "export_message", side_effect=lambda *args: series.write_value_map(
                    args[2], {(39.0, -8.0): 2.0}
                )):
            first = series.collect_precipitation_3h("gfs", self.cycle, lead, None, attempts=1)
            source.unlink()
            second = series.collect_precipitation_3h("gfs", self.cycle, lead, None, attempts=1)
        self.assertEqual(first, second)
        download.assert_called_once()


    def test_icon_area_a_reuses_b_sources(self):
        import gzip
        import struct
        import numpy as np
        import icon_area_a as wide

        series = recovery.series
        folder = self.root / "pending"
        folder.mkdir()
        x, y = np.meshgrid(np.arange(-49, 30.01, .125), np.arange(17, 65.01, .125))
        lat, lon = y.ravel(), x.ravel()
        lead = 0

        def metadata(path):
            nonlocal lead
            lead = int(path.name.split("_f")[1][:3])
            return [dict(stepType="accum", dataDate=20261216, dataTime=1200,
                         startStep=0, endStep=lead, units="mm")]

        for h in wide.LEADS:
            (folder / f"icon_global_2026121612_f{h:03}_precipitation_total.grib2").touch()
        with patch.object(series, "OUT", folder), patch.object(series, "download") as download, \
                patch.object(series, "grib_messages", side_effect=metadata), \
                patch.object(series, "codes_grib_new_from_file", return_value=1), \
                patch.object(series, "codes_release"), \
                patch.object(series, "codes_get_array", side_effect=lambda *_: (lon+50)*lead):
            for h in range(9, 55, 3):
                result = series.collect_precipitation_3h("icon_global", self.cycle, h, (lat,lon), 1)
                regional = series.read_csv_map(Path(result["file"]))
                self.assertEqual(regional[(39., -8.)], 126.)
                self.assertTrue(all(-10<=x<=-6 and 36.9<=y<=42.2 for y,x in regional))
            download.assert_not_called()
        wide.publish(folder, self.cycle)
        path = self.root / wide.OUTPUT
        original = path.read_bytes()
        raw = gzip.decompress(original)
        self.assertEqual(struct.unpack_from("<4sII", raw), (b"IC05", int(self.cycle.timestamp()), len(lat)))
        data = np.frombuffer(raw, "<f4", offset=12).reshape(18, -1)
        np.testing.assert_array_equal(data[0],lat)
        np.testing.assert_array_equal(data[1],lon)
        for rain in data[2:]:
            np.testing.assert_array_equal(rain, (lon+50)*3)
        (folder / "rainA-a3-2026121612-006.npz").unlink()
        with self.assertRaises(FileNotFoundError):
            wide.publish(folder, self.cycle)
        self.assertEqual(path.read_bytes(),original)


if __name__ == "__main__":
    unittest.main()
