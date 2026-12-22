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
