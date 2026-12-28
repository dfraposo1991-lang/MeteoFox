"""Offline geometry contracts — no meteorological service requests."""
import json, tempfile, unittest, gzip
from datetime import datetime, timezone, timedelta
from pathlib import Path
from unittest.mock import patch
import numpy as np
from meteofox_domains import AREA_A, AREA_B, LEGACY_AREA_A, PREVIOUS_AREA_A, LEGACY_AREA_C, axes
from scripts.validate_pages_assets import collect
from scripts import synoptic_bundle as syn

RUN=datetime(2026,12,28,12,tzinfo=timezone.utc)

def series(bounds, product='rain', region='A'):
    h=.5 if product=='thetae' else .1 if region=='B' else .25
    x,y=axes(bounds,h)
    values=np.full((len(y),len(x)),1.).tolist()
    data={}; prefix=f'forecast_{region}_{product}'
    idx=[]
    for step in range(9,55 if region=='B' else 94,3):
        file=f'{prefix}_{step:03}.json'
        t=(RUN+timedelta(hours=step)).isoformat()
        idx.append(dict(step=step,file=file,valid_utc=t))
        data[file]=dict(run_utc=RUN.isoformat(),frame=dict(step=step,valid_utc=t,resolution=h,x=x.tolist(),y=y.tolist(),**{product:values}))
    data[prefix+'_index.json']=dict(run_utc=RUN.isoformat(),frames=idx)
    return data

class AreaA2(unittest.TestCase):
    def test_native_axes_and_overlap(self):
        x,y=axes(); ox,oy=axes(LEGACY_AREA_A); bx,by=axes(AREA_B,.1)
        self.assertEqual((len(x),len(y)),(317,193))
        np.testing.assert_array_equal(x[:len(ox)],ox);np.testing.assert_array_equal(y[22:22+len(oy)],oy)
        self.assertEqual((len(bx),len(by)),(41,54))
        self.assertEqual((len(axes(AREA_A,.5)[0]),len(axes(AREA_A,.5)[1])),(159,97))
    def test_fir_extent(self):
        w,e,s,n=AREA_A
        self.assertEqual((w,e,s,n),(-49,30,17,65))
        for lat,lon in ((17,-37.5),(22.3,-40),(45,-40),(45,-13),(43,-13),(35.9667,-7.3833)):
            self.assertTrue(s<=lat<=n and w<=lon<=e)
        # Compare actual overlapping coordinates; a southern extension shifts rows.
        xx,yy=axes(PREVIOUS_AREA_A); x,y=axes()
        np.testing.assert_array_equal(x[:len(xx)],xx)
        np.testing.assert_array_equal(y[22:22+len(yy)],yy)
    def test_no_geometry_mix_or_relabel(self):
        old=series(LEGACY_AREA_A); new=series(AREA_A)
        with self.assertRaises(ValueError): collect('A','rain',old.get)
        self.assertFalse(collect('A','rain',old.get,allow_legacy=True)[3])
        self.assertEqual(collect('A','rain',new.get)[3],2)
        previous=series(PREVIOUS_AREA_A)
        self.assertEqual(collect('A','rain',previous.get,allow_legacy=True)[3],1)
        with self.assertRaises(ValueError): collect('A','rain',previous.get)
        new['forecast_A_rain_009.json']=old['forecast_A_rain_009.json']
        with self.assertRaisesRegex(ValueError,'Mixed forecast bounds'): collect('A','rain',new.get,allow_legacy=True)
        theta=series(LEGACY_AREA_C,'thetae')
        self.assertFalse(collect('A','thetae',theta.get,allow_legacy=True)[3])
        self.assertTrue(collect('A','thetae',series(AREA_A,'thetae').get)[3])
        self.assertTrue(collect('B','rain',series(AREA_B,region='B').get)[3])
    def test_snow_no_regional_shift(self):
        from scripts.avisos_neve import build_snow
        grids={'PT': (np.array([-8.,-7.75]),np.array([40.,40.25]),None,{'0101':np.array([0,1])})}
        output=[]
        for bounds in (LEGACY_AREA_A,PREVIOUS_AREA_A,AREA_A):
            data=series(bounds,'snow')
            # Values at distinct georeferenced cells; new stride differs by 24.
            x,y=axes(bounds); j=int((40-y[0])*4); i=int((-8+49)*4)
            for name,d in data.items():
                if 'frame' in d:
                    a=np.zeros((len(y),len(x)));a[j,i]=3;a[j+1,i+1]=6
                    d['frame']['snow']=a.tolist()
            with tempfile.TemporaryDirectory() as tmp:
                for k,v in data.items(): (Path(tmp)/k).write_text(json.dumps(v))
                output.append(build_snow(Path(tmp),grids,0))
        self.assertEqual(output[0],output[1]); self.assertEqual(output[1],output[2])
    def test_visibility_coverage_transparent(self):
        from PIL import Image
        from scripts.georeference_vis_europe import reproject, VISIBILITY_CALIBRATION
        with tempfile.TemporaryDirectory() as tmp:
            src=Path(tmp)/'src.png'; dst=Path(tmp)/'dst.png'
            Image.new('RGB',(2000,1800),(20,30,40)).save(src)
            coverage=reproject(src,dst,[[17,-49],[65,30]],(2178,1904),calibration=VISIBILITY_CALIBRATION,order=0)
            a=np.asarray(Image.open(dst))
            self.assertGreater(coverage,.65); self.assertLess(coverage,1)
            self.assertTrue(np.all(a[a[:,:,3]==0]==0))
            self.assertTrue(np.all(a[a[:,:,3]==255,:3]==[20,30,40]))
    def test_convection_old_does_not_become_new(self):
        from scripts import convection26 as v
        x,y=axes(LEGACY_AREA_A); xx,yy=np.meshgrid(x,y)
        with self.assertRaises(ValueError): v.regular(xx.ravel(),yy.ravel(),np.ones(xx.size))
        x,y=axes(); xx,yy=np.meshgrid(x,y)
        a=v.regular(xx.ravel(),yy.ravel(),xx.ravel()+50);self.assertEqual(a.shape,(193,317));self.assertEqual(a[-1,-1],80)
        mask=np.zeros(a.shape,bool);mask[-1,-1]=True
        import base64
        raw=base64.b64decode(v.pack_point_thunder(mask));self.assertEqual(raw[-1],16)
    def test_legacy_synoptic_is_all_or_nothing(self):
        files={}; bounds=list(LEGACY_AREA_A); stamps=RUN.isoformat()
        files['index.json']=dict(schema=1,area='A',bounds=bounds,cycle_utc=stamps,resolution='0p25',steps=syn.STEPS,pattern=syn.PATTERN)
        for h in syn.STEPS: files[syn.PATTERN.format(step=h)]=dict(type='FeatureCollection',features=[{}],properties=dict(version=8,area='A',bounds=bounds,cycle_utc=stamps,step_hours=h,valid_utc=(RUN+timedelta(hours=h)).isoformat()))
        self.assertEqual(len(syn.validate(files.get,allow_legacy=True)[1]),9)
        with self.assertRaises(ValueError): syn.validate(files.get)
        files[syn.PATTERN.format(step=12)]['properties']['bounds']=list(AREA_A)
        with self.assertRaises(ValueError): syn.validate(files.get,allow_legacy=True)
