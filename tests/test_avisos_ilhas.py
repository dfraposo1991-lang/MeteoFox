"""Append-only geography and independent forecast levels for the 11 islands."""
import copy
import datetime as dt
import json
from pathlib import Path
import sys
import unittest

import numpy as np
import shapely as sh
from shapely.geometry import shape

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import avisos_geo as geo
import avisos_distritos as district
import avisos_rajadas as gust
import avisos_temperatura as temperature
import avisos_v17 as rain

class IslandAreas(unittest.TestCase):
    def test_positions_and_geography(self):
        old, islands = geo.read_geo()
        all_features = geo.features()
        self.assertEqual(all_features[:328], old["districts"] + old["municipalities"])
        self.assertEqual(len(all_features), 339)
        for key, f in enumerate(islands, 328):
            code = f["properties"]["code"]
            members = [shape(m["geometry"]) for m in old["municipalities"]
                       if str(m["properties"]["code"]).startswith(code)]
            self.assertTrue(shape(f["geometry"]).equals(sh.union_all([sh.make_valid(m) for m in members])))
            self.assertEqual(geo.island_id(code + "01"), str(key))
        self.assertEqual([len(geo.required_ids(r)) for r in ("PT","Açores","Madeira")], [296,29,14])
        self.assertTrue(geo.is_district("328"))
        self.assertFalse(geo.is_district("327"))
        self.assertTrue(geo.is_district("19"))

    def test_land_masks_use_exact_municipal_samples(self):
        features = geo.features()
        grids, offset = temperature.land_grids()
        for region, (x,y,limits,groups) in grids.items():
            self.assertEqual(set(groups), geo.required_ids(region))
            for key, idx in groups.items():
                if int(key) < 328:
                    continue
                code=features[int(key)]["properties"]["code"]
                members = [g for k,g in groups.items() if offset <= int(k) < 328
                           and str(features[int(k)]["properties"]["code"]).startswith(code)]
                np.testing.assert_array_equal(np.sort(np.concatenate(members)), idx)
                self.assertGreater(len(idx),0)

    def test_distinct_rain_and_gust_with_existing_area_ceiling(self):
        now=dt.datetime(2026,12,27,6,tzinfo=dt.timezone.utc)
        for region, area, wet, dry in (("Açores","acores","335","334"),("Madeira","madeira","338","337")):
            polygons=district.districts(region)
            target=polygons[wet]
            keys=[int(x) for x in sorted(geo.required_ids(region),key=int)]
            n=len(keys)
            p=np.zeros((15,n))
            p[:,keys.index(int(wet))]=41
            z=np.zeros_like(p)
            signals=(p,z,z.astype(bool),z.astype(bool),z.astype(bool),z.astype(bool),z.astype(bool))
            footprints=district.rain(region,np.array([target]),np.full((15,1),3),np.zeros((15,1),bool))
            view=rain.series(area,keys,{"IFS":now,"GFS":now},{"IFS":signals,"GFS":signals},{"IFS":footprints,"GFS":footprints})
            self.assertEqual(view["values"][wet],[3]*15)
            self.assertEqual(view["values"][dry],[0]*15)
            self.assertEqual(set(view["values"]),set(map(str,keys)))
            rawdata={str(k):[[3,1,1,1,1]]*16 if str(k)==wet else [[0,0,0,0,0]]*16 for k in keys}
            land=district.rain(region,np.array([target]),np.full((16,1),3),np.zeros((16,1),bool))
            data=dict(run=now.isoformat(),data=rawdata,land=land)
            result=gust.view({"IFS":data,"ICON":data},region)
            self.assertEqual(result["values"][wet],[3]*16)
            self.assertEqual(result["values"][dry],[0]*16)

    def test_legacy_forecast_retained_but_partial_new_layout_rejected(self):
        now=dt.datetime(2026,12,27,6,tzinfo=dt.timezone.utc)
        old={"version":19,"run":now.isoformat(),"regions":{}}
        for region in ("PT","Açores","Madeira"):
            old["regions"][region]={"IFS":{
                "runs":{"IFS":now.isoformat()},
                "times":[(now+(9+3*i)*rain.HOUR).isoformat() for i in range(15)],
                "values":{k:[0]*15 for k in geo.required_ids(region) if int(k)<328}}}
        rain.validate(old,old)
        new=copy.deepcopy(old)
        view=new["regions"]["Açores"]["IFS"]
        view["values"]["328"]=[0]*len(view["times"])
        with self.assertRaises(ValueError):
            rain.validate(new,old)
