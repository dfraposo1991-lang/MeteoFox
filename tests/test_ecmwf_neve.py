import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from datetime import datetime, timezone, timedelta
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import avisos_neve as snow


class Snow(unittest.TestCase):
    def test_area_and_amount(self):
        for district in (True, False):
            for hours, limits in [(6, (2, 5, 10)), (24, (5, 10, 20))]:
                for level, amount in enumerate(limits, 1):
                    a = {h: np.zeros((1, 100)) for h in (6, 24)}
                    n = level * (10 if district else 5)
                    a[hours][0, :n] = amount
                    self.assertEqual(snow.classify(a, district), [level])
                    a[hours][0, n-1] = 0
                    self.assertLess(snow.classify(a, district)[0], level)

    def test_missing_and_mixed(self):
        run = datetime(2026, 12, 23, tzinfo=timezone.utc)
        def stamp(h):
            return (run + timedelta(hours=h)).isoformat()

        def read(p):
            if "index" in p.name:
                return dict(run_utc=stamp(0), frames=[
                    dict(step=h, valid_utc=stamp(h)) for h in range(9, 49, 3) if h != 33])
            h = int(p.stem[-3:])
            return dict(run_utc=stamp(6 if h == 42 else 0), frame=dict(
                step=h, valid_utc=stamp(h), resolution=.25, x=np.arange(273)/4-49,
                y=np.arange(113)/4+22.5, snow=np.ones((113, 273))))
        grid = (np.array([-8]), np.array([40]), None, {"0": [0]})
        with patch.object(snow, "read", read):
            view = snow.build_snow(Path("."), {"PT": grid}, 1)["regions"]["PT"]["IFS"]
        self.assertEqual(view["times"], [stamp(h) for h in [9,12,15,18,21,24,27,36,45]])
        self.assertEqual(view["mm24"]["0"], [None]*6+[8,None,None])
        self.assertEqual(view["values"]["0"], [1]*9)
