"""Pack full validated snowfall source history from previous artifacts only."""
import gzip,hashlib,json,shutil,struct,sys,collections
from pathlib import Path
import numpy as np
from climate_snow_supplement import DTYPE
from climate_tiles import tilekey
def digest(b):return hashlib.sha256(b).hexdigest()
def key(p):return f'{round(p[0]*100)}_{round(p[1]*100)}'
def parse(b):
 raw=gzip.decompress(b);assert raw[:5]==b'MFSP\x01' and len(raw)==5+365*DTYPE.itemsize
 a=np.frombuffer(raw[5:],dtype=DTYPE);assert (a['snow_freq']<=100).all() and (a['non_snow_freq']<=100).all() and (a['both']<=np.minimum(a['snow_freq'],a['non_snow_freq'])).all() and (a['snow_water']<=a['total_water']).all()
 return raw[5:]
def main():
 inputs,seed,out,mapfile=map(Path,sys.argv[1:]);annual=out/'annual_climate'
 mapping=json.loads(gzip.decompress(mapfile.read_bytes()));assert len(mapping)==22056
 required={f'{a}_{b}' for _,_,a,b in mapping};assert len(required)==22055
 verified={};unavailable=set();retry=set()
 seedhash=json.loads((seed/'seed-sha256.json').read_text())
 for f in (seed/'snow').glob('*.snow.gz'):
  b=f.read_bytes();assert digest(b)==seedhash['snow/'+f.name];k=f.name.split('.')[0];assert k in required;verified[k]=parse(b)
 for p in (inputs/'snow').rglob('report.json'):
  r=json.loads(p.read_text());assert r['days']==10958
  for group in r['groups'].values():
   if group['status']=='complete':unavailable|={key(k) for k in group.get('missing',[])}
   elif group['status']=='failed':retry|={key(k) for k in group.get('missing',[])}
   for k,h in group.get('sha256',{}).items():
    b=(p.parent/(k+'.snow.gz')).read_bytes();assert digest(b)==h and k in required
    v=parse(b)
    if k in verified:assert verified[k]==v
    else:verified[k]=v
 # Two coastal points in 5-year regional official pilot never had a complete valid series.
 unavailable|={'4400_-130','4420_-130'}
 unavailable-=set(verified);retry-=set(verified)|unavailable
 assert not retry,('Transient cells still missing',sorted(retry))
 assert set(verified)|unavailable==required,('Unaccounted source keys',len(required-set(verified)-unavailable))
 assert not set(verified)&unavailable
 by=collections.defaultdict(list);found=set()
 for a,b,y,x in mapping:
  k=f'{y}_{x}'
  if k not in verified:continue
  t=(a/100,b/100);assert t not in found and abs(a-y)<=5 and abs(b-x)<=5;found.add(t)
  by[tilekey(*t)].append((a,b,y,x,verified[k]))
 snow=annual/'snow';snow.mkdir(exist_ok=True)
 for name,records in by.items():
  assert len(records)<=100;raw=bytearray(struct.pack('<4sBH',b'MFST',1,len(records)))
  for a,b,y,x,v in sorted(records):raw.extend(struct.pack('<hhhh',a,b,y,x));raw.extend(v)
  p=snow/(name+'.bin.gz');p.write_bytes(gzip.compress(raw,mtime=0));assert len(gzip.decompress(p.read_bytes()))==7+len(records)*(8+365*DTYPE.itemsize)
 manifest=json.loads((annual/'manifest.json').read_text());assert manifest['mode']=='preview' and manifest['coverage']['mainland']==21652 and manifest['coverage']['islands']==404
 manifest['seasonal_issue']=json.loads((annual/'seasonal/0_0.json').read_text())['issue']
 manifest.update(mode='operational',complete=True,snow=True,snow_source='Copernicus ERA5-Land 0.1 degrees, independently weighted snowfall/non-snow precipitation at exact source coordinates',snow_coverage={'source_total':len(required),'valid':len(verified),'unavailable':len(unavailable),'target_cells':len(found)})
 (annual/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,separators=(',',':')))
 # Unavailable source ledger: transparent lack of coverage, never substituted as zero.
 (annual/'snow-coverage.json').write_text(json.dumps({'source_total':len(required),'source_valid':len(verified),'source_unavailable':sorted(unavailable),'target_valid':len(found)},separators=(',',':')))
 files={f.relative_to(out).as_posix():digest(f.read_bytes()) for root in (annual,out/'annual_land') for f in root.rglob('*') if f.is_file() and f.name not in ('manifest.json','assets.json')}
 (annual/'assets.json').write_text(json.dumps({'schema':1,'files':files},separators=(',',':')))
 report={'snow_coverage':manifest['snow_coverage'],'snow_tiles':len(by),'total_bytes':sum(f.stat().st_size for f in out.rglob('*') if f.is_file()),'assets':len(files)}
 (out.parent/'final-climate-report.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))
if __name__=='__main__':main()
