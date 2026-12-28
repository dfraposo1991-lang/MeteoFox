import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const root='http://127.0.0.1:8765',html=await readFile('mapa.html','utf8');
const hook="window.addEventListener('pagehide',stopWindCanvas);";
assert.ok(html.includes(hook));
const cycle=new Date(Math.floor(Date.now()/21600000)*21600000).toISOString();
const steps=Array.from({length:16},(_,i)=>9+3*i);
const stamp=h=>new Date(Date.parse(cycle)+h*3600000).toISOString();
const axis=(start,n,dx)=>Array.from({length:n},(_,i)=>Number((start+i*dx).toFixed(4)));
const ax=axis(-49,273,.25),ay=axis(22.5,113,.25),bx=axis(-10,41,.1),by=axis(36.9,54,.1);
const field=(p,h,b)=>{const x=b?bx:ax,y=b?by:ay;return {x,y,step:h,valid_utc:stamp(h),resolution:b?.1:.25,[p]:y.map((lat,j)=>x.map((lon,i)=>{
 const v=Math.sin(lon*.39+h*.21)+Math.cos(lat*.55-h*.13);
 return p==='snow'?(v>1.3?v*2:0):(v>0.42?.1+3*v:0);
}))};};
const frames=steps.map(h=>({step:h,k_index:Buffer.from(ay.flatMap(lat=>ax.map(lon=>Math.max(0,Math.round(30+20*Math.sin(lon*.6+h)))))).toString('base64'),
 tcucb:Buffer.from(ay.flatMap(lat=>ax.map(lon=>Math.max(0,Math.round(50+50*Math.sin(lon*.4+h*.1)*Math.cos(lat*.3)))))).toString('base64')}));
