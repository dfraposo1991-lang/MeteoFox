#!/usr/bin/env python3
"""Download synchronized multi-model fields for the experimental Area B viewer."""
import csv, datetime as dt, json, math, pathlib, sys, time, urllib.parse
import requests
from eccodes import codes_grib_new_from_file, codes_get, codes_get_array, codes_release
from ecmwf.opendata import Client

ROOT=pathlib.Path("model_probe")
OUT=ROOT/"series"
OUT.mkdir(parents=True,exist_ok=True)
AREA={"west":-10.0,"east":-6.0,"south":36.9,"north":42.2}
MODELS=("ifs","aifs_single","gfs","icon_global")
session=requests.Session()
session.headers["User-Agent"]="MeteoFox-model-series-probe/2.0"

DEFS={
 "ifs":{
  "provider":"ifs","fields":{
   "temperature_2m":("2t",None,"°C","instant"),
   "wind_u10":("10u",None,"m/s","instant"),
   "wind_v10":("10v",None,"m/s","instant"),
   "wind_gust":("10fg",None,"m/s","max"),
   "precipitation_total":("tp",None,"mm","accum"),
   "cloud_low":("lcc",None,"%","instant"),
   "cloud_medium":("mcc",None,"%","instant"),
   "cloud_high":("hcc",None,"%","instant"),
   "cloud_total":("tcc",None,"%","instant")}},
 "aifs_single":{
  "provider":"aifs","fields":{
   "temperature_2m":("2t",None,"°C","instant"),
   "wind_u10":("10u",None,"m/s","instant"),
   "wind_v10":("10v",None,"m/s","instant"),
   "precipitation_total":("tp",None,"mm","accum"),
   "cloud_low":("lcc",None,"%","instant"),
   "cloud_medium":("mcc",None,"%","instant"),
   "cloud_high":("hcc",None,"%","instant"),
   "cloud_total":("tcc",None,"%","instant")}},
 "gfs":{
  "provider":"gfs","fields":{
   "temperature_2m":("TMP","2_m_above_ground","°C","instant"),
   "wind_u10":("UGRD","10_m_above_ground","m/s","instant"),
   "wind_v10":("VGRD","10_m_above_ground","m/s","instant"),
   "wind_gust":("GUST","surface","m/s","instant"),
   "precipitation_total":("APCP","surface","mm","accum"),
   "cloud_total":("TCDC","entire_atmosphere","%","instant"),
   "cloud_low":("LCDC","low_cloud_layer","%","instant"),
   "cloud_medium":("MCDC","middle_cloud_layer","%","instant"),
   "cloud_high":("HCDC","high_cloud_layer","%","instant")}},
 "icon_global":{
  "provider":"icon","fields":{
   "temperature_2m":("T_2M",None,"°C","instant"),
   "wind_u10":("U_10M",None,"m/s","instant"),
   "wind_v10":("V_10M",None,"m/s","instant"),
   "wind_max10":("VMAX_10M",None,"m/s","max"),
   "precipitation_total":("TOT_PREC",None,"mm","accum"),
   "cloud_total":("CLCT",None,"%","instant"),
   "cloud_low":("CLCL",None,"%","instant"),
   "cloud_medium":("CLCM",None,"%","instant"),
   "cloud_high":("CLCH",None,"%","instant")}}
}
LABELS={"wind_u10":"Componente U 10 m","wind_v10":"Componente V 10 m",
"wind_gust":"Rajada","wind_max10":"Vento máximo 10 m","precipitation_total":"Precipitação acumulada",
"cloud_low":"Nuvens baixas","cloud_medium":"Nuvens médias","cloud_high":"Nuvens altas","cloud_total":"Nebulosidade total"}

def read_icon_coords(report):
 info=report["models"]["icon_global"]["coordinate_files"]
 def values(key):
  with pathlib.Path(info[key]["file"]).open("rb") as f:
   gid=codes_grib_new_from_file(f)
   if gid is None: raise RuntimeError("GRIB de coordenadas ICON vazio: "+key)
   try:return codes_get_array(gid,"values")
   finally:codes_release(gid)
 return values("CLAT"),values("CLON")

def grib_messages(path):
 out=[]
 with path.open("rb") as f:
  while True:
   gid=codes_grib_new_from_file(f)
   if gid is None:break
   try:
    meta={}
    for key in ("shortName","name","units","typeOfLevel","level","stepType","startStep","endStep","stepRange","forecastTime","dataDate","dataTime","numberOfPoints"):
     try:meta[key]=codes_get(gid,key)
     except Exception:pass
    out.append(meta)
   finally:codes_release(gid)
 if not out:raise RuntimeError("GRIB sem mensagens.")
 return out

