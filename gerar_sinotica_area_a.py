#!/usr/bin/env python3
"""Build the eight Area A synoptic charts from the selected IFS 0.25 cycle."""
import json, os, tempfile
from pathlib import Path
from datetime import datetime, timezone, timedelta
import numpy as np
from scipy.ndimage import gaussian_filter, maximum_filter, minimum_filter
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from ecmwf.opendata import Client
from eccodes import codes_grib_new_from_file, codes_get, codes_get_array, codes_release
from meteofox_domains import AREA_A

BOUNDS = (*AREA_A[:3], 65) if os.getenv("MF_NORTH_REVIEW") else AREA_A

STEPS=(0,12,24,36,48,60,72,84)
OUT=Path(os.environ.get("METEOFOX_SYNOPTIC_OUT","public/data/fronts"))

def read(path, names, level_type, level=None):
    found={}
    with open(path,"rb") as stream:
        while True:
            gid=codes_grib_new_from_file(stream)
            if gid is None: break
            try:
                name=str(codes_get(gid,"shortName"))
                if name not in names or str(codes_get(gid,"typeOfLevel"))!=level_type: continue
                if level is not None and int(codes_get(gid,"level"))!=level: continue
                nx=int(codes_get(gid,"Ni")); ny=int(codes_get(gid,"Nj"))
                lat=codes_get_array(gid,"latitudes").reshape(ny,nx)
                lon=codes_get_array(gid,"longitudes").reshape(ny,nx)
                val=codes_get_array(gid,"values").reshape(ny,nx).astype(float)
                lon=np.where(lon>180,lon-360,lon)
                west,east,south,north=BOUNDS
                rows=np.flatnonzero((lat[:,0]>=south-1e-6)&(lat[:,0]<=north+1e-6))
                cols=np.flatnonzero((lon[0,:]>=west-1e-6)&(lon[0,:]<=east+1e-6))
                rows=rows[np.argsort(lat[rows,0])]; cols=cols[np.argsort(lon[0,cols])]
                x=lon[0,cols]; y=lat[rows,0]; data=val[np.ix_(rows,cols)]
                unit=str(codes_get(gid,"units"))
                if name=="msl":
                    if unit=="Pa": data=data/100
                    elif unit!="hPa": raise ValueError("Unidade msl: "+unit)
                elif name=="t" and unit=="K": data=data-273.15
                elif name=="r" and unit!="%": raise ValueError("Unidade r: "+unit)
                found[name]=(x.copy(),y.copy(),data.copy())
            finally: codes_release(gid)
    if set(found)!=set(names): raise RuntimeError(f"Campos em falta {set(names)-set(found)} em {path}")
    x,y,_=next(iter(found.values()))
    for name,(xx,yy,_) in found.items():
        if not np.array_equal(x,xx) or not np.array_equal(y,yy): raise RuntimeError("Grelhas incompatíveis")
    return x,y,{k:v[2] for k,v in found.items()}

def contours(x,y,z,levels):
    fig,ax=plt.subplots()
    cs=ax.contour(x,y,z,levels=levels)
    out=[]
    for level,segs in zip(cs.levels,cs.allsegs):
        for seg in segs:
            if len(seg)>=4: out.append((float(level),seg.copy()))
    plt.close(fig)
    return out

def theta_e(p, pressure=850):
    """Bolton (1980), pressure in hPa, T in °C, RH in percent."""
    t = p["t"]
    tk = t + 273.15
    e = 6.112 * np.exp(17.67*t/(243.5+t)) * np.clip(p["r"], 1, 100)/100
    r = 0.622*e/(pressure-e)
    log_ratio = np.log(e/6.112)
    td = 273.15 + 243.5*log_ratio/(17.67-log_ratio)
    tl = 56 + 1/(1/(td-56) + np.log(tk/td)/800)
    theta_l = tk*(1000/(pressure-e))**0.2854 * (tk/tl)**(0.28*r)
    return theta_l*np.exp((3036/tl-1.78)*r*(1+0.448*r))


