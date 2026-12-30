import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from gfs_hourly import hourly


class Hourly(unittest.TestCase):
    def setUp(self):
        self.records = [(np.array([[40, -8]]), np.array([i % 6 + 1.]))
                        for i in range(120)]

    def test_all_blocks(self):
        self.assertEqual(hourly(self.records)["frames"], [[1.]] * 120)

    def test_missing(self):
        with self.assertRaises(ValueError):
            hourly(self.records[:-1])

    def test_negative(self):
        self.records[2] = self.records[0]
        with self.assertRaises(ValueError):
            hourly(self.records)

    def test_area_a_recovery_and_consumers(self):
        import datetime as dt
        import tempfile
        from unittest.mock import patch
        import gfs_hourly as gfs
        import avisos_recovery as r
        import avisos_shared as shared
        import recover_model_series as recovery
        import test_model_multifield_series as series

        cycle = dt.datetime(2026, 12, 22, 6, tzinfo=dt.timezone.utc)
        grid = np.array([(lat, lon) for lat in np.arange(65, 16.99, -.25)
                         for lon in np.arange(-49, 30.01, .25)])
        def fetch(c, h):
            self.assertEqual(c, cycle)
            return grid, np.full(len(grid), float((h - 1) % 6 + 1))

        with tempfile.TemporaryDirectory() as tmp, patch.object(gfs, "retry", side_effect=fetch) as source:
            root = Path(tmp)
            import gzip
            import json
            short = gfs.collect(cycle, root, 54)
            self.assertEqual(source.call_count, 54)
            (root/"cycle").write_text("2026122200")
            (root/"hourly.json.gz").write_bytes(b"previous")
            gfs.export(cycle, short, root)
            self.assertEqual((root/"cycle54").read_text(), "2026122206")
            self.assertEqual((root/"cycle").read_text(), "2026122200")
            self.assertEqual((root/"hourly.json.gz").read_bytes(), b"previous")
            def regional_count():
                return len(json.loads(gzip.decompress((root/"regional.json.gz").read_bytes()))["frames"])
            self.assertEqual(regional_count(), 54)
            self.assertTrue((root/"shared/fields/2026122206/v26-a3/APCP-054.npz").is_file())
            self.assertEqual(shared.import_fields(root/"early", [root/"shared"], [cycle]), {"2026122206":49})
            gfs.collect(cycle, root)
            self.assertEqual(sorted(c.args[1] for c in source.call_args_list), list(range(1,121)))
            self.assertEqual(source.call_count, 120)
            (root/"a3-2026122206-072.npy").unlink()
            source.reset_mock()
            data = gfs.collect(cycle, root)
            source.assert_called_once_with(cycle, 72)
            self.assertEqual(len(data["grid"]), 61181)
            with patch.object(gfs, "share", side_effect=AssertionError("duplicate export")):
                gfs.export(cycle, data, root)
            self.assertEqual(regional_count(), 120)
            imported = shared.import_fields(root/"auto", [root/"shared"], [cycle])
            self.assertEqual(imported, {"2026122206":49})
            for h in range(6,55):
                task = r.Task(cycle, "gfs", "0p25", h, "APCP")
                _, _, z, meta = r.load_field(root/"auto", task, "B")
                self.assertEqual(meta["origin"], "gfs_hourly_A")
                np.testing.assert_array_equal(z, np.full(357, h))
                for area,count in (("acores",450),("madeira",48)):
                    _,_,z,_=r.load_field(root/"auto",task,area)
                    np.testing.assert_array_equal(z,np.full(count,h))
            pending = root/"pending"
            pending.mkdir()
            with patch.object(gfs, "read", return_value=(root/"B-2026122206.json").read_bytes()) as read, \
                 patch.object(series, "download", side_effect=RuntimeError("offline")) as download, \
                 patch.object(series, "OUT", pending), patch.object(series, "SHARED_ROOT", None):
                for _ in range(2):
                    entry = recovery.collect_pending("gfs", cycle, pending)
                read.assert_called_once()
                self.assertFalse(any(c.args[3]=="precipitation_total" for c in download.call_args_list))
                for step in entry["steps"].values():
                    for hours, name in [(3,"precipitation_3h"), (6,"precipitation_total")]:
                        field = step["fields"][name]
                        values = series.read_csv_map(Path(field["file"]))
                        self.assertEqual(len(values),357)
                        self.assertEqual(set(values.values()),{float(hours)})


class Mirror(unittest.TestCase):
    def test_only_missing_leads_use_mirror(self):
        import datetime as dt
        from urllib.error import HTTPError
        from unittest.mock import patch
        import gfs_hourly as gfs
        cycle = dt.datetime(2026, 12, 23, 12)
        missing = HTTPError("url", 404, "missing", {}, None)
        with patch.object(gfs, "fetch_field", side_effect=["ok", missing, "recovered", ValueError("invalid")]) as field:
            self.assertEqual(gfs.fetch(cycle, 102), "ok")
            self.assertEqual(field.call_count, 1)
            self.assertEqual(gfs.fetch(cycle, 103), "recovered")
            primary, mirror = field.call_args_list[1:3]
            self.assertEqual(primary.args[1:], mirror.args[1:])
            self.assertEqual(mirror.args[0], "https://storage.googleapis.com/global-forecast-system/"
                             "gfs.20261223/12/atmos/gfs.t12z.pgrb2.0p25.f103")
            with self.assertRaises(ValueError):
                gfs.fetch(cycle, 104)
            self.assertEqual(field.call_count, 4)


class UpdateEntryPoint(unittest.TestCase):
    def test_normal_collection_and_c8_are_distinct(self):
        import datetime as dt
        import tempfile
        from unittest.mock import Mock, patch
        from types import SimpleNamespace
        import gfs_hourly as gfs
        cycle = dt.datetime(2026, 12, 30, 12, tzinfo=dt.timezone.utc)
        for horizon in (54, 120):
            with self.subTest(horizon=horizon), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                vis, ceil = Mock(), Mock()
                collect_c8 = Mock(side_effect=ValueError('C8 unavailable'))
                # No renderer dependencies or external data needed for this entry-point test.
                modules = {'gfs_visibility': SimpleNamespace(publish=vis),
                           'gfs_ceiling': SimpleNamespace(publish=ceil),
                           'gfs_c8': SimpleNamespace(collect=collect_c8)}
                with patch.object(gfs, 'collect', return_value='normal') as collect_normal, \
                     patch.object(gfs, 'export') as export, \
                     patch.dict(sys.modules, modules):
                    gfs.update(cycle, root, horizon)
                    collect_normal.assert_called_once_with(cycle, root/'pending', horizon)
                    export.assert_called_once_with(cycle, 'normal', root)
                    vis.assert_called_once()
                    ceil.assert_called_once()
                    if horizon == 120:
                        collect_c8.assert_called_once_with(cycle, root, horizon)
                    else:
                        collect_c8.assert_not_called()
