"""Experimental frontal topology. All distance thresholds are in kilometres."""
import itertools
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.optimize import linear_sum_assignment
from shapely.geometry import LineString


def scale(q):
    return np.array([111.195*np.cos(np.radians(q[1])), 111.195])


def distance(a, b):
    return np.linalg.norm((a-b)*scale(b), axis=-1)


def coords(f):
    return np.asarray(f["geometry"]["coordinates"], dtype=float)


def point(q, **properties):
    return dict(type="Feature", properties=properties,
                geometry=dict(type="Point", coordinates=q.round(3).tolist()))


def track_lows(lows, previous, step):
    """Match lows one-to-one, using the last displacement as a weak prior."""
    old = [f for f in previous if f["properties"].get("code")=="B"]
    for i,f in enumerate(lows):
        f["properties"]["system"] = f"B{step:03d}-{i+1}"
    if not old or not lows:
        return
    costs = np.full((len(lows), len(old)+len(lows)), 1350.)
    for j,g in enumerate(old):
        prop = g["properties"]
        predicted = coords(g) + .55*np.array(prop.get("motion_deg",[0,0]))
        for i,f in enumerate(lows):
            dp = abs(f["properties"]["pressure_hpa"]-prop["pressure_hpa"])
            if distance(coords(f),coords(g))<1350 and dp<30:
                costs[i,j] = distance(coords(f),predicted)+16*dp
    for i,j in zip(*linear_sum_assignment(costs)):
        if j<len(old) and costs[i,j]<1350:
            lows[i]["properties"].update(system=old[j]["properties"]["system"],
                motion_deg=(coords(lows[i])-coords(old[j])).round(3).tolist())