def front_axes(x, y, p, low, sp, msl, high):
    """Experimental ridges of |grad theta-e|, classified by normal wind."""
    from scipy.ndimage import map_coordinates
    scale = np.cos(np.deg2rad(y[:, None]))

    def gradient(field):
        gy, gx = np.gradient(field, y, x)
        return gx/(111195*scale), gy/111195

    from scipy.ndimage import binary_closing, distance_transform_edt
    te = gaussian_filter(theta_e(p), 2)
    low_te = gaussian_filter(theta_e(low, 925), 2)
    # Use 925 hPa over ocean and low terrain, transition to 850 over uplands.
    blend = gaussian_filter(np.clip((sp-92500)/3000, 0, 1), 2)
    def mix(a,b):
        return a + .6*blend*(b-a)
    u, v = (mix(p[k],low[k]) for k in ("u","v"))
    vort = gaussian_filter(gradient(v)[0]-gradient(u)[1], 2)
    convergence = -gaussian_filter(gradient(u)[0]+gradient(v)[1], 2)
    occupied = np.zeros(te.shape, bool)

    def spans(seg, valid, km, gap):
        valid = binary_closing(valid, structure=np.ones(gap), border_value=0) | valid
        for part in np.split(np.arange(len(seg)), np.flatnonzero(np.diff(valid))+1):
            if len(part)<6 or not valid[part[0]]:
                continue
            delta = np.diff(seg[part],axis=0)
            east = delta[:,0]*np.cos(np.deg2rad(seg[part[:-1],1]))
            north = delta[:,1]
            if np.hypot(east,north).sum()*111.195 >= km:
                yield part, east, north

    def indices(seg):
        return np.array([np.interp(seg[:,1],y,np.arange(len(y))),
                         np.interp(seg[:,0],x,np.arange(len(x)))])

    # Occlusion candidates: elevated warm tongues wrapped around a low.
    # Require colder air on BOTH radial flanks and cyclonic shear nearby.
    lows = (msl == minimum_filter(msl, size=33)) & (msl < 1000)
    lows[:3] = lows[-3:] = False
    lows[:,:3] = lows[:,-3:] = False
    if lows.any():
        iy, ix = np.indices(te.shape)
        _, nearest = distance_transform_edt(~lows, sampling=(1,.67), return_indices=True)
        ry = (y[iy]-y[nearest[0]])*111.195
        rx = (x[ix]-x[nearest[1]])*scale*111.195
        radius = np.maximum(1,np.hypot(rx,ry))
        rx, ry = rx/radius, ry/radius
        # Include the elevated part of the warm conveyor near mature lows.
        elevated = .45*te + .55*gaussian_filter(theta_e(high,700), 2)
        gx, gy = gradient(elevated)
        ridge = gx*rx+gy*ry
        di = 150*ry/(111.195*np.diff(y).mean())
        dj = 150*rx/(111.195*scale*np.diff(x).mean())
        def flank(field, sign):
            return map_coordinates(field,[iy+sign*di,ix+sign*dj],order=1,mode="nearest")
        contrast = elevated - np.maximum(flank(elevated,1),flank(elevated,-1))
        lift = contrast - (low_te - np.maximum(flank(low_te,1),flank(low_te,-1)))
        shear = maximum_filter(vort, size=7)
        humidity = gaussian_filter(np.maximum(p["r"], high["r"]),2)
        for _,seg in contours(x,y,ridge,[0]):
            ij = indices(seg)
            def at(field):
                return map_coordinates(field,ij,order=1)
            inner = (at(radius)<510)&(at(msl)<990)
            valid = ((at(radius)>65)&(at(radius)<850)&(at(contrast)>np.where(inner,.45,1.1))&
                     (at(lift)>np.where(inner,-3,-1))&(at(shear)>3e-5)&(at(humidity)>60)&
                     (at(msl)<1010)&(at(sp)>92500))
            for part,east,north in spans(seg,valid,160,8):
                cross = east*at(ry)[part[:-1]]-north*at(rx)[part[:-1]]
                if abs(cross.sum()) < .48*np.hypot(east,north).sum():
                    continue
                flow = east*at(v)[part[:-1]]-north*at(u)[part[:-1]]
                occupied[tuple(np.rint(ij[:,part]).astype(int))] = True
                yield {"type":"Feature","properties":{"kind":"front","front_type":"occluded",
                       "side":"left" if flow.sum()>0 else "right","experimental":True},
                       "geometry":{"type":"LineString","coordinates":seg[part].round(3).tolist()}}
    near_occlusion = maximum_filter(occupied,size=11)
    gx,gy = gradient(mix(te,low_te))
    strength = np.hypot(gx, gy)
    nx, ny = gx/np.maximum(strength, 1e-12), gy/np.maximum(strength, 1e-12)
    dx, dy = gradient(strength)
    slope = dx*nx + dy*ny
    dx, dy = gradient(slope)
    curvature = dx*nx + dy*ny
    # Positive flow towards warmer air indicates cold advection.
    tx, ty = gradient(gaussian_filter(mix(p["t"],low["t"]), 2))
    thermal_support = tx*nx + ty*ny
    speed = gaussian_filter(u*nx + v*ny, 2)
    for _, seg in contours(x, y, slope, [0]):
        ij = indices(seg)
        def sample(a):
            return map_coordinates(a, ij, order=1)
        support = (sample(thermal_support) >= 7e-6) | (sample(convergence)>1.3e-5)
        valid = ((sample(strength)>=3.6e-5)&(sample(curvature)<0)&support&
                 (sample(sp)>85000)&~sample(near_occlusion)&((sample(msl)<1026)|(sample(convergence)>1.5e-5)))
        for part,east,north in spans(seg,valid,300,6):
            line = seg[part]
            if np.mean(sample(strength)[part])<4.4e-5:
                continue
            normal = sample(speed)[part]
            # Smooth short reversals and keep neighbouring segments connected.
            normal = gaussian_filter(normal, 5)
            types = np.where(normal>2, "cold", np.where(normal < -2, "warm", "stationary"))
            left_warm = east*sample(ny)[part[:-1]] - north*sample(nx)[part[:-1]]
            edges = [0, *(np.flatnonzero(types[1:-1] != types[:-2])+1), len(line)-1]
            for a,b in zip(edges, edges[1:]):
                kind = str(types[a])
                left = np.sum(left_warm[a:b]) > 0
                side = "left" if left == (kind=="cold") else "right"
                yield {"type":"Feature","properties":{"kind":"front","front_type":kind,
                       "side":None if kind=="stationary" else side},
                       "geometry":{"type":"LineString","coordinates":line[a:b+1].round(3).tolist()}}


