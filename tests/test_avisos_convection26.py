import json
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import sys
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import convection26 as v
from avisos_recovery import Task

RUN = datetime(2026, 12, 23, 0, tzinfo=timezone.utc)


class PairTests(unittest.TestCase):
    def test_components(self):
        def score(cape, hr, m, p, g, i):
            return v.indices(cape, hr, m, p, (g, g), (i, i))

        np.testing.assert_allclose(score(900, 75, 90, 6, 3, 3), [86.5, 76.5], atol=0.06)
        np.testing.assert_allclose(score(1200, 75, 90, 8, 4, 0), [86, 63.3], atol=0.06)
        self.assertLess(score(1500, 80, 95, 0, 0, 0)[1], 25)
        self.assertEqual(v.evidence(0.1, 0.1), 0)
        self.assertEqual(v.evidence(0.0, 0.0), 0)

    def test_layers(self):
        levels = [850, 700, 600, 500, 400]
        t = np.array(
            [[20, 10], [14, 2], [5, 1], [-5, -5], [-15, -15], [-25, -25]], float
        )
        r = np.array([[80, 80], [80, 0], [60, 80], [90, 80], [90, 80], [90, 80]], float)
        h, m = v.humidity_layers(np.array([1010.0, 750.0]), levels, (t, r))
        np.testing.assert_allclose(
            h, [(75 * 80 + 125 * 60 + 100 * 90 + 50 * 90) / 350, 80]
        )
        np.testing.assert_allclose(m, [90, 80])

    def test_atomic_pair(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            x, y = np.meshgrid(np.arange(-49.4, 19.5, 0.15), np.arange(22.1, 51, 0.13))
            x, y = x.ravel(), y.ravel()
            (root / "coordinates").mkdir()
            np.savez(root / "coordinates/grid.npz", x=x, y=y)
            a = np.ones(v.SHAPE)
            for h in range(6, 55, 3):
                for n in v.FIELDS["icon"]:
                    v.capture(
                        root,
                        Task(RUN, "icon", "native", h, n),
                        x,
                        y,
                        np.full_like(x, h),
                    )
                for n in ["tp", "APCP", "ACPCP"]:
                    v.save(root, RUN, n, h, a * h)
                if h >= 9:
                    v.save(root, RUN, "profile", h, [a * 80, a * 95])
                    v.save(root, RUN, "mucape", h, a * 900)
            target = root / v.FILE
            old = json.dumps(dict(run_utc="2026-12-22T18:00:00+00:00"))
            target.write_text(old)
            path = root / "fields/2026122300/v26/ACPCP-054.npz"
            original = path.read_bytes()
            path.unlink()
            v.publish(root)
            self.assertEqual(target.read_text(), old)
            np.savez(path, value=a, cycle="2026122306", lead=54, name="ACPCP")
            v.publish(root)
            self.assertEqual(target.read_text(), old)
            path.write_bytes(original)
            v.publish(root)
            pair = json.loads(target.read_text())
            self.assertEqual(pair["run_utc"], RUN.isoformat())
            self.assertEqual(len(pair["frames"]), 16)
            for frame in pair["frames"]:
                self.assertEqual(len(frame["tcucb"]), 41132)
                self.assertEqual(len(frame["k_index"]), 41132)
            future = json.dumps(dict(run_utc="2026-12-23T06:00:00+00:00"))
            target.write_text(future)
            v.publish(root)
            self.assertEqual(target.read_text(), future)