def connect(features, previous, step, x, y, pressure, theta, u, v):
    lows = [f for f in features if f["properties"].get("code")=="B"]
    fronts = [f for f in features if f["properties"]["kind"]=="front"]
    track_lows(lows,previous,step)
    if not lows:
        return
    te = gaussian_filter(theta,2)
    trough = gaussian_filter(pressure,5)-pressure
    gy,gx = np.gradient(te,y,x)
    strength = np.hypot(gy,gx/np.cos(np.radians(y[:,None])))/1.11195

    def field(z, q):
        return map_coordinates(z,[(q[...,1]-y[0])/(y[1]-y[0]),
                                  (q[...,0]-x[0])/(x[1]-x[0])],order=1,mode="nearest")

    anchors = [coords(f) for f in lows]
    old_nodes = {f["properties"]["system"]:coords(f) for f in previous
                 if f["properties"]["kind"]=="triple_point"}
    ends = {k:[] for k in ("cold","warm","occluded")}
    occupied = {}
    for i,f in enumerate(fronts):
        a = coords(f)
        prop = f["properties"]
        nearest = np.array([distance(a,c).min() for c in anchors])
        if nearest.min()<1300:
            prop["system"] = lows[nearest.argmin()]["properties"]["system"]
        for reverse in [False,True]:
            b = a[::-1] if reverse else a
            occupied.setdefault(tuple(b[0]),[]).append(i)
            if prop["front_type"] in ends and len(b)>=7:
                ends[prop["front_type"]].append((i,reverse,b))
                # A thermal ridge may run beyond a junction along the occlusion.
                if prop["front_type"]=="cold":
                    for k in range(4,min(18,len(b)//2),4):
                        ends["cold"].append((i,reverse,b[k:]))

    def sector(q, arms):
        # The warm sector lies counterclockwise from the cold to the warm arm.
        vectors = np.array([(a[min(9,len(a)-1)]-q)*scale(q) for a in arms])
        angles = np.arctan2(vectors[:,1],vectors[:,0])
        arc = (angles-angles[0])%(2*np.pi)
        if not .40<arc[1]<2.95:
            return
        if len(arms)==3 and not arc[1]+.45<arc[2]<2*np.pi-.45:
            return
        phi = angles[0]+np.array([arc[1]/2,-.55,arc[1]+.55])
        rays = np.column_stack((np.cos(phi),np.sin(phi)))
        probes = q+np.array([160,230,300])[:,None,None]*rays/scale(q)
        if np.any((probes<[x[0],y[0]])|(probes>[x[-1],y[-1]])):
            return
        temps = field(te,probes).mean(axis=0)
        contrast = temps[0]-max(temps[1:])
        if contrast<.7:
            return
        return float(contrast), probes[1,0]

    candidates = []
    for cold,warm in itertools.product(ends["cold"],ends["warm"]):
        c,w = cold[2][0],warm[2][0]
        if distance(c,w)>570:
            continue
        for occlusion in [*ends["occluded"],None]:
            triple = occlusion is not None
            group = [cold,warm]+([occlusion] if triple else [])
            pts = np.array([a[0] for _,_,a in group])
            # A very short stationary connector may be replaced by a warm
            # wave only when it already links precisely these two endpoints.
            connector = None
            if not triple:
                for m,f in enumerate(fronts):
                    edge = coords(f)
                    if (f["properties"]["front_type"]=="stationary" and len(edge)<=8 and
                            {tuple(edge[0]),tuple(edge[-1])}=={tuple(c),tuple(w)}):
                        connector = m
                        break
            if connector is None and any(len(occupied.get(tuple(t),[]))>1 for t in pts):
                continue
            trimmed = len(coords(fronts[cold[0]]))-len(cold[2])
            if trimmed and (not triple or len(occupied[tuple(coords(fronts[cold[0]])[-1 if cold[1] else 0])])>1):
                continue
            centre = pts.mean(axis=0)
            if distance(pts,centre).max()>(355 if triple else 180):
                continue
            if triple:
                o = occlusion[2]
                # The occluded arm must lead back towards the parent low.
                idx = np.argmin([distance(o,c0).min()+.15*distance(centre,c0) for c0 in anchors])
            else:
                idx = np.argmin([distance(centre,c0) for c0 in anchors])
            low = anchors[idx]
            system = lows[idx]["properties"]["system"]
            if distance(centre,low)>(1150 if triple else 410):
                continue
            if triple and (distance(o,low).min()>520 or distance(o,low).min()+70>distance(centre,low)):
                continue
            prior = old_nodes.get(system)
            if prior is not None:
                prior = prior + lows[idx]["properties"].get("motion_deg",[0,0])

            for shift in itertools.product(range(-100,101,50),repeat=2):
                q = (centre+np.array(shift)/scale(centre)).round(3)
                gaps = distance(pts,q)
                if gaps.max()>(345 if triple else 190) or distance(q,low)>1200:
                    continue
                therm = sector(q,[a for _,_,a in group])
                if therm is None:
                    continue
                contrast,inside = therm

                samples = np.linspace(pts,q,9,axis=0)
                grad = field(strength,samples)
                depth = field(trough,samples)
                if np.any((grad.mean(axis=0)<2.1)&(depth.mean(axis=0)<.18)):
                    continue
                if any(np.linalg.norm((a[5]-q)*scale(q))+35<g for (_,_,a),g in zip(group,gaps)):
                    continue
                score = (gaps.mean()+.35*gaps.max()-10*min(contrast,7)
                         -25*np.clip(depth.mean(),-1,1)-5*grad.mean())
                score += 4*trimmed
                if prior is not None:
                    score += (.24 if triple else .08)*min(distance(q,prior),750)
                if triple:
                    # Prefer convergence near the junction and pressure troughs on all arms.
                    ring=q+np.array([[75,0],[-75,0],[0,75],[0,-75]])/scale(q)
                    east,west,_,_=field(u,ring)
                    _,_,north,south=field(v,ring)
                    score += 5*np.clip(east-west+north-south,-10,10)
                    score -= 35*np.clip(depth.mean(axis=0).min(),-.8,.8)
                candidates.append((not triple,score,q,inside,contrast,group,system,connector))

    # A two-arm transition does not establish a triple point. Retain the
    # thermal boundary even if the remaining arm cannot be diagnosed.
    for arm in ("cold","warm"):
        for branch,occ in itertools.product(ends[arm],ends["occluded"]):
            i,reverse,a = branch
            if len(a)!=len(coords(fronts[i])):
                continue
            b = occ[2]
            gap = distance(a[0],b[0])
            if gap>215 or any(len(occupied[tuple(t)])>1 for t in (a[0],b[0])):
                continue
            q = ((a[0]+b[0])/2).round(3)
            idx = np.argmin([distance(b,c).min() for c in anchors])
            if distance(b,anchors[idx]).min()>520 or distance(q,anchors[idx])>1200:
                continue
            # The outgoing arms must diverge, not double back together.
            ta,tb = [(z[6]-q)*scale(q) for z in (a,b)]
            if ta@tb>0 or min(np.linalg.norm(ta),np.linalg.norm(tb))<gap*.5:
                continue
            bridge = np.linspace(a[0],b[0],10)
            if field(strength,bridge).mean()<2.3 and field(trough,bridge).mean()<.2:
                continue
            candidates.append((2,gap,q,None,None,[branch,occ],lows[idx]["properties"]["system"],None))

    used = set()
    for pair,score,q,inside,contrast,group,system,connector in sorted(candidates,key=lambda c:c[:2]):
        ids = {i for i,_,_ in group}
        if used & ids:
            continue
        updated = {}
        for i,reverse,a in group:
            # Approach along the retained branch tangent. A bounded control
            # point avoids hooks when the original thermal ridge overshoots.
            k = min(9 if pair==0 else 5, len(a)//2, len(a)-3)
            metric = scale(q)
            tangent = (a[k+2]-a[k])*metric
            tangent /= max(1e-8,np.linalg.norm(tangent))
            chord = (a[k]-q)*metric
            control = a[k]-.43*np.linalg.norm(chord)*tangent/metric
            if np.dot(tangent,chord)<0:
                control = .5*(a[k]+q)
            n = max(4,int(distance(a[k],q)/20))
            t = np.linspace(0,1,n+1)[:-1,None]
            curve = (1-t)**2*q+2*t*(1-t)*control+t*t*a[k]
            path = np.vstack((curve,a[k:])).round(3)
            updated[i] = path[::-1] if reverse else path
        lines = [LineString(updated.get(i,coords(f))) for i,f in enumerate(fronts)]
        if any(not lines[i].is_simple or any(
                lines[i].crosses(line) or lines[i].overlaps(line)
                for j,line in enumerate(lines) if i!=j and lines[i].intersects(line))
               for i in ids):
            continue
        if connector is not None:
            features.remove(fronts[connector])
        used |= ids
        kind = ("triple_point","warm_wave","transition")[int(pair)]
        node = f"{system}-{step:03d}-{min(ids)}"
        info = {}
        if inside is not None:
            info.update(warm_sector=inside.round(3).tolist(),contrast_k=round(contrast,2))
        features.append(point(q,kind=kind,system=system,node=node,experimental=True,**info))
        for i,a in updated.items():
            f = fronts[i]
            f["geometry"]["coordinates"] = a.tolist()
            dx,dy = (np.gradient(a,axis=0)*scale(q)).T
            flow = (-dy*field(u,a)+dx*field(v,a))/np.maximum(np.hypot(dx,dy),1.e-6)
            f["properties"].update(node=node,system=system,normal_wind_ms=flow.round(2).tolist(),
                                   side="left" if np.median(flow)>=0 else "right")

    # A long trailing cold front can overlap the short branch of a junction.
    # Fuse only same-system, co-directed sections with sustained overlap.
    for i in sorted(used):
        f = fronts[i]
        prop = f["properties"]
        if prop["front_type"]!="cold":
            continue
        node = next(coords(g) for g in features if g["properties"].get("node")==prop["node"]
                    and g["geometry"]["type"]=="Point")
        a = coords(f)
        if np.array_equal(a[0],node):
            a = a[::-1]
        metric = scale(node)
        for j,g in enumerate(fronts):
            if (j in used or g["properties"].get("system")!=prop["system"] or
                    g["properties"]["front_type"]!="cold"):
                continue
            b = coords(g)
            if distance(b[0],node)<distance(b[-1],node):
                b = b[::-1]
            if len(occupied[tuple(b[-1])])!=1 or len(b)<12:
                continue
            distances = np.linalg.norm((a[:,None]-b)*metric,axis=2)
            matches = distances.argmin(axis=1)
            aligned = np.where(distances.min(axis=1)<85)[0]
            if len(aligned)<5 or aligned[0]>2 or matches[aligned[-1]]<len(b)-6:
                continue
            k = aligned[len(aligned)//2]
            m = matches[k]
            if k<2 or k+3>=len(a) or m<4 or m+2>=len(b):
                continue
            da,db = (a[k+2]-a[k-2])*metric,(b[m+2]-b[m-2])*metric
            if da@db < .65*np.linalg.norm(da)*np.linalg.norm(db):
                continue
            t = np.linspace(0,1,7)[:,None]
            bridge = (1-t)**2*b[m-3]+t*(1-t)*(b[m]+a[k])+t*t*a[k+3]
            if field(strength,bridge).mean()<2.5 and field(trough,bridge).mean()<.15:
                continue
            joined = np.vstack((b[:m-3],bridge,a[k+4:])).round(3)
            line = LineString(joined)
            if not line.is_simple or any(line.crosses(shape) or line.overlaps(shape)
                    for shape in (LineString(coords(other)) for other in fronts if other not in (f,g))):
                continue
            dx,dy = (np.gradient(joined,axis=0)*metric).T
            flow = (-dy*field(u,joined)+dx*field(v,joined))/np.maximum(np.hypot(dx,dy),1.e-6)
            f["geometry"]["coordinates"] = joined.tolist()
            prop.update(normal_wind_ms=flow.round(2).tolist(),joined=True,
                        side="left" if np.median(flow)>=0 else "right")
            features.remove(g)
            used.add(j)
            break

    for i,f in enumerate(fronts):
        a = coords(f)
        prop = f["properties"]
        if i in used or prop["front_type"]!="cold":
            continue
        attached = any(len(occupied[tuple(t)])>1 for t in a[[0,-1]])
        near = min(distance(a,c).min() for c in anchors)<400
        if attached or near:
            continue
        prop["isolated"] = True
        boundary = np.any((a<=[x[0]+.3,y[0]+.3])|(a>=[x[-1]-.3,y[-1]-.3]))
        if not boundary and field(strength,a).mean()<4 and field(trough,a).mean()<.15:
            features.remove(f)

    # Propagate branch identities only for matching type and parent system.
    prev = [f for f in previous if f["properties"]["kind"]=="front" and
            "system" in f["properties"]]
    active = [f for f in features if f["properties"]["kind"]=="front"]
    motion = {f["properties"]["system"]:np.asarray(f["properties"].get("motion_deg",[0,0]))
              for f in lows}
    cost = np.full((len(active),len(prev)+len(active)),550.)
    for i,f in enumerate(active):
        prop = f["properties"]
        prop["track"] = f"F{step:03d}-{i+1}"
        for j,g in enumerate(prev):
            before = g["properties"]
            if (prop.get("system")!=before["system"] or
                    prop["front_type"]!=before["front_type"]):
                continue
            a = coords(f)
            b = coords(g)+motion[prop["system"]]
            diff = (a[:,None]-b)*scale(a.mean(axis=0))
            dist = np.linalg.norm(diff,axis=2)
            cost[i,j] = .5*(np.median(dist.min(axis=0))+np.median(dist.min(axis=1)))
    for i,j in zip(*linear_sum_assignment(cost)):
        if j<len(prev) and cost[i,j]<550:
            active[i]["properties"]["track"] = prev[j]["properties"]["track"]
