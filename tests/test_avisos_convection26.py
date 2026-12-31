import json
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import sys
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import convection26 as v
from legacy_convection_publication import publish_transition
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
            x, y = np.meshgrid(np.arange(-49.4, 30.5, 0.15), np.arange(16.6, 65.5, 0.13))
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
            path = root / "fields/2026122300/v26-a3/ACPCP-054.npz"
            original = path.read_bytes()
            path.unlink()
            publish_transition(root)
            self.assertEqual(target.read_text(), old)
            np.savez(path, value=a, cycle="2026122306", lead=54, name="ACPCP")
            publish_transition(root)
            self.assertEqual(target.read_text(), old)
            path.write_bytes(original)
            publish_transition(root)
            pair = json.loads(target.read_text())
            self.assertEqual(pair["run_utc"], RUN.isoformat())
            self.assertEqual(len(pair["frames"]), 16)
            for frame in pair["frames"]:
                self.assertEqual(len(frame["tcucb"]), 81576)
                self.assertEqual(len(frame["k_index"]), 81576)
            future = json.dumps(dict(run_utc="2026-12-23T06:00:00+00:00"))
            target.write_text(future)
            publish_transition(root)
            self.assertEqual(target.read_text(), future)

    def test_alignment_and_upgrade(self):
        from datetime import timedelta
        from unittest.mock import patch
        import avisos_trovoada as thunder
        late = RUN + timedelta(hours=6)
        with self.assertRaises(ValueError):
            v.alignment(dict(ifs=RUN, gfs=late))
        with self.assertRaises(ValueError):
            v.alignment(dict(ifs=RUN, gfs=late, icon=late+timedelta(hours=6)))
        for model in v.FIELDS:
            runs = dict.fromkeys(v.FIELDS, late)
            runs[model] = RUN
            ref, offsets, steps = v.alignment(runs)
            self.assertEqual(list(steps), list(range(9,49,3)))
            self.assertEqual(offsets[model], 6)
        with TemporaryDirectory() as tmp, patch.object(v, "remap", return_value=lambda a:a.reshape(v.SHAPE)):
            root = Path(tmp)
            (root/"coordinates").mkdir()
            x,y = np.meshgrid(v.X,v.Y)
            np.savez(root/"coordinates/grid.npz", x=x.ravel(), y=y.ravel())
            digest = v.sha256(np.stack([x.ravel(),y.ravel()]).astype("<f4")).hexdigest()
            a = np.ones(v.SHAPE)
            def ifs(run):
                for h in range(6,55,3):
                    v.save(root,run,"tp",h,a*h*h)
                    if h>=9:
                        v.save(root,run,"mucape",h,a*900)
                        v.save(root,run,"profile",h,[a*80,a*95])
            ifs(RUN)
            for h in range(6,55,3):
                for name in v.FIELDS["gfs"]:
                    v.save(root,late,name,h,a*h)
                for name in v.FIELDS["icon"]:
                    v.save(root,late,name,h,a.ravel()*h,digest)
            publish_transition(root)
            pair=json.loads((root/v.FILE).read_text())
            self.assertEqual(len(pair["frames"]),14)
            self.assertEqual(pair["runs"]["ifs"], RUN.isoformat())
            with np.load(root/"fields/2026122306/storm-rain-a3.npz") as data:
                self.assertEqual(data["rain"][0,0,0],15**2-12**2)
            grids={r:(np.array([-8]),np.array([40]),None,{"0":np.array([0])})
                   for r in ("PT","Madeira","Açores")}
            old, new=root/"old",root/"new"
            old.write_text("{}")
            def peaks(*args):
                return np.zeros((args[-1],np.prod(v.SHAPE)))
            with patch.object(thunder,"land_grids",return_value=(grids,1)), patch.object(thunder,"hourly",side_effect=peaks):
                thunder.attach(root,old,new)
                old.write_bytes(new.read_bytes())
                for view in json.loads(old.read_text())["thunder"]["regions"].values():
                    self.assertEqual(len(view["combined"]["times"]),14)
                    self.assertEqual(view["combined"]["runs"]["IFS"], RUN.isoformat())
                ifs(late)
                publish_transition(root)
                thunder.attach(root,old,new)
                self.assertEqual(len(json.loads(new.read_text())["thunder"]["regions"]["PT"]["combined"]["times"]),16)
                self.assertEqual(len(json.loads((root/v.FILE).read_text())["frames"]),16)
