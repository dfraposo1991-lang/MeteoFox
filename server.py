"""MeteoFox local proxy: OGIMET SYNOP/METAR, NOAA TAF fallback. Python 3 stdlib."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, urlencode
from urllib.request import Request, urlopen
from datetime import datetime, timedelta, timezone
from pathlib import Path
import json, csv, io, re, time, threading, gzip

ROOT=Path(__file__).resolve().parent
STATIONS={'08532':'Sintra / BA1','08509':'Lajes / BA4','08540':'Monte Real / BA5','08534':'Montijo / BA6','08561':'Beja / BA11','08562':'Beja','08544':'Ovar / AM1','08537':'Alverca','08506':'Horta','08512':'Ponta Delgada','08524':'Porto Santo','08531':'Cabo Carvoeiro','08535':'Lisboa / Geofísico','08536':'Lisboa / Portela','08533':'Sagres','08551':'Viana do Castelo','08545':'Porto / Pedras Rubras','08521':'MADEIRA / LPMA','08554':'FARO / LPFR','08558':'Évora','08560':'Viseu'}
# Station metadata: OGIMET Portugal SYNOP listing.
STATIONS.update({"08515":"Santa Maria","08520":"Selvagem Grande","08522":"Funchal","08541":"Sines","08546":"Porto / Serra do Pilar","08548":"Coimbra / Cernache","08567":"Vila Real","08568":"Penhas Douradas","08570":"Castelo Branco","08571":"Portalegre","08575":"Bragança"})
SYNOP_COORDS={"08515":[36.95972,-25.17],"08520":[30.14528,-15.87056],"08522":[32.6475,-16.89222],"08541":[37.95444,-8.83778],"08546":[41.13833,-8.6025],"08548":[40.1575,-8.46833],"08567":[41.27417,-7.71694],"08568":[40.41667,-7.55],"08570":[39.83917,-7.47861],"08571":[39.29417,-7.42111],"08575":[41.79972,-6.73306]}
# Additional Portuguese legacy WMO identifiers: OSCAR/Surface catalogue, 2026-12-26.
SYNOP_EXTRA_STATIONS={'08511': 'ANGRA DO HEROISMO (ACORES)', '08530': 'CABO CARVOEIRO', '08550': 'CORUCHE, CRUZ DO LEAO', '08502': 'CORVO (ACORES)', '08557': 'EVORA', '08555': 'FARO/CIDADE', '08501': 'FLORES (ACORES)', '08505': 'HORTA/CASTELO BRANCO (ACORES)', '08508': 'LAJES (ACORES) (8508-0)', '08579': 'LISBOA/GAGO COUTINHO', '08553': 'LOULE, CAVALOS DO CALDEIRAO', '08578': 'LPCS (CASCAIS AERODROME)', '08539': 'OTA', '08514': 'PONTA DELGADA', '08513': 'PONTA DELGADA/OBS. (ACORES)', '08538': 'SAGRES (8538-0)', '08552': 'TANCOS'}
SYNOP_COORDS.update({'08522': [32.647525, -16.89248333], '08521': [32.693167, -16.776208], '08524': [33.071458, -16.348483], '08537': [38.88662, -9.02992], '08511': [38.65993, -27.22424], '08562': [38.025728, -7.867319], '08561': [38.0785, -7.92656], '08575': [41.80378747, -6.74283704], '08530': [39.35, -9.4], '08531': [39.361408, -9.406981], '08570': [39.839444, -7.478694], '08548': [40.15764697, -8.4685105], '08550': [39.07136, -8.40013], '08502': [39.670791, -31.112884], '08557': [38.5666666667, -7.9], '08558': [38.53654394, -7.88797201], '08554': [37.013165, -7.96717], '08555': [37.0166666667, -7.9166666667], '08501': [39.4573, -31.130796], '08506': [38.52977198, -28.62863462], '08505': [38.52114232, -28.71283894], '08508': [38.76783, -27.08716], '08509': [38.76972, -27.09583], '08579': [38.76617424, -9.12750152], '08535': [38.719078, -9.149722], '08536': [38.78914961, -9.13518651], '08553': [37.30411, -7.95299], '08578': [38.7255555556, -9.3552777778], '08540': [39.82806, -8.88286], '08534': [38.71411, -9.02473], '08539': [39.11667, -8.98333], '08544': [40.91584, -8.64119], '08568': [40.411367, -7.558653], '08514': [37.7402777778, -25.6983333333], '08512': [37.74418, -25.707954], '08513': [37.746593, -25.662619], '08571': [39.29419, -7.421202], '08545': [41.23222708, -8.67912964], '08546': [41.1384250639, -8.6025570861], '08533': [37.01275502, -8.94891335], '08538': [37, -8.95], '08515': [36.973194, -25.172794], '08541': [37.95452315, -8.8380462], '08532': [38.8342, -9.33853], '08552': [39.47576, -8.37504], '08551': [41.64882036, -8.80474528], '08567': [41.27419764, -7.71708782], '08560': [40.7148171, -7.89594234]})
AIRPORTS=['LPFR','LPPT','LPAR','LPST','LPCS','LPMT','LPBJ','LPPR','LPOV','LPMR','LPLA','LPMA','LPPS','LPPD','LPHR','LPFL','LPPI','LPSJ','LPGR','LPCR','LPAZ']
CACHE={}; LOCK=threading.Lock()
def cached(key,ttl,fn):
    with LOCK:
        item=CACHE.get(key)
        if item and time.time()-item[0]<ttl:return item[1]
    val=fn()
    with LOCK:CACHE[key]=(time.time(),val)
    return val

def fetch(url, compressed=False):
    headers={'User-Agent':'MeteoFox/4.0 educational weather viewer (+OGIMET attribution)','Accept':'text/plain,application/json,*/*'}
    if compressed:headers['Accept-Encoding']='gzip'
    req=Request(url,headers=headers)
    with urlopen(req,timeout=22) as r:
        if r.status!=200:raise RuntimeError('HTTP '+str(r.status))
        if compressed:
            wire=r.read(3_000_001)
            if len(wire)>3_000_000:raise ValueError('SYNOP response too large')
            if r.headers.get('Content-Encoding','').lower()=='gzip':
                with gzip.GzipFile(fileobj=io.BytesIO(wire)) as gz:data=gz.read(3_000_001)
            else:data=wire
            if len(data)>3_000_000:raise ValueError('SYNOP response too large')
        else:data=r.read(3_000_000)
    return data.decode('utf-8','replace')

def ogimet(kind,hours=30,block=None):
    now=datetime.now(timezone.utc);begin=now-timedelta(hours=hours)
    args={'begin':begin.strftime('%Y%m%d%H%M'),'end':now.strftime('%Y%m%d%H%M'),'header':'yes'}
    if kind=='synop':args['block']=block or '085'
    else:args['icao']='LP'
    endpoint='getsynop' if kind=='synop' else 'getmetar'
    url='https://www.ogimet.com/cgi-bin/'+endpoint+'?'+urlencode(args)
    return fetch(url,compressed=True) if kind=='synop' else fetch(url)

def parse_csv(text):
    rows=[]
    for row in csv.reader(io.StringIO(text)):
        if len(row)<7:continue
        sid=row[0].strip().strip('"')
        if not re.fullmatch(r'[A-Za-z0-9]{4,5}',sid):continue
        try: stamp=datetime(*[int(x) for x in row[1:6]],tzinfo=timezone.utc).isoformat().replace('+00:00','Z')
        except (ValueError,TypeError):continue
        rows.append({'id':sid,'utc':stamp,'raw':','.join(row[6:]).strip()})
    return rows

def precip_groups(raw):
    tokens=raw.replace('=',' ').split()
    if 'AAXX' not in tokens:return []
    sec=tokens[tokens.index('AAXX')+3:]
    if len(sec)<2:return []
    ir=sec[0][0]
    sections={1:[],3:[]}; section=1
    for token in sec[2:]:
        if token in ('333','444','555') or re.fullmatch(r'222[0-9/]{2}',token):
            section=3 if token=='333' else 0
            continue
        if section in sections:sections[section].append(token)
    # Portuguese reports use a radiation value immediately after each 55 group.
    # Consume the supplementary group before interpreting precipitation.
    filtered=[]
    skip=False
    for g in sections[3]:
        if skip:
            skip=False
            if re.fullmatch(r'[0-6][0-9/]{4}',g) and not g.startswith('55'):
                continue
        if re.fullmatch(r'55[0-9/]{3}',g):
            skip=True
            continue
        filtered.append(g)
    sections[3]=filtered
    out=[]
    for section in (1,3):
        if (section==1 and ir not in ('0','1')) or (section==3 and ir not in ('0','2')):continue
        for g in sections[section]:
            if re.fullmatch(r'6[0-9]{4}',g):
                h={'1':6,'2':12,'3':18,'4':24,'5':1,'6':2,'7':3,'8':9,'9':15}.get(g[4])
                if h is None:continue
                n=int(g[1:4])
                out.append({'mm':None if n==990 else float(n) if n<990 else (n-990)/10,'hours':h,'trace':n==990,'method':'reported','group':g,'section':section})
    for g in sections[3]:
        if re.fullmatch(r'7[0-9]{4}',g):
            n=int(g[1:])
            if n<=9999:out.append({'mm':None if n==9999 else n/10,'hours':24,'trace':n==9999,'lower_bound':n==9998,'method':'reported','group':g,'section':3})
    return out

def precip(raw):
    return next(iter(precip_groups(raw)),None)

def accumulate(records, reference=None):
    # Preserve competing observations; select exact paths by encoding uncertainty.
    edges={}
    for end,p in records:
        start=end-timedelta(hours=p['hours'])
        q=dict(p)
        g=q.get('group','')
        q['resolution_mm']=1.0 if g.startswith('6') and g[1:4].isdigit() and int(g[1:4])<990 else 0.1
        q['uncertainty_mm']=q['resolution_mm']/2
        if q.get('trace'):q['uncertainty_mm']=0.1
        edges.setdefault(end,{}).setdefault(start,[]).append(q)
    result={}
    for end in ([reference] if reference is not None else sorted(edges,reverse=True)):
        for h in (6,12,24):
            if str(h) in result:continue
            start=end-timedelta(hours=h)
            memo={}
            def score(parts):
                return (any(p.get('lower_bound') for _,_,p in parts),
                        sum(p['uncertainty_mm'] for _,_,p in parts),len(parts))
            def path(t):
                if t==start:return []
                if t in memo:return memo[t]
                options=[]
                for prev,ps in edges.get(t,{}).items():
                    if prev<start:continue
                    tail=path(prev)
                    if tail is not None:
                        options.extend([[(prev,t,p)]+tail for p in ps])
                memo[t]=min(options,key=score) if options else None
                return memo[t]
            direct=edges.get(end,{}).get(start,[])
            parts=[(start,end,min(direct,key=lambda p:score([(start,end,p)])))] if direct else path(end)
            if not parts:continue
            values=[p for _,_,p in parts]
            uncertainty=round(sum(p['uncertainty_mm'] for p in values),4)
            if direct:p=dict(values[0])
            else:
                total=round(sum(x['mm'] or 0 for x in values),1)
                trace=any(x.get('trace') for x in values)
                p={'hours':h,'mm':None if trace and total==0 else total,'trace':trace and total==0,'contains_trace':trace,'method':'calculated','components':len(parts),'lower_bound':any(x.get('lower_bound') for x in values)}
            p.update(uncertainty_mm=uncertainty,quality='VALID',provenance=[
                {**q,'start_utc':a.isoformat().replace('+00:00','Z'),'end_utc':b.isoformat().replace('+00:00','Z')} for a,b,q in reversed(parts)])
            # Compare duplicate direct reports without replacing their original values.
            for q in direct:
                if q.get('mm') is not None and p.get('mm') is not None and not (q.get('lower_bound') or p.get('lower_bound')) and abs(q['mm']-p['mm'])>uncertainty+q['uncertainty_mm']+1e-9:
                    p.update(quality='SUSPECT',suspect=True)
            result[str(h)]={**p,'utc':end.isoformat().replace('+00:00','Z')}
    for a,b in ((6,12),(6,24),(12,24)):
        x,y=result.get(str(a)),result.get(str(b))
        if not x or not y or x['utc']!=y['utc'] or y.get('lower_bound') or x.get('mm') is None or y.get('mm') is None:continue
        delta=x['mm']-y['mm']
        if delta<=1e-9:continue
        suspect=delta>x['uncertainty_mm']+y['uncertainty_mm']+1e-9
        for p in (x,y):
            if suspect:p.update(quality='SUSPECT',suspect=True)
            elif p['quality']!='SUSPECT':p['quality']='ROUNDING'
    return result

def synop_data():
    records=parse_csv(ogimet('synop',hours=75))
    available = dict(STATIONS)
    observed = {r['id'] for r in records}
    available.update({code:name for code,name in SYNOP_EXTRA_STATIONS.items() if code in observed})
    out={s:{'station':s,'name':n,'periods':{},'latest_utc':None,'reports':0,'dry_reports':0} for s,n in available.items()}
    intervals={s:[] for s in out}
    for r in sorted(records,key=lambda x:x['utc'],reverse=True):
        s=r['id']
        if s not in out:continue
        st=out[s];st['reports']+=1
        if st['latest_utc'] is None:st['latest_utc']=r['utc']
        tokens=r['raw'].split()
        if 'AAXX' in tokens:
            i=tokens.index('AAXX')+3
            if i<len(tokens) and tokens[i].startswith('3'):st['dry_reports']+=1
        end=datetime.fromisoformat(r['utc'].replace('Z','+00:00'))
        intervals[s].extend((end,p) for p in precip_groups(r['raw']))
    # Common UTC reference: latest observed whole hour across the network.
    latest=max((st['latest_utc'] for st in out.values() if st['latest_utc']),default=None)
    reference=datetime.fromisoformat(latest.replace('Z','+00:00')).replace(minute=0,second=0,microsecond=0) if latest else None
    standard=reference.replace(hour=reference.hour//3*3) if reference else None
    refs=sorted({reference,*(standard-timedelta(hours=3*i) for i in range(17))},reverse=True) if reference else []
    for s,st in out.items():
        if s in SYNOP_COORDS:st['lat'],st['lon']=SYNOP_COORDS[s]
        st['history']={t.isoformat().replace('+00:00','Z'):accumulate(intervals[s],t) for t in refs}
        st['periods']=st['history'].get(reference.isoformat().replace('+00:00','Z'),{}) if reference else {}
    return {'surface_reports':[r for r in records if r['id'] in out and 'AAXX' in r['raw'].split()], 'source':'OGIMET getsynop','references_utc':[t.isoformat().replace('+00:00','Z') for t in refs],'reference_utc':reference.isoformat().replace('+00:00','Z') if reference else None,'retrieved_utc':datetime.now(timezone.utc).isoformat(),'stations':list(out.values())}

def metar_data():
    records=parse_csv(ogimet('metar',hours=12))
    out={}
    for r in sorted(records,key=lambda x:x['utc'],reverse=True):
        if r['id'] in AIRPORTS and r['id'] not in out:out[r['id']]={'raw':r['raw'],'utc':r['utc']}
    return out

def taf_data():
    # OGIMET does not document a CSV gettaf endpoint. Use NOAA for raw TAF only, explicitly labelled.
    url='https://aviationweather.gov/api/data/taf?'+urlencode({'ids':','.join(AIRPORTS),'format':'json'})
    data=json.loads(fetch(url));out={}
    for r in data:
        sid=r.get('icaoId');raw=r.get('rawTAF')
        if sid in AIRPORTS and raw:out[sid]={'raw':raw,'utc':r.get('issueTime')}
    return out

class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):super().__init__(*a,directory=str(ROOT),**kw)
    def do_GET(self):
        path=urlparse(self.path).path
        if not path.startswith('/api/'):return super().do_GET()
        try:
            if path=='/api/synop':data=cached('synop',900,synop_data)
            elif path=='/api/aviation':
                met=cached('metar',600,metar_data)
                try:taf=cached('taf',900,taf_data);taf_source='NOAA Aviation Weather Center'
                except Exception:taf={};taf_source='indisponível'
                data={'metar':met,'taf':taf,'metar_source':'OGIMET getmetar','taf_source':taf_source}
            else:self.send_error(404);return
            body=json.dumps(data,ensure_ascii=False).encode()
            self.send_response(200);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
        except Exception as exc:
            body=json.dumps({'error':'Fonte temporariamente indisponível','detail':str(exc)},ensure_ascii=False).encode()
            self.send_response(502);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)

if __name__=='__main__':
    print('MeteoFox: http://localhost:8765');ThreadingHTTPServer(('127.0.0.1',8765),Handler).serve_forever()
