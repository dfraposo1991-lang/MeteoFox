import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
const root='http://127.0.0.1:8765';
const html=await readFile('mapa.html','utf8'),satJs=await readFile('meteofox_satelite.js','utf8');
const baselineStage='';
const modelJs=await readFile('meteofox_map_models.js','utf8'),baselineRegional='';
const hook="window.addEventListener('pagehide',stopWindCanvas);";
assert.ok(html.includes(hook));
const times=Array.from({length:10},(_,i)=>Math.floor(Date.now()/600000)*600000-(9-i)*600000);
const stamp=t=>new Date(t).toISOString();
const cors={'access-control-allow-origin':'*'};
function crc32(buf){let c=-1;for(const byte of buf){c^=byte;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^-1)>>>0;}
function pngChunk(type,bytes){const name=Buffer.from(type),len=Buffer.alloc(4),crc=Buffer.alloc(4);len.writeUInt32BE(bytes.length);crc.writeUInt32BE(crc32(Buffer.concat([name,bytes])));return Buffer.concat([len,name,bytes,crc]);}
function tilePNG(size,id,transparent=false){
 const h=Buffer.alloc(13);h.writeUInt32BE(size,0);h.writeUInt32BE(size,4);h[8]=8;h[9]=6;
 const bytes=Buffer.alloc((size*4+1)*size);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const p=y*(size*4+1)+1+x*4;
  bytes[p]=id*20+15;bytes[p+1]=80+(x%90);bytes[p+2]=120+(y%100);bytes[p+3]=transparent?180:255;
 }
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk('IHDR',h),pngChunk('IDAT',deflateSync(bytes)),pngChunk('IEND',Buffer.alloc(0))]);
}
const radarTiles=times.map((_,i)=>tilePNG(256,i,true)),satTiles=times.map((_,i)=>tilePNG(512,i));
const baseTile=tilePNG(256,0);
const profiles=[['desktop',{viewport:{width:1440,height:900}}],['Pixel 7',devices['Pixel 7']],['iPhone 13',devices['iPhone 13']]];
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
async function setup(profile,variant){
 const context=await browser.newContext({...profile,locale:'pt-PT',timezoneId:'Europe/Lisbon'});
 await context.addInitScript(()=>localStorage.setItem('mf-map-tour-completed','1'));
 const page=await context.newPage();const requestCounts={sat:0,radar:0,oca:0};
 await context.route('**/*',async r=>{
  const u=new URL(r.request().url()),p=u.pathname;
  if(u.hostname==='unpkg.com'&&p.startsWith('/leaflet@1.9.4/dist/')){
   const name=p.split('/').at(-1);if(name==='leaflet.js'||name==='leaflet.css')return r.fulfill({path:'node_modules/leaflet/dist/'+name,contentType:name.endsWith('.js')?'application/javascript':'text/css'});
   return r.fulfill({contentType:'image/png',body:baseTile});
  }
  if(p.endsWith('/mapa.html'))return r.fulfill({contentType:'text/html',body:html.replace(hook,hook+'window.__renderQA=source=>eval(source);')});
  if(p.endsWith('/meteofox_map_models.js')){
   let code=modelJs;
   if(variant==='baseline'){
    const a=code.indexOf('// The regional renderer uses one persistent georeferenced canvas.'),b=code.indexOf('async function paint(',a);
    if(a<0||b<0)throw Error('Regional baseline anchor');
    code=code.slice(0,a)+baselineRegional+code.slice(b);
   }
   const end=code.lastIndexOf('})();');
   return r.fulfill({contentType:'application/javascript',body:code.slice(0,end)+'window.__regionalQA=source=>eval(source);\n'+code.slice(end)});
  }
  if(p.endsWith('/meteofox_satelite.js')){
   let code=satJs.replace('https://view.eumetsat.int/geoserver/wms',root+'/fixture-wms')
    .replace('https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/oca-global-data/',root+'/fixture-oca/');
   if(variant==='baseline'){
    const a=code.indexOf(' async stageFrame('),b=code.indexOf('\n select(i){',a);
    code=code.slice(0,a)+baselineStage+code.slice(b);
   }
   return r.fulfill({contentType:'application/javascript',body:code});
  }
  if(p.endsWith('/data/satellite_times.json'))return r.fulfill({json:{layer:'mtg_fd:rgb_geocolour',checked_utc:new Date().toISOString(),times_utc:times.map(stamp),fog_times_utc:times.map(stamp)},headers:cors});
  if(p.endsWith('/data/satellite_fog_status.json'))return r.fulfill({json:{ready:true,checked_utc:new Date().toISOString(),geo_layer:'mtg_fd:rgb_geocolour',fog_layer:'mtg_fd:rgb_fog',matching_time_utc:stamp(times.at(-1))},headers:cors});
  if(p.endsWith('/data/satellite_archive_disk/manifest.json'))return r.fulfill({json:{bbox:[-82,-82,82,82],layers:{geo:[],fog:[]}},headers:cors});
  if(p.endsWith('/fixture-oca/manifest.json'))return r.fulfill({json:{bounds:[[-82,-82],[82,82]],frames:times.map(t=>({start:stamp(t),end:stamp(t+600000),file:stamp(t).replace(/[-:]|\.000/g,'')+'.webp'}))}});
  if(p.startsWith('/fixture-oca/')&&p.endsWith('.webp')){
   requestCounts.oca++;
   const i=times.findIndex(t=>p.endsWith(stamp(t).replace(/[-:]|\.000/g,'')+'.webp'));
   return r.fulfill({body:satTiles[Math.max(0,i)],contentType:'image/png'});
  }
  if(p==='/fixture-wms'){
   requestCounts.sat++;const i=times.indexOf(Date.parse(u.searchParams.get('time')||''));
   return r.fulfill({body:satTiles[Math.max(0,i)],contentType:'image/png'});
  }
  if(p.endsWith('/public/weather-maps.json'))return r.fulfill({json:{host:root,radar:{past:times.map((t,i)=>({time:t/1000,path:'/fixture-radar/'+i}))}},headers:cors});
  if(p.startsWith('/fixture-radar/')){
   requestCounts.radar++;const i=Number(p.split('/')[2]);
   return r.fulfill({body:radarTiles[i],contentType:'image/png'});
  }
  if(p.endsWith('/observations.json'))return r.fulfill({json:{version:1,radar:{frames:times.map(t=>({time:stamp(t),rate_start:stamp(t),rate_end:stamp(t),rate:'radar-'+stamp(t).slice(0,16).replace(/[-:]/g,'')+'Z-rate.bin.gz'})),grid:{bounds:[[-82,-82],[82,82]]}}},headers:cors});
  if(u.origin===root){
   if(/\.(json|gz|bin)$/.test(p))return r.fulfill({status:404,body:''});
   return r.continue();
  }
  if(r.request().resourceType()==='image')return r.fulfill({contentType:'image/png',body:baseTile});
  return r.fulfill({status:404,headers:cors,body:''});
 });
 await page.goto(root+'/mapa.html',{waitUntil:'domcontentloaded',timeout:45000});
 await page.waitForFunction(()=>typeof window.__renderQA==='function'&&typeof window.MeteoFoxRender==='object'&&typeof appMap?.getZoom==='function');
 await page.evaluate(()=>appMap.setView([39,-11],6,{animate:false}));
 return {page,context,requestCounts};
}

