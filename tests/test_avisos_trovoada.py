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

    def test_canonical_migration_and_cold_cache_without_legacy_file(self):
        from datetime import datetime, timezone
        from base64 import b64encode
        import convection26 as core
        run = datetime(2026,12,30,0,tzinfo=timezone.utc)
        runs = dict.fromkeys(("ifs","gfs","icon"), run.isoformat())
        n = int(np.prod(v.SHAPE))
        rain = np.zeros((16,3,int(v.STORM_MASK.sum())))
        scores = b64encode(np.full(n,85,dtype="u1").tobytes()).decode()
        empty = core.pack_point_thunder(np.zeros(n,dtype=bool))
        frames = [dict(step=h,k_index=scores,tcucb=scores,source="A+B selective",
                       cloud_profile_mask=empty,point_thunder3h=empty) for h in core.STEPS]
        pair = dict(version=30,bounds=list(core.AREA_A),run_utc=run.isoformat(),runs=runs,
                    models=["ifs","gfs","icon"],conv_version="C8",
                    thunder_version="A+B selective + ICON-EU",icon_eu_run=runs["icon"],
                    source_signature="a"*64,rain_digest=core.rain_digest(rain),
                    cloud_profile_mask_version=1,point_thunder3h_version=1,frames=frames)
        def rebuild(folder,collection,*a,**kw):
            collection.extend(rain)
            return {"runs":runs}
        grids={r:(np.array([-8]),np.array([40]),None,{"0":np.array([0])}) for r in ("PT","Madeira","Açores")}
        def peaks(*a): return np.full((a[-1],n),40.)
        with TemporaryDirectory() as d,patch.object(v,"land_grids",return_value=(grids,1)),patch.object(v,"hourly",side_effect=peaks),patch.object(v,"build",side_effect=rebuild) as built:
            root=Path(d); old,new=root/"old",root/"new"
            prior={"run":run.isoformat(),"runs":{k.upper():val for k,val in runs.items()}}
            old.write_text(json.dumps({"thunder":prior}))
            new.write_text('{"rain":1}')
            (root/v.COMBINED_FILE).write_text(json.dumps(pair))
            v.attach(root,old,new)
            got=json.loads(new.read_text())["thunder"]
            self.assertEqual(got["source_version"],30)
            self.assertEqual(got["runs"],prior["runs"])
            self.assertEqual(got["regions"]["PT"]["combined"]["values"]["0"],[3]*16)
            built.assert_called_once()
            self.assertFalse((root/v.FILE).exists())
            old.write_text(json.dumps({"thunder":got}))
            new.write_text('{"rain":2}')
            (root/v.COMBINED_FILE).unlink()
            v.attach(root,old,new)
            self.assertEqual(json.loads(new.read_text()),{"rain":2,"thunder":got})
