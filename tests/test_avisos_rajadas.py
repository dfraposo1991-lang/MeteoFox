import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import avisos_rajadas as gust

RUN = gust.utc("2026-12-22T00Z")


def signal(level):
    return [
        level,
        float(level >= 1),
        float(level >= 2),
        float(level >= 3),
        float(level >= 3),
    ]


class Alerts(unittest.TestCase):
    def test_alignment_and_persistence(self):
        def item(run, rows):
            return dict(run=run.isoformat(), data={"1": rows})

        a = [signal(0) for _ in range(16)]
        b = [signal(0) for _ in range(16)]
        a[2] = signal(3)
        b[1] = signal(2)
        a[8:10] = [[2, 1, 1.12, 0, 0]] * 2
        b[6:8] = [[1, 1, 0.91, 0, 0]] * 2
        result = gust.view({"IFS": item(RUN, a), "ICON": item(RUN + 2 * gust.STEP, b)})
        self.assertEqual(len(result["times"]), 14)
        self.assertEqual(result["kmh"]["1"][:2], [130, 0])
        self.assertEqual(result["values"]["1"][:3], [2, 2, 0])
        self.assertEqual(result["values"]["1"][6:8], [2, 2])
        self.assertEqual(result["divergence"]["1"], [0])
        b[1] = signal(0)
        self.assertEqual(
            gust.view({"IFS": item(RUN, a), "ICON": item(RUN + 2 * gust.STEP, b)})[
                "values"
            ]["1"][0],
            1,
        )

    @patch.object(gust.district, "districts", lambda region: {})
    @patch.object(gust, "classify", return_value={"1": [signal(1)] * 16})
    def test_hold_upgrade_and_no_regression(self, classify):
        state, public = {}, {}

        def add(model, run, source):
            gust.update(state, public, model, "PT", run, source, lambda: None)

        add("IFS", RUN, "A")
        add("IFS", RUN, "B")
        add("IFS", RUN, "A")
        add("IFS", RUN - gust.STEP, "B")
        self.assertEqual(classify.call_count, 2)
        self.assertEqual(state["PT"]["IFS"]["source"], "B")
        add("ICON", RUN, "ICON")
        add("IFS", RUN + 4 * gust.STEP, "A")
        self.assertTrue(public["PT"]["combined"]["retained"])
        add("GFS", RUN + 2 * gust.STEP, "GFS")
        self.assertEqual(set(public["PT"]["combined"]["runs"]), {"IFS", "GFS"})

    def test_regional_grids(self):
        for region, bounds, count in [
            ("PT", (-10, -6, 37, 42), 296),
            ("Açores", (-32, -24.25, 36.25, 40.25), 20),
            ("Madeira", (-18, -15.75, 32, 33.75), 12),
        ]:
            w, e, s, n = bounds
            x, y = np.meshgrid(
                np.arange(w, e + 0.01, 0.25), np.arange(s, n + 0.01, 0.25)
            )
            frames = [
                np.column_stack((y.ravel(), x.ravel(), np.full(x.size, v)))
                for v in [69, 70, 85, 130, 131] + [0] * 11
            ]
            land = {}
            data = gust.classify(region, frames, 0.25, land)
            item = dict(run=RUN.isoformat(), data=data, land=land)
            original = gust.view({"IFS":item})
            new = gust.view({"IFS":item},region)
            self.assertEqual(new["districtPolicy"],21)
            for key, row in new["values"].items():
                if key not in land:
                    self.assertEqual(row,original["values"][key])
                else:
                    self.assertEqual(row[3:5],[2,3])
            self.assertEqual(len(data), count)
            for rows in data.values():
                self.assertEqual(rows[0][0], 0)
                if region == "Açores":
                    self.assertEqual(rows[1][0], 0)
                    self.assertEqual(rows[2][0], 1)
                self.assertEqual(rows[3][0], 2)
                self.assertEqual(rows[4][0], 3)
            with self.assertRaises(ValueError):
                gust.classify(region, frames[:-1], 0.25)
