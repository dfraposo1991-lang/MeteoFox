import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const geo=JSON.parse(await readFile('avisos_limites.json','utf8'));
const islands=JSON.parse(await readFile('avisos_ilhas.json','utf8'));
const original=geo.districts.concat(geo.municipalities);
const all=original.concat(islands);
const regions=['PT','Açores','Madeira'];
const territory=f=>regions.includes(f.properties.district)?f.properties.district:'PT';
const now=Date.now(),start=Math.floor(now/10800000)*10800000;
const times=[start,start+10800000].map(t=>new Date(t).toISOString());
const run=new Date(start-9*3600000).toISOString();
const id=(name,features=all)=>features.findIndex(f=>f.properties.name===name&&Number(f.properties.code)>=31&&String(f.properties.code).length===2);
const wetAz=id('São Miguel'),dryAz=id('Terceira'),wetMd=id('Porto Santo'),dryMd=id('Madeira');
const levels=new Map([[wetAz,3],[dryAz,0],[wetMd,2],[dryMd,0]]);
const regional=new Map([[geo.districts.findIndex(f=>f.properties.name==='Açores'),2],[geo.districts.findIndex(f=>f.properties.name==='Madeira'),1]]);
function fixture(legacy=false){
 const make=(key,thermal=false)=>Object.fromEntries(regions.map(r=>{
  const values={};
  all.forEach((f,i)=>{
   if(territory(f)!==r||(legacy&&i>=328))return;
   values[i]=[key==='rain'?(levels.get(i)??regional.get(i)??0):0,0];
  });
  const result={runs:{IFS:run},times,values};
  if(thermal){result.ends=times.map(t=>new Date(Date.parse(t)+10800000).toISOString());result.dates=['2026-12-27','2026-12-28']}
  return [r,thermal?{IFS:result}:{IFS:result,combined:result}];
 }));
 return {rain:{version:19,run,regions:make('rain'),thunder:{version:27,run,regions:make('thunder')}},
  gust:{version:18,run,regions:make('gust')},
  heat:{version:20,run,heat:make('heat',true),cold:make('cold',true),snow:{version:25,run,regions:make('snow')}}};
}
const raw=await readFile('meteofox_warning_preview.js','utf8');
// Test-only access to the actual rendered Leaflet layer and card state. Never ship this hook.
const source=raw.replace('if(home&&onPage())openMap();',`window.__waQA={
  layers:()=>layer?.getLayers().map(l=>({name:l.feature.properties.name,code:l.feature.properties.code,pos:l.feature.pos,fill:l.options.fillColor,opacity:l.options.fillOpacity})),
  card:name=>{const f=layer.getLayers().find(l=>l.feature.properties.name===name).feature;return autoCard(f,warningRows(f,Date.now()),Date.now()).textContent},
  groups:()=>({legacy:db.districts.concat(db.municipalities).map(f=>f.pos),islands:db.islands.map(f=>f.pos)}),
  active:()=>auto.active||auto.overview
 };if(home&&onPage())openMap();`);