def export_message(path,index,csv_path,icon_coords=None,temperature=False,scale=1.0):
 with path.open("rb") as f:
  gid=None
  for i in range(index+1):
   if gid is not None:codes_release(gid)
   gid=codes_grib_new_from_file(f)
   if gid is None:raise RuntimeError("Mensagem GRIB selecionada não existe.")
  try:
   vals=codes_get_array(gid,"values")
   lats,lons=(codes_get_array(gid,"latitudes"),codes_get_array(gid,"longitudes")) if icon_coords is None else icon_coords
  finally:codes_release(gid)
 if not(len(vals)==len(lats)==len(lons)):raise RuntimeError("Dimensões de valores/coordenadas incompatíveis.")
 selected=[]
 with csv_path.open("w",newline="",encoding="utf-8") as f:
  w=csv.writer(f);w.writerow(["latitude","longitude","value"])
  for lat,lon,val in zip(lats,lons,vals):
   lat=float(lat);lon=((float(lon)+180)%360)-180;val=float(val)*scale-(273.15 if temperature else 0.0)
   if AREA["south"]<=lat<=AREA["north"] and AREA["west"]<=lon<=AREA["east"] and math.isfinite(val):
    w.writerow([f"{lat:.6f}",f"{lon:.6f}",f"{val:.6f}"]);selected.append(val)
 if not selected:raise RuntimeError("Sem pontos válidos na Área B.")
 return {"file":str(csv_path),"points":len(selected),"minimum":round(min(selected),4),
 "maximum":round(max(selected),4),"mean":round(sum(selected)/len(selected),4)}

def download(model,cycle,lead,field_key,target):
 provider=DEFS[model]["provider"];param,level,units,kind=DEFS[model]["fields"][field_key]
 if provider=="aifs":
  Client(source="ecmwf",model="aifs-single").retrieve(date=cycle.strftime("%Y%m%d"),time=cycle.hour,
   stream="oper",type="fc",param=param,step=lead,target=str(target))
 elif provider=="ifs":
  Client(source="ecmwf",model="ifs",resol="0p1").retrieve(date=cycle.strftime("%Y%m%d"),time=cycle.hour,
   stream="oper",type="fc",levtype="sfc",param=param,step=lead,target=str(target))
 elif provider=="gfs":
  fname=f"gfs.t{cycle:%H}z.pgrb2.0p25.f{lead:03d}"
  q={"file":fname,f"lev_{level}":"on",f"var_{param}":"on","subregion":"",
   "leftlon":"350","rightlon":"354","toplat":"42.2","bottomlat":"36.9",
   "dir":f"/gfs.{cycle:%Y%m%d}/{cycle:%H}/atmos"}
  r=session.get("https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_0p25.pl?"+urllib.parse.urlencode(q),timeout=(20,180))
  r.raise_for_status()
  if not r.content.startswith(b"GRIB"):raise RuntimeError(f"GFS não devolveu GRIB2 ({len(r.content)} bytes)")
  target.write_bytes(r.content)
 else:
  url=f"https://opendata.dwd.de/weather/nwp/v1/m/icon/p/{param}/r/{cycle:%Y-%m-%dT%H:00}/s/PT{lead:03d}H00M.grib2"
  r=session.get(url,timeout=(20,180));r.raise_for_status()
  if not r.content.startswith(b"GRIB"):raise RuntimeError(f"ICON não devolveu GRIB2 ({len(r.content)} bytes)")
  target.write_bytes(r.content)
 return units,kind,param

def choose_message(messages,kind,lead):
 if kind=="accum":
  candidates=[(i,m) for i,m in enumerate(messages) if m.get("stepType")=="accum" and int(m.get("endStep",-1))==lead]
  # Prefer accumulation from cycle start; if the provider supplies an interval,
  # preserve its exact start/end rather than relabelling it as a total.
  candidates.sort(key=lambda x:(int(x[1].get("startStep",-1))!=0,int(x[1].get("startStep",-1))))
 elif kind=="max":
  candidates=[(i,m) for i,m in enumerate(messages) if m.get("stepType") in ("max","instant")]
  candidates.sort(key=lambda x:(x[1].get("stepType")!="max",int(x[1].get("endStep",lead))!=lead))
 else:
  candidates=[(i,m) for i,m in enumerate(messages) if m.get("stepType")=="instant"]
 if not candidates:raise RuntimeError("Não foi encontrada mensagem GRIB com semântica temporal adequada.")
 return candidates[0]

def read_csv_map(path):
 with path.open(newline="",encoding="utf-8") as f:
  return {(round(float(r["latitude"]),6),round(float(r["longitude"]),6)):float(r["value"]) for r in csv.DictReader(f)}

