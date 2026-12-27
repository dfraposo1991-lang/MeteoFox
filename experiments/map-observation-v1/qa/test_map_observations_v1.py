"""Full map in Chromium, archived METAR/SPECI only, no calls to weather providers."""
from pathlib import Path
from datetime import datetime,timezone
from playwright.sync_api import sync_playwright
import json,gzip,struct,zlib,math
ROOT=Path.cwd()
CANDIDATE=ROOT/'experiments/map-observation-v1/candidate/mapa.html'
OUT=ROOT/'experiments/map-observation-v1/qa/results'
OUT.mkdir(exist_ok=True,parents=True)
base=(ROOT/'mapa.html').read_text()
candidate=CANDIDATE.read_text()
data=json.loads((ROOT/'data/aviation.json').read_text())
valencia=json.loads((ROOT/'data/aviation_valencia.json').read_text())
def now():return datetime.now(timezone.utc).isoformat()
def snapshot():
 stations=[]
 for id in set(data['metar'])|set(data['speci'])|set(data['taf']):
  s={'station':id}
  for k in ('metar','speci','taf'):
   r=data[k].get(id)
   if r and r.get('raw') and r.get('utc'):s[k]={'raw':r['raw'],'issued_utc':r['utc']}
  if id in data.get('metar_nil',{}) and s.get('metar'):
   old=data['metar_nil'][id]
   if old.get('utc','')>s['metar']['issued_utc']:
    s['metar_last_valid']=s['metar'];s['metar']={'raw':old.get('raw','METAR '+id+' NIL'),'issued_utc':old['utc'],'nil':True}
  stations.append(s)
 return {'ok':True,'revision':2,'utc':now(),'stations':stations}
# Use the actual cached international reports and positions, not new provider data.
world_raw=ROOT/'data/aviation_world.json.gz'
world=gzip.decompress(world_raw.read_bytes()) if world_raw.exists() else None
if world is not None:
 w=json.loads(world);w['checked_utc']=now();world=gzip.compress(json.dumps(w).encode())
# PNG tiles are neutral test backgrounds only; no external satellite/radar collection.
def png(rgb):
 def chunk(k,d):return struct.pack('>I',len(d))+k+d+struct.pack('>I',zlib.crc32(k+d)&0xffffffff)
 return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>2I5B',256,256,8,2,0,0,0))+chunk(b'IDAT',zlib.compress((b'\0'+bytes(rgb)*256)*256))+chunk(b'IEND',b'')
tiles=[png((174,190,197)),png((68,81,91))]
def make(browser,html,viewport,mobile,background=0):
 ctx=browser.new_context(viewport=viewport,is_mobile=mobile,has_touch=mobile,device_scale_factor=1,locale='pt-PT',timezone_id='UTC')
 page=ctx.new_page()
 count={'national':0,'world':0,'valencia':0};errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.add_init_script("""localStorage.setItem('mf-map-tour-completed','1');localStorage.setItem('meteofox.main-map.camera.v1',JSON.stringify({center:[38.78,-9.136],zoom:10}));""")
 def route(r):
  url=r.request.url
  headers={'access-control-allow-origin':'*'}
  if '127.0.0.1:8765/mapa.html' in url:return r.fulfill(body=html,content_type='text/html')
  if '127.0.0.1:8765/' in url:return r.continue_()
  if 'unpkg.com/leaflet@1.9.4/dist/' in url:
   file=url.split('/dist/',1)[1].split('?',1)[0];f=ROOT/'node_modules/leaflet/dist'/file
   if f.is_file():return r.fulfill(path=f,headers=headers)
  if '/api/aviation/public-snapshot' in url:
   count['national']+=1;return r.fulfill(json=snapshot(),headers=headers)
  if '/data/aviation_valencia.json' in url:
   count['valencia']+=1;return r.fulfill(json=valencia,headers=headers)
  if '/data/aviation_world.json.gz' in url and world:
   count['world']+=1;return r.fulfill(body=world,content_type='application/gzip',headers=headers)
  if r.request.resource_type=='image':
   return r.fulfill(body=tiles[background],content_type='image/png',headers=headers)
  # All remaining external network requests are blocked, including weather producers.
  return r.fulfill(status=404,body='',headers=headers)
 page.route('**/*',route)
 page.goto('http://127.0.0.1:8765/mapa.html',wait_until='domcontentloaded',timeout=45000)
 page.wait_for_function("typeof appMap!=='undefined' && !!appMap && !!data && !!markers && markers.getLayers().length===22",timeout=30000)
 if world:page.wait_for_function('!!worldMapData',timeout=20000)
 return ctx,page,count,errors
