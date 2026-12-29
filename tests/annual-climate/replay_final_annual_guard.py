"""Replay a real forecast package with the fully verified annual release.
No source downloads, no forecast processing, no production deployment.
"""
import json,shutil,sys,tarfile
from pathlib import Path
src,release,artifact,overlay,public=map(Path,sys.argv[1:])
with tarfile.open(overlay) as t:t.extractall(src, filter='data')
sys.path.insert(0,str(src/'scripts'))
import annual_assets as a
import pages_ui_guard as guard
files=[p for p in artifact.rglob('*') if p.is_file() and tarfile.is_tarfile(p)]
assert len(files)==1
public.mkdir()
with tarfile.open(files[0]) as t:t.extractall(public,filter='data')
assert not (public/'annual_climate/manifest.json').exists()
base=list(release.rglob('annual_climate/manifest.json'));assert len(base)==1
for d in ('annual_climate','annual_land'):shutil.copytree(base[0].parent.parent/d,src/d,dirs_exist_ok=True)
assert json.loads((src/'annual_climate/manifest.json').read_text())['mode']=='operational'
names,all_names=guard.inventory(src);static=set(all_names)|{guard.REVISION}
def snapshot():
 return {p.relative_to(public).as_posix():a.digest(p) for p in public.rglob('*') if p.is_file() and p.relative_to(public).as_posix() not in static}
before=snapshot();assert len(before)>100
expected=guard.prepare(src);actual=guard.prepare(src,public)
assert expected==actual==guard.fingerprint(public,names+[guard.REVISION])
assert snapshot()==before
assert a.names(public)==a.names(src)
print(json.dumps({'replay':'PASS','unchanged_non_ui_files':len(before),'static_digest':actual,'annual_assets':len(a.names(src)),'actual_final_package':True}))
