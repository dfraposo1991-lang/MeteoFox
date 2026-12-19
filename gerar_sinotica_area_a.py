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
                west,east,south,north=AREA_A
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

def make_chart(step,cycle,sfc,pl,path):
    x,y,msl=sfc; p=pl[2]
    smooth=gaussian_filter(msl,1.2); features=[]
    lo=int(np.floor(np.nanmin(smooth)/4)*4); hi=int(np.ceil(np.nanmax(smooth)/4)*4)
    for level,seg in contours(x,y,smooth,np.arange(lo,hi+4,4)):
        features.append({"type":"Feature","properties":{"kind":"isobar","pressure_hpa":round(level,1)},"geometry":{"type":"LineString","coordinates":[[round(float(a),3),round(float(b),3)] for a,b in seg]}})
    for mask,code in (((smooth==minimum_filter(smooth,size=17))&(smooth<1010),"B"),((smooth==maximum_filter(smooth,size=17))&(smooth>1020),"A")):
        for iy,ix in zip(*np.where(mask)):
            features.append({"type":"Feature","properties":{"kind":"pressure_center","code":code,"pressure_hpa":round(float(smooth[iy,ix]))},"geometry":{"type":"Point","coordinates":[round(float(x[ix]),3),round(float(y[iy]),3)]}})
    # 850 hPa theta-e gradient and thermal advection provide a consistent frontal-axis diagnostic.
    t=p["t"]; rh=np.clip(p["r"],1,100); tc=t-273.15 if np.nanmedian(t)>100 else t
    td=tc-(100-rh)/5.0
    thetae=(tc+273.15)*(1000/850)**0.2854*np.exp((3376/(td+273.15)-2.54)*0.001*(tc+273.15)*(1+0.81e-3*(tc+273.15)))
    thetae=gaussian_filter(thetae,2)
    dy=np.gradient(y)*111000; dx=np.gradient(x)*111000*np.cos(np.deg2rad(np.mean(y)))
    gy,gx=np.gradient(thetae,dy,dx); grad=np.hypot(gx,gy)
    adv=-(p["u"]*gx+p["v"]*gy); threshold=max(float(np.nanpercentile(grad,94)),1e-7)
    strong=grad>=threshold
    for kind,condition in (("cold",adv < -2e-5),("warm",adv > 2e-5),("stationary",(adv>=-2e-5)&(adv<=2e-5))):
        for _,seg in contours(x,y,gaussian_filter((strong&condition).astype(float),1),[.5]):
            if len(seg)>=8:
                features.append({"type":"Feature","properties":{"kind":"front","front_type":kind,"side":"left"},"geometry":{"type":"LineString","coordinates":[[round(float(a),3),round(float(b),3)] for a,b in seg]}})
    if not features: raise RuntimeError(f"Carta +{step} sem elementos")
    valid=datetime.fromisoformat(cycle.replace("Z","+00:00"))+timedelta(hours=step)
    fc={"type":"FeatureCollection","properties":{"source":"ECMWF IFS Open Data 0.25°","area":"A","cycle_utc":cycle,"step_hours":step,"valid_utc":valid.isoformat().replace("+00:00","Z")},"features":features}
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
        client.retrieve(date=dt.strftime("%Y%m%d"),time=dt.hour,stream="oper",type="fc",levtype="sfc",step=step,param=["msl"],target=str(sf))
        client.retrieve(date=dt.strftime("%Y%m%d"),time=dt.hour,stream="oper",type="fc",levtype="pl",levelist=[850],step=step,param=["t","r","u","v"],target=str(pf))
        make_chart(step,cycle,read(sf,{"msl"},"meanSea"),read(pf,{"t","r","u","v"},"isobaricInhPa",850),OUT/f"natl_t{step:03d}.geojson")
    manifest={"schema":1,"area":"A","resolution":"0p25","cycle_utc":cycle,"steps":list(STEPS),"pattern":"natl_t{step:03d}.geojson"}
    tmp=OUT/"index.json.tmp"; tmp.write_text(json.dumps(manifest,indent=2),encoding="utf-8"); tmp.replace(OUT/"index.json")
    print("Sinótica Área A validada: 8/8 cartas",cycle)
if __name__=="__main__": main()
