"""Publish independent AUTO series. No network access in the calculation."""
import datetime as dt
import json
import tempfile
from pathlib import Path

import numpy as np
import shapely as sh
import avisos_recovery as r
import avisos_v16d as v
import avisos_distritos as district
from avisos_geo import features as geography_features, FIRST_ISLAND

MODELS = {"IFS":"ifs", "GFS":"gfs", "ICON":"icon", "AIFS":"aifs-single"}
ISLAND_MODELS = ("IFS", "GFS", "ICON")
REGIONS = {"B":"PT", "acores":"Açores", "madeira":"Madeira"}
HOUR = dt.timedelta(hours=1)
parse = dt.datetime.fromisoformat


def island_signals(model, area, footprints=None):
    if model == "IFS":
        f, p, q = v.ifs(area)
        def conv(h):
            a, b = v.load("ifs",h,area), v.load("ifs",h+3,area)
            return ((a["mucape"] >= 200) & (b["tp"]-a["tp"] >= 2)
                    & (np.maximum(a["tprate"],b["tprate"]) >= 2))
    elif model == "ICON":
        def icon(h):
            return v.load("icon", h, area)
        f = icon(6)
        p, q = v.hourly(f["x"], np.diff([icon(h)["TOT_PREC"] for h in range(6,55)], axis=0))
        def conv(h):
            # Same three-hour convective test as mainland ICON.
            rain = np.diff([icon(i)["RAIN_CON"] for i in range(h,h+4)], axis=0).clip(0)
            return (icon(h)["CAPE_ML"] >= 200) & (rain.sum(0) >= 2) & (rain.max(0) >= 1)
    elif model == "GFS":
        def g(h):
            return v.load("gfs",h,area)
        f = g(6)
        p,q = v.hourly(f["x"], np.diff([g(h)["APCP"] for h in range(6,55)],axis=0))
        def conv(h):
            return ((g(h)["CAPE"] >= 200) & (g(h+3)["ACPCP"]-g(h)["ACPCP"] >= 2)
                    & (np.max([g(i)["PRATE"] for i in range(h,h+4)],0) >= 1))
    else:
        raise ValueError("Modelo insular inválido")
    points = sh.points(*v.project(f["x"],f["y"]))
    masks = [sh.distance(zone,points) <= 20000 for zone in v.zones.values()]
    if not all(mask.any() for mask in masks):
        raise ValueError("Cobertura insular incompleta")
    def peak(a):
        return np.stack([a[:,mask].max(1) for mask in masks],1)
    # Spatial support at 80% in at least two cells within the existing buffer.
    def supported(a, threshold):
        return np.stack([(a[:,mask] >= .8*threshold).sum(1)>=2 for mask in masks],1)
    convection=np.stack([conv(h) for h in v.H])
    if footprints is not None:
        x,y=f["x"],f["y"]
        if model=="ICON":
            cells=sh.get_parts(sh.voronoi_polygons(sh.multipoints(points),ordered=True))
            cells=sh.intersection(cells,sh.buffer(points,10500))
        else:
            cells=v.proj(sh.box(x-.125,y-.125,x+.125,y+.125))
        footprints.update(district.rain(REGIONS[area],cells,rain_hits(p,q,area=="acores"),convection))
    return (peak(p),peak(q),peak(convection),
            supported(p,21),supported(q,41),supported(p,40),supported(q,60))


def rain_hits(p,q,az):
    limit=25 if az else 30
    return np.maximum((p>=10)*1+(p>=21)+(p>40), (q>=limit)*1+(q>=41)+(q>60))


def island_levels(signals, az):
    p,q,votes,*support = [np.stack(column) for column in zip(*signals)]
    limit = 25 if az else 30
    hits = rain_hits(p,q,az)
    if len(signals)==1:
        return v.final(np.maximum(hits[0],votes[0]),p,q,True,az)
    if len(signals)==3:
        # Apply the existing pair rule before taking the strongest confirmed
        # result. Persistence and spatial support must hold for the same pair.
        return np.maximum.reduce([island_levels([signals[i], signals[j]], az)
                                  for i,j in ((0,1),(0,2),(1,2))])
    if len(signals)!=2:
        raise ValueError("Número inválido de modelos insulares")
    # Match the weaker vote within one neighbouring 3h interval.
    base = np.maximum(hits.max(0)>0, np.maximum(np.minimum(hits[0],v.ext(hits[1])),
                                              np.minimum(hits[1],v.ext(hits[0]))))
    near = (p>=8).all(0) | (q>=.8*limit).all(0) | votes.all(0)
    base = np.maximum(base,near)
    for level,h,s in [(2,21,41),(3,40,60)]:
        def promote(a,threshold,spread):
            ok = (a.max(0)>=1.2*threshold) & (a.min(0)>=.8*threshold) & spread.any(0)
            adjacent = np.zeros_like(ok)
            adjacent[1:] |= ok[:-1]
            adjacent[:-1] |= ok[1:]
            return ok & adjacent
        i = 2*(level-2)
        raised = promote(p,h,support[i]) | promote(q,s,support[i+1])
        base = np.where(raised,np.maximum(base,level),base)
    # As on the mainland, extending orange/red needs both contributors.
    return v.final(base,p,q,False,az)


