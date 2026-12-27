"""Exercise the exact JS renderer on local Chromium with archived data fixtures.
No external HTTP requests; capture unchanged SVG geometry and weather-only DOM changes.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
from html import escape
import json,copy,os
ROOT=Path(__file__).resolve().parents[1];work=ROOT/'experiments/sintese-v1';base=work/'base';candidate=work/'candidate';data=json.loads((work/'archive-comparison.json').read_text()); mixed=json.loads((work/'mixed-cycle-verification.json').read_text())
index=(base/'index.html').read_text();preview=index[index.index('<div class="card"><h3>Meteograma</h3>'):index.index('<div class="card"><h3>Previsão diária')];modal=index[index.index('<div id="meteoDialog"'):index.index('\n<style>\n.skew-dialog[hidden]')];css=(base/'meteofox_meteograma.css').read_text();fixture_html='<html lang="pt"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:system-ui;margin:8px}.card{width:min(670px,100%);box-sizing:border-box}'+css+'</style></head><body>'+preview+modal+'</body></html>'
url='https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/main/avisos_precipitacao.json'

def make(browser,variant,payload,viewport=None,mobile=False):
 c=browser.new_context(viewport=viewport or {'width':1363,'height':937},is_mobile=mobile,has_touch=mobile,device_scale_factor=1,locale='pt-PT')
 p=c.new_page();p.set_content(fixture_html)
 p.evaluate('''([payload,url])=>{window.__requests=[];window.fetch=async (u,o)=>{window.__requests.push(String(u));if(String(u)!==url)throw Error('unexpected network request');return {ok:true,json:async()=>payload};}}''',[payload,url]);p.add_script_tag(path=str(variant/'meteofox_meteograma.js'));return c,p

def set_case(p,case):
 p.evaluate('''c=>{MeteoFoxMeteogram.loading(c.name);MeteoFoxMeteogram.setForecast(c.name,c.rows,{point:c.point});}''',case)

def ready(p,count):
 p.wait_for_function('''n=>document.querySelectorAll('#meteoSmallSvg [data-mf-thunder]').length===n''',arg=count,timeout=5000)

def geometry(p,id):
 return p.locator('#'+id).evaluate('(el)=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height,el.getAttribute("viewBox")]}')

def svg(p,id,normalize,indices):
 return p.locator('#'+id).evaluate('''(el,{normalize,indices})=>{const s=el.cloneNode(true);if(normalize)for(const i of indices){const mid=191+i*42;for(const e of [...s.children])if(e.getAttribute('data-mf-thunder')==='1'&&Number(e.querySelector('text').getAttribute('x'))===mid||e.getAttribute('transform')==='translate('+(mid-17)+' 78) scale(.43)'||e.tagName==='text'&&e.getAttribute('x')===String(mid)&&e.getAttribute('y')==='107')e.remove();}return s.outerHTML}''',{'normalize':normalize,'indices':indices})

with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('MF_CHROMIUM') or None,headless=True,args=['--no-sandbox'])
 cb,b=make(browser,base,data['payload']);cc,c=make(browser,candidate,data['payload']);errors=[];c.on('pageerror',lambda e:errors.append(str(e)))
 visual=[]
 for case in data['cases']:
  set_case(b,case);set_case(c,case);ready(c,case['expected']);indices=[i for i,d in enumerate(case['details']) if d['expected']]
  assert geometry(b,'meteoSmallSvg')==geometry(c,'meteoSmallSvg'),case['id']
  assert svg(b,'meteoSmallSvg',True,indices)==svg(c,'meteoSmallSvg',True,indices),case['id']+' compact SVG changed outside storm symbols'
  actual=c.locator('#meteoSmallSvg [data-mf-thunder] > text').evaluate_all('(es)=>es.map(e=>Number(e.getAttribute("x")))')
  assert actual==[191+42*i for i in indices],(case['id'],actual,indices)
  b.locator('#meteoPreview').click();c.locator('#meteoPreview').click();assert c.locator('#meteoDialog').is_visible();
  assert geometry(b,'meteoLargeSvg')==geometry(c,'meteoLargeSvg')
  assert svg(b,'meteoLargeSvg',True,indices)==svg(c,'meteoLargeSvg',True,indices),case['id']+' enlarged SVG changed outside storm symbols'
  assert b.locator('#meteoDetails').inner_text()==c.locator('#meteoDetails').inner_text()
  # The comparison preserves the original selected interval / overlay too.
  visual.append({'id':case['id'],'name':case['name'],'expected':case['expected'],'old':svg(b,'meteoLargeSvg',False,[]),'new':svg(c,'meteoLargeSvg',False,[])})
  for p in (b,c):p.locator('#meteoNext').click()
  assert b.locator('#meteoTimeSlider').input_value()==c.locator('#meteoTimeSlider').input_value()=='1'
  assert b.locator('#meteoDetails').inner_text()==c.locator('#meteoDetails').inner_text()
  for p in (b,c):p.locator('#meteoClose').click()
  print('PASS archive',case['id'],case['expected'],'exact SVG outside weather symbols')
 assert c.evaluate('window.__requests')==[url] # one existing dataset per cached session; 7 places
 assert not errors,errors
 cb.close();cc.close()
 # Native Android sizes, same layout and controls; no new overflow.
 for w,h in [(390,844),(320,568),(667,320)]:
  cb,b=make(browser,base,data['payload'],{'width':w,'height':h},True);cc,c=make(browser,candidate,data['payload'],{'width':w,'height':h},True)
  case=data['cases'][-1];set_case(b,case);set_case(c,case);ready(c,5)
  assert geometry(b,'meteoSmallSvg')==geometry(c,'meteoSmallSvg')
  for p in (b,c):p.locator('#meteoPreview').tap()
  assert geometry(b,'meteoLargeSvg')==geometry(c,'meteoLargeSvg')
  assert b.locator('.meteo-modal-body').evaluate('e=>[e.clientWidth,e.scrollWidth,e.clientHeight,e.scrollHeight]')==c.locator('.meteo-modal-body').evaluate('e=>[e.clientWidth,e.scrollWidth,e.clientHeight,e.scrollHeight]')
  assert c.locator('#meteoLargeSvg [data-mf-thunder]').count()==5
  c.locator('#meteoClose').tap();assert not c.locator('#meteoDialog').is_visible()
  print('PASS Android touch',w,h,'unchanged dimensions & scroll');cb.close();cc.close()
 # Test fallback when the new optional product is absent, malformed or from another IFS cycle.
 invalids=[{'thunder':{'version':27,'regions':{'PT':{'values':[3]}}}},copy.deepcopy(data['payload']),copy.deepcopy(data['payload']),copy.deepcopy(data['payload'])]
 invalids[1]['thunder']['point_thunder']['frames'][4]['mask']='bad';invalids[2]['thunder']['runs']['IFS']='2026-12-25T18:00:00Z';invalids[3]['thunder']['point_thunder']['frames'][0]['step']=12
 for i,payload in enumerate(invalids):
  cc,c=make(browser,candidate,payload);set_case(c,data['cases'][-1]);c.wait_for_function('window.__requests.length===1');ready(c,0);assert c.locator('#meteoPreview').is_enabled();cc.close();print('PASS fallback',i)
 # Test actual mixed cohort from current V26 score samples. Use the real end times,
 # only determinate point conditions; no claim about ambiguous 3-hour rain cases.
 cc,c=make(browser,candidate,mixed['payload']);ifs=mixed['runs']['ifs'];template=data['cases'][-1]['rows'][0]
 from datetime import datetime
 for point in mixed['cases']:
  rows=[];expected=0
  for r in point['rows']:
   if not r['determinate']:continue
   lead=int((datetime.fromisoformat(r['valid'])-datetime.fromisoformat(ifs)).total_seconds()/3600)
   rows.append({**template,'run_utc':ifs,'valid_utc':r['valid'],'step_h':lead});expected+=r['result']
  test={'name':point['name'],'point':point['point'],'rows':rows};set_case(c,test); ready(c,expected)
  if expected:
   wrong=copy.deepcopy(test);wrong['rows']=[{**r,'run_utc':mixed['run'],'step_h':r['step_h']-6} for r in wrong['rows']];set_case(c,wrong);ready(c,0)
 print('PASS mixed real cohort 18 sampled points; correct IFS run required');cc.close()
 # Save a comparison image based on the exact outputs. No mock meteorology; archived rows only.
 selected=['deep','thunder','hot','lisboa'];blocks=[]
 for key in selected:
  v=next(x for x in visual if x['id']==key);blocks.append('<section><h2>'+escape(v['name'])+' <span>'+str(v['expected'])+'/8 prazos com ⛈️</span></h2><div class="pair"><div>'+v['old']+'</div><div>'+v['new']+'</div></div></section>')
 doc='''<!doctype html><html lang="pt"><meta charset="utf-8"><style>body{font:15px system-ui;color:#16466f;background:#edf3f7;margin:0;padding:24px}h1{font-size:25px;margin:0 0 6px}p{margin:0 0 15px;color:#42586c}h2{font-size:16px;margin:6px 0 7px;display:flex;justify-content:space-between}h2 span{font-size:12px;font-weight:500;color:#53687d}.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}.pair>div{background:white;border:1px solid #cbd9e3;border-radius:8px;overflow:hidden}.pair svg{display:block;width:100%;height:auto}.heads{margin:10px 0;display:grid;grid-template-columns:1fr 1fr;gap:12px;font-weight:700;font-size:16px;text-align:center}section{margin-bottom:14px}small{color:#53687d}</style><body><h1>MeteoFox • Síntese V1</h1><p>Dados reais arquivados • IFS/GFS/ICON 26/12 06Z • horas UTC • simulação de previsão, não observação de trovoada</p><div class="heads"><div>Atual</div><div>V1</div></div>'''+''.join(blocks)+'<small>O desenho original foi preservado; apenas o símbolo da linha Nuvens muda. Nos restantes prazos, o meteograma permanece igual.</small></body></html>'
 vp=browser.new_page(viewport={'width':1200,'height':950},device_scale_factor=1);vp.set_content(doc);vp.locator('svg').first.wait_for();out=Path(os.environ.get('MF_COMPARISON_PNG', str(work/'MeteoFox-Sintese-V1-comparacao.png')));vp.screenshot(path=str(out),full_page=True);(work/'comparison.html').write_text(doc);print('Saved',out);browser.close()
