"""Reassemble verified artifacts without weather downloads. Baseline-only preview."""
import argparse,gzip,hashlib,json,shutil
from pathlib import Path
import numpy as np
from climate_baseline import DTYPE
from climate_tiles import write_tiles
def digest(b):return hashlib.sha256(b).hexdigest()
def decode(f,expected=None):
 b=f.read_bytes()
 if expected:assert digest(b)==expected,(f,'hash')
 a=np.frombuffer(gzip.decompress(b),dtype=DTYPE).copy()
 assert len(a)==365 and (a['tx']>=a['tn']).all() and (a['wet']<=100).all() and (a['cloud']<=100).all()
 return a
def key(f):return tuple(int(x)/100 for x in f.name.split('.')[0].split('_'))
def main():
 ap=argparse.ArgumentParser();ap.add_argument('inputs');ap.add_argument('seed');ap.add_argument('skeleton');ap.add_argument('out');args=ap.parse_args()
 inputs,seed,skeleton,out=map(Path,(args.inputs,args.seed,args.skeleton,args.out))
 shutil.copytree(skeleton,out,dirs_exist_ok=False);annual=out/'annual_climate'
 plan=json.loads((annual/'validated.json').read_text());mexp={tuple(p) for p in plan['mainland']};iexp={tuple(p) for p in plan['islands']};assert len(mexp)==21652 and len(iexp)==404 and not mexp&iexp
 seedhash=json.loads((seed/'seed-sha256.json').read_text());islandhash=json.loads((annual/'island-hashes.json').read_text())
 assert len(islandhash)==808
 data={};mainland={}
 for f in (seed/'mainland').glob('*.baseline.gz'):
  p=key(f);assert p in mexp and p not in mainland
  mainland[p]=decode(f,seedhash['mainland/'+f.name])
 for report in (inputs/'mainland').rglob('report.json'):
  r=json.loads(report.read_text());assert r['dates']=='1991–2020'
  for g in r['groups'].values():
   for name,h in g.get('sha256',{}).items():
    f=report.parent/(name+'.baseline.gz');p=key(f);assert p in mexp
    a=decode(f,h)
    if p in mainland:assert np.array_equal(mainland[p],a),p
    else:mainland[p]=a
 assert set(mainland)==mexp, (len(mainland),len(mexp))
 # Exact hashes pinned by independent local verification of each compact record.
 island_files={}
 for space in (seed/'islands',inputs/'islands'):
  for f in space.rglob('*.gz'):
   if f.name not in islandhash:continue
   b=f.read_bytes()
   if digest(b)!=islandhash[f.name]:continue
   if f.name in island_files:assert island_files[f.name].read_bytes()==b
   island_files[f.name]=f
 assert set(island_files)==set(islandhash),(len(island_files),len(islandhash))
 types=annual/'types';types.mkdir()
 for p in iexp:
  name=f'{round(p[0]*100)}_{round(p[1]*100)}'
  f=island_files[name+'.baseline.gz'];data[p]=decode(f,islandhash[f.name])
  f=island_files[name+'.types.gz'];raw=gzip.decompress(f.read_bytes());assert raw[:5]==b'MFPT\x01' and len(raw)==3290
  shutil.copyfile(f,types/(name+'.bin.gz'))
 stats=write_tiles({**mainland,**data},annual/'baseline')
 observations=json.loads((annual/'observation-index.json').read_text())
 manifest={'version':2,'year':2027,'mode':'preview','complete':False,'types':True,'snow':False,'historical_period':'1991–2020',
 'coverage':{'mainland':len(mainland),'mainland_expected':len(mexp),'islands':len(data),'islands_expected':len(iexp)},
 'sources':{'mainland':'Copernicus ERA5 (native 0.25 degrees)','islands':'Copernicus AgERA5 (0.1 degrees selected reference cells)','seasonal':'NOAA CPC NMME monthly tercile probabilities','observed':'Météo-France daily station data at validated locations'},'observations':observations}
 (annual/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,separators=(',',':')))
 (annual/'island-hashes.json').unlink() # internal artifact verification only
 stats.update(coverage=manifest['coverage'],types=len(list(types.glob('*.gz'))),total_bytes=sum(f.stat().st_size for f in out.rglob('*') if f.is_file()))
 (out.parent/'baseline-build-report.json').write_text(json.dumps(stats,indent=2));print(json.dumps(stats))
if __name__=='__main__':main()
