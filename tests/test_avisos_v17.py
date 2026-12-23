import datetime as dt
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from test_avisos_recovery import CYCLE, r, fixture, grib, field
import avisos_v17 as a


def island(p=0,q=0,vote=False,spread=False):
    return tuple(np.full((15,1),v) for v in (p,q,vote,spread,spread,spread,spread))


class Dynamic(unittest.TestCase):
    def test_quorum(self):
        old=CYCLE-12*a.HOUR
        young=CYCLE-6*a.HOUR
        self.assertEqual(a.cohort({"IFS":old,"GFS":CYCLE},"acores"),{})
        self.assertEqual(len(a.cohort({"IFS":young,"GFS":CYCLE},"madeira")),2)
        runs={"GFS":CYCLE,"ICON":young,"IFS":old}
        self.assertEqual(a.cohort(runs,"B"),{})
        runs["AIFS"]=young
        self.assertEqual(set(a.cohort(runs,"B")),{"GFS","ICON","AIFS"})

    def test_validity_not_lead(self):
        runs={"IFS":CYCLE,"GFS":CYCLE+6*a.HOUR}
        raw={k:island() for k in runs}
        raw["IFS"][0][4]=25
        raw["GFS"][0][2]=25
        view=a.series("acores",[10],runs,raw)
        self.assertEqual(len(view["times"]),13)
        self.assertEqual(view["times"][2],(CYCLE+21*a.HOUR).isoformat())
        self.assertEqual(view["values"]["10"][2],2)
        self.assertEqual(view["mm1"]["10"][2],25)
        self.assertEqual(len(view["mm6"]["10"]),13)

    def test_continental_progression(self):
        def signal():
            empty=np.zeros((15,1),dtype=bool)
            return (empty.astype(int),empty,empty,empty.astype(float),empty.astype(float),empty.astype(int))
        raw={k:[signal(),signal()] for k in a.MODELS}
        runs={"GFS":CYCLE,"AIFS":CYCLE,"ICON":CYCLE-6*a.HOUR,"IFS":CYCLE-12*a.HOUR}
        selected=a.cohort(runs,"B")
        self.assertEqual(len(a.series("B",[0],selected,raw)["times"]),13)
        with self.assertRaises(ValueError):
            a.series("B",[0],runs,raw)
        runs["IFS"]=CYCLE
        runs["ICON"]=CYCLE
        self.assertEqual(len(a.series("B",[0],runs,raw)["times"]),15)

    def test_three_models_and_late_ifs(self):
        for area in ("acores","madeira"):
            runs={"IFS":CYCLE-12*a.HOUR,"GFS":CYCLE,"ICON":CYCLE-6*a.HOUR}
            selected=a.cohort(runs,area)
            self.assertEqual(set(selected),{"GFS","ICON"})
            signals={"GFS":island(41),"ICON":island(41),"IFS":island()}
            pair=a.series(area,[0],selected,signals)
            self.assertEqual(pair["values"]["0"],[3]*13)
            runs["IFS"]=CYCLE
            self.assertEqual(a.series(area,[0],runs,signals)["values"],pair["values"])
            signals["ICON"]=island()
            self.assertEqual(a.series(area,[0],runs,signals)["values"]["0"],[1]*13)
            signals["IFS"]=island(21)
            self.assertEqual(a.series(area,[0],runs,signals)["values"]["0"],[2]*13)

    def test_island_thresholds(self):
        def level(x,y,az=False):
            return a.island_levels([x,y],az)[0,0]
        self.assertEqual(level(island(50),island()),1)
        self.assertEqual(level(island(q=20),island(q=20),True),1)
        self.assertEqual(level(island(q=20),island(q=20)),0)
        self.assertEqual(level(island(40),island(40)),2)
        self.assertEqual(level(island(41),island(41)),3)
        self.assertEqual(level(island(q=60),island(q=60)),2)
        self.assertEqual(level(island(26),island(17)),1)
        self.assertEqual(level(island(26,spread=True),island(17)),2)
        self.assertEqual(level(island(vote=True),island()),0)
        self.assertEqual(level(island(vote=True),island(vote=True)),1)

    def test_continent_equivalence_islands_and_reuse(self):
        if os.getenv("AUTO_FAST_TESTS"):
            self.skipTest("integration")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            for task in r.tasks(CYCLE):
                fixture(root,task)
                if task.model in ("gfs","icon"):
                    for area in ("acores","madeira"):
                        x,y,z=field(task,area)
                        meta=dict(identity=task.identity(area),grib=grib(task),grid_uuid="a27b8de618c411e4820ab5b098c6a5c0" if task.model=="icon" else None)
                        r.atomic_npz(task.path(root,area),x=x,y=y,value=z,metadata=json.dumps(meta))
            r.assemble(root,root/"inputs",CYCLE)
            import subprocess,sys
            subprocess.run([sys.executable,"scripts/avisos_v16d.py",r.stamp(CYCLE),
                            str(root/"inputs"),str(root/"old")],check=True)
            old=json.loads((root/"old").read_text())
            new=a.publish(root,[CYCLE],old,{})
            a.validate(new,old)
            nd=len(json.loads(Path("avisos_limites.json").read_text())["districts"])
            for key,view in new["regions"]["PT"].items():
                for i,row in view["values"].items():
                    expected=old["values"][int(i)] if key=="combined" else old["models"][key][i]
                    if int(i)<nd:
                        self.assertTrue(all(x<=y for x,y in zip(row,expected)))
                        self.assertEqual(view["districtPolicy"],21)
                    else:
                        self.assertEqual(row,expected)
            for label in ("Açores","Madeira"):
                self.assertEqual(set(new["regions"][label]),{"combined","GFS","IFS","ICON"})
                self.assertEqual(set(new["regions"][label]["combined"]["runs"]),set(a.ISLAND_MODELS))
            self.assertEqual(new["version"],19)
            with patch.object(a,"signals_for",side_effect=AssertionError("repeated")) as compute:
                self.assertIsNone(a.publish(root,[CYCLE],new,{}))
                compute.assert_not_called()
