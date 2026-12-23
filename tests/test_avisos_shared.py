"""Regression tests for the shared producer -> AUTO contract."""
import datetime as dt
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import numpy as np
from test_avisos_recovery import CYCLE, fixture, field, r, fields, update
import avisos_shared as shared
import test_model_multifield_series as series


class SharedTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.producer = self.root/"producer"
        self.auto = self.root/"auto"

    def test_exact_ownership_and_no_double_collection(self):
        tasks = r.tasks(CYCLE)
        owned = shared.shared_tasks(CYCLE)
        self.assertEqual(len(owned), 125)
        self.assertEqual(len(tasks)-len(owned), 383)
        self.assertEqual(sum(t.model=="ifs" and t.name=="tp" for t in owned),34)
        self.assertEqual(sum(t.model=="ifs" and t.name=="mucape" for t in owned),16)
        self.assertEqual(sum(t.model=="aifs-single" for t in owned),9)
        self.assertEqual(sum(t.model=="gfs" for t in owned),49)
        self.assertEqual(sum(t.model=="icon" for t in owned),17)
        self.assertTrue(shared.owned(r.Task(CYCLE,"gfs","0p25",10,"APCP")))
        self.assertFalse(shared.owned(r.Task(CYCLE,"ifs","0p1",9,"mucape")))

    def test_handoff_lossless_and_idempotent(self):
        for task in shared.shared_tasks(CYCLE):
            fixture(self.producer,task)
        self.assertEqual(shared.import_fields(self.auto,[self.producer],[CYCLE]),{r.stamp(CYCLE):125})
        self.assertEqual(shared.import_fields(self.auto,[self.producer],[CYCLE]),{})
        for task in shared.shared_tasks(CYCLE):
            for area in r.areas(task.model,task.res):
                first=r.load_field(self.producer,task,area)
                reused=r.load_field(self.auto,task,area)
                for a,b in zip(first[:3],reused[:3]):
                    np.testing.assert_array_equal(a,b)
                self.assertEqual(first[3]["grib"],reused[3]["grib"])
                self.assertEqual(reused[3]["origin"],"producer_grib")

    def test_wrong_cycle_corrupt_and_wrong_grid_are_not_imported(self):
        t=r.Task(CYCLE,"ifs","0p1",6,"tp")
        fixture(self.producer,t)
        next_cycle=CYCLE+dt.timedelta(hours=6)
        next_t=r.Task(next_cycle,t.model,t.res,t.lead,t.name)
        next_p=next_t.path(self.producer,"B")
        next_p.parent.mkdir(parents=True)
        next_p.write_bytes(t.path(self.producer,"B").read_bytes())
        self.assertEqual(shared.import_fields(self.auto,[self.producer],[next_cycle]),{})
        self.assertFalse(r.complete(self.auto,next_t))
        t.path(self.producer,"B").write_bytes(b"corrupt")
        self.assertEqual(shared.import_fields(self.auto,[self.producer],[CYCLE]),{})

    def test_missing_shared_waits_and_only_extra_downloaded(self):
        missing=r.Task(CYCLE,"ifs","0p1",6,"tp")
        shared_task=r.Task(CYCLE,"aifs-single","0p25",6,"tp")
        extra=r.Task(CYCLE,"gfs","0p25",7,"PRATE")
        fixture(self.producer,shared_task)
        published=self.root/"published.json"
        published.write_text(json.dumps({"run":(CYCLE-dt.timedelta(hours=6)).isoformat()}))
        output=self.root/"candidate.json"
        called=[]
        def collect(root,task,**kwargs):
            called.append(task);fixture(root,task)
        with patch.object(r,"tasks",return_value=[missing,shared_task,extra]),patch.object(r,"collect_field",side_effect=collect):
            status=update.run(self.auto,published,output,15,explicit=CYCLE,now=CYCLE+dt.timedelta(hours=9),
                              shared_roots=[self.producer])
        self.assertEqual(called,[extra])
        self.assertFalse(output.exists())
        self.assertEqual(status["candidates"][r.stamp(CYCLE)]["shared_pending"],[missing.key])
        self.assertEqual(update.read_run(published),CYCLE-dt.timedelta(hours=6))

    def test_icon_shared_islands_upgrade_without_refetch(self):
        from test_avisos_recovery import grib
        task=r.Task(CYCLE,"icon","native",6,"TOT_PREC")
        uuid="a27b8de618c411e4820ab5b098c6a5c0"
        grids=[field(task,area) for area in r.ICON_REGIONS]
        x,y,z=[np.concatenate(values) for values in zip(*grids)]
        for root,n in ((self.auto,len(grids[0][0])),(self.producer,len(x))):
            r.atomic_npz(root/"coordinates"/(uuid+".npz"),indices=np.arange(n),x=x[:n],y=y[:n],count=len(x))
        self.assertFalse(r.icon_ready(self.auto))
        meta=dict(grib(task),uuidOfHGrid=uuid,bitmapPresent=0)
        with patch.object(r,"dwd",side_effect=AssertionError("network")), \
             patch.object(r,"messages",side_effect=AssertionError("refetch")), \
             patch.object(r.ec,"codes_get",side_effect=lambda g,k:meta.get(k,0)), \
             patch.object(r.ec,"codes_get_values",return_value=z) as decode:
            r.save_handle(self.producer,task,1,allow_icon_download=False)
            shared.import_fields(self.auto,[self.producer],[CYCLE])
            self.assertTrue(r.icon_ready(self.auto))
            for area,expected in zip(r.ICON_REGIONS,grids):
                for actual,want in zip(r.load_field(self.auto,task,area)[:3],expected):
                    np.testing.assert_array_equal(actual,want)
            task.path(self.auto,"madeira").unlink()
            r.collect_field(self.auto,task,allow_icon_download=False)
            decode.assert_called_once()

    def test_icon_coordinates_reused_by_uuid_without_provider(self):
        task=r.Task(CYCLE,"icon","native",6,"TOT_PREC")
        x,y,_=field(task,"B")
        uuid="a27b8de618c411e4820ab5b098c6a5c0"
        r.atomic_npz(self.producer/"coordinates"/(uuid+".npz"),indices=np.arange(len(x)),x=x,y=y,count=len(x))
        with patch.object(r,"dwd",side_effect=AssertionError("unexpected network")):
            shared.import_fields(self.auto,[self.producer],[CYCLE])
            idx,xx,yy=r.icon_subset(self.auto,CYCLE,uuid,len(x),allow_download=False)
            np.testing.assert_array_equal(x,xx)
            np.testing.assert_array_equal(y,yy)
            with self.assertRaises(ValueError):
                r.icon_subset(self.auto,CYCLE,uuid,len(x)+1,allow_download=False)

    def test_gfs_raw_source_keeps_all_windows_in_original_order(self):
        idx=[
            "1:100:d=2026122106:APCP:surface:3-6 hour acc fcst:",
            "2:200:d=2026122106:OTHER:surface:6 hour fcst:",
            "3:300:d=2026122106:APCP:surface:0-6 hour acc fcst:",
            "4:400:d=2026122106:APCP:surface:0-6 hour acc fcst:",
            "5:500:d=2026122106:OTHER:surface:6 hour fcst:",
        ]
        with patch.object(fields,"index",return_value=idx),patch.object(fields,"read",side_effect=lambda u,p:p):
            self.assertEqual(list(fields.gfs_precipitation_messages(CYCLE,6)),[(100,100),(300,100),(400,100)])
            # V16D chooses the final matching cumulative record.
            self.assertEqual(list(fields.messages("gfs",CYCLE,6,"0p25",["APCP"])),[("APCP",(400,100))])

    def test_existing_precipitation_grib_used_for_baseline(self):
        with patch.object(series,"OUT",self.root):
            source=self.root/"aifs_single_2026122106_f006_precipitation_total.grib2"
            source.touch()
            meta={"stepType":"accum","startStep":0,"endStep":6,"units":"mm"}
            with patch.object(series,"download",side_effect=AssertionError("duplicate download")), \
                 patch.object(series,"grib_messages",return_value=[meta]), \
                 patch.object(series,"export_message",side_effect=lambda *a:series.write_value_map(a[2],{(39.,-8.):3.})):
                self.assertEqual(series.previous_precipitation("aifs_single",CYCLE,6,None),{(39.,-8.):3.})


if __name__=="__main__":
    unittest.main()
