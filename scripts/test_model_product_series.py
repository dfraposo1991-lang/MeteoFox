#!/usr/bin/env python3
"""Multi-product, valid-time-synchronised forecast probe for Area B."""
import csv, datetime as dt, json, math, pathlib, sys, time, urllib.parse
import requests
from eccodes import codes_grib_new_from_file, codes_get, codes_get_array, codes_release
from ecmwf.opendata import Client

ROOT=pathlib.Path("model_probe"); OUT=ROOT/"product_series"; OUT.mkdir(parents=True,exist_ok=True)
AREA={"west":-10.0,"east":-6.0,"south":36.9,"north":42.2}
S=requests.Session(); S.headers["User-Agent"]="MeteoFox-product-series-probe/1.0"
DEFS={
 "aifs_single":{
  "wind_u10":("10u",None,"instant","m/s"),"wind_v10":("10v",None,"instant","m/s"),
  "precipitation_total":("tp",None,"accum","kg m-2"),
  "cloud_low":("lcc",None,"instant","%"),"cloud_medium":("mcc",None,"instant","%"),
  "cloud_high":("hcc",None,"instant","%"),"cloud_total":("tcc",None,"instant","%"),
 },
 "gfs":{
  "wind_u10":("UGRD","10_m_above_ground","instant","m/s"),"wind_v10":("VGRD","10_m_above_ground","instant","m/s"),
  "wind_gust":("GUST","surface","instant","m/s"),
  "precipitation_total":("APCP","surface","accum","kg m-2"),
  "cloud_low":("LCDC","low_cloud_layer","instant","%"),"cloud_medium":("MCDC","middle_cloud_layer","instant","%"),
  "cloud_high":("HCDC","high_cloud_layer","instant","%"),"cloud_total":("TCDC","entire_atmosphere","instant","%"),
 },
 "icon_global":{
  "wind_u10":("U_10M",None,"instant","m/s"),"wind_v10":("V_10M",None,"instant","m/s"),
  "wind_max10":("VMAX_10M",None,"max","m/s"),
  "precipitation_total":("TOT_PREC",None,"accum","kg m-2"),
  "cloud_low":("CLCL",None,"instant","%"),"cloud_medium":("CLCM",None,"instant","%"),
  "cloud_high":("CLCH",None,"instant","%"),"cloud_total":("CLCT",None,"instant","%"),
 }
}
def coords_icon(report):
 info=report["models"]["icon_global"]["coordinate_files"]
 def one(k):
  with pathlib.Path(info[k]["file"]).open("rb") as f:
   g=codes_grib_new_from_file(f)
   try:return codes_get_array(g,"values")
   finally:codes_release(g)
 return one("CLAT"),one("CLON")
def download(model,cycle,lead,key,param,level,target):
 if model=="aifs_single":
  Client(source="ecmwf",model="aifs-single").retrieve(date=cycle.strftime("%Y%m%d"),time=cycle.hour,
   stream="oper",type="fc",param=param,step=lead,target=str(target))
 elif model=="gfs":
  fname=f"gfs.t{cycle:%H}z.pgrb2.0p25.f{lead:03d}"
  q={"file":fname,f"lev_{level}":"on",f"var_{param}":"on","subregion":"",
     "leftlon":"350","rightlon":"354","toplat":"42.2","bottomlat":"36.9",
     "dir":f"/gfs.{cycle:%Y%m%d}/{cycle:%H}/atmos"}
  r=S.get("https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_0p25.pl?"+urllib.parse.urlencode(q),timeout=(20,180))
  r.raise_for_status()
  if not r.content.startswith(b"GRIB"): raise RuntimeError(f"GFS sem GRIB2: {len(r.content)} bytes")
  target.write_bytes(r.content)
 else:
  url=f"https://opendata.dwd.de/weather/nwp/v1/m/icon/p/{param}/r/{cycle:%Y-%m-%dT%H:00}/s/PT{lead:03d}H00M.grib2"
  r=S.get(url,timeout=(20,180));r.raise_for_status()
  if not r.content.startswith(b"GRIB"): raise RuntimeError(f"ICON sem GRIB2: {len(r.content)} bytes")
  target.write_bytes(r.content)
