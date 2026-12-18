#!/usr/bin/env python3
"""Read-only model-run probes. No forecast fields are downloaded or published."""
from __future__ import annotations
import json, time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

UTC=timezone.utc
NOW=datetime.now(UTC).replace(minute=0,second=0,microsecond=0)
RETRIES=2

def cycles():
    for age in range(0,19,6):
        yield NOW-timedelta(hours=age)

def request(url, method="HEAD"):
    last=None
    for attempt in range(RETRIES+1):
        req=Request(url,method=method,headers={"User-Agent":"MeteoFox-Run-Monitor/1.1","Cache-Control":"no-cache"})
        try:
            with urlopen(req,timeout=15) as response:
                body=response.read(65536).decode("utf-8","replace") if method=="GET" else None
                return {"http_status":response.status,"body":body,"error":None}
        except HTTPError as exc:
            last={"http_status":exc.code,"body":None,"error":f"HTTP {exc.code}"}
            if exc.code not in (403,405,429,500,502,503,504) or attempt==RETRIES:
                return last
        except (URLError,TimeoutError,OSError) as exc:
            last={"http_status":None,"body":None,"error":str(exc)}
            if attempt==RETRIES:return last
        time.sleep(2**attempt)
    return last

def classify_not_found(last):
    if last and last["http_status"] in (404,410):
        return "source_not_published", "A fonte respondeu, mas o recurso do ciclo candidato ainda não existe."
    if last and last["http_status"] in (401,403,429):
        return "source_access_limited", "A fonte limitou ou recusou a consulta; não é possível concluir que o RUN não existe."
    return "source_unreachable", "Não foi possível confirmar a disponibilidade na fonte."

def ecmwf_probe(model,resolution):
    last=None
    for cycle in cycles():
        stamp=cycle.strftime("%Y%m%d/%H")
        url=f"https://data.ecmwf.int/forecasts/{stamp}z/{model}/{resolution}/oper/"
        result=request(url,"GET")
        if result["http_status"]==200:
            return {"expected_cycle_utc":cycle.isoformat().replace("+00:00","Z"),
                    "state":"source_directory_available","diagnosis":"run_completeness_unverified",
                    "detail":"O índice da origem respondeu. É necessário validar os ficheiros e prazos exigidos antes de considerar o RUN completo.",
                    "http_status":200,"source_url":url}
        last=result
    state,detail=classify_not_found(last)
    return {"expected_cycle_utc":None,"state":state,"diagnosis":state,"detail":detail,
            "http_status":last["http_status"] if last else None,"source_url":None,"technical_error":last["error"] if last else None}

def gfs_probe():
    last=None
    for cycle in cycles():
        day,hour=cycle.strftime("%Y%m%d"),cycle.strftime("%H")
        url=f"https://nomads.ncep.noaa.gov/pub/data/nccf/com/gfs/prod/gfs.{day}/{hour}/atmos/gfs.t{hour}z.pgrb2.0p25.f000"
        result=request(url)
        if result["http_status"]==200:
            return {"expected_cycle_utc":cycle.isoformat().replace("+00:00","Z"),
                    "state":"first_forecast_file_available","diagnosis":"run_completeness_unverified",
                    "detail":"O ficheiro f000 existe. Isto prova início de disponibilização, não a presença de todos os prazos necessários.",
                    "http_status":200,"source_url":url}
        last=result
    state,detail=classify_not_found(last)
    return {"expected_cycle_utc":None,"state":state,"diagnosis":state,"detail":detail,
            "http_status":last["http_status"] if last else None,"source_url":None,"technical_error":last["error"] if last else None}

def icon_probe():
    last=None
    for cycle in cycles():
        hour=cycle.strftime("%H")
        url=f"https://opendata.dwd.de/weather/nwp/icon/grib/{hour}/"
        result=request(url,"GET")
        if result["http_status"]==200:
            listing=result["body"] or ""
            date_token=cycle.strftime("%Y%m%d")
            matched=date_token in listing
            return {"expected_cycle_utc":cycle.isoformat().replace("+00:00","Z") if matched else None,
                    "state":"run_date_seen_in_listing" if matched else "directory_available_only",
                    "diagnosis":"run_completeness_unverified" if matched else "unknown",
                    "detail":"A listagem contém a data candidata; falta validar o inventário completo." if matched else "A pasta horária existe, mas não prova que corresponda à data candidata.",
                    "http_status":200,"source_url":url}
        last=result
    state,detail=classify_not_found(last)
    return {"expected_cycle_utc":None,"state":state,"diagnosis":state,"detail":detail,
            "http_status":last["http_status"] if last else None,"source_url":None,"technical_error":last["error"] if last else None}

def main():
    probes={"ecmwf_ifs_025":lambda:ecmwf_probe("ifs","0p25"),
            "ecmwf_ifs_010":lambda:ecmwf_probe("ifs","0p1"),
            "ecmwf_aifs":lambda:ecmwf_probe("aifs","0p25"),
            "noaa_gfs":gfs_probe,"dwd_icon":icon_probe}
    results={}
    with ThreadPoolExecutor(max_workers=5) as pool:
        futures={pool.submit(fn):name for name,fn in probes.items()}
        for future in as_completed(futures):
            name=futures[future]
            try:results[name]=future.result()
            except Exception as exc:
                results[name]={"expected_cycle_utc":None,"state":"probe_error","diagnosis":"monitor_error","detail":str(exc)}
    report={"schema":2,"checked_at":datetime.now(UTC).isoformat().replace("+00:00","Z"),
            "mode":"read_only_probe","generation_triggered":False,
            "global_note":"Uma resposta positiva preliminar não certifica RUN completo.",
            "models":results}
    with open("model_run_watch.json","w",encoding="utf-8") as file:
        json.dump(report,file,ensure_ascii=False,indent=2)
    print(json.dumps(report,ensure_ascii=False,indent=2))

if __name__=="__main__":main()
