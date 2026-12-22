import os
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import Mock, patch

import eccodes as ec
from scripts.ifs_fields import FieldStore
from scripts.ecmwf_watchdog import dispatch_inputs, recovery_target, published_cycles
from verificar_ecmwf_48h import select_cycle


class Recovery(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.target = self.root/"result"
        self.api = Mock()
        self.api.retrieve.side_effect = self.write
        self.client = FieldStore(self.api, self.root/"cache", "0p25")
        self.request = dict(date="20261221", time=6, stream="oper", type="fc",
                            levtype="sfc", step=9, param=["10u","10v"], target=self.target)
        self.spacing = .25
        self.omit = set()

    def write(self, **args):
        with Path(args["target"]).open("wb") as stream:
            for name in args["param"]:
                if name in self.omit:
                    continue
                for level in args.get("levelist",[None]):
                    g = ec.codes_grib_new_from_samples("regular_ll_"+args["levtype"]+"_grib2")
                    try:
                        ec.codes_set(g,"shortName",name)
                        if level:
                            ec.codes_set(g,"level",level)
                        ec.codes_set(g,"dataDate",int(args["date"]))
                        ec.codes_set(g,"dataTime",args["time"]*100)
                        ec.codes_set(g,"endStep",args["step"])
                        for axis in "ij":
                            ec.codes_set(g,axis+"DirectionIncrementInDegrees",self.spacing)
                        ec.codes_write(g,stream)
                    finally:
                        ec.codes_release(g)

    def test_partial_resume_and_corruption(self):
        self.omit = {"10v"}
        with self.assertRaises(ValueError):
            self.client.retrieve(**self.request)
        self.assertFalse(self.target.exists())
        self.omit.clear()
        other = FieldStore(self.api, self.root/"cache", "0p25")
        other.retrieve(**self.request)
        self.assertEqual(self.api.retrieve.call_args.kwargs["param"],["10v"])
        original = self.target.read_bytes()
        self.target.unlink()
        other.retrieve(**self.request)
        self.assertEqual(self.api.retrieve.call_count,2)
        self.assertEqual(self.target.read_bytes(),original)
        next(self.root.rglob("10u-*.grib2")).write_bytes(b"bad")
        other.retrieve(**self.request)
        self.assertEqual(self.api.retrieve.call_args.kwargs["param"],["10u"])
        self.assertEqual(self.target.read_bytes(),original)

    def test_pressure_intersection(self):
        self.request.update(levtype="pl",param=["t","q"],levelist=850)
        self.client.retrieve(**self.request)
        self.request.update(levelist=[850,700,500])
        self.client.retrieve(**self.request)
        self.assertEqual(self.api.retrieve.call_args.kwargs["levelist"],[700,500])
        self.request.update(param="t",levelist=500)
        self.client.retrieve(**self.request)
        self.assertEqual(self.api.retrieve.call_count,2)

    def test_resolution_and_cycle_isolation(self):
        self.client.retrieve(**self.request)
        fine = FieldStore(self.api,self.root/"cache","0p1")
        with self.assertRaises(ValueError):
            fine.retrieve(**self.request)
        self.spacing = .1
        fine.retrieve(**self.request)
        fine.retrieve(**dict(self.request,time=12))
        self.assertEqual(self.api.retrieve.call_count,4)
        with patch.dict(os.environ, ECMWF_EXPECTED_RUN_UTC="2026-12-21T12:00:00Z"):
            with self.assertRaises(ValueError):
                fine.retrieve(**self.request)

    def test_monitor_dispatches_correct_phase(self):
        for hour in (0,6,12,18):
            now = datetime(2026,12,21,hour,tzinfo=timezone.utc)
            old = now.replace(day=20)
            for fine in (False,True):
                ready = lambda c,r: c==now and (r=="0p25" or fine)
                published = now if fine else old
                target = recovery_target(now,(published,old),ready)
                inputs = dispatch_inputs(*target)
                self.assertEqual(inputs["only_025"],str(not fine).lower())
                selected = select_cycle(now,published,old,requested=now,
                    early=inputs["only_025"]=="true",regional_retry=inputs["area_b_retry"]=="true",
                    is_complete=ready)
                self.assertEqual(selected,now)
                self.assertIsNone(recovery_target(now,(now,now),ready))

    def test_incomplete_overlay_is_retried_even_if_archive_exists(self):
        stamp = "2026-12-21T06:00:00Z"
        cycle = datetime.fromisoformat(stamp.replace("Z","+00:00"))
        report = {name:dict(cycle_utc=stamp, region_b_cycle_utc=stamp)
                  for name in ("rain","gust","thetae","ceiling","cloud_rgb","temperature")}
        cards = dict(schema=2, cycle_utc=stamp, area="B", resolution=.1, complete_products=True,
                     directory="2026122106", steps=list(range(9,55,3)))
        report["rain"]["region_b_cycle_utc"] = None
        published = published_cycles(cards, report, cards)
        self.assertEqual(recovery_target(cycle, published, lambda *_:True), (cycle,True))
        report["rain"]["region_b_cycle_utc"] = stamp
        self.assertEqual(published_cycles(cards, report, cards), (cycle,cycle))