def make_chart(step,cycle,sfc,pl,path,lower,sp,upper):
    x,y,surface = sfc
    msl = surface["msl"]
    px,py,p = pl
    if not np.array_equal(x,px) or not np.array_equal(y,py):
        raise ValueError("Grelhas de superfície e 850 hPa incompatíveis")
    if not all(np.isfinite(a).all() for a in [msl,*p.values()]):
        raise ValueError("Dados não finitos")
    for xx,yy,fields in (lower,sp,upper):
        if not np.array_equal(x,xx) or not np.array_equal(y,yy) or not all(np.isfinite(a).all() for a in fields.values()):
            raise ValueError("Grelha auxiliar incompatível")
    smooth=gaussian_filter(msl,1.2); features=[]
    lo=int(np.floor(np.nanmin(smooth)/4)*4); hi=int(np.ceil(np.nanmax(smooth)/4)*4)
    for level,seg in contours(x,y,smooth,np.arange(lo,hi+4,4)):
        features.append({"type":"Feature","properties":{"kind":"isobar","pressure_hpa":round(level,1)},"geometry":{"type":"LineString","coordinates":[[round(float(a),3),round(float(b),3)] for a,b in seg]}})
    for mask,code in (((smooth==minimum_filter(smooth,size=17))&(smooth<1010),"B"),((smooth==maximum_filter(smooth,size=17))&(smooth>1020),"A")):
        for iy,ix in zip(*np.where(mask)):
            # Extrema truncated at the domain boundary are not closed centres.
            if min(iy, ix, len(y)-1-iy, len(x)-1-ix) < 3:
                continue
            features.append({"type":"Feature","properties":{"kind":"pressure_center","code":code,"pressure_hpa":round(float(smooth[iy,ix]))},"geometry":{"type":"Point","coordinates":[round(float(x[ix]),3),round(float(y[iy]),3)]}})
    if os.getenv("MF_NORTH_REVIEW"):
        np.savez(path.with_suffix(".npz"), x=x, y=y, msl=msl, te=theta_e(p))
    features.extend(front_axes(x,y,p,lower[2],sp[2]["sp"],smooth,upper[2]))
    if not features: raise RuntimeError(f"Carta +{step} sem elementos")
    valid=datetime.fromisoformat(cycle.replace("Z","+00:00"))+timedelta(hours=step)
    fc={"type":"FeatureCollection","properties":{"source":"ECMWF IFS Open Data 0.25°","area":"A" if BOUNDS==AREA_A else "A-norte","bounds":BOUNDS,"cycle_utc":cycle,"step_hours":step,"valid_utc":valid.isoformat().replace("+00:00","Z")},"features":features}
    path.write_text(json.dumps(fc,separators=(",",":"),allow_nan=False),encoding="utf-8")

