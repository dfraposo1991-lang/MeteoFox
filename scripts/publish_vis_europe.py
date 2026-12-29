"""Package only the existing ECMWF simulated visible-channel satellite (not surface visibility)."""
import sys, json, hashlib, re, time, tempfile, shutil
from pathlib import Path
from datetime import datetime, timedelta, timezone
from urllib.request import urlopen
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import gerar_visivel_swe_48h as v
from scripts.georeference_vis_europe import reproject

STEPS=list(range(9,94,3))
BASE='https://dfraposo1991-lang.github.io/MeteoFox/data/satellite_vis_europe/'
def validate(m, folder, steps=STEPS):
    assert m['projection']=='EPSG:3857' and re.fullmatch(r'\d{12}-v2',m['directory'])
    run=datetime.fromisoformat(m['run_utc'].replace('Z','+00:00'))
    assert [f['step'] for f in m['frames']]==steps
    for f in m['frames']:
        assert f['file']==f"VIS_{f['step']:03d}.png"
        assert datetime.fromisoformat(f['valid_utc'].replace('Z','+00:00'))==run+timedelta(hours=f['step'])
        p=folder/m['directory']/f['file']
        assert hashlib.sha256(p.read_bytes()).hexdigest()==f['sha256']
        with Image.open(p) as im:
            assert im.size==(1200,962) and im.mode=='RGBA'
            im.load()
    return run

def previous(folder, endpoint=BASE):
    with urlopen(endpoint+'manifest.json',timeout=30) as r: m=json.load(r)
    assert re.fullmatch(r'\d{12}-v2',m['directory'])
    d=folder/m['directory'];d.mkdir(parents=True)
    for step in STEPS:
        name=f'VIS_{step:03d}.png'
        with urlopen(endpoint+m['directory']+'/'+name,timeout=30) as r:
            (d/name).write_bytes(r.read(8000001))
    validate(m,folder)
    return m
def generate(folder,base,steps=STEPS):
    assert "medium-simulated-vis" in v.API  # Surface visibility now belongs only to GFS.
    v.PROJECTION='opencharts_europe'
    directory=base.strftime('%Y%m%d%H%M')+'-v2'
    d=folder/directory;d.mkdir(parents=True)
    frames=[];seen=set()
    for step in steps:
        raw,_=v.get_bytes(v.API+'?'+v.urlencode(v.params_for(base,step,layer=True)))
        data=json.loads(raw)['data']
        description=data['attributes']['description']
        bt,vt,s,area=v.parse_description(description)
        assert (bt,vt,s,area.strip().lower())==(base,base+timedelta(hours=step),step,'europe')
        blob,_=v.get_bytes(data['link']['href'],image=True)
        digest=hashlib.sha256(blob).hexdigest()
        assert digest not in seen
        seen.add(digest)
        src=folder/'source.png';src.write_bytes(blob)
        name=f'VIS_{step:03d}.png'
        reproject(src,d/name)
        src.unlink()
        frames.append(dict(step=step,file=name,valid_utc=v.iso(vt),sha256=hashlib.sha256((d/name).read_bytes()).hexdigest()))
        if step!=steps[-1]:time.sleep(5)
    m=dict(projection='EPSG:3857',directory=directory,run_utc=v.iso(base),frames=frames,credit='ECMWF CC BY 4.0')
    validate(m,folder,steps)
    return m

def publish_series(target, folder, manifest):
    target.mkdir(parents=True,exist_ok=True)
    active=target/'manifest.json'
    previous_manifest=json.loads(active.read_text()) if active.is_file() else {}
    previous_directory=previous_manifest.get('directory')
    directory=manifest['directory']
    if directory!=previous_directory:
        shutil.copytree(folder/directory,target/directory,dirs_exist_ok=True)
    validate(manifest,target)
    if directory == previous_directory:
        return
    temporary=target/'manifest.json.tmp'
    temporary.write_text(json.dumps(manifest))
    temporary.replace(active)
    # Pages publishes the complete package together. Retire only the replaced series.
    if previous_directory and previous_directory != directory and re.fullmatch(r'\d{12}-v2',previous_directory):
        shutil.rmtree(target/previous_directory)

def forecast_cycle(public):
    manifest=public/'meteofox_ecmwf_manifest.json'
    with manifest.open(encoding='utf-8') as source:
        cycle=json.load(source)['cycle_utc']
    base=datetime.fromisoformat(cycle.replace('Z','+00:00'))
    if base.utcoffset()!=timedelta(0) or base.hour%6 or base.minute or base.second or base.microsecond:
        raise ValueError(f'Ciclo ECMWF inválido: {cycle}')
    return base.astimezone(timezone.utc)

def main(public):
    base=forecast_cycle(public)
    print('ECMWF chart cycle selected from the Pages forecast manifest:', v.iso(base), flush=True)
    target=public/'data/satellite_vis_europe'
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp);old=root/'old';new=root/'new'
        old.mkdir();new.mkdir()
        m=None
        try:
            m=previous(old)
            publish_series(target,old,m)
        except Exception as exc:
            print('Previous VIS unavailable:',exc)
        chosen=old
        if m is None or base>validate(m,old):
            try:
                fresh=generate(new,base)
                m=fresh;chosen=new
            except Exception as e:print('New VIS unavailable:',e)
        if m is None:
            print('No complete VIS series; optional product unavailable')
        else:
            publish_series(target,chosen,m)
            print('VIS packaged:',m['run_utc'],len(m['frames']))
if __name__=='__main__':main(Path(sys.argv[1]))
