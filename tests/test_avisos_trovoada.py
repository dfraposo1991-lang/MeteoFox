import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import avisos_trovoada as v


class Thunder(unittest.TestCase):
    def test_levels(self):
        pc = np.array([44,45,65,65,85,85,85,85])
        pt = np.array([45,45,65,65,85,85,85,84])
        one = np.zeros((3,8))
        three = np.zeros_like(one)
        one[1] = [10,10,0,20,40,40,0,40]
        three[1] = [0,0,0,0,60,0,60,0]
        three[0] = [0,0,0,0,0,60,60,60]
        np.testing.assert_equal(v.severity(pc, pt, one, three), [0,1,1,2,2,3,3,2])

    def test_land(self):
        a = np.zeros((3,20))
        for i in range(3):
            a[i,:i+1] = 3
        self.assertEqual(v.aggregate(a, np.ones(20), False), [1,2,3])
        self.assertEqual(v.aggregate(a, np.ones(20), True), [0,1,1])

    def test_keep_previous_when_pending(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            old, new = root/"old", root/"new"
            prior = {"run":"2026-12-23T00:00:00+00:00"}
            old.write_text(json.dumps({"thunder":prior}))
            new.write_text('{"rain":1}')
            (root/v.FILE).write_text('{"run_utc":"2026-12-23T06:00:00+00:00"}')
            with patch.object(v, "generate", side_effect=ValueError("pending")):
                v.attach(root, old, new)
            self.assertEqual(json.loads(new.read_text()), {"rain":1,"thunder":prior})
