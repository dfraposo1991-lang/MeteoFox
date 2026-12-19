#!/usr/bin/env python3
"""Read-only run availability monitor; never generates or publishes products."""
from __future__ import annotations
import json, time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

UTC=timezone.utc
RETRIES=2
ROOT="https://data.ecmwf.int/forecasts"
PAGES="https://dfraposo1991-lang.github.io/MeteoFox"

def candidate_cycles():
    now=datetime.now(UTC)
    latest=now.replace(minute=0,second=0,microsecond=0)
    latest=latest.replace(hour=(latest.hour//6)*6)
    if latest>now: latest-=timedelta(hours=6)
    for age in range(0,25,6):
        yield latest-timedelta(hours=age)

def fetch(url, method="GET", limit=200000):
    last=None
    for attempt in range(RETRIES+1):
        req=Request(url,method=method,headers={"User-Agent":"MeteoFox-Run-Monitor/1.2","Cache-Control":"no-cache"})
        try:
            with urlopen(req,timeout=18) as response:
                body=response.read(limit).decode("utf-8","replace") if method=="GET" else ""
                return {"status":response.status,"body":body,"error":None}
        except HTTPError as exc:
            last={"status":exc.code,"body":"","error":f"HTTP {exc.code}"}
            if exc.code not in (403,405,429,500,502,503,504) or attempt==RETRIES:return last
        except (URLError,TimeoutError,OSError) as exc:
            last={"status":None,"body":"","error":str(exc)}
            if attempt==RETRIES:return last
        time.sleep(2**attempt)
    return last

def ecmwf_probe(model,resolution):
    last=None
    for cycle in candidate_cycles():
        date=cycle.strftime("%Y%m%d")
        hour=cycle.strftime("%H")
        stamp=cycle.strftime("%Y%m%d%H")+"0000"
        url=f"{ROOT}/{date}/{hour}z/{model}/{resolution}/oper/{stamp}-0h-oper-fc.index"
        result=fetch(url)
        if result["status"]==200:
            return {"cycle_utc":cycle.isoformat().replace("+00:00","Z"),"state":"run_index_available",
                    "source_http":200,"source_url":url,"diagnosis":"source_started",
                    "detail":"O indice do prazo zero existe; ainda falta validar todos os ficheiros e prazos exigidos."}
        last=result
    code=last["status"] if last else None
    if code in (404,410):state,diag,detail="source_not_published","awaiting_source","O indice do ciclo candidato ainda nao esta publicado."
    elif code in (403,429):state,diag,detail="source_access_limited","unknown","A origem limitou o acesso; nao se pode concluir que o RUN nao existe."
    else:state,diag,detail="source_unreachable","unknown","Nao foi possivel confirmar a origem."
    return {"cycle_utc":None,"state":state,"diagnosis":diag,"detail":detail,"source_http":code,"technical_error":last["error"] if last else None}

def gfs_probe():
    last=None
    for cycle in candidate_cycles():
        date=cycle.strftime("%Y%m%d")
        hour=cycle.strftime("%H")
        url=f"https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{date}/{hour}/atmos/gfs.t{hour}z.pgrb2.0p25.f000"
        result=fetch(url,"HEAD")
        if result["status"]==200:
            return {"cycle_utc":cycle.isoformat().replace("+00:00","Z"),"state":"first_forecast_file_available",
                    "diagnosis":"run_started_not_complete","source_http":200,"source_url":url,
                    "detail":"O ficheiro f000 existe; a completude dos restantes prazos ainda nao foi verificada."}
        last=result
    code=last["status"] if last else None
    if code in (404,410):state,diag,detail="source_not_published","awaiting_source","O primeiro ficheiro do ciclo ainda nao existe."
    elif code in (403,429):state,diag,detail="source_access_limited","unknown","A origem limitou o acesso; disponibilidade desconhecida."
    else:state,diag,detail="source_unreachable","unknown","Nao foi possivel confirmar a origem."
    return {"cycle_utc":None,"state":state,"diagnosis":diag,"detail":detail,"source_http":code,"technical_error":last["error"] if last else None}

def icon_probe():
    last=None
    for cycle in candidate_cycles():
        hour=cycle.strftime("%H")
        url=f"https://opendata.dwd.de/weather/nwp/icon/grib/{hour}/"
        result=fetch(url,"GET",300000)
        if result["status"]==200:
            date=cycle.strftime("%Y%m%d")
            matched=date in result["body"]
            return {"cycle_utc":cycle.isoformat().replace("+00:00","Z") if matched else None,
                    "state":"run_date_seen" if matched else "hour_directory_only",
                    "diagnosis":"run_started_not_complete" if matched else "unknown",
                    "source_http":200,"source_url":url,
                    "detail":"A listagem contem a data candidata; falta validar o inventario completo." if matched else "A pasta horaria respondeu, mas nao confirma a data do RUN."}
        last=result
    code=last["status"] if last else None
    if code in (404,410):state,diag,detail="source_not_published","awaiting_source","A pasta do ciclo ainda nao esta publicada."
    elif code in (403,429):state,diag,detail="source_access_limited","unknown","A origem limitou o acesso."
    else:state,diag,detail="source_unreachable","unknown","Nao foi possivel consultar a origem."
    return {"cycle_utc":None,"state":state,"diagnosis":diag,"detail":detail,"source_http":code}

def fast_source_probe(model,resolution,timeout=8):
    """Bounded HTTP index probe; never enter the ECMWF client retry loop."""
    last=None
    for cycle in candidate_cycles():
        date=cycle.strftime("%Y%m%d")
        hour=cycle.strftime("%H")
        stamp=cycle.strftime("%Y%m%d%H")+"0000"
        url=f"{ROOT}/{date}/{hour}z/{model}/{resolution}/oper/{stamp}-0h-oper-fc.index"
        req=Request(url,headers={"User-Agent":"MeteoFox-Run-Monitor/1.3","Cache-Control":"no-cache"})
        try:
            with urlopen(req,timeout=timeout) as response:
                if response.status==200:
                    return {"cycle_utc":cycle.isoformat().replace("+00:00","Z"),
                            "state":"run_index_available","diagnosis":"source_started",
                            "source_http":200,"source_url":url,
                            "detail":"Indice de prazo zero disponivel; a completude dos restantes prazos ainda nao foi verificada."}
                last={"status":response.status,"error":None}
        except HTTPError as exc:
            last={"status":exc.code,"error":str(exc)}
            if exc.code not in (403,404,410,429,500,502,503,504): break
        except (URLError,TimeoutError,OSError) as exc:
            last={"status":None,"error":str(exc)}
    code=last["status"] if last else None
    if code in (404,410): state,diag,detail="source_not_published","awaiting_source","Indice do ciclo candidato ainda nao publicado."
    elif code in (403,429): state,diag,detail="source_access_limited","unknown","A origem limitou o acesso; nao se pode concluir que o RUN nao existe."
    else: state,diag,detail="source_unreachable","unknown","Nao foi possivel confirmar a origem dentro do limite de tempo."
    return {"cycle_utc":None,"state":state,"diagnosis":diag,"detail":detail,
            "source_http":code,"technical_error":last["error"] if last else None}

def aifs_client_probe():
    return fast_source_probe("aifs-single","0p25")

def ecmwf_ifs_resolution_pair():
    """Compare IFS 0.25 and 0.1 indexes using bounded HTTP requests only."""
    from concurrent.futures import ThreadPoolExecutor
    last_a=last_b=None
    for cycle in candidate_cycles():
        date=cycle.strftime("%Y%m%d"); hour=cycle.strftime("%H")
        stamp=cycle.strftime("%Y%m%d%H")+"0000"
        urls={
          "a":f"{ROOT}/{date}/{hour}z/ifs/0p25/oper/{stamp}-0h-oper-fc.index",
          "b":f"{ROOT}/{date}/{hour}z/ifs/0p1/oper/{stamp}-0h-oper-fc.index"
        }
        def head(url):
            req=Request(url,method="HEAD",headers={"User-Agent":"MeteoFox-Run-Monitor/1.3","Cache-Control":"no-cache"})
            try:
                with urlopen(req,timeout=8) as response:return response.status
            except HTTPError as exc:return exc.code
            except (URLError,TimeoutError,OSError):return None
        with ThreadPoolExecutor(max_workers=2) as pool:
            fa=pool.submit(head,urls["a"]); fb=pool.submit(head,urls["b"])
            ca,cb=fa.result(),fb.result()
        last_a,last_b=ca,cb
        if ca==200 and cb==200:
            value=cycle.isoformat().replace("+00:00","Z")
            return {"state":"same_cycle_available","diagnosis":"ready_for_area_b_generation",
                    "area_a_cycle":value,"area_b_cycle":value,
                    "detail":"Os indices IFS 0.25 e 0.1 do mesmo ciclo estao acessiveis na origem."}
        if ca==200 and cb in (404,410):
            value=cycle.isoformat().replace("+00:00","Z")
            return {"state":"area_b_not_published","diagnosis":"waiting_for_matching_area_b",
                    "area_a_cycle":value,"area_b_cycle":None,
                    "detail":"IFS Area A ja esta disponivel; o indice 0.1 correspondente ainda nao foi publicado."}
    return {"state":"source_query_incomplete","diagnosis":"unknown",
            "detail":"Nao foi possivel confirmar ambos os indices dentro do limite de tempo.",
            "area_a_http":last_a,"area_b_http":last_b}

def area_b_probe(area_a):
    url=PAGES+"/produtos_area_b/manifest.json"
    result=fetch(url)
    if result["status"]!=200:
        return {"state":"manifest_unavailable","diagnosis":"metefox_error","detail":"Manifesto da Area B indisponivel no portal.","source_http":result["status"]}
    try:data=json.loads(result["body"])
    except Exception:
        return {"state":"manifest_invalid","diagnosis":"metefox_error","detail":"Manifesto da Area B invalido."}
    run=data.get("cycle_utc")
    if not run:
        return {"state":"manifest_missing_cycle","diagnosis":"unknown","detail":"Manifesto sem ciclo identificavel."}
    if run!=area_a:
        return {"state":"run_mismatch","diagnosis":"waiting_for_matching_area_b","area_a_cycle":area_a,"area_b_cycle":run,
                "detail":"Area B nao corresponde ao ciclo IFS 0.25 da Area A; nao deve ser associada."}
    if data.get("complete_products") is not True:
        return {"state":"matching_cycle_incomplete","diagnosis":"area_b_still_generating","area_a_cycle":area_a,"area_b_cycle":run,
                "detail":"Ciclo coincide, mas o manifesto nao certifica os produtos completos."}
    return {"state":"matching_cycle_complete","diagnosis":"ready","area_a_cycle":area_a,"area_b_cycle":run,
            "detail":"Area B validada para o mesmo ciclo IFS 0.25 da Area A."}

def github_pipeline_probe():
    import os
    from urllib.request import Request, urlopen
    token=os.environ.get("GH_TOKEN")
    if not token:
        return {"state":"unknown","diagnosis":"github_api_permission_missing",
                "detail":"O monitor nao recebeu permissao de leitura Actions."}
    url="https://api.github.com/repos/dfraposo1991-lang/MeteoFox/actions/runs?branch=main&per_page=100"
    req=Request(url,headers={"Accept":"application/vnd.github+json","Authorization":"Bearer "+token,
                             "X-GitHub-Api-Version":"2022-11-28","User-Agent":"MeteoFox-Run-Monitor/1.3"})
    try:
        with urlopen(req,timeout=15) as response:data=json.load(response)
    except Exception as exc:
        return {"state":"unknown","diagnosis":"github_api_unavailable","detail":str(exc)}
    relevant=[]
    monitor_history=[]
    for run in data.get("workflow_runs",[]):
        path=run.get("path","")
        summary={"name":run.get("name"),"status":run.get("status"),
                 "conclusion":run.get("conclusion"),"created_at":run.get("created_at"),
                 "run_started_at":run.get("run_started_at"),"updated_at":run.get("updated_at"),
                 "url":run.get("html_url"),"event":run.get("event"),
                 "queue_seconds":None}
        if run.get("created_at") and run.get("run_started_at"):
            try:
                from datetime import datetime
                created=datetime.fromisoformat(run["created_at"].replace("Z","+00:00"))
                started=datetime.fromisoformat(run["run_started_at"].replace("Z","+00:00"))
                summary["queue_seconds"]=max(0,int((started-created).total_seconds()))
            except (ValueError,TypeError):
                pass
        if path==".github/workflows/meteofox_model_run_watch_supervisor.yml":
            monitor_history.append(summary)
        if path in (".github/workflows/meteofox_ecmwf.yml",
                    ".github/workflows/meteofox_labs_refresh.yml"):
            relevant.append(summary)
    active=[r for r in relevant if r["status"] in ("queued","waiting","in_progress")]
    failed=next((r for r in relevant if r["status"]=="completed" and r["conclusion"] not in ("success","skipped")),None)
    if active:
        queued=[r for r in active if r["status"] in ("queued","waiting")]
        return {"state":"queued" if queued else "in_progress",
                "diagnosis":"github_actions_delay" if queued else "meteofox_processing",
                "detail":"Existe uma execucao de geracao ativa no GitHub Actions.",
                "runs":active,"monitor_history":monitor_history[:12]}
    if failed:
        return {"state":"workflow_failed","diagnosis":"meteofox_error",
                "detail":"A ultima execucao relevante terminou sem sucesso.","run":failed,
                "monitor_history":monitor_history[:12]}
    return {"state":"no_active_generation","diagnosis":"no_recent_workflow",
            "detail":"Nao foi encontrada execucao de geracao ativa nas ultimas 100 execucoes.",
            "latest_runs":relevant[:5],
            "monitor_history":monitor_history[:12]}

def main():
    probes={
      "ecmwf_ifs_025":lambda:ecmwf_probe("ifs","0p25"),
      "ecmwf_aifs":aifs_client_probe,
      "noaa_gfs":gfs_probe,
      "dwd_icon":icon_probe,
    }
    models={}
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures={pool.submit(fn):key for key,fn in probes.items()}
        for future in as_completed(futures):
            key=futures[future]
            try:models[key]=future.result()
            except Exception as exc:models[key]={"state":"probe_error","diagnosis":"monitor_error","detail":str(exc)}
    models["ecmwf_ifs_pair_source"]=ecmwf_ifs_resolution_pair()
    area_a=models.get("ecmwf_ifs_025",{}).get("cycle_utc")
    models["ecmwf_ifs_010"]=area_b_probe(area_a) if area_a else {
      "state":"area_a_cycle_unknown","diagnosis":"unknown",
      "detail":"Nao e possivel validar a Area B sem identificar primeiro o RUN 0.25 da Area A."}
    report={"schema":3,"checked_at":datetime.now(UTC).isoformat().replace("+00:00","Z"),
            "mode":"read_only_probe","generation_triggered":False,
            "models":models,
            "github_pipeline":github_pipeline_probe(),
            "rule":"IFS Area B 0.1 is only matched to the exact IFS Area A 0.25 cycle."}
    with open("model_run_watch.json","w",encoding="utf-8") as file:json.dump(report,file,ensure_ascii=False,indent=2)
    print(json.dumps(report,ensure_ascii=False,indent=2))

if __name__=="__main__":main()
