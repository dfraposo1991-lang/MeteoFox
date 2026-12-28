import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import avisos_temperatura as t

RUN = datetime(2026, 12, 23, 0, tzinfo=timezone.utc)


def fixture(folder, run=RUN, b_run=RUN):
    for area, cycle in (("A", run), ("B", b_run)):
        prefix = folder / f"forecast_{area}_temperature"
        Path(f"{prefix}_index.json").write_text(
            json.dumps(dict(run_utc=cycle.isoformat()))
        )
        for h in range(9, 94 if area == "A" else 55, 3):
            f = dict(
                step=h,
                valid_utc=(cycle + h * t.HOUR).isoformat(),
                parameter="2t",
                unit="°C",
                resolution=0.25 if area == "A" else 0.1,
            )
            Path(f"{prefix}_{h:03}.json").write_text(
                json.dumps(dict(run_utc=cycle.isoformat(), frame=f))
            )


def fake_grid(f, x, y):
    # Day two and three are both hot only when B contributes on day two.
    return np.full(len(x), 45.0 if f["resolution"] == 0.1 or f["step"] > 54 else 16.0)


class TemperatureTests(unittest.TestCase):
    def test_direct_pages_entrypoint_without_pythonpath(self):
        root = Path(__file__).resolve().parents[1]
        env = os.environ.copy()
        env.pop("PYTHONPATH", None)
        with tempfile.TemporaryDirectory() as folder:
            result = subprocess.run(
                [sys.executable, str(root / "scripts/avisos_temperatura.py"), folder],
                cwd=root, env=env, capture_output=True, text=True, timeout=30
            )
            self.assertEqual(result.returncode, 0, result.stderr)
    def test_calendar(self):
        for month, day in [(3, 28), (10, 24), (12, 23)]:
            for hour in (0, 6, 12, 18):
                run = RUN.replace(month=month, day=day, hour=hour)
                for region in t.TZ:
                    dates = t.days(run, region)
                    self.assertGreaterEqual(len(dates), 2)
                    for date, start, end, steps in dates:
                        self.assertTrue(all(9 <= h <= 93 for h in steps))
                        self.assertLess(run + (steps[0] - 3) * t.HOUR, t.utc(start))
                        self.assertGreaterEqual(
                            run + (steps[-1] + 3) * t.HOUR, t.utc(end)
                        )
        self.assertEqual(t.days(RUN, "Açores")[0][3][0], 27)
        self.assertEqual(t.days(RUN, "PT")[0][3][0], 24)

    def test_elapsed_hours(self):
        spring = t.days(RUN.replace(month=3, day=28, hour=0), "PT")
        self.assertEqual(t.persistence([3,3], spring[:2]), [0,0])
        self.assertEqual(t.persistence([3,3,2], spring), [2,2,2])
        self.assertEqual(t.persistence([3,3], spring[1:]), [3,3])
        self.assertEqual(t.persistence([2,2], spring[::2]), [0,0])
        autumn = t.days(RUN.replace(month=10, day=24, hour=0), "PT")
        self.assertEqual(t.persistence([1,1], autumn[:2]), [1,1])

    def test_levels(self):
        def level(zone, value, heat=True, count=10):
            data = np.full((2, 10), 15.0, float)
            data[:, :count] = value
            return t.alerts(data, np.tile(t.LIMITS[zone], (10, 1)), heat)[0]

        self.assertEqual(level("Lisboa", 34), 1)
        self.assertEqual(level("Lisboa", 40), 2)
        self.assertEqual(level("Lisboa", 40.1), 3)
        self.assertEqual(level("Lisboa", 42, count=2), 2)
        self.assertEqual(level("Lisboa", 42, count=1), 1)
        self.assertEqual(level("Açores", 8, False), 1)
        self.assertEqual(level("Açores", 0, False), 2)
        self.assertEqual(level("Açores", -0.1, False), 3)
        self.assertEqual(level("Regiões Montanhosas", -2, False), 2)
        self.assertEqual(t.persistence(np.array([3, 0, 3])), [0, 0, 0])
        self.assertEqual(t.persistence(np.array([3, 2, 1])), [2, 2, 1])

    def test_sampling(self):
        f = {
            "x": [-9, -8.9],
            "y": [38, 38.1],
            "temperature": [[15, 16], [18, 19]],
            "resolution": 0.1,
        }
        a = t.sample(f, np.array([-9, -8.9, -8]), np.array([38, 38.1, 38]))
        np.testing.assert_equal(a, [15, 19, np.nan])

    @patch.object(t, "sample", side_effect=fake_grid)
    def test_all_areas_and_cycle_guard(self, sample):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            fixture(folder)
            d = t.build(folder)
            self.assertTrue(d["fine"])
            self.assertEqual(d["heat"]["PT"]["IFS"]["celsius"]["6"], [45, 45, 45])
            # Legacy rows remain and individual islands were appended at 328–338.
            for reg, n, islands in [("PT", 296, set()), ("Açores", 29, set(range(328, 337))), ("Madeira", 14, {337, 338})]:
                values = d["cold"][reg]["IFS"]["values"]
                self.assertEqual(len(values), n)
                self.assertEqual({int(i) for i in values if int(i) >= 328}, islands)
                self.assertEqual(set(d["heat"][reg]["IFS"]["values"]), set(values))
                self.assertEqual(set(d["heat"][reg]), {"IFS"})
            self.assertEqual(d["heat"]["PT"]["IFS"]["values"]["6"], [3, 3, 3])
            self.assertEqual(d["heat"]["Açores"]["IFS"]["values"]["2"], [0, 0])
            fixture(folder, b_run=RUN - timedelta(hours=6))
            d = t.build(folder)
            self.assertFalse(d["fine"])
            self.assertEqual(d["heat"]["PT"]["IFS"]["values"]["6"], [0, 3, 3])
            with self.assertRaises(ValueError):
                t.frame(folder, "B", RUN, 9)
