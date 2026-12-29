"""Static annual climatology asset manifest. Never handles forecast products."""
import hashlib,json,re
from pathlib import Path
MANIFEST='annual_climate/manifest.json'
INVENTORY='annual_climate/assets.json'
PATTERN=re.compile(r'^(?:annual_land/\d+_\d+\.json|annual_climate/(?:baseline|snow)/-?\d+_-?\d+\.bin\.gz|annual_climate/(?:index|seasonal)/\d+_\d+\.json|annual_climate/types/-?\d+_-?\d+\.bin\.gz|annual_climate/observations/\d{8}\.json|annual_climate/(?:validated|paris-phenomena|observation-index|snow-coverage)\.json)$')
def is_annual_path(name):return name in (MANIFEST,INVENTORY) or PATTERN.fullmatch(name) is not None
def digest(path):
 h=hashlib.sha256()
 with path.open('rb') as f:
  for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
 return h.hexdigest()
def names(source):
 source=Path(source);m=source/MANIFEST;a=source/INVENTORY
 if not m.exists() and not a.exists():
  if any((source/name).is_file() for name in ('meteofox_annual.js','meteofox_annual_data.js','meteofox_annual.css')):raise ValueError('Annual UI requires a complete climate package')
  return []
 if not m.is_file() or not a.is_file():raise ValueError('Annual climate release incomplete')
 manifest=json.loads(m.read_text());coverage=manifest.get('coverage',{})
 if manifest.get('version')!=2 or manifest.get('mode')!='operational' or manifest.get('complete') is not True or coverage.get('mainland')!=21652 or coverage.get('islands')!=404:raise ValueError('Preview/incomplete annual climate must not be published')
 snow=manifest.get('snow_coverage',{})
 if manifest.get('snow') is not True or snow.get('source_total')!=22055 or not isinstance(snow.get('valid'),int) or not isinstance(snow.get('unavailable'),int) or snow['valid']+snow['unavailable']!=22055:raise ValueError('Snowfall coverage not reconciled')
 inventory=json.loads(a.read_text())
 if inventory.get('schema')!=1 or not isinstance(inventory.get('files'),dict):raise ValueError('Invalid annual climate inventory')
 files=inventory['files']
 if not all(isinstance(k,str) and PATTERN.fullmatch(k) and isinstance(v,str) and re.fullmatch(r'[0-9a-f]{64}',v) for k,v in files.items()):raise ValueError('Unsafe annual climate asset path')
 if not 'annual_climate/validated.json' in files or not any(k.startswith('annual_land/') for k in files):raise ValueError('Missing annual coverage or land mask')
 confirmed=json.loads((source/'annual_climate/validated.json').read_text())
 for k,n in [('mainland',21652),('islands',404)]:
  cells=confirmed.get(k,[])
  if len(cells)!=n or len({tuple(p) for p in cells})!=n:raise ValueError('Invalid complete annual coverage')
 targets={tuple(round(v*100) for v in p) for k in ('mainland','islands') for p in confirmed[k]}
 if len(targets)!=22056:raise ValueError('Overlapping annual reference records')
 # Coverage and inventory are independent: a missing tile cannot be hidden
 # just by omitting it from the hash list. Coordinates use the exact tie-down
 # mapping already validated across all 22,056 target points.
 source_points={f'{(a+4)//10*10}_{(b+4)//10*10}' for a,b in targets}
 snow_ledger=json.loads((source/'annual_climate/snow-coverage.json').read_text())
 unavailable=set(snow_ledger['source_unavailable'])
 if len(source_points)!=22055 or not unavailable<=source_points or len(unavailable)!=snow['unavailable'] or snow_ledger['source_valid']!=snow['valid']:raise ValueError('Unreconciled snow source keys')
 actual_snow={(a,b) for a,b in targets if f'{(a+4)//10*10}_{(b+4)//10*10}' not in unavailable}
 if len(actual_snow)!=snow['target_cells'] or snow_ledger['target_valid']!=len(actual_snow):raise ValueError('Unreconciled snowfall target keys')
 def expected_tiles(kind,points):return {f'annual_climate/{kind}/{a//100}_{b//100}.bin.gz' for a,b in points}
 for kind,points in [('baseline',targets),('snow',actual_snow)]:
  if expected_tiles(kind,points)!={k for k in files if k.startswith(f'annual_climate/{kind}/')}:raise ValueError(f'Incomplete {kind} tile inventory')
 expected_types={f'annual_climate/types/{round(a*100)}_{round(b*100)}.bin.gz' for a,b in confirmed['islands']}
 if expected_types!={k for k in files if k.startswith('annual_climate/types/')}:raise ValueError('Incomplete island precip phase inventory')
 geo={f'{min(9,(a-1700)//500)}_{min(15,(b+4900)//500)}.json' for a,b in targets}
 for name in geo:
  if f'annual_climate/index/{name}' not in files:raise ValueError('Missing annual index '+name)
  if f'annual_land/{name}' not in files:raise ValueError('Missing annual land mask '+name)
 # Four coastal tiles have land polygons but no target-cell centres.
 # They are required for classifying a coastal click and selecting only land.
 geo|={'3_4.json','8_7.json','9_4.json','9_7.json'}
 for prefix in ('annual_land/','annual_climate/index/'):
  if {prefix+name for name in geo}!={k for k in files if k.startswith(prefix)}:raise ValueError('Incomplete geographic inventory '+prefix)
 if {f'annual_climate/seasonal/{y}_{x}.json' for y in range(10) for x in range(16)}!={k for k in files if k.startswith('annual_climate/seasonal/')}:raise ValueError('Incomplete seasonal tiles')
 for station in manifest.get('observations',[]):
  if 'annual_climate/'+station['file'] not in files:raise ValueError('Missing observed weather station')
 for name,h in files.items():
  p=source/name
  if not p.is_file() or p.is_symlink() or digest(p)!=h:raise ValueError('Annual asset hash mismatch '+name)
 return sorted([MANIFEST,INVENTORY,*files])
def copy(public,source):
 import shutil
 public=Path(public);source=Path(source)
 for name in names(source):
  p=public/name;p.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(source/name,p)
