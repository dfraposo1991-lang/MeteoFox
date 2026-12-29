import datetime as dt
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import numpy as np
from PIL import Image
from scripts import gfs_ceiling as g

CYCLE=dt.datetime(2026,12,28,18,tzinfo=dt.timezone.utc)

class CeilingTests(unittest.TestCase):
    def test_agl_units_and_clear_missing(self):
        value=g.agl(np.array([300.,500.,19999.994,np.nan,100.]),np.array([200.,500.,1000.,0.,110.]))
        np.testing.assert_array_equal(value,[328,0,g.CLEAR,g.MISSING,0])
    def test_clear_grib_quantization(self):
        raw=np.array([19999.84237365723,20000.29871749878,19999.89921550751,20000.162694549563,19998.9,1000,np.nan])
        normalized=g.normalize_clear(raw,.4)
        np.testing.assert_array_equal(normalized[:4],np.full(4,20000.))
        np.testing.assert_array_equal(normalized[4:6],raw[4:6]);self.assertTrue(np.isnan(normalized[-1]))
        np.testing.assert_array_equal(g.agl(normalized[:4],np.full(4,500)),np.full(4,g.CLEAR))
    def test_exact_colour_classes_and_native_point_values(self):
        x,y=g.axes();values=np.full((len(g.STEPS),len(y),len(x)),g.CLEAR,dtype=np.uint32)
        values[0,:3,:9]=[0,200,500,1000,1500,3000,5000,g.CLEAR,g.MISSING]
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);r=g.build(CYCLE,root,values)
            self.assertEqual(r['bounds'],[[17,-49],[65,30]])
            self.assertEqual(r['point_tiles']['width'],317)
            self.assertEqual(len(r['frames']),41)
            self.assertEqual(r['unit'],'ft AGL');self.assertEqual(r['diagnostic_version'],2);self.assertEqual(r['directory'],'2026122818-gfs2')
            self.assertEqual(r['frames'][-1]['valid_utc'],g.iso(CYCLE+dt.timedelta(hours=120)))
            d=root/r['directory'];tile=np.asarray(Image.open(d/'points/0_0.png')).astype(np.uint32)
            decoded=tile[:,:,0]*65536+tile[:,:,1]*256+tile[:,:,2]
            np.testing.assert_array_equal(decoded[:64],values[0,:64,:64])
            im=np.asarray(Image.open(d/'CEIL_000.png').convert('RGBA'))
            from scripts.gfs_diagnostic_raster import colour_indices
            palette=np.vstack((g.PALETTE,[0,0,0,0])).astype('uint8')
            expected=palette[colour_indices(values[0],g.LIMITS,len(g.PALETTE),clear=g.CLEAR,missing=g.MISSING)]
            np.testing.assert_array_equal(im,expected)
            self.assertEqual(r['size'],[2400,1800])
            self.assertEqual(r['rendering'],'bilinear-classes-v1')
    def test_short_long_resume_and_no_duplicate_terrain(self):
        x,y=g.axes();v=np.zeros((len(y),len(x)),dtype=np.uint32)
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            with patch.object(g,'fetch_field',return_value=v) as terrain,patch.object(g,'fetch',return_value=v) as request:
                g.publish(CYCLE,root,54,root/'staging')
                self.assertEqual(sorted(c.args[1] for c in request.call_args_list),list(range(0,55,3)))
                self.assertFalse((root/'manifest.json').exists())
                request.reset_mock();g.publish(CYCLE,root,120,root/'staging')
                self.assertEqual(sorted(c.args[1] for c in request.call_args_list),list(range(57,121,3)))
                self.assertTrue((root/'manifest.json').exists())
                terrain.assert_called_once()
                request.reset_mock();g.publish(CYCLE,root,120,root/'staging')
                request.assert_not_called()
    def test_failure_retains_last_published_run(self):
        x,y=g.axes();v=np.zeros((len(y),len(x)),dtype=np.uint32)
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);before=json.dumps({'runs':[{'run_utc':g.iso(CYCLE-dt.timedelta(hours=6)),'directory':'2026122812-gfs1'}]});(root/'manifest.json').write_text(before)
            def fetch(cycle,lead,terrain):
                if lead==6:raise OSError('fixture error')
                return v
            with patch.object(g,'fetch_field',return_value=v),patch.object(g,'fetch',side_effect=fetch),self.assertRaises(OSError):g.publish(CYCLE,root)
            self.assertEqual((root/'manifest.json').read_text(),before)
            self.assertTrue((root/'pending'/g.stamp(CYCLE)/'v2'/'000.npy').exists())
