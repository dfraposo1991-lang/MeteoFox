"""Synthetic V2c producer regression; uses only local in-memory fields."""
from base64 import b64decode
from datetime import datetime, timezone, timedelta
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import sys
import types
import unittest
from unittest.mock import patch
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import convection26 as v
from legacy_convection_publication import publish_transition

class CloudMaskTests(unittest.TestCase):
    def test_exact_gate_and_bit_order(self):
        cape = np.array([500, 499, 500, 500, 500, 500, 500, 500, 500])
        total = np.array([4, 4, .9, 4, 4, 4, 4, 4, 4.0])
        conv = np.array([1.2, 1.2, 1, .99, 1.19, 4.11002, 4.11001, 1.2, 2.0])
        icon = np.array([2, 2, 2, 2, 2, 2, 2, .99, 2])
        packed = b64decode(v.cloud_profile_mask(cape, (total, conv), (np.full(9,4), icon)))
        # 1.2/4 = .3 exactly; two model gates required; no padding bits set.
        self.assertEqual(list(packed), [65, 1])

    def test_existing_cohort_upgrade_and_no_legacy_score_change(self):
        base = datetime(2000,1,1,6,tzinfo=timezone.utc)
        ref = base + timedelta(hours=6)
        runs = dict(ifs=base,gfs=ref,icon=ref)
        with TemporaryDirectory() as tmp:
            root=Path(tmp); (root/'coordinates').mkdir()
            x,y=np.meshgrid(v.X,v.Y); mesh=np.stack([x.ravel(),y.ravel()]).astype('<f4')
            np.savez(root/'coordinates/grid.npz',x=x.ravel(),y=y.ravel())
            digest=v.sha256(mesh).hexdigest(); a=np.ones(v.SHAPE)
            for h in range(6,55,3):
                v.save(root,base,'tp',h,a*h)
                if h>=9:
                    v.save(root,base,'mucape',h,a*900)
                    v.save(root,base,'profile',h,[a*80,a*95])
                for name in v.FIELDS['gfs']:
                    v.save(root,ref,name,h,a*h)
                for name in v.FIELDS['icon']:
                    v.save(root,ref,name,h,a.ravel()*h,digest)
            folder=root/'fields'/ref.strftime('%Y%m%d%H')/v.FIELD_DIR
            recovery=types.SimpleNamespace(atomic_npz=lambda path,**kw:np.savez(path,**kw))
            with patch.object(v,'remap',return_value=lambda z:z.reshape(v.SHAPE)),patch.dict(sys.modules,{'avisos_recovery':recovery}):
                old=v.build(folder,runs=runs); target=root/v.FILE; target.write_text(json.dumps(old))
                publish_transition(root)
                upgraded=json.loads(target.read_text())
                self.assertEqual(v.without_cloud_profile_mask(v.without_point_thunder3h(upgraded)),old)
                self.assertTrue(v.has_point_thunder3h(upgraded))
                self.assertEqual(len(upgraded['frames']),14)
                self.assertTrue(v.has_cloud_profile_mask(upgraded))
                for f in upgraded['frames']:
                    raw=b64decode(f['cloud_profile_mask'])
                    bits=np.unpackbits(np.frombuffer(raw,'u1'),bitorder='little')
                    self.assertTrue(bits[:np.prod(v.SHAPE)].all());self.assertFalse(bits[np.prod(v.SHAPE):].any())
                # Already upgraded cohort is untouched on the next scheduled pass.
                saved=target.read_bytes(); publish_transition(root); self.assertEqual(saved,target.read_bytes())
                # If existing scores differ, do not overwrite even when old raw fields are there.
                old['frames'][0]['tcucb']='different'; target.write_text(json.dumps(old))
                saved=target.read_bytes(); publish_transition(root); self.assertEqual(saved,target.read_bytes())

if __name__=='__main__': unittest.main()