def inspect_messages(path):
 out=[]
 with path.open("rb") as f:
  while True:
   g=codes_grib_new_from_file(f)
   if g is None:break
   try:
    m={}
    for k in ("shortName","name","units","typeOfLevel","level","stepType","startStep","endStep","stepRange","forecastTime"):
     try:m[k]=codes_get(g,k)
     except Exception:pass
    out.append(m)
   finally:codes_release(g)
 return out
def export_message(path,csvpath,index,icon_coords=None):
 with path.open("rb") as f:
  g=None
  for _ in range(index+1):
   if g is not None:codes_release(g)
   g=codes_grib_new_from_file(f)
   if g is None:raise RuntimeError("GRIB message missing")
  try:
   vals=codes_get_array(g,"values")
   lats,lons=icon_coords if icon_coords is not None else (codes_get_array(g,"latitudes"),codes_get_array(g,"longitudes"))
   meta={}
   for k in ("stepType","startStep","endStep","stepRange","units","shortName"):
    try:meta[k]=codes_get(g,k)
    except Exception:pass
  finally:codes_release(g)
 if not(len(vals)==len(lats)==len(lons)):raise RuntimeError("GRIB coordinate/value length mismatch")
 selected=[]
 with csvpath.open("w",newline="",encoding="utf-8") as f:
  w=csv.writer(f);w.writerow(["latitude","longitude","value"])
  for lat,lon,v in zip(lats,lons,vals):
   lat=float(lat);lon=((float(lon)+180)%360)-180;v=float(v)
   if AREA["south"]<=lat<=AREA["north"] and AREA["west"]<=lon<=AREA["east"] and math.isfinite(v):
    w.writerow([f"{lat:.6f}",f"{lon:.6f}",f"{v:.6f}"]);selected.append(v)
 if not selected:raise RuntimeError("No values in Area B")
 return {"file":str(csvpath),"points":len(selected),"minimum":min(selected),"maximum":max(selected),
         "mean":sum(selected)/len(selected),"metadata":meta}
def choose_message(messages,kind,lead):
 if kind=="instant":
  ix=[i for i,m in enumerate(messages) if m.get("stepType")=="instant"]
 elif kind=="max":
  ix=[i for i,m in enumerate(messages) if m.get("stepType") in ("max","instant")]
 else:
  # Select the accumulation ending at this valid lead, preserving the actual start/end interval.
  ix=[i for i,m in enumerate(messages) if m.get("stepType")=="accum" and int(m.get("endStep",-1))==lead]
 if not ix:return None
 # If multiple accumulations end at the same lead, prefer the shortest interval.
 if kind=="accum":
  ix.sort(key=lambda i:int(messages[i].get("endStep",lead))-int(messages[i].get("startStep",0)))
 return ix[0]