assert.notEqual(source,raw);
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=','base64');
try{
 for(const [legacy,mobile,mainMap] of [[true,false,false],[false,false,false],[false,true,false],[false,false,true],[false,true,true]]){
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1366,height:900},locale:'pt-PT',...(mobile?{hasTouch:true,isMobile:true}: {})});
  const data=fixture(legacy),counts={rain:0,gust:0,heat:0};
  const fulfill=json=>r=>r.fulfill({status:200,json,headers:{'access-control-allow-origin':'*'}});
  await page.addInitScript(()=>localStorage.setItem('mf-map-tour-completed','1'));
  // Keep the synthetic warning test isolated from external feeds.
  await page.route('**/*',r=>{
   const u=new URL(r.request().url()),n=u.pathname.split('/').pop();
   if(n==='leaflet.js'||n==='leaflet.css')return r.fulfill({path:'node_modules/leaflet/dist/'+n});
   if(n==='chart.umd.min.js')return r.fulfill({path:'node_modules/chart.js/dist/chart.umd.js'});
   if(u.origin==='http://127.0.0.1:8765'&&!/\.(json|gz)$/.test(u.pathname))return r.continue();
   if(r.request().resourceType()==='image')return r.fulfill({body:png,contentType:'image/png'});
   return r.fulfill({status:404,headers:{'access-control-allow-origin':'*'}});
  });

  // Hold the real entry script to inspect the first paint of the AUTO route.
  let entered,release;const blocked=new Promise(r=>entered=r),unblock=new Promise(r=>release=r);
  await page.route('**/meteofox_warning_preview.js*',async r=>{
   if(new URL(page.url()).searchParams.get('avisos')==='auto'){entered();await unblock;}
   return r.fulfill({status:200,body:source,contentType:'application/javascript'});
  });
  async function checkDirectEntry(){
   await blocked;
   try{
    assert(await page.locator('#overview').evaluate(e=>getComputedStyle(e).visibility==='hidden'),'direct AUTO entry must hide the summary before loading the dialog');
    assert.equal(await page.locator('#waDialog[open]').count(),0);
   }finally{release();}
  }
  await page.route('**/avisos_limites.json*',fulfill(geo));await page.route('**/avisos_ilhas.json*',fulfill(islands));
  for(const [key,file] of [['rain','avisos_precipitacao'],['gust','avisos_rajadas'],['heat','avisos_temperatura']]){
   await page.route('**/'+file+'.json*',r=>{counts[key]++;return fulfill(data[key])(r)});
  }
  await page.route(/(?:tile\.openstreetmap\.org|arcgisonline\.com)\//,r=>r.fulfill({status:200,body:png,contentType:'image/png'}));
  const opening=page.goto('http://127.0.0.1:8765/'+(mainMap?'mapa.html':'index.html?avisos=auto'),{waitUntil:'domcontentloaded'});
  if(!mainMap)await Promise.race([checkDirectEntry(),opening.then(()=>{throw Error('AUTO entry did not wait for the warning script')})]);
  await opening;
  if(mainMap){await page.locator('#mfCategoryRail > #warningToggle').click();assert(await page.locator('#waMenu').isVisible());assert.equal(await page.locator('#warningToggle svg').count(),1);await page.locator('#waAuto').click()}
  await page.waitForFunction(()=>window.__waQA?.active(),null,{timeout:30000});
  await page.locator('#waArea').selectOption('districts');
  await page.waitForFunction(count=>__waQA.layers()?.length===count,legacy?20:29);
  const items=await page.evaluate(()=>__waQA.layers());
  const byName=Object.fromEntries(items.map(i=>[i.name,i]));
  const positions=await page.evaluate(()=>__waQA.groups());
  assert.deepEqual(positions.legacy,Array.from({length:328},(_,i)=>i));
  assert.deepEqual(positions.islands,Array.from({length:11},(_,i)=>328+i));
  if(legacy){
   assert.ok(byName.Açores&&!byName['São Miguel']);
   assert.match(await page.locator('#waInfo').innerText(),/Dados por ilha pendentes/);
   assert.equal(byName.Açores.fill,'#ff8700');
  }else{
   assert.ok(!byName.Açores);
   assert.equal(byName['São Miguel'].fill,'#dc2637');
   assert.equal(byName.Terceira.opacity,0);
   assert.equal(byName['Porto Santo'].fill,'#ff8700');
   assert.equal(byName.Madeira.opacity,0);
   const card=await page.evaluate(()=>__waQA.card('São Miguel'));
   assert.match(card,/São MiguelIlha · AUTO/);assert.match(card,/Precipitação · Vermelho/);
   assert.doesNotMatch(await page.locator('#waInfo').innerText(),/Dados por ilha pendentes/);
  }
  const before={...counts};
  await page.locator('#waArea').selectOption('municipalities');
  await page.waitForFunction(()=>__waQA.layers()?.length===308);
  assert.deepEqual(counts,before,'No additional forecast retrieval on division switches');
  if(mainMap){
   const next=page.locator('#waMapMore').click({noWaitAfter:true});
   await checkDirectEntry();await next;
   await page.waitForFunction(()=>document.querySelector('#waDialog')?.open);
  }
  assert(await page.locator('#waDialog').evaluate(e=>e.open),'auto map dialog opened');
  assert.equal(await page.locator('html').evaluate(e=>e.classList.contains('mf-warning-entry')),false);
  await page.locator('#waExit').click();await page.waitForFunction(()=>new URL(location.href).searchParams.get('avisos')!=='auto');
  assert(await page.locator('#overview').isVisible(),'closing warnings restores the summary');
  await page.close();
 }
 console.log('PASS AUTO district/ilha: old IDs and forecasts retained, exact independent island levels, desktop/mobile and interactive map, no extra retrieval');
}finally{await browser.close()}

