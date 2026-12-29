import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
const baseline=process.env.MF_RASTER_BASELINE||null;
const base=process.env.MF_CEIL_FIXTURE||'/tmp/mf-ceil-fixture';
const manifest=JSON.parse(await fs.readFile(path.join(base,'manifest.json'),'utf8'));
const visBase='/tmp/mf-vis-fixture',visManifest=JSON.parse(await fs.readFile(path.join(visBase,'manifest.json'),'utf8'));
const run=manifest.runs[0],cycle=Date.parse(run.run_utc);
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNwaPgPAALDAcBv0mA2AAAAAElFTkSuQmCC','base64');
for(const mobile of [false,true]){
 const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,locale:'pt-PT'});
 const errors=[],oldRequests=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.addInitScript(()=>localStorage.setItem('mf-map-tour-completed','1'));
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(/forecast_[AB]_ceiling/.test(u.pathname)){oldRequests.push(u.href);return r.abort();}
  if(u.pathname.includes('/meteofox-gfs-hourly/visibility/')){
   const name=u.pathname.split('/meteofox-gfs-hourly/visibility/')[1];
   if(name==='manifest.json')return r.fulfill({json:visManifest,headers:{'access-control-allow-origin':'*'}});
   if(!name.startsWith(visManifest.runs[0].directory+'/')||name.includes('..'))return r.abort();
   return r.fulfill({body:await fs.readFile(path.join(visBase,name)),contentType:'image/png',headers:{'access-control-allow-origin':'*'}});
  }
  if(u.pathname.includes('/meteofox-gfs-hourly/ceiling/')){
   const name=u.pathname.split('/meteofox-gfs-hourly/ceiling/')[1];
   if(name==='manifest.json')return r.fulfill({json:manifest,headers:{'access-control-allow-origin':'*'}});
   if(!name.startsWith(run.directory+'/')||name.includes('..'))return r.abort();
   return r.fulfill({body:await fs.readFile(path.join(base,name)),contentType:'image/png',headers:{'access-control-allow-origin':'*'}});
  }
  if(u.hostname==='127.0.0.1'&&u.pathname.endsWith('/mapa.html')){const response=await r.fetch();const source=baseline?await fs.readFile(baseline,'utf8'):await response.text();const body=source.replace("window.addEventListener('pagehide',stopWindCanvas);","window.addEventListener('pagehide',stopWindCanvas);window.__mfCeilQA=source=>eval(source);");return r.fulfill({response,body});}
  if(u.hostname==='127.0.0.1')return r.continue();
  if(u.pathname.includes('leaflet')&&u.pathname.endsWith('.js'))return r.fulfill({body:await fs.readFile('node_modules/leaflet/dist/leaflet.js'),contentType:'application/javascript'});
  if(u.pathname.includes('leaflet')&&u.pathname.endsWith('.css'))return r.fulfill({body:await fs.readFile('node_modules/leaflet/dist/leaflet.css'),contentType:'text/css'});
  if(u.pathname.includes('chart.js')&&u.pathname.endsWith('.js'))return r.fulfill({body:await fs.readFile('node_modules/chart.js/dist/chart.umd.js'),contentType:'application/javascript'});
  if(r.request().resourceType()==='image')return r.fulfill({body:png,contentType:'image/png',headers:{'access-control-allow-origin':'*'}});
  if(r.request().resourceType()==='stylesheet')return r.fulfill({body:'',contentType:'text/css'});
  return r.fulfill({status:404,headers:{'access-control-allow-origin':'*'},body:'{}'});
 });
 await page.goto('http://127.0.0.1:8765/mapa.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof MeteoFoxCeiling!=='undefined'&&typeof window.__mfCeilQA==='function');
 // Native data values at the extreme corners and in the area that ECMWF lacked.
 const samples=await page.evaluate(({cycle})=>window.__mfCeilQA('('+ (async(cycle)=>{
  const value=await MeteoFoxCeiling.point({lat:17,lng:-49},[cycle,cycle+3*3600000,cycle+120*3600000,cycle+3600000]);
  const ne=await MeteoFoxCeiling.point({lat:65,lng:30},[cycle]);
  const outside=await MeteoFoxCeiling.point({lat:16.999,lng:-49},[cycle]);
  const meter=await MeteoFoxCeiling.point({lat:17,lng:-49},[cycle+3*3600000,cycle+6*3600000,cycle+9*3600000]);
  return {value,ne,outside,meter};
 }).toString()+')('+cycle+')'),{cycle});
 assert.deepEqual(samples.value.map(x=>x?.feet??null),[50,150,4050,null]);
 assert.equal(samples.ne[0].feet,50);assert.equal(samples.outside[0],null);assert.equal(samples.meter[0].feet,150);assert.equal(samples.meter[1].clear,true);assert.equal(samples.meter[2],null);
 // The actual GFS product button still uses the native image timeline, with exact time and full bounds.
 const control=page.locator('[data-fc-product="ceiling"]');
 const gfs=page.locator('#modelSet [data-m="g"]');
 // On mobile the model bar is intentionally hidden while menus are open.
 if(await gfs.isHidden()&&await page.locator('#fcBody').isVisible())await page.locator('#fcToggle').click();
 await gfs.click();
 if(await control.isHidden())await page.locator('#fcToggle').click();
 await control.click();
 await page.waitForFunction(()=>window.__mfCeilQA("multiLayers.has('ceiling')&&renderedFrame?.step===0"),null,{timeout:15000});
 const view=await page.evaluate(({cycle})=>window.__mfCeilQA('('+ (async(cycle)=>{
  time.value='1';await draw();
  const layer=multiLayers.get('ceiling');const bounds=layer.getBounds();
  const selected={stamp:Date.parse(renderedFrame.valid_utc),bounds:[[bounds.getSouth(),bounds.getWest()],[bounds.getNorth(),bounds.getEast()]],opacity:layer.options.opacity};
  forecastPoint={lat:17,lng:-49};await prepareForecastPointCeiling(cycle,cycle+3*3600000);forecastPointCeiling(forecastPoint);
  for(let i=0;i<100&&!forecastPointCeiling(forecastPoint);i++)await new Promise(r=>setTimeout(r,25));
  selected.point=forecastPointCeiling(forecastPoint);forecastPoint=null;
  return selected;
 }).toString()+')('+cycle+')'),{cycle});
 assert.equal(view.stamp,cycle+3*3600000);assert.deepEqual(view.bounds,[[17,-49],[65,30]]);assert.equal(view.opacity,.8);assert.equal(view.point.feet,150);
 const animation=await page.evaluate(({baseline})=>window.__mfCeilQA('('+ (async(baseline)=>{
  const results=[];
  for(const product of ['ceiling','visibility_gfs']){
   if(mode!==product){
    window.wxReset();const d=await load(product);selectedProducts.set(product,d);grid=d;mode=product;time.max=d.frames.length-1;
   }
   for(const speed of [.5,1,1.5,2]){
    stop();time.value='4';await draw();
    while(forecastSpeeds[forecastSpeedIndex]!==speed)el('fcSpeed').click();
    // Warm up the next three exact cached, decoded frames before measuring.
    await Promise.all([5,6,7].map(i=>visImage(grid.frames[i].url)));
    const layer=multiLayers.get(product),element=layer.getElement(),previous=renderedFrame.step;
    if(!baseline&&(element.width!==2400||element.height!==1800))throw Error('Incorrect bilinear raster dimensions');
    const dummy=new Image();dummy.src=grid.frames[4].url;await dummy.decode();
    const ref=L.imageOverlay(dummy,layer.getBounds(),{opacity:0,interactive:false}).addTo(appMap);
    const start=performance.now(),commits=[];let last=previous,blank=0,misaligned=0,stale=0,changes=0,zoomSamples=0,zoomCommits=0,maxDelta=0,steps=[],samples=0;
    el('fcPlay').click();
    const zoomTimer=setTimeout(()=>appMap.setZoom(appMap.getZoom()+1,{animate:true}),Math.max(0,300/speed-75));
    const deadline=performance.now()+8000;
    while(performance.now()<deadline&&steps.length<3){
     await new Promise(r=>requestAnimationFrame(r));samples++;
     const next=multiLayers.get(product),canvas=next?.getElement();
     if(!canvas||!canvas.isConnected||!canvas.width||!canvas.height)blank++;
     if(next!==layer||canvas!==element)changes++;
     const step=renderedFrame?.step,stamp=Date.parse(renderedFrame?.valid_utc);
     if((baseline?canvas?.src!==grid.frames[+time.value]?.url:next?._mfFrameStamp!==stamp)||frameStamp(grid,grid.frames[+time.value])!==stamp)stale++;
     if(appMap._animatingZoom)zoomSamples++;
     if(canvas){const a=canvas.getBoundingClientRect(),b=ref.getElement().getBoundingClientRect(),delta=Math.max(...['left','top','right','bottom'].map(k=>Math.abs(a[k]-b[k])));maxDelta=Math.max(maxDelta,delta);if(delta>1.5)misaligned++;}
     if(step!==last){steps.push(step);commits.push(performance.now());last=step;if(appMap._animatingZoom)zoomCommits++;}
    }
    const elapsed=performance.now()-start;
    stop();clearTimeout(zoomTimer);appMap.removeLayer(ref);
    if(appMap._animatingZoom)await new Promise(r=>appMap.once('zoomend',r));
    appMap.setZoom(appMap.getZoom()-1,{animate:false});
    results.push({product,speed,blank,misaligned,stale,changes,zoomSamples,zoomCommits,maxDelta,steps,cacheSize:baseline?null:gfsImageCache.size,fps:Math.round(samples/elapsed*1000),meanFrameMs:Math.round((commits.at(-1)-commits[0])/2)});
   }
  }
  return results;
 }).toString()+')('+JSON.stringify(!!baseline)+')'),{baseline:!!baseline});
 assert.ok(animation.every(x=>x.blank===0&&x.stale===0&&x.zoomSamples>0&&x.steps.length===3&&x.steps.every((s,i)=>i===0||s===x.steps[i-1]+3)),JSON.stringify(animation));
 if(!baseline)assert.ok(animation.every(x=>x.misaligned===0&&x.changes===0&&x.cacheSize<=8),JSON.stringify(animation));
 console.log('GFS RASTER PLAY / ZOOM',baseline?'BASELINE':'REUSE',mobile?'Android':'desktop',JSON.stringify(animation));
 const profile=await page.evaluate(({cycle})=>window.__mfCeilQA('('+ (async(cycle)=>{
  loadPointMeteogramProduct=async(product,point,request)=>[0,3,6,9,12].map(h=>({stamp:cycle+h*3600000,run:cycle-21600000,product,values:product==='rain'?{rain:1,rainA:1}:product==='cloud_rgb'?{lcc:70,mcc:10,hcc:20}:product==='gust'?{wind:10,gust:15}:product==='temperature'?{temperature:15}:product==='cloud_profile'?{profile:[{height:0,kind:0,strength:0,t:15,rh:60}]}:{}}));
  convectionPair=async()=>null;
  await openForecastPointMeteogram({lat:17,lng:-49},null,'profile');
  const cells=[...pointDialog.querySelectorAll('.mf-point-clouds-row td')].map(c=>c.textContent);
  const title=pointDialog.querySelector('.mf-point-clouds-row td button')?.title;
  pointDialog.close();return {cells,title};
 }).toString()+')('+cycle+')'),{cycle});
 assert.deepEqual(profile.cells,['T50','T150','ST','NB70%','T450']);assert.match(profile.title,/GFS/);
 await page.goto('http://127.0.0.1:8765/index.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof productMaps!=='undefined');
 const chart=await page.evaluate(async({cycle})=>{const c=await productMaps.chart('ceiling',new Date(cycle-6*3600000).toISOString(),9);return c?{w:c.width,h:c.height}:null;},{cycle});
 assert.deepEqual(chart,{w:1037,h:1650});assert.deepEqual(oldRequests,[]);
 // Some unrelated API requests are intentionally unavailable in this isolated test.
 assert.ok(!errors.some(x=>/MeteoFoxCeiling|ceiling|forecastPointCeiling|drawCeiling/.test(x)),JSON.stringify(errors));
 console.log('PASS',mobile?'Android viewport':'desktop','native GFS map, exact time, corners, actual point values, independent IFS-date chart and no ECMWF ceiling requests');
 await page.close();
}
await browser.close();