def main():
 report=json.loads((ROOT/"report.json").read_text(encoding="utf-8"))
 cycles={m:dt.datetime.strptime(report["models"][m]["cycle"],"%Y-%m-%dT%HZ").replace(tzinfo=dt.timezone.utc)
         for m in DEFS if report["models"].get(m,{}).get("status")=="success"}
 if len(cycles)!=3:raise RuntimeError("Os três modelos não têm ciclo base válido.")
 latest=max(cycles.values()); valid_times=[latest+dt.timedelta(hours=h) for h in (6,12,18)]
 icon_xy=coords_icon(report)
 manifest={"created_utc":dt.datetime.now(dt.timezone.utc).isoformat(),"area_b":AREA,
  "time_axis":"valid_time_utc","models":{},"valid_times":[t.strftime("%Y-%m-%dT%HZ") for t in valid_times],
  "products":{},"notes":["Cada carta declara ciclo, passo e intervalo GRIB real.",
  "Precipitação só é aceite quando a acumulação termina na hora válida; o início/fim são mantidos.",
  "Rajada GFS instantânea e máximo ICON por intervalo não são grandezas temporalmente equivalentes.",
  "AIFS Single não inclui produto de rajada neste conjunto de dados."]}
 all_ok=0
 for model,cycle in cycles.items():
  mentry=manifest["models"][model]={"cycle":cycle.strftime("%Y-%m-%dT%HZ"),"valid_times":{}}
  for valid in valid_times:
   lead=int((valid-cycle).total_seconds()/3600); vt=valid.strftime("%Y-%m-%dT%HZ")
   step={"lead_hours":lead,"products":{}};mentry["valid_times"][vt]=step
   if lead<0:
    step["status"]="unavailable";step["reason"]="Valid time precedes model cycle";continue
   for product,(param,level,kind,units) in DEFS[model].items():
    target=OUT/f"{model}_{product}_{cycle:%Y%m%d%H}_f{lead:03d}.grib2"
    csvpath=OUT/f"{model}_{product}_{cycle:%Y%m%d%H}_f{lead:03d}_area_b.csv"
    started=time.time()
    try:
     download(model,cycle,lead,product,param,level,target)
     messages=inspect_messages(target);idx=choose_message(messages,kind,lead)
     if idx is None:raise RuntimeError("No GRIB message with required temporal semantics: "+kind)
     extracted=export_message(target,csvpath,idx,icon_xy if model=="icon_global" else None)
     md=extracted.pop("metadata")
     status={"status":"success","file":extracted["file"],"points":extracted["points"],
      "minimum":round(extracted["minimum"],3),"maximum":round(extracted["maximum"],3),
      "mean":round(extracted["mean"],3),"units":units,"parameter":param,"message_index":idx+1,
      "step_type":md.get("stepType"),"start_step":md.get("startStep"),"end_step":md.get("endStep"),
      "step_range":md.get("stepRange"),"interval_label":f'{md.get("startStep","?")}–{md.get("endStep","?")} h' if md.get("stepType") in ("accum","max") else f"+{lead} h instantâneo",
      "download_seconds":round(time.time()-started,1)}
     step["products"][product]=status
    except Exception as e:
     step["products"][product]={"status":"unavailable","reason":f"{type(e).__name__}: {e}"}
   # Derive wind speed from components only when both fields exist and coordinate grids match.
   u=step["products"].get("wind_u10");v=step["products"].get("wind_v10")
   if u and v and u["status"]==v["status"]=="success":
    try:
     def read(path):
      with pathlib.Path(path).open(newline="",encoding="utf-8") as f:
       return {(round(float(r["latitude"]),6),round(float(r["longitude"]),6)):float(r["value"]) for r in csv.DictReader(f)}
     uv,vv=read(u["file"]),read(v["file"])
     if set(uv)!=set(vv):raise RuntimeError("U/V native grids differ")
     outcsv=OUT/f"{model}_wind_speed_10m_{cycle:%Y%m%d%H}_f{lead:03d}_area_b.csv"
     vals=[]
     with outcsv.open("w",newline="",encoding="utf-8") as f:
      w=csv.writer(f);w.writerow(["latitude","longitude","wind_speed_10m_ms"])
      for k in sorted(uv):
       speed=math.hypot(uv[k],vv[k]);vals.append(speed);w.writerow([k[0],k[1],speed])
     step["products"]["wind_speed_10m_derived"]={"status":"success","file":str(outcsv),
      "points":len(vals),"minimum":round(min(vals),3),"maximum":round(max(vals),3),"mean":round(sum(vals)/len(vals),3),
      "units":"m/s","method":"sqrt(U10^2 + V10^2)"}
    except Exception as e:step["products"]["wind_speed_10m_derived"]={"status":"unavailable","reason":str(e)}
   else:step["products"]["wind_speed_10m_derived"]={"status":"unavailable","reason":"U10/V10 components unavailable"}
   if all(step["products"].get(p,{}).get("status")=="success" for p in ("precipitation_total","cloud_total","wind_speed_10m_derived")):
    all_ok+=1
 manifest["complete_model_valid_times_core_products"]=all_ok
 (OUT/"manifest.json").write_text(json.dumps(manifest,indent=2,ensure_ascii=False),encoding="utf-8")
 print(json.dumps({"valid_times":manifest["valid_times"],"complete_model_valid_times_core_products":all_ok,
  "manifest":str(OUT/"manifest.json")},indent=2,ensure_ascii=False))
 return 0 if all_ok>=2 else 1
if __name__=="__main__":sys.exit(main())
