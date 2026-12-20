"""Refine frontal connections and instability lines using the current IFS grid."""
import copy
import numpy as np
from scipy.ndimage import gaussian_filter as gf,gaussian_filter1d as g1,map_coordinates,minimum_filter
from shapely.geometry import LineString
from instabilidade import bands

def coords(f):return np.array(f['geometry']['coordinates'],float)
def prop(f):return f['properties']
def metric(q):return 111.2*np.array([np.cos(np.radians(q[1])),1])
def norm(q):return np.linalg.norm(q,axis=-1)
def smooth(a,s):
    # Odd reflection preserves both endpoints and their approach directions.
    return g1(np.pad(a,((72,72),(0,0)),mode='reflect',reflect_type='odd'),s,axis=0)[72:-72]
def refine(chart,data):
    h=chart["properties"]["step_hours"]
    fs=[f for f in chart['features'] if prop(f)['kind']!='instability_line']
    fronts=[f for f in fs if prop(f)['kind']=='front']
    lows=[coords(f) for f in fs if prop(f).get('code')=='B']
    x,y=data['x'],data['y']
    p=gf(data['msl'],1.2)
    u,v=[gf(data[k],1.4) for k in ('10u','10v')]
    cos=np.cos(np.radians(y[:,None]))
    conv=-(np.gradient(u,x,axis=1)/cos+np.gradient(v,y,axis=0))/1.112
    gy,gx=np.gradient(gf(data['te'],2),y,x)
    grad=np.hypot(gy,gx/cos)/1.112
    def val(z,a):
        return map_coordinates(z,[(a[...,1]-y[0])*4,(a[...,0]-x[0])*4],order=1,mode='nearest')
    def axis(q,t):
        flank=130*t[...,::-1]*[-1,1]/metric(q.reshape(-1,2).mean(0))
        return .5*(val(p,q+flank)+val(p,q-flank))-val(p,q)
    def safe(a,skip=None):
        line=LineString(a.round(3))
        return line.is_simple and all(not (line.crosses(b) or line.overlaps(b))
              for b in (LineString(coords(f)) for f in fronts if f is not skip))
    def update(f,a):
        a=a.round(3)
        f['geometry']['coordinates']=a.tolist()
        d=np.gradient(a,axis=0)*metric(a.mean(0))
        wind=(d[:,0]*val(v,a)-d[:,1]*val(u,a))/np.maximum(.01,norm(d))
        prop(f)['normal_wind_ms']=wind.round(2).tolist()
    # Long-wave smoothing with constrained displacement toward a pressure trough.
    for f in fronts:
        typ=prop(f)['front_type']
        if typ not in ('cold','warm'):continue
        a=coords(f)
        s=min(6.5 if typ=='cold' else 3,len(a)/6)
        if typ=="cold" and np.ptp(a[:,0])>10 and np.ptp(a[:,1])<4:
            s=min(9,len(a)/5)
        b=smooth(a,s)
        m=metric(b.mean(0))
        t=np.gradient(b,axis=0)*m
        t/=np.maximum(norm(t)[:,None],.01)
        off=np.arange(-90,91,15)
        n=t[:,::-1]*[-1,1]/m
        q=b[:,None]+n[:,None]*off[None,:,None]
        depth=axis(q,t[:,None])
        score=depth+.12*np.minimum(val(grad,q),6)+.09*np.clip(val(conv,q),-2,3)-.00006*off**2
        shift=g1(off[score.argmax(1)].astype(float),4)*np.minimum(1,np.minimum(np.arange(len(b)),np.arange(len(b))[::-1])/8)
        c=smooth(b+n*shift[:,None],max(2,s*.6))
        for trial in (c,b):
            if 'node' in prop(f):
                anchor=next(coords(r) for r in fs if r['geometry']['type']=='Point' and prop(r).get('node')==prop(f)['node'])
                w=np.clip((norm((a-anchor)*m)-170)/180,0,1)
                trial=a+(trial-a)*(w*w*(3-2*w))[:,None]
            if np.all((trial>=[x[0],y[0]])&(trial<=[x[-1],y[-1]])) and safe(trial,f):
                update(f,trial)
                break
    # A shallow closed wave may sit above the absolute 1010 hPa centre cutoff.
    # Joint smoothing for near-coincident cold ends, keeping distant nodes fixed.
    for f in fronts:
        if prop(f)['front_type']!='cold' or 'node' not in prop(f):continue
        for g in fronts:
            if prop(g)['front_type']!='cold' or 'node' in prop(g):continue
            for rev in (False,True):
                a=coords(f)[::-1] if rev else coords(f)
                m=metric(a[0])
                if any(prop(r).get('node')==prop(f)['node'] and r['geometry']['type']=='Point' and np.array_equal(coords(r),a[0]) for r in fs):continue
                b=coords(g)
                flip=norm((b[0]-a[0])*m)<norm((b[-1]-a[0])*m)
                if flip:b=b[::-1]
                if norm((a[0]-b[-1])*m)>8 or len(b)<8:continue
                both=np.vstack((b[:-1],a))
                c=smooth(both,5)
                if not LineString(c).is_simple or any(LineString(c).intersects(LineString(coords(r))) and LineString(c).crosses(LineString(coords(r))) for r in fronts if r not in (f,g)):continue
                left,right=c[:len(b)],c[len(b)-1:]
                update(g,left[::-1] if flip else left)
                update(f,right[::-1] if rev else right)
    for i,j in zip(*np.where((p==minimum_filter(p,9))&(p>=1010)&(p<1020))):
        if min(i,j,len(y)-1-i,len(x)-1-j)<5:continue
        centre=np.array([x[j],y[i]])
        m=metric(centre)
        for f in fronts[:]:
            if prop(f)['front_type']!='cold' or 'node' not in prop(f):continue
            a=coords(f)
            dist=norm((a-centre)*m)
            k=dist.argmin()
            if dist[k]>215 or min(k,len(a)-k)<14:continue
            if not any(prop(g)['front_type']=='warm' and norm((coords(g)[[0,-1]]-centre)*m).min()<370 for g in fronts):continue
            node=next(coords(g) for g in fs if prop(g).get('node')==prop(f)['node'] and g['geometry']['type']=='Point')
            if np.array_equal(a[0],node):a=a[::-1];k=len(a)-1-k
            # Terminate on opposite flanks, leaving the minimum clear.
            arms=[]
            for side in (a[:k+1],a[k:][::-1]):
                b=side.copy()
                w=np.linspace(0,1,13)[:,None]
                b[-13:]+=(centre-b[-1])*(w*w*(3-2*w))*.82
                arms.append(smooth(b[:-2],4))
            if not all(safe(b,f) for b in arms):continue
            g=copy.deepcopy(f)
            pp=prop(g)
            for key in ('node','system','joined'):pp.pop(key,None)
            pp.update(track=pp['track']+'-secondary',system=f'wave-{h}-{i}-{j}',secondary=True)
            update(g,arms[0]);update(f,arms[1][::-1])
            fronts.append(g);fs.append(g)
            fs.append(dict(type='Feature',geometry=dict(type='Point',coordinates=centre.tolist()),properties=dict(kind='pressure_center',system=pp['system'],code='B',pressure_hpa=round(float(p[i,j]),1),secondary=True)))
            break
    # Refit junctions after smoothing using three radii in physical space.
    te=gf(data['te'],2)
    for node in [r for r in fs if prop(r)['kind']=='triple_point']:
        q=coords(node)
        m=metric(q)
        group={prop(r)['front_type']:r for r in fronts if prop(r).get('node')==prop(node)['node']}
        arms=[group[t] for t in ('cold','warm','occluded')]
        flip=[np.array_equal(coords(f)[-1],q) for f in arms]
        base=[coords(f)[::-1] if rev else coords(f) for f,rev in zip(arms,flip)]
        best=None
        for east in range(-60,61,20):
            for north in range(-60,61,20):
                shift=np.array([east,north])
                if norm(shift)>65:continue
                origin=(q+shift/m).round(3)
                paths=[]
                for a in base:
                    s=np.r_[0,np.cumsum(norm(np.diff(a,axis=0)*m))]
                    w=np.minimum(1,s/min(360,s[-1]))
                    paths.append((a+(origin-q)*(1-3*w*w+2*w**3)[:,None]).round(3))
                vec=np.array([(a[min(9,len(a)-1)]-origin)*m for a in paths])
                angle=np.arctan2(vec[:,1],vec[:,0])
                arc=(angle-angle[0])%(2*np.pi)
                if not (.4<arc[1]<2.95 and arc[1]+.45<arc[2]<2*np.pi-.45):continue
                phi=angle[0]+np.array([arc[1]/2,-.55,arc[1]+.55])
                rays=np.column_stack([np.cos(phi),np.sin(phi)])
                probes=origin+np.array([160,230,300])[:,None,None]*rays/m
                if ((probes<[x[0],y[0]])|(probes>[x[-1],y[-1]])).any():continue
                temps=val(te,probes)
                contrast=temps.mean(0)[0]-max(temps.mean(0)[1:])
                votes=sum(temps[:,0]>temps[:,1:].max(1)+.5)
                if contrast<.7 or votes<2:continue
                local=np.vstack([a[:7] for a in paths])
                merit=min(contrast,6)+.6*votes+.4*val(conv,local).mean()+.25*val(grad,local).mean()-.00055*norm(shift)**2
                if best and merit<=best[0]:continue
                lines=[LineString(a) for a in paths]
                other=[LineString(coords(r)) for r in fronts if r not in arms]
                if any(not l.is_simple or any(l.crosses(k) or l.overlaps(k) for k in other+lines[:i]) for i,l in enumerate(lines)):continue
                best=merit,origin,paths,contrast,probes[1,0],votes
        if best:
            _,origin,paths,contrast,warm,votes=best
            node['geometry']['coordinates']=origin.tolist()
            prop(node).update(contrast_k=round(contrast,2),warm_sector=warm.round(3).tolist(),thermal_votes=int(votes))
            for f,a,rev in zip(arms,paths,flip):update(f,a[::-1] if rev else a)
        else:
            prop(node)['review']='weak_sector'
    # Reject an unanchored parallel cold branch only on the same broad thermal ridge.
    for f in fronts[:]:
        if prop(f)['front_type']!='cold' or 'node' in prop(f):continue
        a=coords(f)
        if any(np.array_equal(end,v) for end in a[[0,-1]] for r in fronts if r is not f for v in coords(r)[[0,-1]]):continue
        for g in fronts:
            if prop(g)['front_type']!='cold' or 'node' not in prop(g):continue
            b=coords(g)
            m=metric(a.mean(0))
            dist=norm((a[:,None]-b)*m)
            near=dist.min(1)<245
            if near.mean()<.42 or near.sum()<10:continue
            matches=b[dist.argmin(1)]
            delta=np.gradient(a,axis=0)*m
            tangent=np.gradient(b,axis=0)[dist.argmin(1)]*m
            aligned=(delta*tangent).sum(1)/np.maximum(.01,norm(delta)*norm(tangent))
            between=np.linspace(a[near],matches[near],9)
            trough=gf(p,5)-p
            if abs(aligned[near].mean())>.8 and val(grad,between).mean()>2 and val(trough,a).mean()<.3:
                fs.remove(f);fronts.remove(f)
                break
    # Free endpoints only. Search a transverse corridor between unlike branches
    # or from an isolated cold arm towards a low, stopping short of its centre.
    ends={}
    for f in fronts:
        for a in (coords(f),coords(f)[::-1]):ends.setdefault(tuple(a[0]),[]).append((f,a))
    free=[v[0] for v in ends.values() if len(v)==1]
    choices=[]
    for f,a in free:
        if prop(f)['front_type'] not in ('cold','stationary'):continue
        m=metric(a[0])
        for g,b in free:
            if g is f or prop(g)['front_type'] not in ('warm','occluded','stationary'):continue
            distance=norm((b[0]-a[0])*m)
            if prop(g)['front_type']=='occluded' and 80<distance<800 and -12<a[0,0]<8 and 38<a[0,1]<46 and b[0,1]>a[0,1]:
                choices.append((distance,f,a,g,b[0],b))
            if prop(g)['front_type']!='warm':continue
            if 55<distance<1700 and abs(b[0][0]-a[0][0])>abs(b[0][1]-a[0][1]):
                choices.append((distance,f,a,g,b[0],b))
        if prop(f)['front_type']=='cold' and 'node' not in prop(f) and len(a)>18:
            for low in lows:
                distance=norm((low-a[0])*m)
                if 180<distance<650 and low[0]>a[0][0] and low[1]>a[0][1] and a[0][1]>a[-1][1]:
                    choices.append((distance,f,a,None,low+(a[0]-low)*60/distance,None))
    used=set()
    for length,f,a,g,end,b in sorted(choices,key=lambda c:(not (c[3] and prop(c[3])['front_type']=='occluded'),c[0])):
        if id(f) in used or id(g) in used:continue
        m=metric(a[0])
        t=(end-a[0])*m;t/=norm(t)
        def alignment(line,t):
            d=(line[0]-line[min(5,len(line)-1)])*m
            return d@t/max(1,norm(d))
        if g and length>820 and (max(a[0,0],end[0])>-15 or abs(t[0])<.85):continue
        coastal=g and prop(g)['front_type']=='occluded'
        if alignment(a,t)<(-.9 if g is None else -.15) or (g and alignment(b,-t)<-.25):continue
        n=t[::-1]*[-1,1]/m
        z=np.linspace(0,1,max(6,round(length/22)))[:,None]
        off=np.arange(-200,201,20)
        q=(a[0]+z*(end-a[0]))[:,None]+off[None,:,None]*n
        depth=axis(q,t)
        strength=val(grad,q)
        convergence=val(conv,q)
        score=np.clip(depth,-1,1)+.8*np.clip(convergence/2,-1,1)+np.minimum(strength/5,1)-.000022*off**2
        score[((q<[x[0],y[0]])|(q>[x[-1],y[-1]])).any(2)]=-1e5
        delta=abs(off[:,None]-off)/20
        cost=np.where(off==0,0.,1e5)
        back=[]
        for row in score[1:]:
            cand=cost[:,None]+np.where(delta<=1,.28*delta,1e5)
            cost=cand.min(0)-row
            back.append(cand.argmin(0))
        idx=[len(off)//2]
        for r in back[::-1]:idx.append(r[idx[-1]])
        path=smooth(q[np.arange(len(q)),idx[::-1]],min(5 if length>850 else 3,len(q)/6))
        support=(axis(path,t)>.1)|(val(conv,path)>.45)
        thermal=val(grad,path)
        long_ocean=g and length>850 and max(a[0,0],end[0])<-15 and abs(t[0])>.85 and thermal.mean()>5 and support.mean()>.52 and np.min(g1(thermal,3))>2
        if (length>820 and not long_ocean) or (not long_ocean and g and length>300 and support.mean()<.8) or (not g and val(conv,path).mean()<.5) or support.mean()<.48 or thermal.mean()<1.8 or (thermal>1.5).mean()<.45 or not safe(path):continue
        if any(norm((path-low)*m).min()<120 for low in lows if norm((end-low)*m)>100):continue
        if not g and np.mean(np.diff(val(p,path))<0)<.55:continue
        link=dict(type='Feature',geometry=dict(type='LineString'),properties=dict(kind='front',front_type='stationary',experimental=True,track=f'link-{h}-{len(fronts)}',side=None,transition_candidate=True))
        update(link,path)
        fronts.append(link);fs.append(link);used.add(id(f))
        if g:used.add(id(g))
    # Redirect a short transition ending beside an aligned Iberian cold front.
    for f in fronts:
        if prop(f)['front_type']!='stationary' or 'node' in prop(f):continue
        a=coords(f)
        if norm((a[-1]-a[0])*metric(a[0]))>210:continue
        for b in (a,a[::-1]):
            if not any(prop(r)['front_type']=='warm' and tuple(b[0]) in map(tuple,coords(r)[[0,-1]]) for r in fronts):continue
            if len(ends.get(tuple(b[-1]),[]))!=1:continue
            m=metric(b[0])
            for g,c in free:
                if prop(g)['front_type']!='cold' or not (-21<c[0,0]<6 and 36<c[0,1]<46):continue
                chord=(c[0]-b[0])*m
                if not 60<norm(chord)<260:continue
                z=np.linspace(0,1,16)[:,None]
                v1=(b[0]-b[1])*m
                v2=(c[4]-c[0])*m
                reach=norm(chord)*.32/m
                p1=b[0]+reach*v1/max(.01,norm(v1))
                p2=c[0]-reach*v2/max(.01,norm(v2))
                path=(1-z)**3*b[0]+3*z*(1-z)**2*p1+3*z*z*(1-z)*p2+z**3*c[0]
                t=chord/norm(chord)
                if (val(grad,path).mean()>2.2 and (val(conv,path).mean()>.2 or axis(path,t).mean()>.1)
                    and (c[4]-c[0])*m@t>0 and safe(path,f)):
                    update(f,path)
                    prop(f)['redirected']=True
                    break
    fs.extend(bands(x,y,data,data['rain'],fs))
    chart['features']=fs
    chart['properties']['version']=8
