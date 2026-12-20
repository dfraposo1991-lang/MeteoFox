"""Regression checks for the eight V5 review charts. Run without -O."""
import itertools
import json
from pathlib import Path
from datetime import datetime, timedelta

from shapely.geometry import shape
from PIL import Image

folder = Path(__file__).parent
errors = []
for h in range(0, 85, 12):
    chart = json.loads((folder/f'natl_t{h:03d}.geojson').read_text())
    valid = datetime(2026,12,19,0) + timedelta(hours=h)
    assert chart['properties']['valid_utc'] == valid.strftime('%Y-%m-%dT%H:%M:%SZ')
    fs = chart['features']
    lines = [f for f in fs if f['properties']['kind']=='front']
    nodes = [f for f in fs if f['properties']['kind'] in ('warm_wave','transition','triple_point')]
    lows = [f['properties']['system'] for f in fs if f['properties'].get('code')=='B']
    assert len(set(lows))==len(lows)
    assert len(set(f['properties']['track'] for f in lines))==len(lines)
    triples = [f for f in nodes if f['properties']['kind']=='triple_point']
    for f in nodes:
        prop = f['properties']
        assert prop['system'] in lows
        arms = [a for a in lines if a['properties'].get('node')==prop['node']]
        assert len(arms)==(3 if prop['kind']=='triple_point' else 2)
        if len(arms)==3:
            assert {a['properties']['front_type'] for a in arms}=={'warm','cold','occluded'}
            assert prop['contrast_k']>=.7
        for arm in arms:
            assert arm['properties']['system']==prop['system']
            line = arm['geometry']['coordinates']
            assert f['geometry']['coordinates'] in (line[0],line[-1])
    for f in lines:
        assert len(f['properties']['normal_wind_ms'])==len(f['geometry']['coordinates'])
    for f in lines:
        if not shape(f["geometry"]).is_simple:
            errors.append((h,f["properties"]["track"],f["properties"]["front_type"],"non-simple",f["geometry"]["coordinates"][:4]))
    for a,b in itertools.combinations(lines,2):
        x,y = shape(a['geometry']),shape(b['geometry'])
        if x.crosses(y) or x.overlaps(y):
            errors.append((h,a["properties"]["front_type"],b["properties"]["front_type"],str(x.intersection(y))))
    for name in ['carta','termica','iberia']:
        with Image.open(folder/f'{name}_{h:03d}.png') as im:
            assert im.size==(2048,1536)
            im.verify()
    print(f'+{h:03d} h — {len(lines)} troços, {len(triples)} pontos triplos')
assert not errors, errors