def levels(area, signals):
    if area!="B":
        return island_levels(list(signals.values()),area=="acores")
    if len(signals)==1:
        a,b = list(signals.values())[0]
        return v.final(np.where(a[2],np.maximum(b[0],b[1]),np.maximum(a[0],a[1])),
                       a[3][None],a[4][None],True)
    near,move,p,q,_ = v.combine({m:s[0] for m,s in signals.items()})
    far = v.combine({m:s[1] for m,s in signals.items()})[0]
    return v.final(np.where(move,far,near),p,q)


def cohort(runs, area):
    if not runs:
        return {}
    newest=max(runs.values())
    selected={m:t for m,t in runs.items() if newest-t<=6*HOUR}
    return selected if len(selected)>=(3 if area=="B" else 2) else {}


def series(area,ids,runs,signals,footprints=None):
    start,end=max(runs.values()),min(runs.values())
    if not set(runs).issubset(signals):
        raise ValueError("Sinais ausentes")
    if start-end not in (0*HOUR,6*HOUR):
        raise ValueError("Ciclos incompatíveis")
    length=15-int((start-end)/HOUR)//3
    aligned={}
    for m,t in runs.items():
        offset=int((start-t)/HOUR)//3
        data=signals[m]
        if area=="B":
            aligned[m]=[tuple(a[offset:offset+length] for a in radius) for radius in data]
        else:
            aligned[m]=tuple(a[offset:offset+length] for a in data)
    result=levels(area,aligned)
    if result.shape!=(length,len(ids)) or not np.isin(result,[0,1,2,3]).all():
        raise ValueError("Níveis ou cobertura inválidos")
    view=dict(runs={m:t.isoformat() for m,t in runs.items()},
                times=[(start+(9+3*i)*HOUR).isoformat() for i in range(length)],
                values={str(k):row.astype(int).tolist() for k,row in zip(ids,result.T)})
    # Peaks in the existing evaluation neighbourhood. Never derive a level from these.
    for i, field in enumerate(("mm1", "mm6")):
        peak=np.maximum.reduce([s[0][3+i] if area=="B" else s[i] for s in aligned.values()])
        view[field]={str(k):row.astype(float).round(1).tolist() for k,row in zip(ids,peak.T)}
    if footprints is not None:
        district.apply(view,REGIONS[area],[(footprints[m],int((start-t)/HOUR)//3) for m,t in runs.items()])
    return view


def signals_for(root,cycle,model,area,features,footprints):
    name=MODELS[model]
    res=next(res for m,res,_ in r.MODELS if m==name and
             (m!="ifs" or area in r.areas(m,res)))
    tasks=[t for t in r.tasks(cycle) if (t.model,t.res)==(name,res)]
    if not tasks or not all(t.path(root,area).is_file() for t in tasks):
        return None
    with tempfile.TemporaryDirectory() as tmp:
        r.assemble(root,Path(tmp),cycle,(name,res,area))
        v.configure(tmp,r.stamp(cycle),area,features)
        if area=="B":
            return [v.calc(20000,model,footprints),v.calc(30000,model)]
        return island_signals(model,area,footprints)


def previous_views(old,area,ids):
    if old.get("version") in (17,19):
        return dict(old["regions"][REGIONS[area]])
    result={}
    for model,rows in old["models"].items():
        if all(str(i) in rows for i in ids):
            result[model]=dict(runs={model:old["run"]},times=old["times"],
                               values={str(i):rows[str(i)] for i in ids})
    if area=="B":
        result["combined"]=dict(runs={m:old["run"] for m in MODELS},times=old["times"],
                                values={str(i):old["values"][i] for i in ids})
    return result


def publish(root,cycles,old,status):
    if not cycles or not (old.get("models") or old.get("regions")):
        return
    features=geography_features()
    regions={}
    changed=False
    for area,label in REGIONS.items():
        ids=[i for i,f in enumerate(features) if v.region(f)==area]
        views=regions[label]=previous_views(old,area,ids)
        signals,runs,footprints={},{},{}
        for model in MODELS if area=="B" else ISLAND_MODELS:
            prior=views.get(model,{}).get("runs",{}).get(model)
            cache=root/"signals21"/f"{area}-{model}.npz"
            if cache.exists():
                try:
                    with np.load(cache,allow_pickle=False) as z:
                        t=parse(z["run"].item())
                        data=tuple(z[str(i)] for i in range(len(z.files)-2))
                        land=json.loads(z["land"].item())
                    if (t.isoformat()==prior and views[model].get("districtPolicy")==21
                            and data[0].shape[-1]==len(ids)
                            and set(land)==set(district.districts(label))):
                        footprints[model]=land
                        signals[model]=[data[:6],data[6:]] if area=="B" else data
                        runs[model]=t
                        if "mm1" not in views[model]:
                            views[model]=series(area,ids,{model:t},{model:signals[model]},{model:land})
                            changed=True
                except r.CACHE_ERRORS:
                    pass
            for t in sorted(cycles,reverse=True):
                if prior and (t<parse(prior) or (model in runs and t==parse(prior))):
                    break
                try:
                    land={}
                    data=signals_for(root,t,model,area,features,land)
                    if data is None:
                        status.setdefault("incomplete",{}).setdefault(label,{}).setdefault(model,[]).append(t.isoformat())
                        continue
                    entry=series(area,ids,{model:t},{model:data},{model:land})
                    flat=[a for radius in data for a in radius] if area=="B" else data
                    r.atomic_npz(cache,run=t.isoformat(),land=json.dumps(land),**{str(i):a for i,a in enumerate(flat)})
                    signals[model],runs[model],footprints[model]=data,t,land
                    changed |= views.get(model)!=entry
                    views[model]=entry
                    break
                except Exception as exc:
                    status.setdefault("errors_v17",{})[f"{area}/{model}/{r.stamp(t)}"]=str(exc)
        selected=cohort(runs,area)
        previous=views.get("combined",{}).get("runs",{})
        if selected and (not previous or max(selected.values())>=max(map(parse,previous.values()))):
            stamps={m:t.isoformat() for m,t in selected.items()}
            if (stamps!=previous or "mm1" not in views.get("combined",{}) or views.get("combined",{}).get("districtPolicy")!=21 or set(views.get("combined",{}).get("values",{}))!=set(map(str,ids))) and (not previous or max(stamps.values())>max(previous.values())
                                     or all(m in stamps and stamps[m]>=t for m,t in previous.items())):
                views["combined"]=series(area,ids,selected,signals,footprints)
                changed=True
        status.setdefault("coverage",{})[label]={k:v["runs"] for k,v in views.items()}
    if changed:
        latest=max(t for views in regions.values() for entry in views.values() for t in entry["runs"].values())
        return dict(version=19,run=latest,regions=regions,
                    recovery_floor=old.get("recovery_floor",old["run"]))


def validate(data,old):
    features=geography_features()
    if parse(data["run"])<parse(old["run"]):
        raise ValueError("Regressão AUTO")
    for area,label in REGIONS.items():
        ids=[i for i,f in enumerate(features) if v.region(f)==area]
        previous=previous_views(old,area,ids)
        views=data["regions"][label]
        if not previous.keys()<=views.keys():
            raise ValueError("Perda de série")
        for model,item in views.items():
            runs={m:parse(t) for m,t in item["runs"].items()}
            if not runs or any(t.utcoffset()!=dt.timedelta(0) or t.hour%6 or t.minute or t.second or t.microsecond for t in runs.values()):
                raise ValueError("Ciclo inválido")
            if not set(runs).issubset(MODELS if area=="B" else ISLAND_MODELS):
                raise ValueError("Modelo fora da região")
            if model=="combined":
                if cohort(runs,area)!=runs:
                    raise ValueError("Consenso inválido")
            elif set(runs)!={model}:
                raise ValueError("Modelo incoerente")
            start=max(runs.values())
            if model in previous and start<max(map(parse,previous[model]["runs"].values())):
                raise ValueError("Regressão regional")
            times=[(start+h*HOUR).isoformat() for h in range(9,54,3)
                   if start+h*HOUR<=min(runs.values())+51*HOUR]
            keys=set(item["values"])
            expected=set(map(str,ids))
            # Old fully validated views may survive until their next ordinary cycle.
            # Never reinterpret their positions or accept incomplete new output.
            retained=(item==previous.get(model) and keys=={k for k in expected if int(k)<FIRST_ISLAND})
            if times!=item["times"] or (keys!=expected and not retained):
                raise ValueError("Cobertura inválida")
            for row in item["values"].values():
                if len(row)!=len(times) or any(type(n)!=int or not 0<=n<=3 for n in row):
                    raise ValueError("Níveis inválidos")
