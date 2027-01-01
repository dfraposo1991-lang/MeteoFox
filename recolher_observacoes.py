#!/usr/bin/env python3
"""Consulta METAR/SPECI OGIMET, TAF (incluindo AMD) NOAA, SYNOP OGIMET.
Mantém a última mensagem por aeródromo/tipo quando nenhuma mais recente chegou.
Um ficheiro de estado por categoria, sem séries temporais de consultas.
"""
from pathlib import Path
from datetime import datetime, timezone, timedelta
import json, re, sys
import server

DATA = Path(__file__).resolve().parent / "data"
DATA.mkdir(exist_ok=True)

def stamp():
    return datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')

def load(name):
    path=DATA/name
    try: return json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError): return {}

def save(name, data):
    path=DATA/name
    content=json.dumps(data,ensure_ascii=False,indent=2)+'\n'
    if path.exists() and path.read_text(encoding='utf-8') == content:
        return
    temp=path.with_suffix('.tmp')
    temp.write_text(content,encoding='utf-8')
    temp.replace(path)
    print('Atualizado:',path)

def hourly_intermediate_nil(station, report):
    """LPLA/LPBJ: NIL at minute 30 is not a scheduled observation."""
    if station not in ('LPLA','LPBJ','LPOV','LPMR','LPAR','LPST','LPMT'):
        return False
    raw = (report or {}).get('raw', '').strip().upper()
    return bool(re.fullmatch(r'(?:METAR\s+)?'+station+r'\s+\d{4}30Z\s+(?:AUTO\s+)?NIL\s*=?', raw))

def latest(previous, incoming):
    """Aceita mensagens apenas se forem mais recentes ou corrigidas na mesma hora."""
    newraw=(incoming or {}).get('raw','').strip()
    if not newraw: return previous
    if not previous or not previous.get('raw'): return incoming
    prevtime=previous.get('utc') or ''
    newtime=incoming.get('utc') or ''
    if newtime and prevtime:
        return incoming if newtime>prevtime or (newtime==prevtime and newraw!=previous['raw']) else previous
    # Não eliminar mensagens antigas por falta de data comparável.
    return previous

def merge_records(old, new, filter_hourly_nil=False):
    result=dict(old or {})
    for station,report in (new or {}).items():
        previous=result.get(station)
        if filter_hourly_nil and hourly_intermediate_nil(station, previous):
            previous=None
        candidate=latest(previous,report)
        if candidate:result[station]=candidate
    return result

MILITARY={'LPLA','LPBJ','LPOV','LPMR','LPAR','LPST','LPMT'}
def utc(v):
    if isinstance(v,(int,float)):return datetime.fromtimestamp(v,timezone.utc)
    return datetime.fromisoformat(v.replace('Z','+00:00')).astimezone(timezone.utc)
def nil(r):
    return bool(re.search(r'\bNIL\s*=?$',r['raw'],re.I))
def observation_data(status):
    rows=[]
    try:
        incoming=server.parse_csv(server.ogimet('metar',hours=24))
        rows.extend(incoming)
        status['OGIMET']={'utc':stamp(),'ok':bool(incoming)}
    except Exception as e:
        status['OGIMET']={'utc':stamp(),'ok':False}
        print('OGIMET:',e)
    try:
        url='https://aviationweather.gov/api/data/metar?'+server.urlencode({'ids':','.join(server.AIRPORTS),'format':'json','hours':24})
        incoming=json.loads(server.fetch(url))
        status['NOAA']={'utc':stamp(),'ok':bool(incoming)}
        for r in incoming:
            if r.get('rawOb') and r.get('obsTime'):
                raw=r['rawOb']
                if r.get('metarType')=='SPECI' and not raw.startswith('SPECI'):raw='SPECI '+raw
                rows.append({'id':r['icaoId'],'raw':raw,'utc':utc(r['obsTime']).isoformat().replace('+00:00','Z')})
    except Exception as e:
        status['NOAA']={'utc':stamp(),'ok':False}
        print('NOAA METAR:',e)
    return rows

