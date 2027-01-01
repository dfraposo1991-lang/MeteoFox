"""Fox Verified. Read MeteoFox snapshots only. Hour keys are UTC Unix hours."""
import base64, datetime as dt, gzip, io, json, os, re, time
from pathlib import Path
from urllib.request import Request, urlopen
import numpy as np

repo = 'dfraposo1991-lang/MeteoFox'
root = Path('archive')
hour = lambda t: int(dt.datetime.fromisoformat(t.replace('Z','+00:00')).timestamp()//3600)
iso = lambda h: dt.datetime.fromtimestamp(h*3600,dt.timezone.utc).strftime('%Y-%m-%dT%H:00:00Z')
now = int(time.time()//3600)
def get(path,raw=False):
    headers={'Authorization':'Bearer '+os.environ['GH_TOKEN'],'Accept':'application/vnd.github.raw+json' if raw else 'application/vnd.github+json'}
    for attempt in range(3):
        try:
            with urlopen(Request('https://api.github.com/repos/'+repo+'/'+path,headers=headers),timeout=40) as res:
                b=res.read()
            return b if raw else json.loads(b)
        except OSError:
            if attempt==2:raise
            time.sleep(2)
def source(branch):
    sha=get('git/ref/heads/'+branch)['object']['sha']
    return sha,lambda name:get('contents/'+name+'?ref='+sha,True)
def check(test):
    if not test:raise ValueError('Incompatible MeteoFox snapshot')
def entry(h):
    return state.setdefault(str(h),{'f':{}})
def save(name,obj):
    (root/name).write_text(json.dumps(obj,separators=(',',':'),allow_nan=False))

X,Y=np.arange(-49,30.1,.25),np.arange(17,65.1,.25)[:,None]
mask=((X>=-11)&(X<=-5)&(Y>=36)&(Y<=43))|((X>=-33)&(X<=-23)&(Y>=36)&(Y<=41))|((X>=-19)&(X<=-15)&(Y>=29)&(Y<=34))
xy=np.array([(x,y) for y in np.arange(42,36.9,-.25) for x in np.arange(-10,-5.99,.25)])
indices=np.full(mask.shape,-1);indices[mask]=np.arange(mask.sum())
ids=indices[((xy[:,1]-17)*4).astype(int),((xy[:,0]+49)*4).astype(int)]
check(len(ids)==357 and ids.min()>=0)

def forecasts():
    sha,read=source('meteofox-auto-v16d-data')
    tree=get('git/trees/'+sha+'?recursive=1')
    check(not tree['truncated'])
    files=[f for f in tree['tree'] if re.fullmatch(r'fields/\d{10}/storm-rain-a3.npz',f['path'])]
    check(files)
    for f in sorted(files,key=lambda x:x['path']):
        if f['sha'] in meta['seen']:continue
        with np.load(io.BytesIO(read(f['path'])),allow_pickle=False) as pack:
            runs=json.loads(str(pack['runs']))
            starts=[hour(runs[k]) for k in ('ifs','gfs','icon')]
            fields=pack['rain']
        check(all(t%6==0 for t in starts) and max(starts)-min(starts)<=6)
        check(fields.shape==(16 if len(set(starts))==1 else 14,3,int(mask.sum())))
        check(np.isfinite(fields).all() and fields.min()>=0)
        for j,frame in enumerate(fields):
            end=max(starts)+9+3*j
            if end-3<=now:continue
            for i,t in enumerate(starts):
                row=entry(end)['f'].setdefault(str(end-t),[None]*3)
                if row[i] is None:row[i]=np.round(frame[i,ids].astype(float),5).tolist()
        meta['seen'].append(f['sha'])
    meta['seen']=meta['seen'][-60:]

def merc(q):return np.arcsinh(np.tan(np.radians(q)))
lon=-30+(np.arange(2969)+.5)*80/2969
lat=np.degrees(np.arctan(np.sinh(merc(70)-(np.arange(2436)+.5)*(merc(70)-merc(32))/2436)))
ix=np.where((lon>=-10)&(lon<=-6))[0]
iy=np.where((lat>=36.9)&(lat<=42.125))[0]
cell=(np.rint((42-lat[iy])*4).astype(int)[:,None]*17+np.rint((lon[ix]+10)*4).astype(int)).ravel()
def combine(parts):
    a=np.stack(parts)
    ok=(a!=65535).all(0)
    n=np.bincount(cell[ok],minlength=357)
    total=np.bincount(cell[ok],weights=a[:,ok].sum(0),minlength=357)
    return [round(float(t)/int(c)*.01,4) if c and c>=.8*m else None for t,c,m in zip(total,n,np.bincount(cell,minlength=357))]
def radar():
    sha,read=source('observations-data')
    d=json.loads(read('observations.json'))['radar']
    g=d['grid']
    check([g[k] for k in ('bounds','width','height','scale','nodata')]==[[[32,-30],[70,50]],2969,2436,.01,65535])
    pending=meta['pending']
    for f in d['frames']:
        h=hour(f['time'])
        if f['time']!=iso(h) or h>now or str(h) in pending:continue
        end=h+(-h)%3
        if 'r' in state.get(str(end),{}):continue
        check(f['accumulation_start']==iso(h-1) and f['accumulation_end']==iso(h))
        name='radar-'+iso(h).replace('-','').replace(':','')[:-3]+'Z-acrr.bin.gz'
        check(name==f['accumulation'])
        b=np.frombuffer(gzip.decompress(read(name)),'<u2').reshape(2436,2969)[np.ix_(iy,ix)]
        pending[str(h)]=base64.b64encode(gzip.compress(b.tobytes())).decode()
    for end in range(now-12,now+1):
        keys=list(map(str,range(end-2,end+1)))
        if end%3 or not all(k in pending for k in keys):continue
        r=combine([np.frombuffer(gzip.decompress(base64.b64decode(pending[k])),'<u2') for k in keys])
        if any(v is not None for v in r):
            entry(end)['r']=r
            for k in keys:pending.pop(k)
    meta['pending']={k:v for k,v in pending.items() if int(k)>now-12}

def gauges():
    sha,read=source('main')
    s=json.loads(read('data/synop.json'))
    stations=[a for a in s['stations'] if -10<=(a.get('lon') or 0)<=-6 and 36.9<=(a.get('lat') or 0)<=42.2]
    check(stations)
    for end in range(now-78,now+1):
        if end%3:continue
        ts=[iso(end-i) for i in range(3)]
        points=[]
        for a in stations:
            ip=s['ipma_hourly'].get(a['station'],{})
            v=[ip.get(t) for t in ts]
            if all(isinstance(z,(int,float)) and z>=0 for z in v):mm=round(sum(v),3)
            else:
                records=a['history'].get(ts[0],{})
                sel=[q for z in records.values() if z.get('source')=='OGIMET SYNOP' and z.get('quality')=='VALID' for q in z.get('provenance',[]) if q.get('hours')==3 and q.get('end_utc')==ts[0] and q.get('method')=='reported' and not q.get('trace') and not q.get('lower_bound') and q.get('mm')!=None]
                if not sel:continue
                mm=sel[0]['mm']
            k=int(np.argmin(((xy-[a['lon'],a['lat']])**2).sum(1)))
            points.append([mm,k])
        if points and len(points)>=len(entry(end).get('g',[])):entry(end)['g']=points

def run():
    global state,meta
    state=json.loads((root/'verified.json').read_text())
    meta=json.loads((root/'cache.json').read_text())
    failures=[]
    Path("incomplete").unlink(missing_ok=True)
    for fn in (radar,forecasts,gauges):
        try:fn()
        except Exception as e:
            print('::warning::',fn.__name__,str(e))
            failures.append(fn.__name__)
    state={k:v for k,v in state.items() if now-720<int(k)<=now+54}
    check(state)
    save('verified.json',state)
    save('cache.json',meta)
    print('UTC',iso(now),'radar',sum('r' in v for v in state.values()),'forecasts',sum(len(v['f']) for v in state.values()),'pending',list(meta['pending']))
    if failures:Path('incomplete').write_text(','.join(failures))
if __name__=='__main__':run()
