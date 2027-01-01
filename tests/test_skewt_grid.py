"""Offline fixtures: no provider queries."""
import datetime as dt, gzip, json, os, struct, tempfile, unittest
from pathlib import Path
import numpy as np
from scripts.skewt_grid import Writer, REGIONS, STEPS, LEVELS, PARAMS, HEADER, verify, axes
RUN=dt.datetime(2027,1,1,6,tzinfo=dt.timezone.utc)
META=dict(Ni=3600,Nj=1801,di=.1,dj=.1,lon0=0.,lat0=90.,ineg=False,jpos=False,alt=False,jcon=False)
def fixture(folder):
    w=Writer(RUN,folder)
    for region,arr in w.data.items():
        x,y=axes(REGIONS[region])
        # Synthetic model field: lat/lon and every forecast time are distinguishable.
        for i,s in enumerate(STEPS):
            for j,l in enumerate(LEVELS):
                arr[i,j,:,:,0]=np.rint(200-j*70+i*2+((y[:,None]-17)*2)+x[None,:]).astype('i2')
                arr[i,j,:,:,1]=700
                arr[i,j,:,:,2]=30
                arr[i,j,:,:,3]=-40
    w.seen={(s,l,p) for s in STEPS for l in LEVELS for p in PARAMS}
    w.mask_steps={str(s):s!=12 for s in STEPS}
    # Missing below-ground levels in one B point.
    w.data['B'][:,0,10,10,:]=-32768
    return w.finish()
class TestGrid(unittest.TestCase):
    def test_native_sampling(self):
        w=Writer(RUN,Path('/unused'),steps=(9,),levels=(1000,))
        m=w._map(META)
        self.assertEqual(m['A'][0],730*3600+3110)
        self.assertEqual(m['A'][-1],250*3600+300)
        self.assertEqual(m['B'][0],531*3600+3500)
        self.assertEqual(m['B'][-1],478*3600+3540)
        # 0.25 degrees uses deterministic nearest native tie, not downscaling.
        self.assertEqual(m['A'][1],730*3600+3113)
        with self.assertRaises(ValueError):w._map({**META,'Ni':1440})
        values=np.full(3600*1801,273.15,dtype=np.float32)
        w.add_values(9,1000,'t',values,META,'K')
        self.assertTrue(np.all(w.data['A'][0,0,:,:,0]==0))
        with self.assertRaises(ValueError):w.add_values(9,1000,'t',values,META,'K')
        with self.assertRaises(ValueError):w.finish()
    def test_tiled_full_contract(self):
        with tempfile.TemporaryDirectory() as d:
            f=Path(d);m=fixture(f);self.assertEqual(len(m['tiles']),169)
            self.assertEqual(verify(f,RUN),m)
            p=f/'A-00-00.bin.gz';raw=gzip.decompress(p.read_bytes())
            self.assertEqual(HEADER.unpack_from(raw),(b'SKA1',int(RUN.timestamp()),0,0,20,20,16,10))
            self.assertEqual(struct.unpack_from('<hhhh',raw,20),(151,700,30,-40))
            p.write_bytes(p.read_bytes()+b'x')
            with self.assertRaises(AssertionError):verify(f,RUN)
if __name__=='__main__':
    if len(os.sys.argv)==3 and os.sys.argv[1]=='--fixture':fixture(Path(os.sys.argv[2]))
    else:unittest.main()
