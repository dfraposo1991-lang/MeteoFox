"""Independently decode all annual tiles and reconcile their coordinates.

Preview mode is for the real local incomplete snow collection only. Operational
mode demands the final immutable source ledger and does not permit missing tiles.
"""
import gzip,json,struct,sys,collections
from pathlib import Path
import numpy as np
from climate_tiles import decode,tilekey
from climate_snow_supplement import DTYPE as SNOW
from climate_precip_types import TYPE
def key(a,b):return f'{a}_{b}'
def pair(p):return tuple(round(x*100) for x in p)
def verify(folder,mapfile,preview=False):
 a=folder/'annual_climate' if (folder/'annual_climate').is_dir() else folder
 m=json.loads((a/'manifest.json').read_text())
 assert m['mode']==('preview' if preview else 'operational')
 expected=json.loads((a/'validated.json').read_text())
 mainland={pair(p) for p in expected['mainland']};islands={pair(p) for p in expected['islands']}
 assert len(mainland)==21652 and len(islands)==404 and not mainland&islands
 targets=mainland|islands;seen=set()
 for p in (a/'baseline').glob('*.bin.gz'):
  for coord,v in decode(gzip.decompress(p.read_bytes())).items():
   c=pair(coord);assert c in targets and c not in seen and p.name==tilekey(*coord)+'.bin.gz';seen.add(c)
   assert (v['tx']>=v['tn']).all() and (v['tn']>=-950).all() and (v['tx']<=650).all()
   assert (v['wet']<=100).all() and (v['cloud']<=100).all() and (v['pr']<65535).all()
   missing=v['snow_freq']==255;assert np.array_equal(missing,v['snow_water']==65535)
   assert (v['snow_freq'][~missing]<=100).all() and (v['snow_water'][~missing]<=v['pr'][~missing]).all()
 assert seen==targets
 phase=set()
 for p in (a/'types').glob('*.bin.gz'):
  c=tuple(map(int,p.name.split('.')[0].split('_')));assert c in islands and c not in phase;phase.add(c)
  raw=gzip.decompress(p.read_bytes());assert raw[:5]==b'MFPT\x01' and len(raw)==5+365*TYPE.itemsize
  v=np.frombuffer(raw[5:],dtype=TYPE)
  assert (v['rain']<=100).all() and (v['solid']<=100).all() and (v['both']<=np.minimum(v['rain'],v['solid'])).all()
 assert phase==islands
 mapping=json.loads(gzip.decompress(mapfile.read_bytes()));mapped={(a,b):(y,x) for a,b,y,x in mapping}
 assert len(mapping)==len(mapped)==22056 and set(mapped)==targets
 assert len(set(mapped.values()))==22055
 assert all((y,x)==((a+4)//10*10,(b+4)//10*10) for (a,b),(y,x) in mapped.items())
 snow_found=set();sources=set();source_bytes={}
 for p in (a/'snow').glob('*.bin.gz'):
  raw=gzip.decompress(p.read_bytes());magic,version,n=struct.unpack_from('<4sBH',raw)
  assert magic==b'MFST' and version==1 and 0<n<=100 and len(raw)==7+n*(8+365*SNOW.itemsize)
  pos=7
  for _ in range(n):
   x,y,s,t=struct.unpack_from('<hhhh',raw,pos);pos+=8;c=(x,y);source=(s,t)
   assert c not in snow_found and mapped[c]==source and p.name==tilekey(x/100,y/100)+'.bin.gz'
   snow_found.add(c);sources.add(source)
   data=raw[pos:pos+365*SNOW.itemsize];pos+=len(data)
   if source in source_bytes:assert source_bytes[source]==data
   else:source_bytes[source]=data
   v=np.frombuffer(data,dtype=SNOW)
   assert (v['snow_freq']<=100).all() and (v['non_snow_freq']<=100).all() and (v['both']<=np.minimum(v['snow_freq'],v['non_snow_freq'])).all() and (v['snow_water']<=v['total_water']).all()
 if not preview:
  ledger=json.loads((a/'snow-coverage.json').read_text());missing={tuple(map(int,s.split('_'))) for s in ledger['source_unavailable']}
  assert not sources&missing and sources|missing==set(mapped.values())
  assert snow_found=={c for c,s in mapped.items() if s not in missing}
  assert ledger['target_valid']==len(snow_found) and ledger['source_valid']==len(sources) and ledger['source_total']==22055
  assert m['snow_coverage']=={'source_total':22055,'valid':len(sources),'unavailable':len(missing),'target_cells':len(snow_found)}
 seasonal=set()
 issues=set()
 for p in (a/'seasonal').glob('*.json'):
  data=json.loads(p.read_text());issues.add(data['issue']);months=data['months'];assert 1<=len(months)<=12 and len(set(months))==len(months)
  for coord,fields in data['cells'].items():
   lat,lon=map(int,coord.split(','));assert 17<=lat<=65 and -49<=lon<=30 and (lat,lon) not in seasonal;seasonal.add((lat,lon))
   for name in ('temperature','precipitation'):
    rows=fields[name];assert len(rows)==len(months)
    assert all(len(q)==3 and 999<=sum(q)<=1001 and all(isinstance(z,int) and 0<=z<=1000 for z in q) for q in rows)
 assert len(seasonal)==3920 and len(issues)==1
 if not preview:assert m['seasonal_issue']==next(iter(issues))
 report={'mode':m['mode'],'baseline_points':len(seen),'island_phase':len(phase),'snow_targets':len(snow_found),'snow_source_points':len(sources),'seasonal_grid':len(seasonal),'seasonal_issue':list(issues)[0]}
 print(json.dumps(report))
 return report
if __name__=='__main__':verify(Path(sys.argv[1]),Path(sys.argv[2]),len(sys.argv)>3 and sys.argv[3]=='--preview')
