#!/usr/bin/env python3
"""Download synchronized multi-model fields for the experimental Area B viewer."""
import csv, datetime as dt, json, math, pathlib, sys, time, urllib.parse
import requests
from eccodes import codes_grib_new_from_file, codes_get, codes_get_array, codes_release
from ecmwf.opendata import Client

ROOT=pathlib.Path("model_probe")
OUT=ROOT/"series"
OUT.mkdir(parents=True,exist_ok=True)
SHARED_ROOT=None

def share_precipitation(model,cycle,path):
 if SHARED_ROOT is not None:
  try:
   from avisos_shared import capture_multimodel
   capture_multimodel(SHARED_ROOT,model,cycle,path)
  except Exception as exc:
   print(f"Partilha V16D {path.name}: {exc}",flush=True)
AREA={"west":-10.0,"east":-6.0,"south":36.9,"north":42.2}
MODELS=("ifs","aifs_single","gfs","icon_global")
session=requests.Session()
session.headers["User-Agent"]="MeteoFox-model-series-probe/2.0"

DEFS={
 "aifs_single":{
  "provider":"aifs","fields":{
   "wind_u10":("10u",None,"m/s","instant"),
   "wind_v10":("10v",None,"m/s","instant"),
   "precipitation_total":("tp",None,"mm","accum"),
   "cloud_low":("lcc",None,"%","instant"),
   "cloud_medium":("mcc",None,"%","instant"),
   "cloud_high":("hcc",None,"%","instant"),
   "cloud_total":("tcc",None,"%","instant")}},
 "gfs":{
  "provider":"gfs","fields":{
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

def export_message(path,index,csv_path,icon_coords=None,temperature=False,scale=1.0,area_a=None):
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
 import numpy as np
 lats=np.asarray(lats);lons=(np.asarray(lons)+180)%360-180;vals=np.asarray(vals)*scale-(273.15 if temperature else 0.0)
 if area_a is not None:
  try:
   import icon_area_a
   icon_area_a.capture(csv_path.parent,*area_a,lats,lons,vals)
  except Exception as exc:
   print(f"::warning::ICON A {area_a}: {exc}")
 if icon_coords is not None and "_wind_max10_" in csv_path.name:
  # Extra subset of this same decoded VMAX message. Never retry a download for AUTO.
  islands=csv_path.with_name(csv_path.name.replace("_area_b.csv","_islands.csv"))
  try:
   keep=((lons>=-32)&(lons<=-24.25)&(lats>=36.25)&(lats<=40.25))|((lons>=-18)&(lons<=-15.75)&(lats>=32)&(lats<=33.75))
   np.savetxt(islands,np.column_stack((lats[keep],lons[keep],vals[keep])),delimiter=",",fmt="%.6f",header="latitude,longitude,value",comments="")
  except OSError as exc:
   print("Recorte de rajadas indisponível",exc)
   islands.unlink(missing_ok=True)
 mask=(lats>=AREA["south"])&(lats<=AREA["north"])&(lons>=AREA["west"])&(lons<=AREA["east"])&np.isfinite(vals)
 lats,lons,vals=lats[mask],lons[mask],vals[mask]
 selected=[]
 with csv_path.open("w",newline="",encoding="utf-8") as f:
  w=csv.writer(f);w.writerow(["latitude","longitude","value"])
  for lat,lon,val in zip(lats,lons,vals):
   lat=float(lat);lon=float(lon);val=float(val)
   if AREA["south"]<=lat<=AREA["north"] and AREA["west"]<=lon<=AREA["east"] and math.isfinite(val):
    w.writerow([f"{lat:.6f}",f"{lon:.6f}",f"{val:.6f}"]);selected.append(val)
 if not selected:raise RuntimeError("Sem pontos válidos na Área B.")
 return {"file":str(csv_path),"points":len(selected),"minimum":round(min(selected),4),
 "maximum":round(max(selected),4),"mean":round(sum(selected)/len(selected),4)}

def download(model,cycle,lead,field_key,target,attempts=3):
 provider=DEFS[model]["provider"];param,level,units,kind=DEFS[model]["fields"][field_key]
 errors=[]
 # Recuperação independente por campo: repetir a mesma combinação modelo/ciclo/prazo
 # sem mudar silenciosamente de ciclo. A recuperação de ciclo é feita no teste base.
 for attempt in range(1,attempts+1):
  try:
   target.unlink(missing_ok=True)
   if provider=="aifs":
    Client(source="ecmwf",model="aifs-single").retrieve(date=cycle.strftime("%Y%m%d"),time=cycle.hour,
     stream="oper",type="fc",param=param,step=lead,target=str(target))
   elif provider=="gfs" and field_key=="precipitation_total" and SHARED_ROOT is not None:
    raise RuntimeError("APCP GFS pertence ao produtor horário da área A")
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
   if not target.is_file() or target.stat().st_size<16:raise RuntimeError("Ficheiro vazio ou incompleto")
   if provider=="aifs" and not target.read_bytes()[:4]==b"GRIB":raise RuntimeError("AIFS não devolveu GRIB2")
   # Validar descodificação ecCodes antes de aceitar o ficheiro.
   grib_messages(target)
   if field_key=="precipitation_total":share_precipitation(model,cycle,target)
   return units,kind,param
  except Exception as exc:
   errors.append(f"tentativa {attempt}/3: {type(exc).__name__}: {exc}")
   target.unlink(missing_ok=True)
   if attempt<attempts:time.sleep(5*attempt)
 raise RuntimeError(f"{model} {field_key} falhou após {attempts} tentativa(s) no ciclo {cycle:%Y-%m-%d %H}Z: "+" | ".join(errors))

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

def previous_precipitation(model,cycle,lead,icon_coords,attempts=3):
 target=OUT/f"{model}_{cycle:%Y%m%d%H}_f{lead:03d}_precipitation_total.grib2"
 csv_path=OUT/f"{model}_{cycle:%Y%m%d%H}_f{lead:03d}_precipitation_previous_area_b.csv"
 if csv_path.is_file():return read_csv_map(csv_path)
 kind=DEFS[model]["fields"]["precipitation_total"][3]
 if not target.is_file():
  download(model,cycle,lead,"precipitation_total",target,attempts)
 messages=grib_messages(target);index,meta=choose_message(messages,kind,lead)
 if meta.get("stepType")!="accum" or int(meta.get("startStep",-1))!=0 or int(meta.get("endStep",-1))!=lead:
  raise RuntimeError("Não foi possível obter o acumulado anterior 0–"+str(lead)+" h.")
 scale=1000.0 if str(meta.get("units","")).strip()=="m" else 1.0
 export_message(target,index,csv_path,icon_coords,False,scale)
 return read_csv_map(csv_path)

def precipitation_sources(model, cycle, lead, coords, attempts):
    path = OUT / f"{model}_{cycle:%Y%m%d%H}_f{lead:03d}_precipitation_total.grib2"
    index_path = path.with_suffix(".json")
    if index_path.is_file():
        sources = json.loads(index_path.read_text(encoding="utf-8"))
        if all((OUT / name).is_file() for name in sources.values()):
            return {int(start): OUT / name for start, name in sources.items()}
    if not path.is_file():
        download(model, cycle, lead, "precipitation_total", path, attempts)
    sources = {}
    for index, meta in enumerate(grib_messages(path)):
        if (meta.get("stepType") != "accum"
                or int(meta.get("dataDate", 0)) != int(cycle.strftime("%Y%m%d"))
                or int(meta.get("dataTime", -1)) != cycle.hour * 100
                or int(meta.get("endStep", -1)) != lead):
            continue
        start = int(meta["startStep"])
        if start in sources:
            continue
        raw = path.with_name(f"{path.stem}_{start:03d}_{lead:03d}_source.csv")
        scale = 1000.0 if str(meta.get("units", "")).strip() == "m" else 1.0
        # This source is already checked against cycle, start and end above.
        if model == "icon_global" and start == 0:
            export_message(path, index, raw, coords, False, scale, area_a=(cycle, lead))
        else:
            export_message(path, index, raw, coords, False, scale)
        sources[start] = raw
    if sources:
        index_path.write_text(json.dumps({start: raw.name for start, raw in sources.items()}), encoding="utf-8")
    return sources


def collect_precipitation_3h(model, cycle, lead, coords, attempts):
    start = lead - 3
    sources = precipitation_sources(model, cycle, lead, coords, attempts)
    if start in sources:
        values = read_csv_map(sources[start])
        method = "Intervalo GRIB direto"
    else:
        previous = precipitation_sources(model, cycle, start, coords, attempts)
        common = [begin for begin in sources.keys() & previous.keys() if begin < start]
        if not common:
            raise RuntimeError(f"GRIB não permite calcular o intervalo de precipitação {start}–{lead} h.")
        begin = min(common)
        end_values = read_csv_map(sources[begin])
        start_values = read_csv_map(previous[begin])
        if end_values.keys() != start_values.keys():
            raise RuntimeError("Grelhas diferentes no acumulado de precipitação de 3 h.")
        values = {point: value - start_values[point] for point, value in end_values.items()}
        if min(values.values()) < -0.1:
            raise RuntimeError("O acumulado diminuiu entre prazos; intervalo de 3 h inválido.")
        values = {point: max(0.0, value) for point, value in values.items()}
        method = "Diferença entre acumulados com o mesmo início"
    output = OUT / f"{model}_{cycle:%Y%m%d%H}_f{lead:03d}_precipitation_total_interval_3h.csv"
    return {
        "status": "success", "units": "mm",
        "temporal": {"start_step": start, "end_step": lead, "step_type": "accum",
                     "label": f"{start}–{lead} h acumulados", "method": method},
        **write_value_map(output, values),
    }


def derive_wind(model,step,valid):
 u=step["fields"].get("wind_u10");v=step["fields"].get("wind_v10")
 if not(u and v and u["status"]=="success" and v["status"]=="success"):return
 um,vm=read_csv_map(pathlib.Path(u["file"])),read_csv_map(pathlib.Path(v["file"]))
 if set(um)!=set(vm):raise RuntimeError("Grelhas U10/V10 não coincidem.")
 path=OUT/f"{model}_{valid:%Y%m%d%H}_wind_speed_10m_area_b.csv"
 values=[]
 with path.open("w",newline="",encoding="utf-8") as f:
  w=csv.writer(f);w.writerow(["latitude","longitude","wind_speed_10m_ms","u10_ms","v10_ms"])
  for key in sorted(um):
   speed=math.hypot(um[key],vm[key]);values.append(speed);w.writerow([key[0],key[1],f"{speed:.6f}",f"{um[key]:.6f}",f"{vm[key]:.6f}"])
 step["fields"]["wind_speed_10m_derived"]={"status":"success","file":str(path),"points":len(values),
  "minimum":round(min(values),4),"maximum":round(max(values),4),"mean":round(sum(values)/len(values),4),
  "units":"m/s","method":"sqrt(U10² + V10²)","temporal_type":"instant"}


PUBLISHED_BASE="https://dfraposo1991-lang.github.io/MeteoFox/"
IFS_INDEXES={"rain":"forecast_B_rain_index.json","gust":"forecast_B_gust_index.json",
 "cloud_rgb":"forecast_B_cloud_rgb_index.json"}

def load_published_ifs():
 products={k:{} for k in IFS_INDEXES};cycle=None;errors={}
 for product,index_name in IFS_INDEXES.items():
  try:
   response=session.get(PUBLISHED_BASE+index_name,timeout=(10,25));response.raise_for_status()
   index=response.json();run=dt.datetime.fromisoformat(index["run_utc"].replace("Z","+00:00"))
   if cycle is not None and run!=cycle:raise RuntimeError("Os índices IFS publicados pertencem a ciclos diferentes.")
   cycle=run
   products[product]={int(item["step"]):item["file"] for item in index.get("frames",[])}
  except Exception as exc:errors[product]=f"{type(exc).__name__}: {exc}"
 return cycle,products,errors

def load_ifs_frame(products,product,step,cache):
 key=(product,step)
 if key in cache:return cache[key]
 filename=products.get(product,{}).get(step)
 if not filename:return None
 try:
  response=session.get(PUBLISHED_BASE+filename,timeout=(10,25));response.raise_for_status()
  frame=response.json()["frame"]
  if int(frame.get("step",-1))!=step:raise RuntimeError(f"Prazo inesperado no produto IFS {product}: {step}")
  cache[key]=frame
  return frame
 except Exception:
  cache[key]=None
  return None


def write_existing_matrix(path,frame,field,scale=1.0,second=None):
 xs=frame["x"];ys=frame["y"];matrix=frame[field]
 if second is not None:
  if xs!=second["x"] or ys!=second["y"]:raise RuntimeError("Grelhas IFS publicadas não coincidem.")
  other=second[field]
  if len(matrix)!=len(other) or any(len(a)!=len(b) for a,b in zip(matrix,other)):
   raise RuntimeError("Dimensões IFS incompatíveis ao somar intervalos.")
  matrix=[[float(a)+float(b) for a,b in zip(row,other_row)] for row,other_row in zip(matrix,other)]
 vals=[]
 with path.open("w",newline="",encoding="utf-8") as f:
  w=csv.writer(f);w.writerow(["latitude","longitude","value"])
  for iy,lat in enumerate(ys):
   for ix,lon in enumerate(xs):
    value=float(matrix[iy][ix])*scale
    if math.isfinite(value):
     w.writerow([f"{float(lat):.6f}",f"{float(lon):.6f}",f"{value:.6f}"]);vals.append(value)
 if not vals:raise RuntimeError("Campo IFS publicado sem valores válidos.")
 return {"file":str(path),"points":len(vals),"minimum":round(min(vals),4),
  "maximum":round(max(vals),4),"mean":round(sum(vals)/len(vals),4)}

def add_ifs_field(step,valid,cycle,key,frame,field,units,label,scale=1.0,second=None):
 path=OUT/f"ifs_{valid:%Y%m%d%H}_{key}_area_b.csv"
 stats=write_existing_matrix(path,frame,field,scale,second)
 step["fields"][key]={"status":"success","file":stats["file"],"units":units,
  "parameter":field,"source":"MeteoFox IFS Área B 0.1° já publicado",
  "temporal":{"label":label,"source":"published_existing_product"},
  "download_seconds":0,**stats}

def populate_ifs(ifs_cycle,ifs_products,valid_times,manifest,frame_cache):
 entry={"status":"success","cycle":ifs_cycle.strftime("%Y-%m-%dT%HZ"),"steps":{}}
 manifest["models"]["ifs"]=entry
 for valid in valid_times:
  lead=int((valid-ifs_cycle).total_seconds()/3600);key=valid.strftime("%Y-%m-%dT%HZ")
  step={"status":"success","cycle":entry["cycle"],"valid_time":key,"lead_hours":lead,"fields":{}}
  entry["steps"][key]=step
  if lead<=0:
   step["status"]="unavailable";step["reason"]="Hora válida anterior ou igual ao ciclo IFS publicado.";continue
  rain_a=load_ifs_frame(ifs_products,"rain",lead-3,frame_cache);rain_b=load_ifs_frame(ifs_products,"rain",lead,frame_cache)
  if rain_a and rain_b:
   add_ifs_field(step,valid,ifs_cycle,"precipitation_total",rain_b,"rain","mm",
    f"{lead-6}–{lead} h acumulados (soma de dois intervalos IFS de 3 h)",second=rain_a)
  else:step["fields"]["precipitation_total"]={"status":"unavailable","error":"Não existem os dois intervalos de precipitação IFS necessários."}
  cloud=load_ifs_frame(ifs_products,"cloud_rgb",lead,frame_cache)
  if cloud:
   for key,field in (("cloud_low","lcc"),("cloud_medium","mcc"),("cloud_high","hcc")):
    if field in cloud:add_ifs_field(step,valid,ifs_cycle,key,cloud,field,"%","Instantâneo")
    else:step["fields"][key]={"status":"unavailable","error":f"{field} não consta do produto IFS publicado."}
  else:
   for key in ("cloud_low","cloud_medium","cloud_high"):
    step["fields"][key]={"status":"unavailable","error":"Nebulosidade IFS não publicada para este prazo."}
  step["fields"]["cloud_total"]={"status":"unavailable","error":"O produto IFS publicado para a Área B contém nuvens baixas, médias e altas, mas não nebulosidade total."}
  gust=load_ifs_frame(ifs_products,"gust",lead,frame_cache)
  if gust:
   add_ifs_field(step,valid,ifs_cycle,"wind_u10",gust,"u","m/s","Instantâneo")
   add_ifs_field(step,valid,ifs_cycle,"wind_v10",gust,"v","m/s","Instantâneo")
   add_ifs_field(step,valid,ifs_cycle,"wind_gust",gust,"gust","m/s","Rajada máxima na última hora",scale=1/1.9438444924406)
  else:
   for key in ("wind_u10","wind_v10","wind_gust"):
    step["fields"][key]={"status":"unavailable","error":"Vento IFS não publicado para este prazo."}
  try:derive_wind("ifs",step,valid)
  except Exception as exc:step["fields"]["wind_speed_10m_derived"]={"status":"failed","error":str(exc)}
  core=("precipitation_total","cloud_low","cloud_medium","cloud_high","wind_speed_10m_derived")
  step["core_products_success"]=sum(step["fields"].get(k,{}).get("status")=="success" for k in core)
  step["core_products_total"]=len(core)
 return entry

def collect_model(model,cycle,valid_times,icon_coords=None,saved=None,attempts=3):
 entry={"status":"success","cycle":cycle.strftime("%Y-%m-%dT%HZ"),"steps":{}} if saved is None else saved
 previous_precip_cumulative=None
 previous_precip_lead=None
 for valid in valid_times:
  lead=int((valid-cycle).total_seconds()/3600);key=valid.strftime("%Y-%m-%dT%HZ")
  step=entry["steps"].setdefault(key,{"status":"success","cycle":entry["cycle"],"valid_time":key,"lead_hours":lead,"fields":{}})
  if lead<=0:
   step["status"]="unavailable";step["reason"]="Hora válida não posterior ao ciclo."
   continue
  for field_key,(param,_,units,kind) in DEFS[model]["fields"].items():
   if model=="gfs" and field_key=="precipitation_total" and SHARED_ROOT is not None:
    continue  # Production uses the single Area A series in recover_model_series.
   if model=="aifs_single" and lead%6:
    continue
   existing=step["fields"].get(field_key,{})
   if existing.get("status")=="success" and pathlib.Path(existing["file"]).is_file():
    continue
   target=OUT/f"{model}_{cycle:%Y%m%d%H}_f{lead:03d}_{field_key}.grib2"
   csv_path=OUT/f"{model}_{cycle:%Y%m%d%H}_f{lead:03d}_{field_key}_{valid:%Y%m%d%H}_area_b.csv"
   started=time.time()
   try:
    if not target.is_file():
     download(model,cycle,lead,field_key,target,attempts)
    messages=grib_messages(target);index,meta=choose_message(messages,kind,lead)
    if int(meta.get("dataDate",0))!=int(cycle.strftime("%Y%m%d")) or int(meta.get("dataTime",-1))!=cycle.hour*100 or int(meta.get("endStep",-1))!=lead:
     raise RuntimeError("Ciclo ou prazo GRIB diferente do solicitado.")
    coords=icon_coords if model=="icon_global" else None
    precip_scale=1000.0 if field_key=="precipitation_total" and str(meta.get("units","")).strip()=="m" else 1.0
    stats=export_message(target,index,csv_path,coords,False,precip_scale)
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
        previous_csv=OUT/f"{model}_{cycle:%Y%m%d%H}_f{previous_lead:03d}_precipitation_total_{valid-dt.timedelta(hours=6):%Y%m%d%H}_area_b.csv"
        if previous_csv.is_file() and entry["steps"].get((valid-dt.timedelta(hours=6)).strftime("%Y-%m-%dT%HZ"),{}).get("fields",{}).get(field_key,{}).get("temporal",{}).get("method")=="Diferença entre acumulados sucessivos":
         previous_values=read_csv_map(previous_csv)
        else:
         previous_values=previous_precipitation(model,cycle,previous_lead,coords,attempts)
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
  if step["fields"].get("wind_speed_10m_derived",{}).get("status")=="success" and pathlib.Path(step["fields"]["wind_speed_10m_derived"]["file"]).is_file():
   continue
  try:derive_wind(model,step,valid)
  except Exception as e:step["fields"]["wind_speed_10m_derived"]={"status":"failed","error":str(e)}
  core=("precipitation_total","cloud_low","cloud_medium","cloud_high","cloud_total","wind_speed_10m_derived")
  step["core_products_success"]=sum(step["fields"].get(k,{}).get("status")=="success" for k in core)
  step["core_products_total"]=len(core)
 return entry

def main():
 report=json.loads((ROOT/"report.json").read_text(encoding="utf-8"))
 cycles={m:dt.datetime.strptime(report["models"][m]["cycle"],"%Y-%m-%dT%HZ").replace(tzinfo=dt.timezone.utc) for m in MODELS if m!="ifs" and report["models"].get(m,{}).get("status")=="success"}
 ifs_cycle,ifs_products,ifs_errors=load_published_ifs()
 ifs_frame_cache={}
 if ifs_cycle is not None:cycles["ifs"]=ifs_cycle
 # Comparação apenas no intervalo operacional +9 a +54 h de cada modelo.
 # Usa horas válidas comuns e cadência de 3 h, sem extrapolar o horizonte de nenhum ciclo.
 common_start=max(cycle+dt.timedelta(hours=9) for cycle in cycles.values())
 common_end=min(cycle+dt.timedelta(hours=54) for cycle in cycles.values())
 valid_times=[]
 candidate=common_start
 while candidate<=common_end:
  if all(9<=int((candidate-cycle).total_seconds()/3600)<=54 for cycle in cycles.values()):
   valid_times.append(candidate)
  candidate+=dt.timedelta(hours=3)
 if not valid_times:
  raise RuntimeError("Não existe interseção de horas válidas entre +9 h e +54 h para os ciclos disponíveis.")
 display_times=valid_times
 icon_coords=read_icon_coords(report) if report["models"].get("icon_global",{}).get("status")=="success" else None
 manifest={"created_utc":dt.datetime.now(dt.timezone.utc).isoformat(),"area_b":AREA,
  "time_axis":"valid_time_utc","method":"IFS reutiliza os produtos já publicados da Área B a 0,1°; AIFS, GFS e ICON são descarregados individualmente. A precipitação é comparada em intervalos de 6 h, preservando a semântica temporal.",
  "models":{},"valid_times":[t.strftime("%Y-%m-%dT%HZ") for t in valid_times],
  "display_valid_times":[t.strftime("%Y-%m-%dT%HZ") for t in display_times],
  "product_definitions":LABELS}
 for model in MODELS:
  if model=="ifs":
   if ifs_cycle is None:manifest["models"]["ifs"]={"status":"unavailable","reason":"Não foi possível reutilizar os produtos IFS já publicados: "+str(ifs_errors),"steps":{}}
   else:populate_ifs(ifs_cycle,ifs_products,valid_times,manifest,ifs_frame_cache)
   continue
  if model not in cycles:
   manifest["models"][model]={"status":"unavailable","reason":report["models"].get(model,{}).get("error","Base GRIB não validado."),"steps":{}}
   continue
  manifest["models"][model]=collect_model(model,cycles[model],valid_times,icon_coords)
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
