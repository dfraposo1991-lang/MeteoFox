#!/usr/bin/env python3
"""Teste isolado de série temporal sincronizada por hora válida (AIFS/GFS/ICON)."""
import csv, datetime as dt, json, math, pathlib, sys, time, urllib.parse
import requests
from eccodes import codes_grib_new_from_file, codes_get_array, codes_release
from ecmwf.opendata import Client

ROOT = pathlib.Path("model_probe")
OUT = ROOT / "series"
OUT.mkdir(parents=True, exist_ok=True)
AREA = {"west": -10.0, "east": -6.0, "south": 36.9, "north": 42.2}
session = requests.Session()
session.headers["User-Agent"] = "MeteoFox-model-series-probe/1.0"

def read_coords(path):
    with path.open("rb") as f:
        gid = codes_grib_new_from_file(f)
        if gid is None: raise RuntimeError(f"GRIB vazio: {path}")
        try: return codes_get_array(gid, "values")
        finally: codes_release(gid)

def export_field(path, out, model, coords=None):
    with path.open("rb") as f:
        gid = codes_grib_new_from_file(f)
        if gid is None: raise RuntimeError("GRIB sem mensagem")
        try:
            values = codes_get_array(gid, "values")
            if coords is None:
                lats = codes_get_array(gid, "latitudes")
                lons = codes_get_array(gid, "longitudes")
            else:
                lats, lons = coords
        finally: codes_release(gid)
    if not (len(values) == len(lats) == len(lons)):
        raise RuntimeError("Dimensões de valores/coordenadas incompatíveis")
    rows=[]
    with out.open("w", newline="", encoding="utf-8") as f:
        w=csv.writer(f); w.writerow(["latitude","longitude","temperature_c"])
        for lat,lon,val in zip(lats,lons,values):
            lat=float(lat); lon=((float(lon)+180)%360)-180; val=float(val)-273.15
            if AREA["south"] <= lat <= AREA["north"] and AREA["west"] <= lon <= AREA["east"] and math.isfinite(val):
                w.writerow([f"{lat:.6f}",f"{lon:.6f}",f"{val:.3f}"])
                rows.append(val)
    if not rows: raise RuntimeError("Sem pontos na Área B")
    return {"file":str(out),"points":len(rows),"min_c":round(min(rows),2),"max_c":round(max(rows),2),"mean_c":round(sum(rows)/len(rows),2)}

def get_grib(model, cycle, lead, target):
    if model == "aifs_single":
        Client(source="ecmwf", model="aifs-single").retrieve(
            date=cycle.strftime("%Y%m%d"), time=cycle.hour, stream="oper",
            type="fc", param="2t", step=lead, target=str(target))
    elif model == "gfs":
        fname=f"gfs.t{cycle:%H}z.pgrb2.0p25.f{lead:03d}"
        q={"file":fname,"lev_2_m_above_ground":"on","var_TMP":"on",
           "subregion":"","leftlon":"350","rightlon":"354","toplat":"42.2","bottomlat":"36.9",
           "dir":f"/gfs.{cycle:%Y%m%d}/{cycle:%H}/atmos"}
        url="https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_0p25.pl?"+urllib.parse.urlencode(q)
        r=session.get(url,timeout=(20,180)); r.raise_for_status()
        if not r.content.startswith(b"GRIB"): raise RuntimeError(f"GFS não devolveu GRIB2 ({len(r.content)} bytes)")
        target.write_bytes(r.content)
    else:
        url=("https://opendata.dwd.de/weather/nwp/v1/m/icon/p/T_2M/"
             f"r/{cycle:%Y-%m-%dT%H:00}/s/PT{lead:03d}H00M.grib2")
        r=session.get(url,timeout=(20,180)); r.raise_for_status()
        if not r.content.startswith(b"GRIB"): raise RuntimeError(f"ICON não devolveu GRIB2 ({len(r.content)} bytes)")
        target.write_bytes(r.content)

def main():
    report=json.loads((ROOT/"report.json").read_text(encoding="utf-8"))
    cycles={}
    for key in ("aifs_single","gfs","icon_global"):
        model=report["models"].get(key,{})
        if model.get("status")!="success": raise RuntimeError(f"{key}: ciclo base indisponível")
        cycles[key]=dt.datetime.strptime(model["cycle"],"%Y-%m-%dT%HZ").replace(tzinfo=dt.timezone.utc)
    latest=max(cycles.values())
    valid_times=[latest+dt.timedelta(hours=h) for h in (6,12,18)]
    display_times=sorted(set(valid_times+[cycle+dt.timedelta(hours=6) for cycle in cycles.values()]))
    icon_info=report["models"]["icon_global"]["coordinate_files"]
    coords=(read_coords(pathlib.Path(icon_info["CLAT"]["file"])),
            read_coords(pathlib.Path(icon_info["CLON"]["file"])))
    manifest={"created_utc":dt.datetime.now(dt.timezone.utc).isoformat(),"area_b":AREA,
              "variable":"temperature_2m","units":"°C",
              "time_axis":"valid_time_utc","method":"Cada modelo usa o seu ciclo mais recente disponível; os passos são ajustados para a mesma hora válida.",
              "models":{},"valid_times":[t.strftime("%Y-%m-%dT%HZ") for t in valid_times],
              "display_valid_times":[t.strftime("%Y-%m-%dT%HZ") for t in display_times]}
    complete=0
    for model,cycle in cycles.items():
        entry={"cycle":cycle.strftime("%Y-%m-%dT%HZ"),"steps":{}}
        manifest["models"][model]=entry
        for valid in valid_times:
            lead=int((valid-cycle).total_seconds()/3600)
            step_key=valid.strftime("%Y-%m-%dT%HZ")
            if lead < 0:
                entry["steps"][step_key]={"status":"unavailable","reason":"Hora válida anterior ao ciclo"}
                continue
            target=OUT/f"{model}_{cycle:%Y%m%d%H}_f{lead:03d}_2t.grib2"
            csv_path=OUT/f"{model}_{cycle:%Y%m%d%H}_f{lead:03d}_2t_area_b.csv"
            started=time.time()
            try:
                get_grib(model,cycle,lead,target)
                stats=export_field(target,csv_path,model,coords if model=="icon_global" else None)
                entry["steps"][step_key]={"status":"success","lead_hours":lead,"valid_time":step_key,
                    "cycle":cycle.strftime("%Y-%m-%dT%HZ"),"download_seconds":round(time.time()-started,2),**stats}
            except Exception as e:
                entry["steps"][step_key]={"status":"failed","lead_hours":lead,"valid_time":step_key,
                    "error":f"{type(e).__name__}: {e}"}
            if all(manifest["models"].get(m,{}).get("steps",{}).get(step_key,{}).get("status")=="success"
                   for m in ("aifs_single","gfs","icon_global")):
                complete+=1
    manifest["complete_valid_times_all_models"]=complete
    (OUT/"manifest.json").write_text(json.dumps(manifest,indent=2,ensure_ascii=False),encoding="utf-8")
    print(json.dumps({"cycles":{k:v.isoformat() for k,v in cycles.items()},
                      "valid_times":manifest["valid_times"],"complete_valid_times_all_models":complete,
                      "manifest":str(OUT/"manifest.json")},indent=2,ensure_ascii=False))
    return 0 if complete>=2 else 1

if __name__=="__main__":
    sys.exit(main())
