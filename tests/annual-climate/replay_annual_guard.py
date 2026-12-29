"""Private, network-free replay against a previously published Pages artifact.

Uses a synthetic all-unavailable snow ledger solely to exercise guard behaviour
before the real complete snow package is available. Never upload the fixture.
"""
import json,shutil,sys,tarfile,hashlib
from pathlib import Path
src,baseline,artifact,overlay,public=map(Path,sys.argv[1:])
# Copy source scripts in isolated checkout only. Never run the weather validator,
# which can perform forecast downloads; only replay its static UI refresh.
with tarfile.open(overlay) as t:t.extractall(src,filter='data')
sys.path.insert(0,str(src/'scripts'))
import annual_assets as a
import pages_ui_guard as guard
files=[p for p in artifact.rglob('*') if p.is_file() and tarfile.is_tarfile(p)]
assert len(files)==1,files
public.mkdir()
with tarfile.open(files[0]) as t:t.extractall(public,filter='data')
assert not (public/'annual_climate/manifest.json').exists()
base=list(baseline.rglob('annual_climate/manifest.json'));assert len(base)==1
for d in ('annual_climate','annual_land'):shutil.copytree(base[0].parent.parent/d,src/d,dirs_exist_ok=True)
ac=src/'annual_climate';m=json.loads((ac/'manifest.json').read_text());assert m['mode']=='preview'
c=json.loads((ac/'validated.json').read_text())
source_keys=sorted({f'{(round(x*100)+4)//10*10}_{(round(y*100)+4)//10*10}' for k in ('mainland','islands') for x,y in c[k]})
assert len(source_keys)==22055
(ac/'snow-coverage.json').write_text(json.dumps({'source_unavailable':source_keys,'source_valid':0,'target_valid':0}))
m.update(mode='operational',complete=True,snow_coverage={'source_total':22055,'valid':0,'unavailable':22055,'target_cells':0},snow=True)
(ac/'manifest.json').write_text(json.dumps(m))
inventory={p.relative_to(src).as_posix():a.digest(p) for d in (ac,src/'annual_land') for p in d.rglob('*') if p.is_file() and p.name not in ('manifest.json','assets.json')}
(ac/'assets.json').write_text(json.dumps({'schema':1,'files':inventory}))
names,all_names=guard.inventory(src);static=set(all_names)|{guard.REVISION}
def snapshot():
    return {p.relative_to(public).as_posix():a.digest(p) for p in public.rglob('*') if p.is_file() and p.relative_to(public).as_posix() not in static}
before=snapshot();assert len(before)>100
expected=guard.prepare(src);actual=guard.prepare(src,public)
assert expected==actual
assert snapshot()==before, 'Non-static file changed'
assert guard.fingerprint(public,names+[guard.REVISION])==expected
assert len(list((public/'annual_climate/baseline').glob('*.gz')))==1688
assert len(list((public/'annual_land').glob('*.json')))==104
# Present valid static hash but remove a required baseline tile and its inventory
# entry; independent coverage geometry must still reject before any refresh.
key=next(k for k in inventory if k.startswith('annual_climate/baseline/'))
(src/key).unlink();del inventory[key]
(ac/'assets.json').write_text(json.dumps({'schema':1,'files':inventory}))
try: guard.prepare(src,public)
except ValueError as exc:assert 'Incomplete baseline tile inventory' in str(exc)
else:raise AssertionError('Incomplete climate package would publish')
assert snapshot()==before
print(json.dumps({'replay':'PASS','unchanged_non_ui_files':len(before),'annual_assets':len(names),'static_digest':actual,'missing_baseline':'rejected','fixture_only':True}))