const pair={version:26,run_utc:cycle,models:['ifs','gfs','icon'],frames};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNwaPgPAALDAcBv0mA2AAAAAElFTkSuQmCC','base64');
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const profiles=[['desktop',{viewport:{width:1440,height:900}}],['Pixel 7',devices['Pixel 7']],['iPhone 13',devices['iPhone 13']]];
const workerCode=await readFile('meteofox_rain_worker.js','utf8');
const results=[];
async function setup(profile,variant){
 const context=await browser.newContext({...profile,locale:'pt-PT',timezoneId:'Europe/Lisbon'});
 const page=await context.newPage(),requests=new Map();
 await context.addInitScript(()=>localStorage.setItem('mf-map-tour-completed','1'));
 await context.route('**/*',async r=>{
  const u=new URL(r.request().url()),path=u.pathname;
  if(u.hostname==='unpkg.com'&&path.startsWith('/leaflet@1.9.4/dist/')){
   const name=path.split('/').at(-1);
   if(name==='leaflet.js'||name==='leaflet.css')return r.fulfill({path:'node_modules/leaflet/dist/'+name,contentType:name.endsWith('.js')?'application/javascript':'text/css'});
   return r.fulfill({contentType:'image/png',body:png});
  }
  if(path.endsWith('/mapa.html')){
   let body=html.replace(hook,hook+'window.__rainQA=source=>eval(source);');
   if(variant==='baseline'){
    body=body.replace('await prepareRainRaster(d,f,local,wanted)',"makeRaster(d,'rain',f,local,false)").replace('removeMulti(keep);const errors','removeMulti();const errors');
   }
   return r.fulfill({contentType:'text/html',body});
  }
  if(path.endsWith('/meteofox_rain_worker.js')&&variant==='denied')return r.abort();
  if(path.endsWith('/meteofox_rain_worker.js')&&variant==='delayed')
   return r.fulfill({contentType:'application/javascript',body:workerCode+'\nconst original=self.onmessage;self.onmessage=e=>setTimeout(()=>original(e),250);'});
  if(path.endsWith('/convection-v26.json')){requests.set(path,(requests.get(path)||0)+1);return r.fulfill({json:pair,headers:{'access-control-allow-origin':'*'}});}
  const m=path.match(/\/forecast_([AB])_(rain|snow)_(index|\d{3})\.json$/);
  if(m){
   requests.set(path,(requests.get(path)||0)+1);
   const [,a,p,h]=m;
   if(h==='index')return r.fulfill({json:{run_utc:cycle,frames:steps.map(h=>({step:h,valid_utc:stamp(h),file:'forecast_'+a+'_'+p+'_'+String(h).padStart(3,'0')+'.json'}))}});
   return r.fulfill({json:{run_utc:cycle,frame:field(p,+h,a==='B')}});
  }
  if(u.origin===root){
   if(path.endsWith('.json')||path.endsWith('.gz')||path.endsWith('.bin'))return r.fulfill({status:404,body:''});
   return r.continue();
  }
  if(r.request().resourceType()==='image')return r.fulfill({contentType:'image/png',body:png});
  return r.fulfill({status:404,headers:{'access-control-allow-origin':'*'},body:''});
 });
 await page.goto(root+'/mapa.html',{waitUntil:'domcontentloaded',timeout:45000});
 await page.waitForFunction(()=>typeof window.__rainQA==='function'&&typeof window.MeteoFoxGrid==='object'&&typeof appMap?.getZoom==='function');
 await page.evaluate(()=>appMap.setView([39,-11],6,{animate:false}));
 for(const product of ['rain','snow','tcucb']){
  await page.evaluate(p=>window.__rainQA('select('+JSON.stringify(p)+')'),product);
  await page.waitForFunction(p=>window.__rainQA('multiLayers.has('+JSON.stringify(p)+')&&renderedFrame?.step===9'),product,{timeout:30000});
 }
 await page.waitForFunction(()=>window.__rainQA('multiLayers.size===3&&!rainWorkerActive'));
 assert.equal(await page.evaluate(()=>window.__rainQA("multiLayers.get('rain').canvas.style.opacity")),'0.8');
 return {page,context,requests};
}
const percentile=(v,p)=>[...v].sort((a,b)=>a-b)[Math.min(v.length-1,Math.floor(v.length*p))];
async function play(page,velocity,variant){
 const r=await page.evaluate(async ({velocity,variant})=>window.__rainQA('('+ (async({velocity,variant})=>{
  stop();rasterCache.clear();time.value='0';await draw();
  const ids=['rain','snow','tcucb'],canvases=ids.map(p=>multiLayers.get(p).canvas);
  while(forecastSpeeds[forecastSpeedIndex]!==velocity)el('fcSpeed').click();
  let prev=renderedFrame.step,last=performance.now(),lastDraw=last,blank=0,invalid=0,replaced=0;
  const intervals=[],raf=[],frames=[];
  el('fcPlay').click();
  const begin=performance.now();
  while(frames.length<8&&performance.now()-begin<20000){
   await new Promise(resolve=>requestAnimationFrame(resolve));
   const now=performance.now(),step=renderedFrame?.step;
   raf.push(now-lastDraw);lastDraw=now;
   if(ids.some(p=>!multiLayers.get(p)?.canvas?.isConnected))blank++;
   if(step!==undefined&&ids.slice(1).some(p=>multiLayers.get(p)?.field?.step!==step))invalid++;
   if(step!==undefined&&grid.frames[+time.value]?.step!==step)invalid++;
   if(ids.some((p,i)=>multiLayers.get(p)?.canvas!==canvases[i]))replaced++;
   if(step!==prev){frames.push(step);intervals.push(now-last);last=now;prev=step;}
  }
  stop();
  return {frames,intervals,raf,blank,invalid,replaced,worker:rainWorkerId,disabled:rainWorkerDisabled};
 }).toString()+')('+JSON.stringify({velocity,variant})+')'),{velocity,variant});
 assert.deepEqual(r.frames,[12,15,18,21,24,27,30,33],JSON.stringify(r));
 assert.equal(r.blank,0);assert.equal(r.invalid,0);
 if(variant==='candidate'){assert.equal(r.replaced,0);assert.ok(r.worker>0&&!r.disabled);}
 const metrics={speed:velocity,fps:Math.round(1000*r.raf.length/r.raf.reduce((a,b)=>a+b,0)*10)/10,medianMs:Math.round(percentile(r.intervals,.5)),worstMs:Math.round(Math.max(...r.intervals)),rafP95:Math.round(percentile(r.raf,.95))};
 return metrics;
}
async function zoom(page){
 const r=await page.evaluate(()=>window.__rainQA('('+ (async()=>{
  const canvas=multiLayers.get('rain').canvas,base=appMap.getZoom(),id=renderedFrame.step;
  let blank=0,invalid=0,changed=0,samples=0;const gaps=[];let last=performance.now();
  for(const z of [base+1,base]){
   appMap.setZoom(z,{animate:true});
   const begin=performance.now();
   do{
    await new Promise(resolve=>requestAnimationFrame(resolve));
    const now=performance.now();gaps.push(now-last);last=now;samples++;
    if(!canvas.isConnected||canvas.getBoundingClientRect().width<1)blank++;
    if(renderedFrame.step!==id)invalid++;
    if(multiLayers.get('rain').canvas!==canvas)changed++;
   }while(performance.now()-begin<600);
  }
  return {blank,invalid,changed,samples,gaps,zoom:appMap.getZoom(),base};
 }).toString()+')()'));
 assert.equal(r.blank+r.invalid+r.changed,0);assert.equal(r.zoom,r.base);
 return {samples:r.samples,p95:Math.round(percentile(r.gaps,.95))};
}
try{
 for(const [name,profile] of profiles)for(const variant of ['baseline','candidate']){
  const {page,context,requests}=await setup(profile,variant);
  try{
   const metrics=[];for(const speed of [.5,1,1.5,2,3])metrics.push(await play(page,speed,variant));
   const zoomMetrics=await zoom(page);
   assert.ok([...requests.values()].every(n=>n===1),JSON.stringify([...requests]));
   const entry={profile:name,variant,metrics,zoom:zoomMetrics,weatherRequests:requests.size};results.push(entry);
   console.log('RAIN MAP PERFORMANCE',JSON.stringify(entry));
  }finally{await context.close();}
 }
 for(const variant of ['delayed','denied']){
  const {page,context}=await setup(profiles[0][1],variant);
  try{
   if(variant==='delayed'){
    await page.evaluate(()=>window.__rainQA("rasterCache.clear();el('fcPlay').click()"));
    await page.waitForFunction(()=>window.__rainQA('!!rainWorkerActive'));
    const before=await page.evaluate(()=>window.__rainQA("stop();renderedFrame.step"));
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(()=>window.__rainQA('renderedFrame.step')),before);
   }else assert.equal(await page.evaluate(()=>window.__rainQA('rainWorkerDisabled')),true);
   await page.evaluate(()=>window.__rainQA("time.value='1';draw()"));
   await page.waitForFunction(()=>window.__rainQA('renderedFrame?.step===12&&multiLayers.size===3'));
   console.log('RAIN WORKER',variant,'pause and recovery PASSED');
  }finally{await context.close();}
 }
 console.log('RAIN MAP COMPARISON',JSON.stringify(results));
}finally{await browser.close();}
