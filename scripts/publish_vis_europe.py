"""Build optional VIS product for every Pages deployment, preserving complete previous series."""
import sys, json, hashlib, io, re, time, tempfile, shutil
from pathlib import Path
from datetime import datetime, timedelta, timezone
from urllib.request import urlopen
import numpy as np
from PIL import Image, PngImagePlugin
from scipy.ndimage import correlate1d
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import gerar_visivel_swe_48h as v
from scripts.georeference_vis_europe import AREA_A_SIZE, PREVIOUS_AREA_A_SIZE, LEGACY_AREA_A_SIZE, LEGACY_BOUNDS, VISIBILITY_CALIBRATION, reproject
from meteofox_domains import AREA_A, LEGACY_AREA_A, PREVIOUS_AREA_A

STEPS=list(range(9,94,3))
BASE='https://dfraposo1991-lang.github.io/MeteoFox/data/satellite_vis_europe/'
def validate(m, folder, steps=STEPS):
    assert m['projection']=='EPSG:3857'
    wide=m.get('product')=='medium-visibility' and m.get('bounds')==BOUNDS
    previous_wide=m.get('product')=='medium-visibility' and m.get('bounds')==PREVIOUS_BOUNDS
    old_wide=m.get('product')=='medium-visibility' and m.get('bounds')==OLD_BOUNDS
    assert re.fullmatch(r'\d{12}-v9' if wide else r'\d{12}-v8' if previous_wide else r'\d{12}-v[34567]' if old_wide else r'\d{12}-v2',m['directory'])
    if m.get('product')=='medium-visibility':
        assert m['bounds'] in (LEGACY_BOUNDS, OLD_BOUNDS, PREVIOUS_BOUNDS, BOUNDS)
    run=datetime.fromisoformat(m['run_utc'].replace('Z','+00:00'))
    assert [f['step'] for f in m['frames']]==steps
    for f in m['frames']:
        assert f['file']==f"VIS_{f['step']:03d}.png"
        assert datetime.fromisoformat(f['valid_utc'].replace('Z','+00:00'))==run+timedelta(hours=f['step'])
        p=folder/m['directory']/f['file']
        assert hashlib.sha256(p.read_bytes()).hexdigest()==f['sha256']
        with Image.open(p) as im:
            assert im.size==(AREA_A_SIZE if wide else PREVIOUS_AREA_A_SIZE if previous_wide else LEGACY_AREA_A_SIZE if old_wide else (1200,962)) and im.mode=='RGBA'
            im.load()
    return run
VISIBILITY_BASE=BASE.replace('satellite_vis_europe', 'visibility_ecmwf_europe')
VISIBILITY_API=v.API.replace('medium-simulated-vis', 'medium-visibility')
WEST, EAST, SOUTH, NORTH = AREA_A
BOUNDS = [[SOUTH, WEST], [NORTH, EAST]]
PREVIOUS_BOUNDS = [[PREVIOUS_AREA_A[2],PREVIOUS_AREA_A[0]],[PREVIOUS_AREA_A[3],PREVIOUS_AREA_A[1]]]
OLD_BOUNDS = [[LEGACY_AREA_A[2],LEGACY_AREA_A[0]],[LEGACY_AREA_A[3],LEGACY_AREA_A[1]]]

POINT_TILE_SIZE = 128
POINT_TILE_VERSION = 2
UNRESTRICTED_VISIBILITY = 7
POINT_PALETTE = (
    (255, 0, 0), (255, 128, 0), (255, 255, 0), (0, 255, 0),
    (102, 102, 243), (153, 153, 153), (255, 255, 255), (255, 226, 171),
)


def visibility_classes(path):
    with Image.open(path) as image:
        pixels = np.asarray(image, dtype=np.int16)
    colors = pixels[:, :, :3]
    opaque = pixels[:, :, 3] == 255
    swatches = np.zeros(opaque.shape, dtype=np.uint8)
    red, green, blue = np.moveaxis(colors, 2, 0)
    for code, (r, g, b) in enumerate(POINT_PALETTE, 1):
        matches = (np.abs(red - r) <= 8) & (np.abs(green - g) <= 8) & (np.abs(blue - b) <= 8)
        swatches[opaque & matches & (swatches == 0)] = code

    radius = 6
    size = 2 * radius + 1
    # The two opaque map background colors represent visibility above 20 km.
    # Zero is reserved for transparent or unclassifiable pixels.
    classes = np.minimum(swatches, UNRESTRICTED_VISIBILITY)
    unresolved = opaque & (swatches == 0)
    colors_to_check = colors[unresolved]
    recovered = np.zeros(len(colors_to_check), dtype=np.uint8)
    kernel = np.ones(size)
    for code, rgb in enumerate(POINT_PALETTE, 1):
        # A shaded pixel must match the color itself and have nearby unshaded evidence.
        strongest = rgb.index(max(rgb))
        ratio = colors_to_check[:, strongest] / rgb[strongest]
        compatible = np.flatnonzero((ratio >= .35) & (ratio <= .92))
        compatible = compatible[np.all(
            np.abs(colors_to_check[compatible] - ratio[compatible, None] * rgb) <= 8, axis=1
        )]
        counts = (swatches == code).astype(np.uint8)
        for axis in (0, 1):
            counts = correlate1d(counts, kernel, axis=axis, mode="constant")
        supported = compatible[counts[unresolved][compatible] >= 6]
        value = min(code, UNRESTRICTED_VISIBILITY)
        previous = recovered[supported]
        recovered[supported] = np.where((previous == 0) | (previous == value), value, 255)
    classes[unresolved] = np.where(recovered == 255, 0, recovered)
    classes[:radius] = classes[-radius:] = 0
    classes[:, :radius] = classes[:, -radius:] = 0
    return classes


