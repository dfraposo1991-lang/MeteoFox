"""Cross-cycle stability at the same valid time, distances in km."""
from pathlib import Path
import numpy as np,json
from scipy.spatial import cKDTree
root=Path(__file__).parent
def xyz(coords):
    x,y=np.radians(coords).T
    return 6371*np.column_stack((np.cos(y)*np.cos(x),np.cos(y)*np.sin(x),np.sin(y)))
def read(folder,h):
    data=json.loads((folder/f'natl_t{h:03d}.geojson').read_text())
    points=[]
    parts={}
    for f in data['features']:
        p=f['properties']
        if p['kind']=='triple_point':
            points.append(f['geometry']['coordinates'])
        if p['kind']!='front':continue
        path=xyz(f['geometry']['coordinates'])
        for a,b in zip(path,path[1:]):
            length=np.linalg.norm(b-a)
            n=max(1,int(np.ceil(length/20)))
            for i in range(n):
                parts.setdefault(p['front_type'],[]).append((a+(b-a)*(i+.5)/n,length/n))
    return data['properties']['valid_utc'],points,parts
def score(a,b):
    total=hit=0
    for t,segments in a.items():
        x,w=map(np.array,zip(*segments))
        total+=w.sum()
        if t in b:
            distances=cKDTree([s[0] for s in b[t]]).query(x)[0]
            hit+=w[distances<=150].sum()
    return np.array([hit,total])
for h in range(12,85,12):
    date,p,a=read(root,h)
    other,q,b=read(root.parent/'sinotica-20261219-12Z',h-12)
    assert date==other
    hit,total=score(a,b)+score(b,a)
    assert len(p)<=1 and len(q)<=1
    dist=round(12742*np.arcsin(np.linalg.norm(xyz(p)-xyz(q))/12742)) if p and q else None
    print(date,h,dist,round(hit/total*100))
