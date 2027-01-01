#!/usr/bin/env python3
"""Offline: pack an existing, unmodified Natural Earth 1:50m GeoJSON.
Natural Earth data are public domain. No meteorological provider requests.
"""
import argparse,gzip,hashlib,json
from pathlib import Path
AREA=(-49,17,30,65)
def overlap(box,rect):
    w,s,e,n=box;a,b,c,d=rect
    return w<=c and e>=a and s<=d and n>=b
def blob(features):
    return gzip.compress(json.dumps({'type':'FeatureCollection','features':features},separators=(',',':'),ensure_ascii=False).encode(),compresslevel=9,mtime=0)
def pack(source,folder):
    raw=Path(source).read_bytes();d=json.loads(raw)
    assert d['type']=='FeatureCollection' and len(d['features'])==242
    groups={'A':[],'world':[]}
    for i,f in enumerate(d['features']):
        box=f['bbox'];assert len(box)==4 and box[0]<=box[2] and box[1]<=box[3]
        q={'type':'Feature','id':i,'bbox':box,'properties':{},'geometry':f['geometry']}
        groups['A' if overlap(box,AREA) else 'world'].append(q)
    folder=Path(folder);folder.mkdir(parents=True,exist_ok=True)
    manifest={'schema':1,'source':'Natural Earth 1:50m admin 0 countries','source_sha256':hashlib.sha256(raw).hexdigest(),'area_a':list(AREA),'groups':{'A':[],'world':[]}}
    for key,features in groups.items():
        chunks=[];current=[]
        for f in features:
            if current and len(blob(current+[f]))>145000:chunks.append(current);current=[]
            current.append(f)
        if current:chunks.append(current)
        for i,c in enumerate(chunks):
            raw=blob(c);name=f'ne50m-v1-{key}-{i+1}.json.gz';(folder/name).write_bytes(raw)
            manifest['groups'][key].append({'file':name,'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'features':len(c)})
    (folder/'manifest-v1.json').write_text(json.dumps(manifest,separators=(',',':')))
    decoded={f['id']:f for k in ('A','world') for t in manifest['groups'][k] for f in json.loads(gzip.decompress((folder/t['file']).read_bytes()))['features']}
    assert len(decoded)==len(d['features'])
    assert all(decoded[i]['geometry']==f['geometry'] and decoded[i]['bbox']==f['bbox'] for i,f in enumerate(d['features']))
    print('Exact geometry:',len(decoded),'features;',sum(t['bytes'] for t in manifest['groups']['A']),'bytes in A;',sum(t['bytes'] for g in manifest['groups'].values() for t in g),'bytes total')
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('folder');a=p.parse_args();pack(a.source,a.folder)
