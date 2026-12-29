"""Small versioned climate artifacts for on-demand delivery.
No data download. Land-only cells established by collection manifest.
Header MFAC + version byte + uint16 record count; each record signed centidegree
latitude/longitude then 365 packed daily historical records. Gzip at rest;
one 1-degree tile lazily fetched. Monthly probabilities distributed separately.
"""
import base64,gzip,json,struct,math
from pathlib import Path
import numpy as np
from climate_baseline import DTYPE
ROOT=Path(__file__).resolve().parents[1]
HEADER=struct.Struct('<4sBH')
KEY=struct.Struct('<hh')
def tilekey(lat,lon):return f'{math.floor(lat)}_{math.floor(lon)}'
def encode(records):
    assert 0<len(records)<=100
    out=bytearray(HEADER.pack(b'MFAC',1,len(records)));seen=set()
    for (lat,lon),data in sorted(records.items()):
        coord=(round(lat*100),round(lon*100))
        assert coord not in seen and -4900<=coord[1]<=3000 and 1700<=coord[0]<=6500
        seen.add(coord)
        assert data.shape==(365,) and data.dtype==DTYPE
        out.extend(KEY.pack(*coord));out.extend(data.tobytes())
    return bytes(out)
def decode(data):
    magic,v,n=HEADER.unpack_from(data);assert magic==b'MFAC' and v==1 and 0<n<=100
    size=365*DTYPE.itemsize
    assert len(data)==HEADER.size+n*(KEY.size+size)
    pos=HEADER.size;result={}
    for _ in range(n):
        lat,lon=KEY.unpack_from(data,pos);pos+=KEY.size
        point=(lat/100,lon/100);assert point not in result
        result[point]=np.frombuffer(data,dtype=DTYPE,count=365,offset=pos).copy();pos+=size
    return result
def write_tiles(points,folder):
    folder=Path(folder);folder.mkdir(parents=True,exist_ok=True)
    by={}
    for p,r in points.items():by.setdefault(tilekey(*p),{})[p]=r
    files=[]
    for name,records in sorted(by.items()):
        raw=encode(records);packed=gzip.compress(raw,mtime=0)
        decoded=decode(gzip.decompress(packed))
        assert all(np.array_equal(records[k],decoded[k]) for k in records)
        p=folder/(name+'.bin.gz');p.write_bytes(packed);files.append(p)
    return {'cells':len(points),'tiles':len(files),'bytes':sum(p.stat().st_size for p in files),'max_tile_bytes':max(p.stat().st_size for p in files)}
def split_seasonal(path,out):
    obj=json.loads(Path(path).read_text());out=Path(out);out.mkdir(parents=True,exist_ok=True)
    a=obj['area'];months=obj['fields']['temperature']['probabilities']['months']
    assert months==obj['fields']['precipitation']['probabilities']['months']
    fields={}
    for k in ('temperature','precipitation'):
        v=obj['fields'][k]['probabilities']
        fields[k]=np.frombuffer(base64.b64decode(v['base64']),dtype='<u2').reshape(v['shape'])
        assert fields[k].shape==(len(months),a['ny'],a['nx'],3)
    tiles={}
    for y in range(a['ny']):
        for x in range(a['nx']):
            lat=a['south']+y;lon=a['west']+x
            t=tiles.setdefault(f'{min(9,(lat-a["south"])//5)}_{min(15,(lon-a["west"])//5)}',{})
            probabilities={k:arr[:,y,x,:].tolist() for k,arr in fields.items()}
            for v in probabilities.values():
                assert all(999<=sum(p)<=1001 and all(0<=q<=1000 for q in p) for p in v)
            t[f'{lat},{lon}']=probabilities
    for key,cells in tiles.items():
        (out/(key+'.json')).write_text(json.dumps({'schema':1,'issue':obj['issue'],'months':months,'cells':cells},separators=(',',':')))
    return {'tiles':len(tiles),'max_bytes':max(p.stat().st_size for p in out.glob('*.json')),'total_bytes':sum(p.stat().st_size for p in out.glob('*.json'))}
def main():
    pts={}
    records=json.loads((ROOT/'pilot-real'/'report_validated.json').read_text())
    for name,r in records.items():
        file=ROOT/'calendar-real'/(name+'-daily.baseline.gz')
        if not file.exists():continue
        pts[tuple(r['point'])]=np.frombuffer(gzip.decompress(file.read_bytes()),dtype=DTYPE).copy()
    print('Climate tiles:',write_tiles(pts,ROOT/'binary-preview'/'baseline'))
    print('Seasonal tiles:',split_seasonal(ROOT.parent/'seasonal-official-preview/area-a/seasonal-area-a-202612.json',ROOT/'binary-preview'/'seasonal'))
if __name__=='__main__':main()
