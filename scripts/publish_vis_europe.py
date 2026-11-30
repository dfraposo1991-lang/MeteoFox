"""Build optional VIS product for every Pages deployment, preserving complete previous series."""
import sys, json, hashlib, io, re, time, tempfile, shutil
from pathlib import Path
from datetime import datetime, timedelta, timezone
from urllib.request import urlopen
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import gerar_visivel_swe_48h as v
from georeference_vis_europe import reproject

STEPS=list(range(9,94,3))
BASE='https://dfraposo1991-lang.github.io/MeteoFox/data/satellite_vis_europe/'
def validate(m, folder):
    assert m['projection']=='EPSG:3857'
    assert re.fullmatch(r'\d{12}-v2',m['directory'])
    run=datetime.fromisoformat(m['run_utc'].replace('Z','+00:00'))
    assert [f['step'] for f in m['frames']]==STEPS
    for f in m['frames']:
        assert f['file']==f"VIS_{f['step']:03d}.png"
        assert datetime.fromisoformat(f['valid_utc'].replace('Z','+00:00'))==run+timedelta(hours=f['step'])
        p=folder/m['directory']/f['file']
        assert hashlib.sha256(p.read_bytes()).hexdigest()==f['sha256']
        with Image.open(p) as im:
            assert im.size==(1200,962) and im.mode=='RGBA'
            im.load()
    return run
def previous(folder):
    with urlopen(BASE+'manifest.json',timeout=30) as r: m=json.load(r)
    assert re.fullmatch(r'\d{12}-v2',m['directory'])
    d=folder/m['directory'];d.mkdir(parents=True)
    for step in STEPS:
        name=f'VIS_{step:03d}.png'
        with urlopen(BASE+m['directory']+'/'+name,timeout=30) as r:
            (d/name).write_bytes(r.read(8000001))
    validate(m,folder)
    return m
def generate(folder,base):
    v.PROJECTION='opencharts_europe'
    directory=base.strftime('%Y%m%d%H%M')+'-v2'
    d=folder/directory;d.mkdir(parents=True)
    frames=[];seen=set()
    for step in STEPS:
        raw,_=v.get_bytes(v.API+'?'+v.urlencode(v.params_for(base,step)))
        data=json.loads(raw)['data']
        bt,vt,s,area=v.parse_description(data['attributes']['description'])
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
        if step!=93:time.sleep(5)
    m=dict(projection='EPSG:3857',directory=directory,run_utc=v.iso(base),frames=frames,credit='ECMWF CC BY 4.0')
    validate(m,folder)
    return m
def main(public):
    target=public/'data/satellite_vis_europe'
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp);old=root/'old';new=root/'new'
        old.mkdir();new.mkdir()
        m=None
        try:m=previous(old)
        except Exception as e:print('Previous VIS unavailable:',e)
        dt=datetime.now(timezone.utc)-timedelta(hours=15)
        base=dt.replace(hour=dt.hour-dt.hour%6,minute=0,second=0,microsecond=0)
        chosen=old
        if m is None or base>validate(m,old):
            try:
                fresh=generate(new,base)
                m=fresh;chosen=new
            except Exception as e:print('New VIS unavailable:',e)
        if m is None:
            print('No complete VIS series; optional product unavailable')
            return
        target.mkdir(parents=True,exist_ok=True)
        shutil.copytree(chosen/m['directory'],target/m['directory'],dirs_exist_ok=True)
        (target/'manifest.json').write_text(json.dumps(m))
        print('VIS packaged:',m['run_utc'],len(m['frames']))
if __name__=='__main__':main(Path(sys.argv[1]))
