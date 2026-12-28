/* Exact original Codex variants, recovered from the owner. Isolated benchmark only. */
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=process.cwd(), original=fs.readFileSync('mapa.html','utf8'), worker=fs.readFileSync('meteofox_rain_worker.js','utf8');
function swap(text,from,to){assert.equal(text.split(from).length,2,'Anchor: '+from.slice(0,100));return text.replace(from,to);}
// Copy exact supplied patches into temporary test-only directories; no adaptation.
const {execFileSync}=require('node:child_process'),os=require('node:os');
const variants=new Map([['dot',{page:original,worker}]]);
const patchFiles={B:'precipitacao-B.patch',C:'variante-C.patch',C2:'variante-C2.patch',C3:'variante-C3.patch',C4:'variante-C4.patch'};
const patchDir=path.join(__dirname,'original_variants');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'mf-original-'));
for(const [kind,file] of Object.entries(patchFiles)){
 const dir=path.join(temp,kind);fs.mkdirSync(dir);
 fs.writeFileSync(path.join(dir,'mapa.html'),original);fs.writeFileSync(path.join(dir,'meteofox_rain_worker.js'),worker);
 const patch=fs.readFileSync(path.join(patchDir,file));
 execFileSync('patch',['--dry-run','-p1','--fuzz=0','--batch','--forward'],{cwd:dir,input:patch});
 execFileSync('patch',['-p1','--fuzz=0','--batch','--forward'],{cwd:dir,input:patch});
 variants.set(kind,{page:fs.readFileSync(path.join(dir,'mapa.html'),'utf8'),worker:fs.readFileSync(path.join(dir,'meteofox_rain_worker.js'),'utf8')});
 console.log('PATCH '+kind+' '+require('node:crypto').createHash('sha256').update(patch).digest('hex'));
}
fs.rmSync(temp,{recursive:true});
const run=new Date(Math.floor(Date.now()/21600000)*21600000).toISOString();
const steps=Array.from({length:16},(_,i)=>9+3*i), valid=step=>new Date(Date.parse(run)+step*3600000).toISOString();
const xs=Array.from({length:273},(_,i)=>-49+i/4),ys=Array.from({length:113},(_,i)=>22.5+i/4);
const wave=(x,y,i)=>Math.sin(x*.31+i*.25)*Math.cos(y*.28-i*.11)+.4*Math.sin(x*.77+y*.32);
function frame(p,r,s){
 const x=r==='B'?Array.from({length:46},(_,i)=>-10+i*.1):xs;
 const y=r==='B'?Array.from({length:56},(_,i)=>36.9+i*.1):ys;
 return {run_utc:run,frame:{step:s,valid_utc:valid(s),resolution:r==='B'?.1:.25,x,y,[p]:y.map(lat=>x.map(lon=>p==='rain'?Math.max(0,Math.pow(Math.max(0,wave(lon,lat,s)+.4),3)*6):Math.max(0,(wave(lon,lat,s)-.4)*2))) }};
}
const conv={run_utc:run,version:26,models:['ifs','gfs','icon'],runs:{ifs:run,gfs:run,icon:run},frames:steps.map(s=>{const b=Buffer.from(ys.flatMap(y=>xs.map(x=>Math.max(0,Math.min(100,Math.round(45+45*wave(x,y,s))))))).toString('base64');return {step:s,tcucb:b,k_index:b}})};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNwaPgPAALDAcBv0mA2AAAAAElFTkSuQmCC','base64');
const contentType=n=>n.endsWith('.html')?'text/html; charset=utf-8':n.endsWith('.js')?'application/javascript':n.endsWith('.css')?'text/css':n.endsWith('.json')?'application/json':n.endsWith('.png')?'image/png':'application/octet-stream';
let variant='dot', reads={}; 
function instrument(source){return swap(source,"window.addEventListener('pagehide',stopWindCanvas);","window.addEventListener('pagehide',stopWindCanvas);window.__mfC4QA=(source,arg)=>eval('('+source+')')(arg);");}
const inside=(page,fn,arg)=>page.evaluate(({source,arg})=>window.__mfC4QA(source,arg),{source:fn.toString(),arg});
const server=http.createServer((req,res)=>{
 const n=decodeURIComponent(new URL(req.url,'http://localhost').pathname); 
 function send(status,data,type){res.writeHead(status,{'Content-Type':type||contentType(n),'Cache-Control':'no-store','Access-Control-Allow-Origin':'*'});res.end(data);}
 const json=x=>send(200,JSON.stringify(x),'application/json');
 let m=/^\/forecast_([AB])_(rain|snow)_index\.json$/.exec(n);
 if(m){const [,r,p]=m;reads[n]=(reads[n]||0)+1;return json({run_utc:run,frames:steps.map(s=>({step:s,valid_utc:valid(s),file:'fixtures/'+r+'/'+p+'/'+s+'.json'}))});}
 m=/^\/fixtures\/([AB])\/(rain|snow)\/(\d+)\.json$/.exec(n);
 if(m){reads[n]=(reads[n]||0)+1;return json(frame(m[2],m[1],+m[3]));}
 if(n==='/mapa.html')return send(200,instrument(variants.get(variant).page));
 if(n==='/meteofox_rain_worker.js')return send(200,variants.get(variant).worker);
 const f=path.resolve(root,'.'+n);if(f.startsWith(root+'/')&&fs.existsSync(f)&&fs.statSync(f).isFile()&&!n.endsWith('.json'))return send(200,fs.readFileSync(f));
 return send(404,'');
});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function mem(){
 let kb=0;
 for(const p of fs.readdirSync('/proc').filter(x=>/^\d+$/.test(x))){try{
 const cmd=fs.readFileSync('/proc/'+p+'/cmdline','utf8');if(!cmd.includes('/ms-playwright/')&&!cmd.includes('/chrome-headless-shell'))continue;
 const m=/^RssAnon:\s+(\d+)/m.exec(fs.readFileSync('/proc/'+p+'/status','utf8'));if(m)kb+=+m[1];
 }catch{}}
 return kb/1024;
}
const stats=a=>{const b=a.slice().sort((x,y)=>x-y);return {median:b[Math.floor(b.length/2)]||0,p95:b[Math.floor((b.length-1)*.95)]||0}};
async function setup(profile,kind,staticSymbols=false){
 variant=kind;reads={};
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 let page;const errors=[];try{
 console.log('SETUP START',profile,kind);
 const context=await browser.newContext(profile==='desktop'?{viewport:{width:1440,height:900},locale:'pt-PT',serviceWorkers:'block',reducedMotion:staticSymbols?'reduce':'no-preference'}:{...devices[profile==='iphone'?'iPhone 13':'Pixel 7'],locale:'pt-PT',serviceWorkers:'block',reducedMotion:staticSymbols?'reduce':'no-preference'});
 page=await context.newPage();
 page.on('pageerror',e=>errors.push(String(e)));
 await context.addInitScript(()=>{localStorage.setItem('mf-map-tour-completed','1');localStorage.setItem('meteofox_language','pt');localStorage.setItem('meteofox.analytics-consent.v1','denied');});
 let externalRequests=0; 
 await context.route('**/*',r=>{
  const u=new URL(r.request().url()),n=u.pathname;
  if(u.hostname==='127.0.0.1')return r.continue();
  externalRequests++;
  if(n.endsWith('/leaflet.js'))return r.fulfill({path:'node_modules/leaflet/dist/leaflet.js'});
  if(n.endsWith('/leaflet.css'))return r.fulfill({path:'node_modules/leaflet/dist/leaflet.css'});
  if(n.endsWith('/convection-v26.json')){reads.v26=(reads.v26||0)+1;return r.fulfill({json:conv,headers:{'access-control-allow-origin':'*'}});}
  if(n.endsWith('.png')||n.endsWith('.jpeg')||n.endsWith('.jpg'))return r.fulfill({contentType:'image/png',body:png,headers:{'access-control-allow-origin':'*'}});
  return r.fulfill({status:404,body:''});
 });
 await page.goto('http://127.0.0.1:'+server.address().port+'/mapa.html',{waitUntil:'domcontentloaded',timeout:45000});console.log('NAVIGATED',profile,kind);
 await page.waitForFunction(()=>typeof appMap!=='undefined'&&appMap&&window.MeteoFoxGrid&&window.wxTime&&typeof window.__mfC4QA==='function',null,{timeout:30000});console.log('MAP READY',profile,kind);
 await inside(page,async()=>{
  appMap.setView([37,-25],5,{animate:false});
  for(const p of ['rain','snow','tcucb'])await select(p);
 });
 await page.waitForFunction(source=>window.__mfC4QA(source),(()=>multiLayers.size===3&&['rain','snow','tcucb'].every(k=>multiLayers.get(k)?.canvas?.isConnected)&&renderedFrame?.valid_utc).toString(),{timeout:30000});
 console.log('LAYERS READY',profile,kind);return {browser,page,errors,readCount:()=>Object.values(reads).reduce((a,b)=>a+b,0),external:()=>externalRequests};
 }catch(e){console.error('SETUP FAILED',profile,kind,e.message,errors);if(page){try{console.error('SETUP STATE',await Promise.race([inside(page,()=>({map:typeof appMap,products:typeof selectedProducts!=='undefined'?[...selectedProducts.keys()]:null,layers:typeof multiLayers!=='undefined'?[...multiLayers.keys()]:null,status:document.querySelector('#fcStatus')?.textContent,grid:!!window.MeteoFoxGrid,wx:!!window.wxTime})),sleep(2000).then(()=>null)]));}catch{}}await browser.close();throw e;}
}
async function pixelValidation(profile,kind){
 const {browser,page,readCount}=await setup(profile,kind,true);
 try{
  const snapshots=await inside(page,async()=>{
   const out=[];
   for(const i of Array.from({length:16},(_,i)=>i)){
    time.value=String(i);if(!await draw())throw Error('draw failed');
    if(i>=5)continue;
    const hashes={};
    for(const k of ['rain','snow','tcucb']){
      const c=multiLayers.get(k).canvas, data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      hashes[k]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
    }
    out.push({i,hashes,stamp:renderedFrame.valid_utc,opacity:[...multiLayers.values()].map(l=>l.canvas.style.opacity)});
   }
   return out;
  });
  return {snapshots,requests:readCount(),workerHealthy:await inside(page,()=>!rainWorkerDisabled)};
 }finally{await browser.close();}
}
async function geometryDiagnostic(profile,kind){
 const {browser,page}=await setup(profile,kind);
 try{
  return await inside(page,async()=>{
   const ids=['rain','snow','tcucb'], points=[[37,-25],[35,-24],[39,-27]];
   const rain=multiLayers.get('rain'), reference=L.imageOverlay('data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',rain.bounds,{opacity:0,interactive:false}).addTo(appMap);
   const raf=()=>new Promise(r=>requestAnimationFrame(r));
   await raf();await raf();
   const pos=(ll,rect,bounds,zoom)=>{const a=appMap.project(bounds.getNorthWest(),zoom),b=appMap.project(bounds.getSouthEast(),zoom),p=appMap.project(ll,zoom);return [rect.left+(p.x-a.x)/(b.x-a.x)*rect.width,rect.top+(p.y-a.y)/(b.y-a.y)*rect.height];};
   const report=[];
   for(const speed of [1,3]){
    for(let i=0;i<forecastSpeeds.length&&forecastSpeeds[forecastSpeedIndex]!==speed;i++)el('fcSpeed').click();
    appMap.setView([37,-25],5,{animate:false});time.value='0';await draw();await raf();await raf();
    for(const style of ['anchored','rapid-wheel']){
     let sampleCount=0,animCount=0,zoomCommits=0,commits=0,last=+time.value,lastSample=null,changes=0,errors=0;
     const max={rain:0,snow:0,tcucb:0},animatedMax={rain:0,snow:0,tcucb:0};
     const faults=[],samples=[];
     const start=performance.now();let next=start+200,step=0;
     el('fcPlay').click();
     while(performance.now()-start<8500){
      await raf();const now=performance.now();
      if(now>=next&&step<24){
       const box=appMap.getContainer().getBoundingClientRect(),at=L.point(box.width*(step%3===0?.37:step%3===1?.58:.48),box.height*(step%2?.61:.42));
       if(style==='anchored'){
        if(!appMap._animatingZoom){appMap.setZoomAround(at,appMap.getZoom()===5?6:5,{animate:true});step++;next=now+470;}
       }else{
        const delta=(Math.floor(step/3)%2===0?-90:90);
        appMap.getContainer().dispatchEvent(new WheelEvent('wheel',{deltaY:delta,deltaMode:0,clientX:box.left+at.x,clientY:box.top+at.y,bubbles:true,cancelable:true}));
        step++;next=now+140;
       }
      }
      const ref=reference.getElement().getBoundingClientRect(),rb=reference.getBounds(),anim=!!appMap._animatingZoom;
      sampleCount++;if(anim)animCount++;
      const current=+time.value;
      if(current!==last){commits++;if(anim)zoomCommits++;last=current;}
      if(lastSample!==appMap.getZoom()){changes++;lastSample=appMap.getZoom();}
      const sample={t:Math.round(now-start),anim,valid:renderedFrame?.valid_utc,zoom:appMap.getZoom(),max:{}};
      for(const p of ids){
       const l=multiLayers.get(p),r=l?.canvas?.getBoundingClientRect();
       if(!r||!l.canvas.isConnected||!l.bounds){errors++;continue;}
       let layerError=0;
       for(const ll of points){
        const e=pos(ll,ref,rb,appMap.getZoom());
        let a;
        if(p==='rain')a=pos(ll,r,l.bounds,l.canvasZoom);
        else{const v=l.symbolView,q=appMap.project(ll,v.zoom);a=[r.left+(q.x-v.world.x)/v.size.x*r.width,r.top+(q.y-v.world.y)/v.size.y*r.height];}
        layerError=Math.max(layerError,Math.hypot(a[0]-e[0],a[1]-e[1]));
       }
       max[p]=Math.max(max[p],layerError);if(anim)animatedMax[p]=Math.max(animatedMax[p],layerError);sample.max[p]=layerError;
       if(layerError>2&&faults.length<12)faults.push({...sample,layer:p,rect:{x:r.x,y:r.y,w:r.width,h:r.height},ref:{x:ref.x,y:ref.y,w:ref.width,h:ref.height},transform:getComputedStyle(l.canvas).transform,refTransform:getComputedStyle(reference.getElement()).transform});
      }
     }
     if(timer)stop();const timeout=performance.now()+1500;while(appMap._animatingZoom&&performance.now()<timeout)await raf();
     report.push({speed,style,sampleCount,animCount,zoomCommits,commits,changes,max,animatedMax,errors,faults});
    }
   }
   appMap.removeLayer(reference);return report;
  });
 }finally{await browser.close();}
}
async function benchmark(profile,kind,round){
 const {browser,page,errors,readCount}=await setup(profile,kind);
 const result=[];
 try{
  const order=round===1?[.5,1,1.5,2,3]:[3,2,1.5,1,.5];
  for(const speed of order){
   await inside(page,async speed=>{
    if(timer)stop();for(let j=0;j<forecastSpeeds.length&&forecastSpeeds[forecastSpeedIndex]!==speed;j++)el('fcSpeed').click();if(forecastSpeeds[forecastSpeedIndex]!==speed)throw Error('Speed control failed');
    appMap.setView([37,-25],5,{animate:false});time.value='0';await draw();
   },speed);
   await sleep(350);
   for(const zoom of [false,true]){
    const from=readCount();const workerStart=await inside(page,()=>rainWorkerId);
    const memory=[];const handle=setInterval(()=>memory.push(mem()),750);
    let metrics;try{metrics=await inside(page,async({zoom})=>{
     const frames=[],commits=[],faults=[],canvases=['rain','snow','tcucb'].map(p=>multiLayers.get(p).canvas);
     const times=grid.frames.map(f=>f.valid_utc);let prev=+time.value,last=performance.now(),start=last,zoomCount=0,nextZoom=start+250;
     el('fcPlay').click();
     const dur=forecastSpeeds[forecastSpeedIndex]===.5?11000:8000;
     while(performance.now()-start<dur){
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const now=performance.now();frames.push(now-last);last=now;
      const i=+time.value,stamp=renderedFrame?.valid_utc;
      if(i!==prev){if(i!==(prev+1)%times.length)faults.push('sequence '+prev+'>'+i);commits.push(now-start);prev=i;}
      if(stamp!==times[i])faults.push('timestamp '+i);
      for(const [j,p] of ['rain','snow','tcucb'].entries()){
       const l=multiLayers.get(p);if(!l||l.canvas!==canvases[j]||!l.canvas.isConnected||l.canvas.style.opacity!=='0.8')faults.push('layer '+p);
       if(j&&l?.field?.step!==grid.frames[i].step)faults.push('symbol validity '+p);
      }
      if(zoom&&now>=nextZoom&&zoomCount<12&&!appMap._animatingZoom){appMap.setZoom(appMap.getZoom()===5?6:5,{animate:true});zoomCount++;nextZoom=now+530;}
     }
     el('fcPlay').click();if(timer)stop();
     return {elapsed:last-start,frames,commits,faults,zoomCount};
    },{zoom});}finally{clearInterval(handle);}
    const intervals=metrics.commits.slice(1).map((v,i)=>v-metrics.commits[i]);
    const row={profile,kind,round,speed,zoom,fps:metrics.frames.length*1000/metrics.elapsed,frameP95:stats(metrics.frames).p95,pauses:metrics.frames.filter(v=>v>33.5).length,interval:stats(intervals).median,intervalP95:stats(intervals).p95,commits:metrics.commits.length,memMiB:stats(memory).median,zoomCount:metrics.zoomCount,faultCount:metrics.faults.length,faults:metrics.faults.slice(0,5),requests:readCount()-from,workerJobs:await inside(page,()=>rainWorkerId)-workerStart,workerHealthy:await inside(page,()=>!rainWorkerDisabled)};
    result.push(row);console.log('RESULT '+JSON.stringify(row));fs.appendFileSync('original-variants-results.jsonl',JSON.stringify(row)+'\n');
    if(row.commits<4||row.faultCount||!row.workerHealthy||zoom&&row.zoomCount!==12)console.error('TRIAL FAULT '+JSON.stringify(row));
    await sleep(400);
   }
  }
  console.log('PAGE ERRORS (non-rendering mocks may be absent)',errors.slice(0,5));
 }finally{await browser.close();}
 return result;
}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const profile=process.argv[2]||'desktop', kinds=[...variants.keys()];
  const validation=[];
  for(const kind of kinds){
   try{
    const v=await pixelValidation(profile,kind);validation.push({kind,...v});
    console.log('PIXELS '+JSON.stringify({profile,kind,...v,exact:JSON.stringify(v.snapshots)===JSON.stringify(validation[0].snapshots)}));
   }catch(e){console.error('VALIDATION_ERROR '+kind+' '+e.stack);}
  }
  fs.writeFileSync('original-variants-validation.json',JSON.stringify({profile,validation},null,2));
  if(process.argv.includes('--preflight'))return;
  // Same runner per profile, reverse order to reduce systematic warm-up bias.
  const order=profile==='desktop'?kinds:profile==='pixel'?[...kinds.slice(2),...kinds.slice(0,2)]:[...kinds.slice(4),...kinds.slice(0,4)];
  for(const round of [1,2])for(const kind of round===1?order:[...order].reverse()){
   try{await benchmark(profile,kind,round);}catch(e){console.error('BENCHMARK_ERROR '+kind+' '+e.stack);}
  }
  const geo=[];
  for(const kind of kinds){
   try{
    const results=await geometryDiagnostic(profile,kind);
    geo.push({kind,results});console.log('GEOMETRY '+JSON.stringify({profile,kind,results}));
   }catch(e){console.error('GEOMETRY_ERROR '+kind+' '+e.stack);}
  }
  fs.writeFileSync('original-variants-geometry.json',JSON.stringify({profile,geo},null,2));
 }finally{server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
setTimeout(()=>{console.error('BENCHMARK DEADLINE EXCEEDED');process.exit(2);}, 29*60*1000).unref();