def publish_point_tiles(directory, frames):
    classes = np.stack([visibility_classes(directory / frame["file"]) for frame in frames])
    _, height, width = classes.shape
    size = POINT_TILE_SIZE
    tiles = directory / f"point-v{POINT_TILE_VERSION}"
    tiles.mkdir(exist_ok=True)
    for y in range(0, height, size):
        for x in range(0, width, size):
            block = classes[:, y:y + size, x:x + size]
            _, tile_height, tile_width = block.shape
            atlas = block.reshape(len(frames) * tile_height, tile_width)
            Image.fromarray(atlas).save(tiles / f"{x // size}_{y // size}.png", optimize=True)
    return dict(version=POINT_TILE_VERSION, width=width, height=height, tile_size=size)


def previous(folder, endpoint=BASE):
    with urlopen(endpoint+'manifest.json',timeout=30) as r: m=json.load(r)
    assert re.fullmatch(r'\d{12}-v[23456789]',m['directory'])
    d=folder/m['directory'];d.mkdir(parents=True)
    for step in STEPS:
        name=f'VIS_{step:03d}.png'
        with urlopen(endpoint+m['directory']+'/'+name,timeout=30) as r:
            (d/name).write_bytes(r.read(8000001))
    validate(m,folder)
    return m
def render_visibility(source, target, base, valid):
    metadata = PngImagePlugin.PngInfo()
    metadata.add_text('Source', f'ECMWF OpenCharts | ENS Control visibility | CC BY 4.0 | run {v.iso(base)} | valid {v.iso(valid)}')
    metadata.add_text('Bounds', f'EPSG:3857; geographic corner coordinates SW {BOUNDS[0]}; NE {BOUNDS[1]}')
    reproject(source, target, BOUNDS, AREA_A_SIZE, calibration=VISIBILITY_CALIBRATION, order=0, pnginfo=metadata)


def generate(folder,base,visibility=False,steps=STEPS):
    v.PROJECTION='opencharts_europe'
    directory=base.strftime('%Y%m%d%H%M')+('-v9' if visibility else '-v2')
    d=folder/directory;d.mkdir(parents=True)
    frames=[];seen=set()
    for step in steps:
        api=VISIBILITY_API if visibility else v.API
        raw,_=v.get_bytes(api+'?'+v.urlencode(v.params_for(base,step,layer=not visibility)))
        data=json.loads(raw)['data']
        description=data['attributes']['description']
        if visibility:
            assert data['attributes']['name']=='medium-visibility'
            description+=' Channel:'  # This chart has no satellite-channel metadata.
        bt,vt,s,area=v.parse_description(description)
        assert (bt,vt,s,area.strip().lower())==(base,base+timedelta(hours=step),step,'europe')
        blob,_=v.get_bytes(data['link']['href'],image=True)
        digest=hashlib.sha256(blob).hexdigest()
        assert digest not in seen
        seen.add(digest)
        src=folder/'source.png';src.write_bytes(blob)
        name=f'VIS_{step:03d}.png'
        if visibility:
            render_visibility(src, d/name, base, vt)
        else:
            reproject(src,d/name)
        src.unlink()
        frames.append(dict(step=step,file=name,valid_utc=v.iso(vt),sha256=hashlib.sha256((d/name).read_bytes()).hexdigest()))
        if step!=steps[-1]:time.sleep(5)
    m=dict(projection='EPSG:3857',directory=directory,run_utc=v.iso(base),frames=frames,credit='ECMWF CC BY 4.0')
    if visibility:
        m.update(product='medium-visibility', bounds=BOUNDS)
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
    manifest = dict(manifest)
    manifest.pop('point_tiles', None)
    if manifest.get('product') == 'medium-visibility':
        if (directory == previous_directory
                and (previous_manifest.get('point_tiles') or {}).get('version') == POINT_TILE_VERSION):
            return
        try:
            manifest['point_tiles'] = publish_point_tiles(target / directory, manifest['frames'])
        except (OSError, ValueError) as exc:
            print('ECMWF point visibility unavailable:', exc)
    elif directory == previous_directory:
        return
    temporary=target/'manifest.json.tmp'
    temporary.write_text(json.dumps(manifest))
    temporary.replace(active)
    # Pages publishes the complete package together. Retire only the replaced series.
    if previous_directory and previous_directory != directory and re.fullmatch(r'\d{12}-v[23456789]',previous_directory):
        shutil.rmtree(target/previous_directory)

def package_visibility(public, base, root, manifest):
    target=public/'data/visibility_ecmwf_europe'
    old=root/'visibility-old'
    new=root/'visibility-new'
    new.mkdir()
    choice=old
    if manifest is None or validate(manifest,old)<base:
        try:
            manifest=generate(new,base,visibility=True)
            choice=new
        except Exception as exc:
            print('New ECMWF visibility unavailable:', exc)
    if manifest is None:
        return
    publish_series(target, choice, manifest)
    print('ECMWF visibility packaged:',manifest['run_utc'],len(manifest['frames']))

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
        visibility=None
        try:
            visibility=previous(root/'visibility-old',VISIBILITY_BASE)
            publish_series(public/'data/visibility_ecmwf_europe',root/'visibility-old',visibility)
        except Exception as exc:
            print('Previous ECMWF visibility unavailable:',exc)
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
        package_visibility(public, validate(m,chosen) if m else base, root, visibility)
if __name__=='__main__':main(Path(sys.argv[1]))