def write_value_map(path,values):
 with path.open("w",newline="",encoding="utf-8") as f:
  w=csv.writer(f);w.writerow(["latitude","longitude","value"])
  for key in sorted(values):w.writerow([key[0],key[1],f"{values[key]:.6f}"])
 vals=list(values.values())
 if not vals:raise RuntimeError("Sem valores para o acumulado de precipitação.")
 return {"file":str(path),"points":len(vals),"minimum":round(min(vals),4),
  "maximum":round(max(vals),4),"mean":round(sum(vals)/len(vals),4)}

def previous_precipitation(model,cycle,lead,icon_coords):
 target=OUT/f"{model}_{cycle:%Y%m%d%H}_f{lead:03d}_precipitation_previous.grib2"
 csv_path=OUT/f"{model}_{cycle:%Y%m%d%H}_f{lead:03d}_precipitation_previous_area_b.csv"
 units,kind,param=download(model,cycle,lead,"precipitation_total",target)
 messages=grib_messages(target);index,meta=choose_message(messages,kind,lead)
 if meta.get("stepType")!="accum" or int(meta.get("startStep",-1))!=0 or int(meta.get("endStep",-1))!=lead:
  raise RuntimeError("Não foi possível obter o acumulado anterior 0–"+str(lead)+" h.")
 scale=1000.0 if str(meta.get("units","")).strip()=="m" else 1.0
 export_message(target,index,csv_path,icon_coords,False,scale)
 return read_csv_map(csv_path)

def derive_wind(model,step,valid):
 u=step["fields"].get("wind_u10");v=step["fields"].get("wind_v10")
 if not(u and v and u["status"]=="success" and v["status"]=="success"):return
 um,vm=read_csv_map(pathlib.Path(u["file"])),read_csv_map(pathlib.Path(v["file"]))
 if set(um)!=set(vm):raise RuntimeError("Grelhas U10/V10 não coincidem.")
 path=OUT/f"{model}_{valid:%Y%m%d%H}_wind_speed_10m_area_b.csv"
 values=[]
 with path.open("w",newline="",encoding="utf-8") as f:
  w=csv.writer(f);w.writerow(["latitude","longitude","wind_speed_10m_ms"])
  for key in sorted(um):
   speed=math.hypot(um[key],vm[key]);values.append(speed);w.writerow([key[0],key[1],f"{speed:.6f}"])
 step["fields"]["wind_speed_10m_derived"]={"status":"success","file":str(path),"points":len(values),
  "minimum":round(min(values),4),"maximum":round(max(values),4),"mean":round(sum(values)/len(values),4),
  "units":"m/s","method":"sqrt(U10² + V10²)","temporal_type":"instant"}

