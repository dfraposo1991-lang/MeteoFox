import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
const root='http://127.0.0.1:8765';
const html=await readFile('mapa.html','utf8'),satJs=await readFile('meteofox_satelite.js','utf8');
const modelJs=await readFile('meteofox_map_models.js','utf8');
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
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
async function setup(profile,variant){
 const context=await browser.newContext({...profile,locale:'pt-PT',timezoneId:'Europe/Lisbon'});
 await context.addInitScript(()=>{
  localStorage.setItem('mf-map-tour-completed','1');
  window.__reuses=[];const post=Worker.prototype.postMessage;
  Worker.prototype.postMessage=function(data,transfer){
   if(data?.kind||data?.field)window.__reuses.push({kind:data.kind||'rain',reused:data.reuse?.byteLength||0});
   return post.call(this,data,transfer);
  };
 });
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
   const end=code.lastIndexOf('})();');
   return r.fulfill({contentType:'application/javascript',body:code.slice(0,end)+'window.__regionalQA=source=>eval(source);\n'+code.slice(end)});
  }
  if(p.endsWith('/meteofox_satelite.js')){
   let code=satJs.replace('https://view.eumetsat.int/geoserver/wms',root+'/fixture-wms')
    .replace('https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/oca-global-data/',root+'/fixture-oca/');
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

async function integration(page,variant){
 return page.evaluate(async variant=>window.__renderQA('('+ (async variant=>{
   const n=variant==='old'?50.5:65,e=variant==='new'?30:variant==='previous'?25:19,s=variant==='new'?17:22.5;
   const bounds=L.latLngBounds([[17,-49],[65,30]]);
   const wait=ms=>new Promise(r=>setTimeout(r,ms));
   const inside=()=>{const v=appMap.getBounds(),z=appMap.getZoom(),nw=appMap.project(v.getNorthWest(),z),se=appMap.project(v.getSouthEast(),z),a=appMap.project(bounds.getNorthWest(),z),c=appMap.project(bounds.getSouthEast(),z);return Math.max(0,a.x-nw.x,a.y-nw.y,se.x-c.x,se.y-c.y)<=1.01;};
   window.wxReset();appMap.setView([0,140],2,{animate:false});
   const run_utc=new Date(Math.floor(Date.now()/21600000)*21600000).toISOString();
   const x=Array.from({length:Math.round((e+49)*4)+1},(_,i)=>-49+i/4);
   const y=Array.from({length:Math.round((n-s)*4)+1},(_,i)=>s+i/4);
   const frames=Array.from({length:4},(_,i)=>({x,y,step:9+i*3,resolution:.25,
     valid_utc:new Date(Date.parse(run_utc)+(9+i*3)*3600000).toISOString(),rain:y.map(lat=>x.map(lon=>1+Math.sin(lat*.2+lon*.15+i*.3)**2*4))}));
   const d={run_utc,frames};
   selectedProducts.set('rain',d);grid=d;mode='rain';time.max=frames.length-1;time.value='0';
   // Old point outside the geographic coverage must not be silently moved.
   forecastPoint=L.latLng(0,140);
   await draw();await wait(400);
   const first=inside(),pointCleared=forecastPoint===null,exact=window.mfForecastViewport.bounds?.equals(bounds);
   const edgeBoxes=[];const v=appMap.getSize();
   for(const loc of [[4,4],[v.x-4,4],[4,v.y-4],[v.x-4,v.y-4],[v.x/2,v.y/2]]){
    forecastPoint=appMap.containerPointToLatLng(loc);pointMarker?.mfResetBoxSide?.();updateForecastPoint();
    await wait(100);
    const el=pointMarker.getElement(),box=el.getBoundingClientRect(),mapRect=appMap.getContainer().getBoundingClientRect();
    const expected=appMap.latLngToContainerPoint(forecastPoint),style=getComputedStyle(el);
    const actualX=box.left-mapRect.left+el.clientLeft+parseFloat(style.getPropertyValue('--mf-leader-x'));
    const actualY=box.top-mapRect.top+el.clientTop+parseFloat(style.getPropertyValue('--mf-leader-y'));
    edgeBoxes.push({side:el.dataset.forecastSide,inside:box.left>=mapRect.left-.5&&box.right<=mapRect.right+.5&&box.top>=mapRect.top-.5&&box.bottom<=mapRect.bottom+.5,anchorError:Math.hypot(expected.x-actualX,expected.y-actualY)});
   }
   forecastPoint=null;updateForecastPoint();
   const initial=multiLayers.get('rain').canvas;
   let scenes=0,blank=0,misaligned=0,moved=0;
   const oldZoom=appMap.getZoom();
   document.getElementById('fcPlay').click();
   let lastIndex=+time.value;
   for(let i=0;i<180;i++){
     await new Promise(r=>requestAnimationFrame(r));
     const idx=+time.value;
     if(!multiLayers.get('rain')?.canvas.isConnected)blank++;
     if(multiLayers.get('rain')?.canvas!==initial)misaligned++;
     if(idx!==lastIndex){scenes++;lastIndex=idx;}
     if(appMap.getZoom()!==oldZoom)moved++;
     if(scenes>=3)break;
   }
   stop();appMap.setZoom(0,{animate:false});await wait(200);
   const floor=inside();
   appMap.setView([84,120],appMap.getZoom(),{animate:false});await wait(200);
   const pan=inside();window.wxReset();appMap.setView([0,140],2,{animate:false});await wait(100);
   const released=window.mfForecastViewport.bounds===null&&appMap.getZoom()===2&&appMap.getCenter().lng===140;
   return {variant,first,pointCleared,exact,edgeBoxes,scenes,blank,misaligned,moved,floor,pan,released};
 }).toString()+')('+JSON.stringify(variant)+')'),variant);
}
async function regionalB(page){
 return page.evaluate(async()=>window.__regionalQA('('+ (async()=>{
  window.wxReset();resetLayer();m='g';product='rain';chart=false;regionalGap=false;interval.value='3';
  const run=Math.floor(Date.now()/21600000)*21600000;
  const rows=Array.from({length:357},(_,i)=>({latitude:37+Math.floor(i/17)*.25,longitude:-10+(i%17)*.25,value:3}));
  series=[{rows,time:run+9*3600000},{rows,time:run+12*3600000}];
  wx.times=series.map(f=>f.time);wx.run=run;wx.index=0;
  await wx.set(0);await new Promise(r=>setTimeout(r,200));
  const result={bound:window.mfForecastViewport.bounds?.equals(L.latLngBounds([[17,-49],[65,30]])),image:!!layer?.getElement()?.isConnected};
  return result;
 }).toString()+')()'));
}
async function dragToEdges(page,mobile){
 const session=mobile?await page.context().newCDPSession(page):null;
 const snapshot=()=>page.evaluate(()=>window.__renderQA('('+ (()=>{
   const el=pointMarker?.getElement(),m=appMap.getContainer().getBoundingClientRect(),r=el?.getBoundingClientRect(),p=forecastPoint?appMap.latLngToContainerPoint(forecastPoint):null;
   const c=el?getComputedStyle(el):null;
   return {visible:!!el&&c.visibility!=='hidden',side:el?.dataset.forecastSide,box:r?{x:r.x,y:r.y,w:r.width,h:r.height}:null,map:{x:m.x,y:m.y,w:m.width,h:m.height},anchor:p?{x:p.x,y:p.y}:null,
    error:p&&el?Math.hypot((r.left-m.left+el.clientLeft+parseFloat(c.getPropertyValue('--mf-leader-x')))-p.x,(r.top-m.top+el.clientTop+parseFloat(c.getPropertyValue('--mf-leader-y')))-p.y):null};
 }).toString()+')()'));
 const results=[];
 for(const test of [{x:.16,y:.5,edge:'right'},{x:.85,y:.5,edge:'right'},{x:.15,y:.5,edge:'left'},{x:.5,y:.12,edge:'top'},{x:.5,y:.88,edge:'bottom'}]){
  await page.evaluate(t=>window.__renderQA('('+ (t=>{
   const v=appMap.getSize();forecastPoint=appMap.containerPointToLatLng([v.x*t.x,v.y*t.y]);pointMarker?.mfResetBoxSide?.();updateForecastPoint();
  }).toString()+')('+JSON.stringify(t)+')'),test);
  await page.waitForTimeout(100);
  const initial=await snapshot(),m=initial.map,r=initial.box;
  assert(initial.visible&&r,JSON.stringify(initial));
  const start=[r.x+r.w/2,r.y+r.h/2];
  const end=[test.edge==='right'?m.x+m.w-2:test.edge==='left'?m.x+2:start[0],test.edge==='top'?m.y+2:test.edge==='bottom'?m.y+m.h-2:start[1]];
  if(session)await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:start[0],y:start[1]}]});
  else{await page.mouse.move(...start);await page.mouse.down();}
  let prev=initial,maxJump=0,maxUnexpectedJump=0,maxAnchorError=0,allVisible=true,stable=true,within=true;
  for(let n=1;n<=20;n++){
   const x=start[0]+(end[0]-start[0])*n/20,y=start[1]+(end[1]-start[1])*n/20;
   if(session)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y}]});
   else await page.mouse.move(x,y);
   await page.waitForTimeout(40);
   const v=await snapshot();allVisible&&=v.visible;stable&&=v.side===initial.side;
   if(v.box&&prev.box){const boxDelta=Math.hypot(v.box.x-prev.box.x,v.box.y-prev.box.y);
     maxJump=Math.max(maxJump,boxDelta);
     const anchorDelta=v.anchor&&prev.anchor?Math.hypot(v.anchor.x-prev.anchor.x,v.anchor.y-prev.anchor.y):0;
     const layoutDelta=Math.hypot(v.box.w-prev.box.w,v.box.h-prev.box.h);
     maxUnexpectedJump=Math.max(maxUnexpectedJump,boxDelta-anchorDelta-layoutDelta);
     within&&=v.box.x>=m.x-.5&&v.box.x+v.box.w<=m.x+m.w+.5&&v.box.y>=m.y-.5&&v.box.y+v.box.h<=m.y+m.h+.5;}
   if(v.error!==null)maxAnchorError=Math.max(maxAnchorError,v.error);
   prev=v;
  }
  if(session)await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  else await page.mouse.up();
  await page.waitForTimeout(100);const final=await snapshot();
  const maxFingerStep=Math.hypot(end[0]-start[0],end[1]-start[1])/20;
  const last={test,side:initial.side,maxJump,maxFingerStep,maxUnexpectedJump,maxAnchorError,allVisible,stable,within,final};
  assert(allVisible&&stable&&within&&final.visible&&final.anchor&&final.side===initial.side&&maxUnexpectedJump<=2&&maxAnchorError<=1.5,JSON.stringify(last));results.push(last);
  if(mobile&&test.edge==='bottom'){
   const box=page.locator('.mf-forecast-point');await box.tap({position:{x:12,y:12}});await box.waitFor({state:'detached'});last.immediateTapDismissed=true;
  }
  await page.waitForTimeout(450);
 }
 await session?.detach();return results;
}
async function edgeTouchAndRelease(page,mobile){
  const place=async edge=>page.evaluate(edge=>window.__renderQA('('+ (edge=>{
   const v=appMap.getSize();forecastPoint=appMap.containerPointToLatLng(edge?[v.x-1,v.y-1]:[v.x/2,v.y/2]);pointMarker?.mfResetBoxSide?.();updateForecastPoint();
   return [forecastPoint.lat,forecastPoint.lng];
  }).toString()+')('+JSON.stringify(edge)+')'),edge);
  const state=()=>page.evaluate(()=>window.__renderQA('('+ (()=>{
   const el=pointMarker?.getElement();
   return {point:forecastPoint?[forecastPoint.lat,forecastPoint.lng]:null,visible:!!el&&getComputedStyle(el).visibility!=='hidden',edge:el?.dataset.forecastEdge};
  }).toString()+')()'));
  const box=page.locator('.mf-forecast-point');
  const checks=[];
  // The preceding real drag reached a boundary and did not close the box.
  // Test a deliberate tap at both an ordinary position and a clamped edge.
  for(const edge of [false,true]){
   const before=await place(edge);await box.waitFor({state:'visible'});await page.waitForTimeout(100);
   const placed=await state();assert(placed.visible&&(!edge||placed.edge==='true'),JSON.stringify(placed));
   if(mobile){await box.tap({position:{x:12,y:12}});await box.waitFor({state:'detached'});const after=await state();assert.equal(after.point,null);assert(!after.visible);checks.push({edge,before,dismissed:true});}
   else {await page.keyboard.press('Escape');await box.waitFor({state:'detached'});checks.push({edge,before,dismissed:true});}
  }
  // A new long press still opens the meteogram, rather than dismissing the box.
  await place(false);await box.waitFor({state:'visible'});const rect=await box.boundingBox();
  if(mobile){const session=await page.context().newCDPSession(page);await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:rect.x+12,y:rect.y+12}]});await page.waitForTimeout(730);await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await session.detach();}
  else{await page.mouse.move(rect.x+12,rect.y+12);await page.mouse.down();await page.waitForTimeout(730);await page.mouse.up();}
  const opened=await page.evaluate(()=>window.__renderQA('pointDialog.open'));
  assert(opened,'long press must open meteogram');
  await page.evaluate(()=>window.__renderQA('pointDialog.close()'));
  const release=await page.evaluate(()=>window.__regionalQA('('+ (()=>{
   product='';series=[];wx.times=[];resetLayer();window.wxSync();
   map.setView([0,140],2,{animate:false});
   return window.mfForecastViewport.bounds===null&&map.getZoom()===2&&map.getCenter().lng===140;
  }).toString()+')()'));
  return {checks,opened,release};
}
try{
 for(const [name,profile] of profiles)for(const variant of ['old','previous','new']){
  const {page,context}=await setup(profile,variant);
  try{
   const r=await integration(page,variant);console.log('INTEGRATION',JSON.stringify({name,...r}));
   assert(r.first&&r.pointCleared&&r.exact&&r.edgeBoxes.every(b=>b.inside&&b.anchorError<=1.5)&&r.scenes>=2&&!r.blank&&!r.misaligned&&!r.moved&&r.floor&&r.pan&&r.released,JSON.stringify(r));
   if(variant==='new'){const b=await regionalB(page),drags=await dragToEdges(page,name!=='desktop'),t=await edgeTouchAndRelease(page,name!=='desktop');console.log('DRAG',JSON.stringify({name,drags}));console.log('REGIONAL B',JSON.stringify({name,...b,t}));assert(b.bound&&b.image&&t.release&&t.opened&&t.checks.every(c=>c.dismissed),JSON.stringify({b,t}));}
  }finally{await context.close();}
 }
}finally{await browser.close();}
