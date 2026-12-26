"""Offline evaluation from retained 26/12 06Z producer fields and existing point tiles.
No requests or new collector. Use the same Mercator Voronoi / equal-area overlap
as V26 on the selected cells, with local scipy polygons (no Shapely required).
"""
import argparse, hashlib, json, math
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree, Voronoi
from PIL import Image

def merc(a):
    return np.arcsinh(np.tan(np.deg2rad(a)))

def equal_area_y(y):
    # EPSG:6933 authalic latitude integral (constant factors cancel in weights).
    e=math.sqrt(0.0066943799901413165)
    s=np.tanh(y)
    return (1-e*e)*(s/(1-e*e*s*s)+np.arctanh(e*s)/e)

def area(poly):
    if len(poly)<3: return 0.
    p=np.asarray(poly)
    x,y=p[:,0],equal_area_y(p[:,1])
    return abs(np.dot(x,np.roll(y,1))-np.dot(y,np.roll(x,1)))/2

def clip_polygon(poly,dim,edge,direction):
    out=[]
    for a,b in zip(poly,np.roll(poly,-1,axis=0)):
        da=(a[dim]-edge)*direction; db=(b[dim]-edge)*direction
        if da>=0:out.append(a)
        if (da>=0)!=(db>=0):out.append(a+(b-a)*da/(da-db))
    return np.asarray(out)

def weights(lon,lat,mesh,tree):
    lo=np.array([np.deg2rad(lon-.125),merc(lat-.125)])
    hi=np.array([np.deg2rad(lon+.125),merc(lat+.125)])
    ctr=(lo+hi)/2
    idx=np.array(tree.query_ball_point(ctr,.05))
    points=mesh[idx]
    v=Voronoi(points-ctr)
    # Any site whose cell intersects the target box must be within this bound:
    # target radius plus nearest-site distance at centre plus target radius.
    bound=tree.query(ctr)[0]+2*np.linalg.norm(hi-ctr)
    out={}
    for i in np.flatnonzero(np.linalg.norm(points-ctr,axis=1)<=bound+1e-12):
        reg=v.regions[v.point_region[i]]
        if not reg or -1 in reg:raise ValueError("Unbounded local mesh")
        poly=v.vertices[reg]+ctr
        for dim,edge,direction in [(0,lo[0],1),(0,hi[0],-1),(1,lo[1],1),(1,hi[1],-1)]:
            if len(poly):poly=clip_polygon(poly,dim,edge,direction)
        a=area(poly)
        if a>0:out[int(idx[i])]=a
    expected=area([(lo[0],lo[1]),(lo[0],hi[1]),(hi[0],hi[1]),(hi[0],lo[1])])
    if not math.isclose(sum(out.values()),expected,rel_tol=1e-5):raise ValueError("Incomplete ICON remapping")
    return np.array(list(out)),np.array(list(out.values()))/expected

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--raw',type=Path,required=True)
    parser.add_argument('--tiles',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    args=parser.parse_args()
    base=Path(__file__).resolve().parents[1]/'experiments/cloud-profile-v2b-fixture.json'
    f=json.loads(base.read_text())
    cycle='2026122606'
    coord=np.load(args.raw/'coordinates.npz',allow_pickle=False)
    x,y=coord['x'],coord['y']
    mask=(x>=-49.5)&(x<=19.5)&(y>=22)&(y<=51)
    xx,yy=x[mask],y[mask]
    digest=hashlib.sha256(np.stack((xx,yy)).astype('<f4').tobytes()).hexdigest()
    mesh=np.column_stack((np.deg2rad(xx),merc(yy)))
    tree=cKDTree(mesh); values={}
    for name in ['mucape','APCP','ACPCP','TOT_PREC','RAIN_CON']:
        for step in (f['steps'] if name=='mucape' else [f['steps'][0]-3]+f['steps']):
            path=args.raw/f'{name}-{step:03}.npz'
            with np.load(path,allow_pickle=False) as a:
                z=a['value'].astype(float)
                native=name in ('TOT_PREC','RAIN_CON')
                if (a['cycle'].item()!=cycle or a['lead'].item()!=step or a['name'].item()!=name
                    or a['grid'].item()!=(digest if native else '')
                    or z.shape!=((len(xx),) if native else (113,273)) or not np.isfinite(z).all() or z.min()<0):
                    raise ValueError(f'Field mismatch {path}')
                values[name,step]=z
    f['v2c']={'run':f['run'],'valid_steps':f['steps'],'source_commit':'db76cf68d7e03aaa132861021dd97d593ee18a12',
             'fields':['IFS mucape (J/kg)','GFS APCP/ACPCP (mm/3h)','ICON TOT_PREC/RAIN_CON (mm/3h)'],
             'icon_mesh_sha256':digest,'grid':'Area A 0.25 degrees',
             'visibility':{'source':'ECMWF OpenCharts ENS Control; CC BY 4.0','directory':'202612260600-v7','run':f['run'],'bounds':[[22.5,-49],[50.5,19]],'width':2040,'height':1064,'tile_size':128,'frame_steps':list(range(9,94,3))}}
    for p in f['points']:
        i,j=round((p['lon']+49)*4),round((p['lat']-22.5)*4)
        ix,wt=weights(p['lon'],p['lat'],mesh,tree)
        rows=[]
        for step in f['steps']:
            def delta(n):
                d=values[n,step]-values[n,step-3]
                if d.min() < -.11001:raise ValueError(f'accumulator reset {n} +{step}')
                d=d.clip(0)
                return float(np.dot(d[ix],wt)) if n in ('TOT_PREC','RAIN_CON') else float(d[j,i])
            rows.append([float(values['mucape',step][j,i]),*[round(delta(n),5) for n in ('APCP','ACPCP','TOT_PREC','RAIN_CON')]])
        p['evidence']=rows
        xpix=math.floor((p['lon']+49)/68*2040)
        ypix=math.floor((merc(50.5)-merc(p['lat']))/(merc(50.5)-merc(22.5))*1064)
        if 0<=xpix<2040 and 0<=ypix<1064:
            tx,ty=xpix//128,ypix//128
            height=min(128,1064-128*ty)
            path=args.tiles/f'meteofox-vis-2026122606-{tx}_{ty}.png'
            im=Image.open(path).convert('RGBA')
            if im.size!=(min(128,2040-128*tx),height*29):raise ValueError('Visibility tile dimensions')
            p['visibility']= [im.getpixel((xpix%128,ypix%128+height*((s-9)//3)))[0] for s in f['steps']]
            if any(not 0<=v<=7 for v in p['visibility']):raise ValueError('Unknown visibility code')
        else:p['visibility']=[None]*len(f['steps'])
        print(p['id'],p['visibility'],[[round(x,2) for x in row] for row in rows])
    args.out.write_text(json.dumps(f,indent=2,ensure_ascii=False)+'\n')

if __name__=='__main__':main()
