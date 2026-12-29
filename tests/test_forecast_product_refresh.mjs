import {chromium,devices} from 'playwright';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const root='http://127.0.0.1:8765',html=await fs.readFile('mapa.html','utf8'),nativeCeiling=html.includes('meteofox_ceiling.js');
const run=new Date(Math.floor(Date.now()/21600000)*21600000).toISOString(),stamp=Date.parse(run),directory=run.slice(0,13).replace(/[-T]/g,''),sha='a'.repeat(64);
const hashes=Object.fromEntries(Array.from({length:20},(_,i)=>[i%5+'_'+Math.floor(i/5)+'.png',sha]));
function manifest(ceiling){
 const product=ceiling?'gfs-ceiling':'gfs-visibility',prefix=ceiling?'CEIL':'VIS';
 return {schema:1,runs:[{product,source:'NOAA GFS',parameter:ceiling?'HGT:cloud ceiling':'VIS:surface',unit:ceiling?'ft AGL':'m',resolution:.25,projection:'EPSG:3857',bounds:[[17,-49],[65,30]],run_utc:run,directory:directory+(ceiling?'-gfs2':'-gfs1'),diagnostic_version:2,rendering:'bilinear-classes-v1',size:[2400,1800],clear_code:16777214,missing_code:16777215,frames:Array.from({length:41},(_,i)=>({step:i*3,file:prefix+'_'+String(i*3).padStart(3,'0')+'.png',valid_utc:new Date(stamp+i*10800000).toISOString(),sha256:sha})),point_tiles:{version:1,width:317,height:193,tile_size:64,hashes}}]};
}
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNwaPgPAALDAcBv0mA2AAAAAElFTkSuQmCC','base64');
const frame=(product,step)=>({x:[-10,-9.75,-9.5],y:[38,38.25,38.5],resolution:.25,step,valid_utc:new Date(stamp+step*3600000).toISOString(),[product]:Array.from({length:3},()=>[400,500,700])});
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 for(const [name,profile] of [['desktop',{viewport:{width:1440,height:900}}],['android',devices['Pixel 7']]]){
  const page=await browser.newPage({...profile,locale:'pt-PT'});
  await page.addInitScript(()=>{localStorage.setItem('mf-map-tour-completed','1');localStorage.setItem('meteofox_language','pt');localStorage.setItem('meteofox.analytics-consent.v1','denied');});
  await page.route('**/*',async r=>{
   const u=new URL(r.request().url()),p=u.pathname;
   if(p.includes('/meteofox-gfs-hourly/visibility/')||p.includes('/meteofox-gfs-hourly/ceiling/')){
    if(p.endsWith('manifest.json'))return r.fulfill({json:manifest(p.includes('/ceiling/')),headers:{'access-control-allow-origin':'*'}});
    return r.fulfill({body:png,contentType:'image/png',headers:{'access-control-allow-origin':'*'}});
   }
   if(u.origin===root){
    if(p.endsWith('/mapa.html'))return r.fulfill({contentType:'text/html',body:html.replace("window.addEventListener('pagehide',stopWindCanvas);","window.addEventListener('pagehide',stopWindCanvas);window.__refreshQA=source=>eval(source);")});
    const m=/forecast_A_(ceiling|rain)_index\.json$/.exec(p);
    if(m)return r.fulfill({json:{run_utc:run,frames:[9,12,15].map(step=>frame(m[1],step))}});
    if(p.endsWith('.json')||p.endsWith('.gz'))return r.fulfill({status:404,body:''});
    return r.continue();
   }
   if(p.includes('leaflet')&&p.endsWith('.js'))return r.fulfill({path:'node_modules/leaflet/dist/leaflet.js'});
   if(p.includes('leaflet')&&p.endsWith('.css'))return r.fulfill({path:'node_modules/leaflet/dist/leaflet.css'});
   if(r.request().resourceType()==='image')return r.fulfill({body:png,contentType:'image/png',headers:{'access-control-allow-origin':'*'}});
   return r.fulfill({status:404,body:''});
  });
  const ready=async product=>page.waitForFunction(p=>window.__refreshQA?.("selectedProducts.has("+JSON.stringify(p)+")&&multiLayers.has("+JSON.stringify(p)+")&&!!renderedFrame"),product,{timeout:20000});
  const open=async()=>{if(!await page.locator('#fcBody').isVisible())await page.locator('#fcToggle').click();};
  for(const product of ['visibility_gfs','ceiling']){
   await page.goto(root+'/mapa.html',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>typeof window.__refreshQA==='function'&&typeof window.wxHandle==='function');
   if(product==='visibility_gfs'||nativeCeiling){const gfs=page.locator('#modelSet [data-m="g"]');if(!await gfs.isVisible()&&await page.locator('#fcBody').isVisible())await page.locator('#fcToggle').click();await gfs.click();}
   await open();const checkbox=page.locator('[data-fc-product="'+product+'"]');await checkbox.click();
   await ready(product);assert.equal(await checkbox.isChecked(),true);
   assert.equal((await checkbox.locator('..').textContent()).trim(),product==='ceiling'?'Ceiling':'Visibilidade');
   // Normal browser refresh, not internal state injection.
   await page.reload({waitUntil:'domcontentloaded'});
   await ready(product);
   assert.equal(await checkbox.isChecked(),true);
   assert.equal(await page.evaluate(()=>window.wxTime.model),product==='visibility_gfs'||nativeCeiling?'GFS':'IFS');
   assert.equal(await page.locator('[data-forecast-product="'+product+'"]').textContent(),product==='ceiling'?'Ceiling':'Visibilidade');
   assert.doesNotMatch(await page.locator('#fcStatus').textContent(),/\bGFS\b/);
   await open();await checkbox.click();
   await page.waitForFunction(p=>!window.__refreshQA("selectedProducts.has("+JSON.stringify(p)+")"),product);
   await page.reload({waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>typeof window.__refreshQA==='function'&&!window.__refreshQA('restoringMapView'));
   assert.equal(await checkbox.isChecked(),false);
   console.log(name,product,'retention, selection, model, unchecked reload OK');
  }
  await page.close();
 }
}finally{await browser.close()}
