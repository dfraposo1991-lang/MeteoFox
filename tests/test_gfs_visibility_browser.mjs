import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
const base=process.env.MF_VIS_FIXTURE||'/tmp/mf-vis-fixture';
const manifest=JSON.parse(await fs.readFile(path.join(base,'manifest.json'),'utf8'));
const run=manifest.runs[0],cycle=Date.parse(run.run_utc);
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNwaPgPAALDAcBv0mA2AAAAAElFTkSuQmCC','base64');
for(const mobile of [false,true]){
 const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,locale:'pt-PT'});
 const errors=[],oldRequests=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.addInitScript(()=>localStorage.setItem('mf-map-tour-completed','1'));
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.pathname.includes('visibility_ecmwf_europe')||u.pathname.includes('medium-visibility')){oldRequests.push(u.href);return r.abort();}
  if(u.pathname.includes('/meteofox-gfs-hourly/visibility/')){
   const name=u.pathname.split('/meteofox-gfs-hourly/visibility/')[1];
   if(name==='manifest.json')return r.fulfill({json:manifest,headers:{'access-control-allow-origin':'*'}});
   if(!name.startsWith(run.directory+'/')||name.includes('..'))return r.abort();
   return r.fulfill({body:await fs.readFile(path.join(base,name)),contentType:'image/png',headers:{'access-control-allow-origin':'*'}});
  }
  if(u.hostname==='127.0.0.1'&&u.pathname.endsWith('/mapa.html')){const response=await r.fetch();const body=(await response.text()).replace("window.addEventListener('pagehide',stopWindCanvas);","window.addEventListener('pagehide',stopWindCanvas);window.__mfVisQA=source=>eval(source);");return r.fulfill({response,body});}
  if(u.hostname==='127.0.0.1')return r.continue();
  if(u.pathname.includes('leaflet')&&u.pathname.endsWith('.js'))return r.fulfill({body:await fs.readFile('node_modules/leaflet/dist/leaflet.js'),contentType:'application/javascript'});
  if(u.pathname.includes('leaflet')&&u.pathname.endsWith('.css'))return r.fulfill({body:await fs.readFile('node_modules/leaflet/dist/leaflet.css'),contentType:'text/css'});
  if(u.pathname.includes('chart.js')&&u.pathname.endsWith('.js'))return r.fulfill({body:await fs.readFile('node_modules/chart.js/dist/chart.umd.js'),contentType:'application/javascript'});
  if(r.request().resourceType()==='image')return r.fulfill({body:png,contentType:'image/png',headers:{'access-control-allow-origin':'*'}});
  if(r.request().resourceType()==='stylesheet')return r.fulfill({body:'',contentType:'text/css'});
  return r.fulfill({status:404,headers:{'access-control-allow-origin':'*'},body:'{}'});
 });
 await page.goto('http://127.0.0.1:8765/mapa.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof MeteoFoxVisibility!=='undefined'&&typeof window.__mfVisQA==='function');
 // Native data values at the extreme corners and in the area that ECMWF lacked.
 const samples=await page.evaluate(({cycle})=>window.__mfVisQA('('+ (async(cycle)=>{
  const value=await MeteoFoxVisibility.point({lat:17,lng:-49},[cycle,cycle+3*3600000,cycle+120*3600000,cycle+3600000]);
  const ne=await MeteoFoxVisibility.point({lat:65,lng:30},[cycle]);
  const outside=await MeteoFoxVisibility.point({lat:16.999,lng:-49},[cycle]);
  const meter=await readPointVisibilityCodes({lat:17,lng:-49},cycle-6*3600000,[cycle+3*3600000]);
  return {value,ne,outside,meter};
 }).toString()+')('+cycle+')'),{cycle});
 assert.deepEqual(samples.value.map(x=>x?.metres??null),[50,150,4050,null]);
 assert.equal(samples.ne[0].metres,50);assert.equal(samples.outside[0],null);assert.equal(samples.meter[0].metres,150);
 // The actual GFS product button still uses the native image timeline, with exact time and full bounds.
 const control=page.locator('[data-fc-product="visibility_gfs"]');
 const gfs=page.locator('#modelSet [data-m="g"]');
 // On mobile the model bar is intentionally hidden while menus are open.
 if(await gfs.isHidden()&&await page.locator('#fcBody').isVisible())await page.locator('#fcToggle').click();
 await gfs.click();
 if(await control.isHidden())await page.locator('#fcToggle').click();
 await control.click();
 await page.waitForFunction(()=>window.__mfVisQA("multiLayers.has('visibility_gfs')&&renderedFrame?.step===0"),null,{timeout:15000});
 const view=await page.evaluate(({cycle})=>window.__mfVisQA('('+ (async(cycle)=>{
  time.value='1';await draw();
  const layer=multiLayers.get('visibility_gfs');const bounds=layer.getBounds();
  const selected={stamp:Date.parse(renderedFrame.valid_utc),bounds:[[bounds.getSouth(),bounds.getWest()],[bounds.getNorth(),bounds.getEast()]],opacity:layer.options.opacity};
  forecastPoint={lat:17,lng:-49};await prepareForecastPointVisibility(cycle,cycle+3*3600000);forecastPointVisibility(forecastPoint);
  for(let i=0;i<100&&!forecastPointVisibility(forecastPoint);i++)await new Promise(r=>setTimeout(r,25));
  selected.point=forecastPointVisibility(forecastPoint);forecastPoint=null;
  return selected;
 }).toString()+')('+cycle+')'),{cycle});
 assert.equal(view.stamp,cycle+3*3600000);assert.deepEqual(view.bounds,[[17,-49],[65,30]]);assert.equal(view.opacity,.8);assert.equal(view.point.metres,150);
 await page.goto('http://127.0.0.1:8765/index.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof productMaps!=='undefined');
 const chart=await page.evaluate(async({cycle})=>{const c=await productMaps.chart('visibility',new Date(cycle-6*3600000).toISOString(),9);return c?{w:c.width,h:c.height}:null;},{cycle});
 assert.deepEqual(chart,{w:1037,h:1650});assert.deepEqual(oldRequests,[]);
 // Some unrelated API requests are intentionally unavailable in this isolated test.
 assert.ok(!errors.some(x=>/MeteoFoxVisibility|visibility_gfs|forecastPointVisibility|readPointVisibilityCodes|drawVisibility/.test(x)),JSON.stringify(errors));
 console.log('PASS',mobile?'Android viewport':'desktop','native GFS map, exact time, corners, actual point values, independent IFS-date chart and no ECMWF visibility requests');
 await page.close();
}
await browser.close();