def main():
 report=json.loads((ROOT/"report.json").read_text(encoding="utf-8"))
 cycles={m:dt.datetime.strptime(report["models"][m]["cycle"],"%Y-%m-%dT%HZ").replace(tzinfo=dt.timezone.utc) for m in MODELS if report["models"].get(m,{}).get("status")=="success"}
 latest=max(cycles.values())
 valid_times=[latest+dt.timedelta(hours=h) for h in (6,12,18)]
 display_times=valid_times
 icon_coords=read_icon_coords(report) if report["models"].get("icon_global",{}).get("status")=="success" else None
 manifest={"created_utc":dt.datetime.now(dt.timezone.utc).isoformat(),"area_b":AREA,
  "time_axis":"valid_time_utc","method":"Cada produto é descarregado e validado individualmente por modelo e hora válida; precipitação normalizada para intervalos comuns de 6 h; os metadados GRIB originais são preservados.",
  "models":{},"valid_times":[t.strftime("%Y-%m-%dT%HZ") for t in valid_times],
  "display_valid_times":[t.strftime("%Y-%m-%dT%HZ") for t in display_times],
  "product_definitions":LABELS}
 for model in MODELS:
  if model not in cycles:
   manifest["models"][model]={"status":"unavailable","reason":report["models"].get(model,{}).get("error","Base GRIB não validado."),"steps":{}}
   continue
  cycle=cycles[model];entry={"status":"success","cycle":cycle.strftime("%Y-%m-%dT%HZ"),"steps":{}}
  manifest["models"][model]=entry
  previous_precip_cumulative=None
  previous_precip_lead=None
  for valid in valid_times:
   lead=int((valid-cycle).total_seconds()/3600);key=valid.strftime("%Y-%m-%dT%HZ")
   step={"status":"success","cycle":entry["cycle"],"valid_time":key,"lead_hours":lead,"fields":{}}
   entry["steps"][key]=step
   if lead<=0:
    step["status"]="unavailable";step["reason"]="Hora válida não posterior ao ciclo."
    continue
   for field_key in DEFS[model]["fields"]:
    target=OUT/f"{model}_{cycle:%Y%m%d%H}_f{lead:03d}_{field_key}.grib2"
    csv_path=OUT/f"{model}_{cycle:%Y%m%d%H}_f{lead:03d}_{field_key}_{valid:%Y%m%d%H}_area_b.csv"
    started=time.time()
    try:
     units,kind,param=download(model,cycle,lead,field_key,target)
     messages=grib_messages(target);index,meta=choose_message(messages,kind,lead)
     coords=icon_coords if model=="icon_global" else None
     precip_scale=1000.0 if field_key=="precipitation_total" and str(meta.get("units","")).strip()=="m" else 1.0
     stats=export_message(target,index,csv_path,coords,field_key=="temperature_2m",precip_scale)
     temporal={"step_type":meta.get("stepType"),"start_step":meta.get("startStep"),
      "end_step":meta.get("endStep"),"step_range":meta.get("stepRange")}
     if field_key=="precipitation_total":
      current_cumulative=read_csv_map(csv_path)
      start_step=int(meta.get("startStep",-1));end_step=int(meta.get("endStep",-1))
      if meta.get("stepType")!="accum" or end_step!=lead:
       raise RuntimeError("Acumulação de precipitação sem intervalo temporal compatível.")
      if start_step==0:
       if lead==6:
        interval_values=current_cumulative
       else:
        previous_lead=lead-6
        if previous_precip_cumulative is not None and previous_precip_lead==previous_lead:
         previous_values=previous_precip_cumulative
        else:
         previous_values=previous_precipitation(model,cycle,previous_lead,coords)
        if set(current_cumulative)!=set(previous_values):
         raise RuntimeError("Grelhas diferentes ao calcular o acumulado de precipitação em 6 h.")
        interval_values={}
        for point,current_value in current_cumulative.items():
         difference=current_value-previous_values[point]
         if difference < -0.1:
          raise RuntimeError("O acumulado de precipitação diminuiu entre passos; não é seguro calcular o intervalo.")
         interval_values[point]=max(0.0,difference)
       interval_path=csv_path.with_name(csv_path.stem+"_interval_6h.csv")
       stats=write_value_map(interval_path,interval_values)
       temporal["start_step"]=lead-6
       temporal["end_step"]=lead
       temporal["label"]=f"{lead-6}–{lead} h acumulados"
       temporal["method"]="Diferença entre acumulados sucessivos" if lead>6 else "Acumulado GRIB 0–6 h"
      elif start_step==lead-6:
       temporal["label"]=f"{lead-6}–{lead} h acumulados"
       temporal["method"]="Intervalo GRIB direto"
      else:
       raise RuntimeError(f"Intervalo GRIB {start_step}–{end_step} h não permite comparar precipitação em 6 h.")
      if start_step==0:
       previous_precip_cumulative=current_cumulative
       previous_precip_lead=lead
      else:
       previous_precip_cumulative=None
       previous_precip_lead=None
     elif kind=="accum":
      temporal["label"]=f'{meta.get("startStep","?")}–{meta.get("endStep","?")} h acumulados'
     elif kind=="max":
      temporal["label"]=f'{meta.get("startStep","?")}–{meta.get("endStep","?")} h · máximo'
     else:temporal["label"]="Instantâneo"
     step["fields"][field_key]={"status":"success","file":stats["file"],"units":units,
      "parameter":param,"grib_message_index":index+1,"grib_message_count":len(messages),
      "grib_metadata":meta,"source_units":meta.get("units"),"temporal":temporal,"download_seconds":round(time.time()-started,2),**stats}
    except Exception as e:
     step["fields"][field_key]={"status":"failed","error":f"{type(e).__name__}: {e}"}
     target.unlink(missing_ok=True)
   try:derive_wind(model,step,valid)
   except Exception as e:step["fields"]["wind_speed_10m_derived"]={"status":"failed","error":str(e)}
   core=("precipitation_total","cloud_low","cloud_medium","cloud_high","cloud_total","wind_speed_10m_derived")
   step["core_products_success"]=sum(step["fields"].get(k,{}).get("status")=="success" for k in core)
   step["core_products_total"]=len(core)
 print("Série temporal multimodelo concluída.")
 (OUT/"manifest.json").write_text(json.dumps(manifest,indent=2,ensure_ascii=False),encoding="utf-8")
 summary={}
 for model,data in manifest["models"].items():
  summary[model]={}
  for valid,step in data["steps"].items():
   summary[model][valid]={k:v["status"] for k,v in step["fields"].items()}
 print(json.dumps({"valid_times":manifest["valid_times"],"summary":summary},indent=2,ensure_ascii=False))
 # The base test remains the hard gate; partial provider field availability is reported, not hidden.
 return 0 if any(step["core_products_success"]>0 for m in manifest["models"].values() for step in m["steps"].values()) else 1

if __name__=="__main__":sys.exit(main())