def click(p,selector,mobile=False):
 el=p.locator(selector)
 if mobile:el.tap()
 else:el.click()
def controls(p,open,mobile=False):
 if p.locator('#mapControlsPanel').is_visible()!=open:click(p,'#toggleMapControls',mobile)
def labels(p):
 return p.evaluate("""()=>[...markers.getLayers(),...worldMarkers.getLayers()].filter(m=>m.observationText).map(m=>{
 const el=m.getElement(),r=el.getBoundingClientRect(),pos=appMap.latLngToContainerPoint(m.getLatLng()),map=appMap.getContainer().getBoundingClientRect();
 return {id:m.aviationId,name:el.querySelector('.mf-aviation-name').textContent,value:el.querySelector('.mf-aviation-value').textContent,lat:m.getLatLng().lat,lon:m.getLatLng().lng,coord:[r.left+r.width/2-map.left,r.top+r.height/2-map.top],pos:[pos.x,pos.y],rect:[r.left,r.top,r.right,r.bottom],bg:getComputedStyle(el).backgroundColor,border:getComputedStyle(el).borderTopWidth,shadow:getComputedStyle(el).boxShadow};
 })""")
def original(p):
 return p.evaluate("""()=>markers.getLayers().map(m=>({id:m.aviationId,lat:m.getLatLng().lat,lon:m.getLatLng().lng,radius:m.options.radius,fill:m.options.fillColor,weight:m.options.weight})).sort((a,b)=>a.id.localeCompare(b.id))""")
def validate_labels(p,reference):
 # Let the existing 180 ms map debounce settle. Assert uniqueness after
 # each actual display update, not in the middle of a scheduled repaint.
 p.wait_for_function("worldMapTimer===null",timeout=10000)
 ls=labels(p);assert ls,'no labels'
 ids=[x['id'] for x in ls]
 assert len(ids)==len(set(ids)),('duplicate observation',ids)
 assert p.locator('.mf-aviation-text').count()==len(ls),'orphan/duplicate DOM label'
 coords={x['id']:(x['lat'],x['lon']) for x in reference}
 for x in ls:
  assert x['bg']=='rgba(0, 0, 0, 0)' and x['border']=='0px' and x['shadow']=='none',x
  assert math.dist(x['coord'],x['pos'])<=2.0,x
  if x['id'] in coords:assert (x['lat'],x['lon'])==coords[x['id']],x
 for i,a in enumerate(ls):
  l,t,r,b=a['rect']
  for c in ls[i+1:]:
   ll,tt,rr,bb=c['rect'];assert not(l<rr-1 and r>ll+1 and t<bb-1 and b>tt+1),(a,c)
 return ls
def setmode(p,mode,mobile=False):
 controls(p,True,mobile)
 click(p,'#mfAviationMode-'+mode,mobile)
 p.wait_for_function("m=>aviationDisplayMode===m",arg=mode)
 controls(p,False,mobile)
 p.wait_for_function("!document.querySelector('#mapControlsPanel:not([hidden])')")
def current_expected(p,id,mode):
 return p.evaluate("([id,mode])=>{const r=labelReport(data,id);const v=observedMetarValues(r);return mode==='wind'?v.wind:v.temperature+' °C'}",[id,mode])