def main():
    cycle=os.environ["ECMWF_EXPECTED_RUN_UTC"]
    dt=datetime.fromisoformat(cycle.replace("Z","+00:00"))
    if dt.hour not in (0,12): print("Carta sinótica: apenas ciclos 00Z/12Z"); return
    OUT.mkdir(parents=True,exist_ok=True)
    client=Client(source="ecmwf",model="ifs",resol="0p25")
    stage=Path(tempfile.mkdtemp(prefix="meteofox-synoptic-"))
    for step in STEPS:
        sf=stage/f"sfc_{step:03d}.grib2"; pf=stage/f"pl_{step:03d}.grib2"
        client.retrieve(date=dt.strftime("%Y%m%d"),time=dt.hour,stream="oper",type="fc",levtype="sfc",step=step,param=["msl","sp"],target=str(sf))
        client.retrieve(date=dt.strftime("%Y%m%d"),time=dt.hour,stream="oper",type="fc",levtype="pl",levelist=[850,925],step=step,param=["t","r","u","v"],target=str(pf))
        upper = stage/f"upper_{step:03d}.grib2"
        client.retrieve(date=dt.strftime("%Y%m%d"),time=dt.hour,stream="oper",type="fc",
                        levtype="pl",levelist=[700],step=step,param=["t","r"],target=str(upper))
        make_chart(step,cycle,read(sf,{"msl"},"meanSea"),read(pf,{"t","r","u","v"},"isobaricInhPa",850),OUT/f"natl_t{step:03d}.geojson",
                   read(pf,set("truv"),"isobaricInhPa",925),read(sf,{"sp"},"surface"),
                   read(upper,{"t","r"},"isobaricInhPa",700))
    manifest={"schema":1,"area":"A" if BOUNDS==AREA_A else "A-norte","bounds":BOUNDS,"resolution":"0p25","cycle_utc":cycle,"steps":list(STEPS),"pattern":"natl_t{step:03d}.geojson"}
    tmp=OUT/"index.json.tmp"; tmp.write_text(json.dumps(manifest,indent=2),encoding="utf-8"); tmp.replace(OUT/"index.json")
    print("Sinótica Área A validada: 8/8 cartas",cycle)
if __name__=="__main__": main()