const variant=process.argv[2]||'candidate';
async function test(page){
 return page.evaluate(async variant=>window.__renderQA('('+ (async variant=>{
  const run_utc=new Date(Math.floor(Date.now()/21600000)*21600000).toISOString();
  const x=Array.from({length:317},(_,i)=>-49+i*.25),y=Array.from({length:193},(_,i)=>17+i*.25);
  const bx=Array.from({length:41},(_,i)=>-10+i*.1),by=Array.from({length:54},(_,i)=>36.9+i*.1);
  function frame(n,x,y){
   const step=9+n*3;
   const f={x,y,step,valid_utc:new Date(Date.parse(run_utc)+step*3600000).toISOString(),resolution:(x===bx ? .1 : .25)};
   for(let k=0;k<3;k++)f[cloudFields[k]]=y.map(lat=>x.map(lon=>Math.max(0,Math.min(100,50+40*Math.sin(lon*.15+lat*.11+n*.35+k*1.7)+20*Math.sin(lat*.8-lon*.5+k*.9-n*.4)))));
   f.cloud_rgb=f.lcc;return f;
  }
  const frames=Array.from({length:7},(_,i)=>frame(i,x,y)),local=frame(0,bx,by),d={run_utc,frames};
  const results=[],equality=[];
  // Confirm all seven visibility masks (plus all off); same worker/fallback colors and alpha.
  for(let mask=0;mask<8;mask++){
   cloudMask=[!!(mask&1),!!(mask&2),!!(mask&4)];
   const start=performance.now(),res=await window.MeteoFoxRender.render('native',{f:frames[0],local,mode:'cloud_rgb',outline:false,z:scales.cloud_rgb,cloudMask:cloudMask.slice()});
   const workerMs=performance.now()-start;
   if(!res?.bitmap)throw Error('Missing native bitmap');
   const c=document.createElement('canvas');c.width=res.bitmap.width;c.height=res.bitmap.height;const ctx=c.getContext('2d');ctx.drawImage(res.bitmap,0,0);res.bitmap.close();
   if(variant==='candidate'){
    const old=makeRaster(d,'cloud_rgb',frames[0],local,false),ref=document.createElement('canvas');ref.width=c.width;ref.height=c.height;const rc=ref.getContext('2d');rc.drawImage(old.canvas,0,0);
    const a=ctx.getImageData(0,0,c.width,c.height).data,b=rc.getImageData(0,0,c.width,c.height).data;
    let delta=0,alpha=0,different=0;for(let i=0;i<a.length;i++){let t=Math.abs(a[i]-b[i]);if(t)different++;if(i%4===3)alpha=Math.max(alpha,t);else delta=Math.max(delta,t);}
    if(different||alpha)throw Error('Worker/fallback unequal '+JSON.stringify({mask,different,delta,alpha}));
    if(mask===0&&a.some(v=>v!==0))throw Error('All off not transparent');
    equality.push({mask,pixels:a.length/4,different,delta,alpha});
   }
   results.push({mask,workerMs:Math.round(workerMs)});rasterCache.clear();
  }
  cloudMask=[true,true,true];
  window.wxReset();const p='cloud_rgb';selectedProducts.set(p,d);grid=d;mode=p;time.max=frames.length-1;
  const playback=[];
  for(const speed of [.5,1,1.5,2]){
   stop();rasterCache.clear();time.value='0';appMap.setView([39,-11],5,{animate:false});await draw();
   const layer=multiLayers.get(p),canvas=layer?.canvas;if(!canvas)throw Error('Missing canvas');
   const ref=L.imageOverlay('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',[[17,-49],[65,30]],{opacity:0}).addTo(appMap);
   while(forecastSpeeds[forecastSpeedIndex]!==speed)el('fcSpeed').click();
   let prev=frames[0].step,last=performance.now(),count=0,blank=0,invalid=0,replaced=0,maxDelta=0,zoomSamples=0;
   const begin=last,commits=[],intervals=[];
   el('fcPlay').click();const z=setTimeout(()=>appMap.setZoom(6,{animate:true}),Math.max(0,300/speed-75));
   while(commits.length<4&&performance.now()-begin<20000&&timer){
    await new Promise(r=>requestAnimationFrame(r));const now=performance.now(),step=renderedFrame?.step,current=multiLayers.get(p);count++;
    if(!current?.canvas?.isConnected)blank++;if(current?.canvas!==canvas)replaced++;
    if(grid.frames[+time.value]?.step!==step)invalid++;
    if(appMap._animatingZoom)zoomSamples++;
    const a=canvas.getBoundingClientRect(),b=ref.getElement().getBoundingClientRect();maxDelta=Math.max(maxDelta,Math.abs(a.x-b.x),Math.abs(a.y-b.y),Math.abs(a.width-b.width),Math.abs(a.height-b.height));
    if(step!==prev){commits.push(step);intervals.push(now-last);last=now;prev=step;}
   }
   const elapsed=performance.now()-begin;stop();clearTimeout(z);appMap.removeLayer(ref);
   if(appMap._animatingZoom)await new Promise(r=>appMap.once('zoomend',r));
   if(JSON.stringify(commits)!=='[12,15,18,21]'||blank||invalid||replaced||maxDelta>2||!zoomSamples)throw Error('Cloud Play '+JSON.stringify({speed,commits,blank,invalid,replaced,maxDelta,zoomSamples}));
   playback.push({speed,fps:Math.round(count/elapsed*1000),meanMs:Math.round(intervals.slice(1).reduce((a,b)=>a+b,0)/3),worstMs:Math.round(Math.max(...intervals)),maxDelta,zoomSamples});
  }
  window.wxReset();return {variant,equality,results,playback};
 }).toString()+')('+JSON.stringify(variant)+')'),variant);
}
try{
 for(const [name,profile] of profiles.slice(0,2)){
  const {page,context}=await setup(profile,'candidate');
  try{console.log('RGB COMPARISON',name,JSON.stringify(await test(page)));}finally{await context.close();}
 }
}finally{await browser.close();}
