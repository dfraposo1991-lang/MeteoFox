import sys
import unittest
from pathlib import Path
import numpy as np
import shapely as sh

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import avisos_distritos as district


class DistrictTests(unittest.TestCase):
    def setUp(self):
        self.zone = sh.box(0, 0, 100, 10)

    def series(self, left, right, levels=(3,)):
        return district.pack(
            np.array([sh.box(left, 0, right, 10)]), np.array(levels)[:, None]
        )

    def test_boundaries_and_no_external_margin(self):
        for width, expected in [
            (9.99, 0),
            (10, 1),
            (19.99, 1),
            (20, 2),
            (29.99, 2),
            (30, 3),
        ]:
            self.assertEqual(
                district.cap(self.zone, [3], [self.series(-100, width)]), [expected]
            )
        self.assertEqual(district.cap(self.zone, [3], [self.series(-100, 0)]), [0])
        self.assertEqual(district.cap(self.zone, [1], [self.series(0, 100)]), [1])

    def test_overlap_and_alignment(self):
        first = self.series(0, 40)
        self.assertEqual(
            district.cap(self.zone, [3], [first, self.series(50, 90)]), [1]
        )
        self.assertEqual(
            district.cap(self.zone, [3], [first, self.series(20, 70)]), [2]
        )
        self.assertEqual(district.cap(self.zone, [3], [first, first]), [3])
        self.assertEqual(district.cap(self.zone, [3], [self.series(0, 7)] * 3), [0])
        a = self.series(0, 40, (3, 0, 0))
        b = self.series(0, 40, (0, 3, 0))
        self.assertEqual(district.cap(self.zone, [3] * 3, [a, b]), [3, 3, 0])
        self.assertEqual(
            district.cap(self.zone, [3] * 3, [a, [[], [], first[0]]]), [1, 0, 1]
        )

    def test_district_only_and_land_denominator(self):
        zone = sh.box(0, 0, 100, 10).difference(sh.box(25, 1, 75, 9))
        self.assertEqual(district.cap(zone, [3], [self.series(0, 18)]), [3])
        view = dict(times=["t"], values={"1": [3], "22": [3]})
        from unittest.mock import patch

        with patch.object(district, "districts", return_value={"1": self.zone}):
            district.apply(view, "PT", [({"1": self.series(0, 9)}, 0)])
        self.assertEqual(view["values"], {"1": [0], "22": [3]})
