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
            im=np.asarray(Image.open(d/'VIS_000.png').convert('RGBA'))
            from scripts.gfs_diagnostic_raster import colour_indices
            expected=g.PALETTE[colour_indices(values[0],g.LIMITS,len(g.PALETTE)-1)]
            expected[expected[:,:,3]==0,:3]=im[expected[:,:,3]==0,:3]
            np.testing.assert_array_equal(im,expected)
            self.assertEqual(r['size'],[2400,1800])
            self.assertEqual(r['rendering'],'bilinear-classes-v1')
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

class IntegratedTests(unittest.TestCase):
    def test_same_process_index_cache_and_failure_isolation(self):
        import gfs_hourly as hourly
        with tempfile.TemporaryDirectory() as temp,patch('gfs_ceiling.publish') as ceiling:
            root=Path(temp)
            with patch.object(hourly,'collect',return_value={'grid':[],'frames':[]}) as rain,patch.object(hourly,'export') as export,patch.object(g,'publish',side_effect=OSError('VIS pending')):
                # hourly imports gfs_visibility (same path namespace in production)
                with patch('gfs_visibility.publish',side_effect=OSError('VIS pending')) as vis:
                    hourly.update(CYCLE,root,54)
                    rain.assert_called_once(); export.assert_called_once()
                    vis.assert_called_once_with(CYCLE,root/'visibility',54,root/'pending'/'visibility')
                    ceiling.assert_called_once_with(CYCLE,root/'ceiling',54,root/'pending'/'ceiling')
            (root/'cycle54').write_text(g.stamp(CYCLE));(root/f'B-{g.stamp(CYCLE)}.json').write_text('{}')
            with patch.object(hourly,'collect',side_effect=AssertionError('duplicate rain')),patch('gfs_visibility.publish') as vis:
                hourly.update(CYCLE,root,54)
                vis.assert_called_once()
    def test_short_collection_only_eligible_leads_and_long_resume(self):
        x,y=g.axes();v=np.zeros((len(y),len(x)),dtype=np.uint32)
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);root.mkdir(exist_ok=True)
            with patch.object(g,'fetch',return_value=v) as request:
                g.publish(CYCLE,root,54,root/'staging')
                self.assertEqual(sorted(c.args[1] for c in request.call_args_list),list(range(0,55,3)))
                self.assertFalse((root/'manifest.json').exists())
                request.reset_mock();g.publish(CYCLE,root,120,root/'staging')
                self.assertEqual(sorted(c.args[1] for c in request.call_args_list),list(range(57,121,3)))
                self.assertTrue((root/'manifest.json').exists())
