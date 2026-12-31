"""C8 is a display-only enhancement; frozen thresholds and atomic handoff."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from datetime import datetime,timezone,timedelta
from unittest import TestCase
from unittest.mock import patch
import json
import numpy as np
from base64 import b64decode
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import convection26 as v
from legacy_convection_publication import publish_transition
from convection_c8 import enhance
from gfs_c8 import write,load,collect,STEPS
import gfs_c8

RUN=datetime(2026,12,30,0,tzinfo=timezone.utc)

class C8Tests(TestCase):
    def test_selective_index(self):
        pc=np.array([0,24,44,45,95,0,0],dtype='u1')
        base=np.array([90000]*5+[90000,np.nan],dtype='f4')
        top=np.array([30000]*5+[60000,60000],dtype='f4')
        out=enhance(pc,base,top,np.full(7,3000.),np.full(7,250.),np.full(7,4000.),
                    np.full(7,2.),np.full(7,2.),np.full(7,2.))
        np.testing.assert_array_equal(out[:5],[25,25,44,45,95])
        self.assertTrue(20<=out[5]<45)
        self.assertEqual(out[6],0)

    def test_geometry_identity_and_atomic_publication(self):
        with TemporaryDirectory() as tmp,patch.object(v,'remap',return_value=lambda a:a.reshape(v.SHAPE)):
            root=Path(tmp);(root/'coordinates').mkdir()
            x,y=np.meshgrid(v.X,v.Y);x,y=x.ravel(),y.ravel()
            np.savez(root/'coordinates/grid.npz',x=x,y=y)
            digest=v.sha256(np.stack([x,y]).astype('<f4')).hexdigest()
            a=np.ones(v.SHAPE);stamp=RUN.strftime('%Y%m%d%H');shared=root/'fields'/stamp/v.FIELD_DIR
            for h in range(6,55,3):
                for name in ('tp','APCP','ACPCP'):v.save(root,RUN,name,h,a*h)
                for name in ('TOT_PREC','RAIN_CON'):v.save(root,RUN,name,h,a.ravel()*h,digest)
                if h>=9:
                    v.save(root,RUN,'profile',h,[a*80,a*95]);v.save(root,RUN,'mucape',h,a*20)
            publish_transition(root)
            core=(root/v.FILE).read_bytes()
            self.assertFalse((root/v.C8_FILE).exists()); self.assertFalse((root/v.COMBINED_FILE).exists())
            for h in STEPS[:-1]:
                write(shared/f'c8-{h:03}.npz',cycle=stamp,lead=h,base=a*90000,top=a*30000,
                      cold=a*3000,topT=a*250,depth=a*4000)
            publish_transition(root);self.assertEqual((root/v.FILE).read_bytes(),core)
            self.assertFalse((root/v.C8_FILE).exists()); self.assertFalse((root/v.COMBINED_FILE).exists())
            # Wrong cycle must not be accepted.
            h=STEPS[-1];path=shared/f'c8-{h:03}.npz'
            write(path,cycle='2026123006',lead=h,base=a*90000,top=a*30000,cold=a*3000,topT=a*250,depth=a*4000)
            with self.assertRaises(ValueError):load(path,RUN,h)
            publish_transition(root);self.assertFalse((root/v.C8_FILE).exists()); self.assertFalse((root/v.COMBINED_FILE).exists())
            write(path,cycle=stamp,lead=h,base=a*90000,top=a*30000,cold=a*3000,topT=a*250,depth=a*4000)
            publish_transition(root)
            self.assertEqual((root/v.FILE).read_bytes(),core)
            display=json.loads((root/v.C8_FILE).read_text());baseline=json.loads(core)
            self.assertEqual(display['runs'],baseline['runs'])
            self.assertEqual(len(display['frames']),16)
            for original,new in zip(baseline['frames'],display['frames']):
                old=np.frombuffer(b64decode(original['k_index']),dtype='u1')
                next=np.frombuffer(b64decode(new['k_index']),dtype='u1')
                self.assertTrue(np.all(next>=old))
                self.assertTrue(np.all(next[old>=45]==old[old>=45]))
                self.assertTrue(np.all(next>=25))
            # Consolidated package must contain exactly the existing two products,
            # with the independent profile mask and aligned storm-rain digest.
            combined=v.validate_combined(json.loads((root/v.COMBINED_FILE).read_text()))
            thunder=json.loads((root/v.THUNDER_FILE).read_text())
            self.assertEqual(combined["runs"], baseline["runs"])
            self.assertEqual([f["k_index"] for f in combined["frames"]], [f["k_index"] for f in display["frames"]])
            self.assertEqual([f["tcucb"] for f in combined["frames"]], [f["tcucb"] for f in thunder["frames"]])
            self.assertEqual([f["cloud_profile_mask"] for f in combined["frames"]], [f["cloud_profile_mask"] for f in baseline["frames"]])
            with np.load(root/"fields"/stamp/"storm-rain-a3.npz") as rain:
                self.assertEqual(combined["rain_digest"], v.rain_digest(rain["rain"]))
            self.assertTrue(all(f["source"] in ("V26:missing_previous","A+B selective") for f in combined["frames"]))
            self.assertEqual(combined["gfs_convective_bounds_version"],1)
            self.assertEqual(combined["profile_thunder65_exclusions_version"],1)
            for f in combined["frames"]:
                v.validate_profile_thunder65_exclusions(f["profile_thunder65_exclusions"], int(np.prod(v.SHAPE)))
            for f in combined["frames"]:
                v.validate_gfs_profile_bounds(f["gfs_convective_bounds"], int(np.prod(v.SHAPE)))
            canonical_bytes=(root/v.COMBINED_FILE).read_bytes()
            # Repeated verification does not rebuild or overwrite any product.
            snapshot=(root/v.C8_FILE).read_bytes()
            with patch.object(v,'build',side_effect=AssertionError('unexpected rebuild')):
                publish_transition(root)
            self.assertEqual((root/v.C8_FILE).read_bytes(),snapshot)
            self.assertEqual((root/v.COMBINED_FILE).read_bytes(),canonical_bytes)
            # Operational path now publishes only V30. Frozen legacy bytes
            # remain unchanged until their final validity; no transition writer.
            legacy_paths=[root/name for name in (v.FILE,v.C8_FILE,v.THUNDER_FILE)]
            frozen=[p.read_bytes() for p in legacy_paths]
            with patch("legacy_convection_publication.publish_transition",side_effect=AssertionError("legacy publication")):
                (root/v.COMBINED_FILE).unlink()
                v.publish(root,now=RUN+timedelta(hours=12))
                self.assertEqual([p.read_bytes() for p in legacy_paths],frozen)
                normal=v.validate_combined(json.loads((root/v.COMBINED_FILE).read_text()))
                self.assertEqual(normal,combined)
                # With no input change, no extra calculation.
                with patch.object(v,"build",side_effect=AssertionError("unnecessary rebuild")):
                    v.publish(root,now=RUN+timedelta(hours=12))
                # Missing C8 handoff does not delete or downgrade a current forecast.
                missing=shared/f'c8-{STEPS[-1]:03}.npz'
                data=missing.read_bytes();missing.unlink()
                before=(root/v.COMBINED_FILE).read_bytes()
                v.publish(root,now=RUN+timedelta(hours=12))
                self.assertEqual((root/v.COMBINED_FILE).read_bytes(),before)
                self.assertEqual([p.read_bytes() for p in legacy_paths],frozen)
                missing.write_bytes(data)
                # Once stale endpoints expire, retire all three and retain current V30.
                for path,raw in zip(legacy_paths,frozen):
                    item=json.loads(raw);item["run_utc"]=(RUN-timedelta(hours=48)).isoformat()
                    path.write_text(json.dumps(item))
                v.publish(root,now=RUN+timedelta(hours=12))
                self.assertTrue(all(not p.exists() for p in legacy_paths))
                self.assertEqual((root/v.COMBINED_FILE).read_bytes(),before)
                # Fully new normal cohort after retirement: no legacy endpoint
                # is recreated, including on an incomplete early attempt.
                late=RUN+timedelta(hours=6);late_stamp=late.strftime('%Y%m%d%H')
                for h in range(6,55,3):
                    for name in ('tp','APCP','ACPCP'):v.save(root,late,name,h,a*h)
                    for name in ('TOT_PREC','RAIN_CON'):v.save(root,late,name,h,a.ravel()*h,digest)
                    if h>=9:
                        v.save(root,late,'profile',h,[a*80,a*95]);v.save(root,late,'mucape',h,a*20)
                v.publish(root,now=RUN+timedelta(hours=12))
                self.assertTrue(all(not p.exists() for p in legacy_paths))
                for h in STEPS:
                    write(root/'fields'/late_stamp/v.FIELD_DIR/f'c8-{h:03}.npz',cycle=late_stamp,lead=h,base=a*90000,top=a*30000,cold=a*3000,topT=a*250,depth=a*4000)
                v.publish(root,now=RUN+timedelta(hours=12))
                advanced=v.validate_combined(json.loads((root/v.COMBINED_FILE).read_text()))
                self.assertEqual(advanced['run_utc'],late.isoformat())
                self.assertEqual(len(advanced['frames']),16)
                self.assertTrue(all(not p.exists() for p in legacy_paths))


    def test_optional_profile_geometry_packs_only_strict_supported_cells(self):
        n = int(np.prod(v.SHAPE))
        base=np.full(v.SHAPE,90000.,dtype="f4")
        top=np.full(v.SHAPE,45000.,dtype="f4")
        cold=np.full(v.SHAPE,2100.,dtype="f4")
        topT=np.full(v.SHAPE,250.,dtype="f4")
        depth=np.full(v.SHAPE,4000.,dtype="f4")
        pc=np.zeros(v.SHAPE,dtype="u1");pc.ravel()[:5]=25;pc.ravel()[5]=20
        rain=np.full(v.SHAPE,2.,dtype="f4")
        topT.ravel()[1]=260;rain.ravel()[2]=.5;cold.ravel()[3]=1999;top.ravel()[4]=np.nan
        packed=v.pack_gfs_profile_bounds((base,top,cold,topT,depth),pc,rain)
        np.testing.assert_array_equal(v.validate_gfs_profile_bounds(packed,n),[[0,9000,4500],[5,9000,4500]])
        self.assertEqual(v.pack_gfs_profile_bounds(None,pc,rain),"")
        with self.assertRaises(ValueError):v.validate_gfs_profile_bounds("AA==",n)
        with self.assertRaises(ValueError):v.validate_gfs_profile_bounds(v.b64encode(np.array([[0,100,200]],dtype="<u2").tobytes()).decode(),n)

    def test_profile_science_threshold_compatibility_is_sparse(self):
        old=np.zeros(v.SHAPE,dtype="u1");new=old.copy()
        old.ravel()[:4]=[64,65,20,0];new.ravel()[:4]=[65,85,25,25]
        packed=v.pack_profile_thunder65_exclusions(old,new)
        np.testing.assert_array_equal(v.validate_profile_thunder65_exclusions(packed,int(np.prod(v.SHAPE))),[0])
        self.assertEqual(len(packed),4)
        with self.assertRaises(ValueError):
            v.validate_profile_thunder65_exclusions(v.b64encode(np.array([1,1],dtype="<u2").tobytes()).decode(),int(np.prod(v.SHAPE)))

    def test_collection_reuses_success_and_preserves_partial(self):
        with TemporaryDirectory() as tmp, patch.object(gfs_c8, "STEPS", (9,12)):
            root=Path(tmp);a=np.ones(v.SHAPE,dtype="f4")
            def source(cycle,lead,key):
                if lead==12 and key=="t700":raise ValueError("fixture missing")
                return a*({"base":90000,"top":60000}.get(key,250))
            with patch.object(gfs_c8,"fetch",side_effect=source) as fetch:
                self.assertFalse(collect(RUN,root,120))
                self.assertFalse((root/"c8-cycle").exists())
                called1={(c.args[1],c.args[2]) for c in fetch.call_args_list}
                self.assertEqual(len(called1),10)
            def retry(cycle,lead,key):return a*({"base":90000,"top":60000}.get(key,250))
            with patch.object(gfs_c8,"fetch",side_effect=retry) as fetch:
                self.assertTrue(collect(RUN,root,120))
                self.assertEqual({(c.args[1],c.args[2]) for c in fetch.call_args_list},
                                 {(12,"t700"),(12,"t850"),(12,"t925")})
            with patch.object(gfs_c8,"fetch",side_effect=AssertionError("duplicate")) as fetch:
                self.assertTrue(collect(RUN,root,120))
                fetch.assert_not_called()