# Test exact parser function from candidate independently, including malformed inputs.
with sync_playwright() as pw:
 browser=pw.chromium.launch(headless=True,args=['--no-sandbox'])
 for viewport,mobile,background in [({'width':1363,'height':937},False,0),({'width':390,'height':844},True,1),({'width':320,'height':568},True,0)]:
  tag=('mobile' if mobile else 'desktop')+'-'+str(viewport['width'])
  cb,b,bc,be=make(browser,base,viewport,mobile,background)
  cc,c,ccount,ce=make(browser,candidate,viewport,mobile,background)
  reference=original(b)
  assert reference==original(c),'default coloured markers changed'
  assert c.locator('#mfAviationMode-metar').is_checked()
  assert c.locator('#satTools .mf-opacity-controls').is_hidden()
  assert c.locator('#satTools button[aria-expanded=false]').filter(has_text='Opacidade').count()==1
  controls(c,True,mobile)
  # The collapsed controls keep their original values, and still toggle.
  opacity=c.locator('#satTools button').filter(has_text='Opacidade')
  if mobile:opacity.tap()
  else:opacity.click()
  assert c.locator('#satTools .mf-opacity-controls').is_visible()
  assert c.locator('#satTools input[aria-label="Opacidade satélite"]').input_value()==b.locator('#satTools input[aria-label="Opacidade satélite"]').input_value()
  assert c.locator('#satTools input[aria-label="Opacidade radar"]').input_value()==b.locator('#satTools input[aria-label="Opacidade radar"]').input_value()
  if mobile:opacity.tap()
  else:opacity.click()
  assert c.locator('#satTools .mf-opacity-controls').is_hidden()
  controls(c,False,mobile)
  # Compare original map marker positions at identical zoom and centre.
  b.screenshot(path=str(OUT/(tag+'-metar.png')))
  before=ccount.copy()
  for mode in ('temperature','wind'):
   setmode(c,mode,mobile)
   c.wait_for_function("markers.getLayers().some(m=>m.observationText)")
   info=validate_labels(c,reference)
   assert c.locator('#mfAviationMode-'+mode).is_checked() and not c.locator('#mfAviationMode-metar').is_checked()
   lppt=next((x for x in info if x['id']=='LPPT'),None)
   assert lppt is not None,info
   assert lppt['name']=='Lisboa' and lppt['value']==current_expected(c,'LPPT',mode),lppt
   assert lppt['value']==('13 °C' if mode=='temperature' else '340° 15 kt'),lppt
   assert c.locator('.leaflet-meteofoxAirports-pane path.leaflet-interactive[data-meteogram-icao]').count()==0
   c.screenshot(path=str(OUT/(tag+'-'+mode+'.png')))
   el=c.locator('.mf-aviation-text[data-meteogram-icao="LPPT"]')
   if mobile:el.tap()
   else:el.click()
   c.wait_for_function("!!document.querySelector('.leaflet-popup-content') && document.querySelector('.leaflet-popup-content').textContent.includes('LPPT')")
   assert 'METAR' in c.locator('.leaflet-popup-content').first.inner_text()
   c.evaluate("appMap.closePopup()")
   print('PASS',tag,mode,lppt['name'],lppt['value'],len(info),'texts, no overlaps, exact positions and transparent backgrounds')
  # Zoom out: more dense groups must not overlap. On zoom in, stations are revealed.
  c.evaluate("appMap.setView([39.6,-8.2],6,{animate:false})")
  validate_labels(c,reference)
  c.evaluate("appMap.setView([38.78,-9.136],10,{animate:false})")
  validate_labels(c,reference)
  # Switch modes only; fetch counters must remain unchanged.
  setmode(c,'metar',mobile)
  c.wait_for_function('worldMapTimer===null',timeout=10000)
  assert original(c)==reference
  assert c.locator('.mf-aviation-text').count()==0
  assert ccount==before,(ccount,before)
  # International text: code fallback; no additional provider calls when switching.
  if world:
   c.evaluate("appMap.setView([49.0097,2.5479],11,{animate:false})")
   c.wait_for_function("worldMarkers.getLayers().some(m=>m.aviationId==='LFPG')",timeout=10000)
   setmode(c,'temperature',mobile)
   c.wait_for_function("worldMarkers.getLayers().some(m=>m.observationText?.place==='LFPG')",timeout=10000)
   validate_labels(c,reference)
  assert not [e for e in ce if e not in be],(ce,be)
  # Test bulletin edge cases; no forecast or remark values used.
  examples=[
   ('METAR LPPT 270900Z 27015G25KT 9999 SCT030 12/06 Q1010=',12,'270° 15G25 kt'),
   ('SPECI LPPT 270901Z VRB03KT CAVOK M02/M05 Q1010',-2,'VRB 3 kt'),
   ('METAR LPPT 270900Z 00000KT CAVOK 00/M01 Q1010',0,'Calmo'),
   ('METAR ZBAA 270900Z 18005G10MPS CAVOK 13/04 Q1010',13,'180° 10G19 kt'),
   ('METAR LPPT 270900Z 270//KT CAVOK ///// Q1010 RMK 25/15',None,None),
   ('METAR LPPT 270900Z NIL',None,None),
   ('TAF LPPT 270900Z 2710/2718 27020KT 10/03',None,None)]
  for raw,temp,wind in examples:
   assert c.evaluate("r=>observedMetarValues({raw:r})",raw)=={'temperature':temp,'wind':wind},raw
  print('PASS',tag,'default identical; opacity collapsed; popups; no extra meteorological requests; parser variants')
  cb.close();cc.close()
 browser.close()
