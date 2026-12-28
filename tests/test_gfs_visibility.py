import datetime as dt
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import numpy as np
from PIL import Image
from scripts import gfs_visibility as g

CYCLE=dt.datetime(2026,12,28,18,tzinfo=dt.timezone.utc)

class VisibilityTests(unittest.TestCase):
    def test_exact_colour_classes_and_native_point_values(self):
        x,y=g.axes();values=np.full((len(g.STEPS),len(y),len(x)),20000,dtype=np.uint32)
        values[0,:3,:7]=[0,100,500,1000,5000,10000,19999]
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);r=g.build(CYCLE,root,values)
            self.assertEqual(r['bounds'],[[17,-49],[65,30]])
            self.assertEqual(r['point_tiles']['width'],317)
            self.assertEqual(len(r['frames']),41)
            self.assertEqual(r['frames'][-1]['valid_utc'],g.iso(CYCLE+dt.timedelta(hours=120)))
            d=root/r['directory'];tile=np.asarray(Image.open(d/'points/0_0.png')).astype(np.uint32)
            decoded=tile[:,:,0]*65536+tile[:,:,1]*256+tile[:,:,2]
            np.testing.assert_array_equal(decoded[:64],values[0,:64,:64])
            im=np.asarray(Image.open(d/'VIS_000.png'));iy,ix=g.raster_indices()
            expected=g.PALETTE[np.searchsorted(g.LIMITS,values[0][np.ix_(iy,ix)],side='right')]
            np.testing.assert_array_equal(im,expected)
            self.assertEqual(g.digest(d/r['frames'][0]['file']),r['frames'][0]['sha256'])
    def test_no_requests_when_published(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);(root/'manifest.json').write_text(json.dumps({'runs':[{'run_utc':g.iso(CYCLE)}]}))
            with patch.object(g,'fetch',side_effect=AssertionError('unexpected provider request')):g.publish(CYCLE,root)
    def test_incomplete_run_keeps_manifest_and_cache(self):
        x,y=g.axes();v=np.zeros((len(y),len(x)),dtype=np.uint32)
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);before=json.dumps({'runs':[{'run_utc':g.iso(CYCLE-dt.timedelta(hours=6)),'directory':'2026122812-gfs1'}]});(root/'manifest.json').write_text(before)
            def fetch(cycle,lead):
                if lead==6:raise OSError('fixture error')
                return v
            with patch.object(g,'fetch',side_effect=fetch),self.assertRaises(OSError):g.publish(CYCLE,root)
            self.assertEqual((root/'manifest.json').read_text(),before)
            self.assertTrue((root/'pending'/g.stamp(CYCLE)/'000.npy').exists())
            with patch.object(g,'fetch',return_value=v) as request:
                g.publish(CYCLE,root)
                self.assertNotIn(0,[c.args[1] for c in request.call_args_list])
            self.assertEqual(json.loads((root/'manifest.json').read_text())['runs'][0]['source'],'NOAA GFS')
            self.assertFalse((root/'pending').exists())
if __name__=='__main__':unittest.main()