def update_aviation(mode='aviation'):
    data=load('aviation.json')
    before=json.dumps(data,sort_keys=True)
    now=datetime.now(timezone.utc)
    cutoff=now-timedelta(hours=24)
    history=data.setdefault('history',{})
    def add(s,k,r):
        try:
            t=utc(r['utc']);raw=r['raw'].strip()
            if not raw or not cutoff<=t<=now+timedelta(minutes=5):return
            if k=='metar' and s in MILITARY and t.minute!=0:return
            item={'type':k,'utc':t.isoformat().replace('+00:00','Z'),'raw':raw}
            bucket=history.setdefault(s,[])
            key=lambda x:(x['type'],x['utc'],' '.join(x['raw'].rstrip('=').split()))
            if not any(key(x)==key(item) for x in bucket):bucket.append(item)
        except (ValueError,TypeError,KeyError,AttributeError):return
    for k in ('metar','speci','taf'):
        for s,r in data.setdefault(k,{}).items():add(s,k,r)
    successes=0
    if mode in ('aviation','metar'):
        status={}
        rows=observation_data(status)
        data['metar_attempt_utc']=stamp()
        data['metar_sources_status']=status
        if rows:data['metar_checked_utc']=data['speci_checked_utc']=stamp()
        for r in rows:
            if r['id'] in server.AIRPORTS:add(r['id'],'speci' if re.match(r'^SPECI\b',r['raw'],re.I) else 'metar',r)
        successes+=bool(rows)
    if mode in ('aviation','taf'):
        data['taf_attempt_utc']=stamp()
        data['taf_source_ok']=False
        try:
            url='https://aviationweather.gov/api/data/taf?'+server.urlencode({'ids':','.join(server.AIRPORTS),'format':'json'})
            rows=json.loads(server.fetch(url))
            for r in rows:
                if r.get('icaoId') in server.AIRPORTS and r.get('rawTAF') and r.get('issueTime'):add(r['icaoId'],'taf',{'raw':r['rawTAF'],'utc':r['issueTime']})
            successes+=bool(rows)
            data['taf_source_ok']=bool(rows)
            if rows:data['taf_checked_utc']=stamp()
        except Exception as e:print('NOAA TAF:',e)
    for s,bucket in list(history.items()):
        bucket[:]=sorted([r for r in bucket if utc(r['utc'])>=cutoff],key=lambda r:r['utc'])
        if not bucket:del history[s];continue
        if mode in ('aviation','metar'):
            slots={}
            for r in bucket:
                if r['type']=='metar' and (r['utc'] not in slots or not nil(r)):slots[r['utc']]=r
            reports=list(slots.values())
            if reports:
                last=reports[-1];chosen=last
                valid=next((r for r in reversed(reports) if not nil(r)),None)
                if nil(last):
                    run=[];interval=60 if s in MILITARY else 30
                    for r in reversed(reports):
                        if not nil(r) or (run and (utc(run[-1]['utc'])-utc(r['utc'])).total_seconds()!=interval*60):break
                        run.append(r)
                    if valid and (utc(last['utc'])-utc(run[-1]['utc'])).total_seconds()<7200:chosen=valid
                    data.setdefault('metar_nil',{})[s]={'utc':last['utc'],'raw':last['raw']}
                else:data.setdefault('metar_nil',{}).pop(s,None)
                data['metar'][s]={k:chosen[k] for k in ('raw','utc')}
            special=[r for r in bucket if r['type']=='speci' and r['utc']>data['metar'].get(s,{}).get('utc','')]
            if special:data['speci'][s]={k:special[-1][k] for k in ('raw','utc')}
            else:data['speci'].pop(s,None)
        if mode in ('aviation','taf'):
            taf=[r for r in bucket if r['type']=='taf']
            if taf:data['taf'][s]=latest(data['taf'].get(s),{k:taf[-1][k] for k in ('raw','utc')})
    data['metar_source']='OGIMET + NOAA Aviation Weather Center'
    data['speci_source']=data['metar_source']
    data['taf_source']='NOAA Aviation Weather Center'
    save('aviation.json',data)
    return successes

def update_synop():
    import synop_complement
    existing=load('synop.json')
    now=datetime.now(timezone.utc)
    incoming={}
    try:
        candidate=server.synop_data()
        if not any(s.get('latest_utc') for s in candidate.get('stations',[])):
            raise RuntimeError('Nenhuma estação trouxe observações')
        incoming=candidate
    except Exception as exc:
        print('Aviso OGIMET SYNOP:',exc,file=sys.stderr)
    ipma=None
    try:
        ipma=synop_complement.fetch_ipma()
    except Exception as exc:
        print('Aviso IPMA observações:',exc,file=sys.stderr)
    if not incoming and ipma is None:
        return 0
    merged=synop_complement.merged_snapshot(existing,incoming,ipma,server.STATIONS,server.SYNOP_COORDS,now)
    if not merged.get('reference_utc'):
        return 0
    # Keep prior snapshot when the two feeds offered no new usable reference.
    if merged.get('reference_utc')==existing.get('reference_utc') and not incoming and merged.get('ipma_hourly')==existing.get('ipma_hourly'):
        return 0
    # Preserve the already downloaded station messages independently of rainfall.
    cutoff=(now-timedelta(hours=75)).strftime('%Y-%m-%dT%H:%M:%SZ')
    decoded={}
    for feed in (existing,incoming):
        for r in feed.get('surface_reports',[]):
            if cutoff<=r['utc']<=now.strftime('%Y-%m-%dT%H:%M:%SZ') and 'AAXX' in r['raw'].split():
                decoded[(r['id'],r['utc'])]=r
    merged['surface_reports']=list(decoded.values())
    save('synop.json',merged)
    print('Referência:',merged['reference_utc'],'OGIMET:',merged.get('synop_reference_utc'),'IPMA:',merged.get('ipma_reference_utc'))
    return 1

if __name__=='__main__':
    mode=sys.argv[1] if len(sys.argv)>1 else 'all'
    if mode not in ('all','aviation','synop','metar','taf'): raise SystemExit('Modo inválido')
    count=(update_aviation('aviation' if mode=='all' else mode) if mode in ('all','aviation','metar','taf') else 0)+(update_synop() if mode in ('all','synop') else 0)
    if count==0:
        print('Nenhuma fonte disponível; últimos relatórios mantidos.')
        # Sem falhar deliberadamente o workflow quando não há novas mensagens.
