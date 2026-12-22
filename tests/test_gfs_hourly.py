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
        grid = np.array([(lat, lon) for lat in np.arange(50.5, 22.49, -.25)
                         for lon in np.arange(-49, 19.01, .25)])
        def fetch(c, h):
            self.assertEqual(c, cycle)
            return grid, np.full(len(grid), float((h - 1) % 6 + 1))

        with tempfile.TemporaryDirectory() as tmp, patch.object(gfs, "retry", side_effect=fetch) as source:
            root = Path(tmp)
            gfs.collect(cycle, root)
            self.assertEqual(source.call_count, 120)
            (root/"2026122206-072.npy").unlink()
            source.reset_mock()
            data = gfs.collect(cycle, root)
            source.assert_called_once_with(cycle, 72)
            self.assertEqual(len(data["grid"]), 30849)
            gfs.export(cycle, data, root)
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
