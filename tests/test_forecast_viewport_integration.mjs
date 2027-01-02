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
async function menuGeometry(page,checkLogo=false){
 const result=await page.evaluate(async checkLogo=>{
  const rect=s=>document.querySelector(s).getBoundingClientRect();
  const skin=s=>{const c=getComputedStyle(document.querySelector(s));return [c.backgroundColor,c.borderColor,c.borderRadius,c.backdropFilter,c.boxShadow]};
  const a=rect('#mfCategoryRail'),b=rect('#mfMapMenusToggle'),t=rect('#mfUnifiedTime'),m=rect('#modelSet');
  const p=rect('#mfForecastPlayback');
  let logoError=null;
  if(checkLogo){
   const img=document.querySelector('.map-brand-logo');await img.decode();
   const c=document.createElement('canvas');c.width=c.height=360;const ctx=c.getContext('2d');ctx.drawImage(img,0,0,360,360);
   const rgba=ctx.getImageData(0,0,360,360).data;let x0=360,x1=0,y0=360,y1=0;
   for(let y=0;y<360;y++)for(let x=0;x<360;x++)if(rgba[(y*360+x)*4+3]>16){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
   const ir=rect('.map-brand-logo'),br=rect('.map-brand');logoError=Math.hypot(ir.left+ir.width*(x0+x1)/720-br.left-br.width/2,ir.top+ir.height*(y0+y1)/720-br.top-br.height/2);
  }
  return {gap:b.top-a.bottom,aligned:Math.abs(a.left-b.left)<1&&Math.abs(a.right-b.right)<1,
   modelCenter:Math.abs(m.left+m.width/2-innerWidth/2),skins:['#mfCategoryRail','#modelSet','#mfMapMenusToggle'].map(skin),
   timeline:t.height===0||b.bottom<=t.top+1,playback:p.height===0||p.right<=a.left-1,logoError};
 },checkLogo);
 assert(Math.abs(result.gap-6)<1&&result.aligned&&result.modelCenter<2&&result.timeline&&result.playback,JSON.stringify(result));
 assert.deepEqual(result.skins[0],result.skins[1]);assert.deepEqual(result.skins[0],result.skins[2]);
 if(checkLogo)assert(result.logoError<=1.5,JSON.stringify(result));
 return result;
}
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
 const startupCheck=variant==='startup';
 let entered,release;
 const blocked=new Promise(resolve=>entered=resolve);
 const unblock=new Promise(resolve=>release=resolve);

 await context.route('**/*',async r=>{
  const u=new URL(r.request().url()),p=u.pathname;
  if(u.hostname==='unpkg.com'&&p.startsWith('/leaflet@1.9.4/dist/')){
   const name=p.split('/').at(-1);if(name==='leaflet.js'||name==='leaflet.css')return r.fulfill({path:'node_modules/leaflet/dist/'+name,contentType:name.endsWith('.js')?'application/javascript':'text/css'});
   return r.fulfill({contentType:'image/png',body:baseTile});
  }
  if(startupCheck&&p.endsWith('/meteofox_map_help.js')){entered();await unblock;return r.fulfill({path:'meteofox_map_help.js',contentType:'application/javascript'});}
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
 const loading=page.goto(root+'/mapa.html',{waitUntil:'domcontentloaded',timeout:45000});
 if(startupCheck){
  const ids=['tracado','warningToggle','mapBaseToggle','pointMeteogramToggle','animateWind'];
  const shortcutIds=['allPortugal','mainland','islands','madeira','showLegends','mfMapHelpButton'];
  const android=/Android/i.test(profile.userAgent||''),desktop=!profile.isMobile&&!profile.hasTouch;
  const shortcuts=()=>page.evaluate(ids=>ids.map(id=>{const e=document.getElementById(id);return !!e?.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'}),shortcutIds);
  const checkShortcuts=expected=>shortcuts().then(actual=>assert.deepEqual(actual,shortcutIds.map(()=>expected)));

  const controls=()=>page.evaluate(ids=>{
   const visible=id=>{const el=document.getElementById(id);return !!el?.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';};
   const model=document.getElementById('modelSet').getBoundingClientRect();
   return {model:visible('modelSet'),search:visible('routeLens'),rail:visible('mfCategoryRail'),legacy:visible('fcToggle')||visible('toggleMapControls'),center:Math.abs(model.x+model.width/2-innerWidth/2),controls:ids.map(visible)};
  },ids);
  let before;
  try{
   await Promise.race([blocked,loading.then(()=>{throw Error('Startup gate was not reached');})]);
   before=await controls();
   assert.deepEqual(await shortcuts(),[desktop,desktop,desktop,desktop,desktop,false]);
   assert(before.model&&before.search&&!before.legacy&&!before.rail&&before.controls.every(v=>!v),JSON.stringify(before));
  }finally{release();}
  await loading;
  await page.waitForFunction(()=>!document.getElementById('mfCategoryRail').hidden);
  const after=await controls();assert(after.model&&after.search&&after.rail&&!after.legacy&&after.center<2,JSON.stringify(after));
  assert.deepEqual(after.controls,[false,true,false,true,false]);
  assert.equal(await page.locator('#mfCategoryRail > #warningToggle svg').count(),1,'one direct warning icon in the main rail');
  assert.equal(await page.locator('#mapControlsPanel #warningToggle').count(),0,'warnings are independent of observations');
  assert.equal(await page.locator('#warningToggle').getAttribute('aria-pressed'),'false');
  await checkShortcuts(desktop);
  console.log('CONTROL SURFACES',JSON.stringify(await menuGeometry(page,true)));
  await page.locator('#mfCategory-observations').click();
  assert(await page.locator('#warningToggle').isVisible());assert(await page.locator('#mapBaseToggle').isVisible());
  assert(await page.locator('#mfAviationMode-metar').isVisible());
  await checkShortcuts(!android);
  if(desktop){
   assert.equal(await page.locator('.map-header > .header-buttons button').count(),6);
   for(const width of [1440,1024,851]){
    await page.setViewportSize({width,height:900});await checkShortcuts(true);await menuGeometry(page);
    for(const id of shortcutIds){
     assert(await page.locator('#'+id).evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),id+' must be clickable at '+width);
    }
    const model=await page.locator('#modelSet').boundingBox(),nav=await page.locator('.map-header>.header-buttons').boundingBox();
    assert(nav.x>=model.x+model.width,'desktop shortcuts must not overlap centered models');
   }
   await page.setViewportSize(profile.viewport);
  }else if(android){
   await page.setViewportSize({width:profile.viewport.height,height:profile.viewport.width});await checkShortcuts(false);await menuGeometry(page);
   await page.setViewportSize(profile.viewport);
  }

  await page.locator('#mfCategory-precipitation').click();
  assert(await page.locator('#fcRain').isVisible());assert(await page.locator('[data-fc-product="tcucb"]').isVisible());
  assert(await page.locator('[data-fc-product="k_index"]').isVisible());assert(await page.locator('[data-fc-product="hail"]').isVisible());
  assert.deepEqual(await page.locator('[data-mf-category-item="precipitation"] input[type=checkbox]').evaluateAll(nodes=>nodes.map(n=>n.id||n.dataset.fcProduct)),['fcRain','snow','tcucb','k_index','hail']);
  assert(!await page.locator('[data-fc-product="visibility_gfs"]').isVisible());await menuGeometry(page);
  await page.locator('#mfCategory-cloud').click();
  assert(await page.locator('[data-fc-product="visibility_gfs"]').isVisible());assert(await page.locator('[data-fc-product="ceiling"]').isVisible());assert(!await page.locator('#fcRain').isVisible());
  await page.locator('#mfCategory-wind').click();assert(await page.locator('#animateWind').isVisible());assert(await page.locator('#fcGust').isVisible());
  await page.locator('#mfCategory-temperature').click();assert(await page.locator('#tracado').isVisible());assert(await page.locator('#fcTheta').isVisible());
  await page.locator('#pointMeteogramToggle').click();
  assert(await page.locator('[data-meteogram-mode="simple"]').isVisible());assert(await page.locator('[data-meteogram-mode="profile"]').isVisible());
  const brandBefore=await page.locator('.map-brand').boundingBox();
  assert(brandBefore,'brand must be visible before minimizing');
  await page.locator('#mfMapMenusToggle').click();
  const closed=await controls();assert(closed.model&&closed.search&&!closed.rail&&!closed.legacy,JSON.stringify(closed));
  assert(!await page.locator('#warningToggle').isVisible(),'warning control minimizes with product rail');
  const brand=page.locator('.map-brand'),logo=page.locator('.map-brand-logo');
  assert(await logo.isVisible(),'brand logo must remain visible after minimizing');
  assert.deepEqual(await brand.boundingBox(),brandBefore,'brand must not move when menus are minimized');
  assert(await brand.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),'brand link must remain clickable');
  assert(!await page.locator('.map-header > .header-buttons').isVisible(),'desktop shortcuts must still minimize');
  const rect=await page.locator('#mfMapMenusToggle').boundingBox();assert(rect.y>profile.viewport.height/2);
  await page.locator('#mfMapMenusToggle').click();assert(await page.locator('#mfCategoryRail').isVisible());await menuGeometry(page);
  console.log('STARTUP CATEGORY MENU',JSON.stringify({profile:profile.userAgent||'desktop',before,after,closed}));
  // Both compact dialogs keep the original graph and use the exact same node
  // and samples on maximize; neither resize initiates any additional collection.
  const realWeatherRequests=[];page.on('request',req=>{if(/forecast_A_|forecast_B_|convection-thunder-v30/.test(req.url()))realWeatherRequests.push(req.url());});
  await page.evaluate(async()=>{
   await window.MeteoFoxMeteogram.openPoint('Lisboa',38.72,-9.14);
   const run=new Date().toISOString();
   window.MeteoFoxMeteogram.setForecast('Lisboa',Array.from({length:16},(_,i)=>({run_utc:run,valid_utc:new Date(Date.parse(run)+i*10800000).toISOString(),temperature_2m:12+i/3,cloud_cover:50,rain_3h_mm:i%4,wind_speed_kt:12,gust_kt:20,wind_direction_deg:180})));
  });
  const sm=page.locator('#meteoDialog .meteo-modal'),sg=page.locator('#meteoLargeSvg');
  await sg.locator('text').first().waitFor({state:'attached'});
  const small=await sm.boundingBox(),graph=await sg.evaluate(e=>e.innerHTML),reads=realWeatherRequests.length;
  await page.locator('#mfSimpleMeteoSize').click();const enlarged=await sm.boundingBox();
  assert(enlarged.height>small.height,JSON.stringify({small,enlarged}));assert.equal(await sg.evaluate(e=>e.innerHTML),graph);
  await page.locator('#mfSimpleMeteoSize').click();assert.equal(await sg.evaluate(e=>e.innerHTML),graph);
  assert.equal(realWeatherRequests.length,reads);
  await page.locator('#meteoClose').click();
  await page.evaluate(()=>window.__renderQA('('+ (async()=>{
   await openForecastPointMeteogram(L.latLng(38.72,-9.14));
   const run=Date.now(),samples=Array.from({length:16},(_,i)=>({stamp:run+i*10800000,temperature:12+i/3,direction:180,wind:12,gust:20,rain:i%4,lcc:45,mcc:10,hcc:20,visibility:12000,profile:[{height:0,kind:0,strength:0},{height:2000,kind:1,strength:.8},{height:7000,kind:1,strength:.5},{height:15000,kind:0,strength:0},{height:45000,kind:0,strength:0}]}));
   const {chart,scrollbar}=renderPointMeteogram(samples,pointDialog.classList.contains('is-mobile'),true);
   pointDialog.querySelector('[role=status]')?.replaceWith(chart,...(scrollbar?[scrollbar]:[]));
  }).toString()+')()'));
  const pd=page.locator('.mf-point-forecast[open]'),pc=pd.locator('.mf-point-chart table');
  await pc.waitFor();await page.waitForFunction(()=>document.querySelector('.mf-point-cloud-cut canvas')?.height>1);
  // Date headers deliberately shorten to DD/MM where space is tight. Compare the
  // same semantic date, cell text and column span in both display sizes.
  const tableContents=()=>pc.evaluate(e=>[...e.rows].map(row=>[...row.cells].map(cell=>({
   text:cell.dataset.longDate||cell.textContent,colspan:cell.colSpan,rowspan:cell.rowSpan
  }))));
  const compactProfile=await pd.boundingBox(),table=await tableContents(),profileReads=realWeatherRequests.length;
  await pd.locator('.mf-meteo-size').click();const fullProfile=await pd.boundingBox();
  assert(fullProfile.height>compactProfile.height,JSON.stringify({compactProfile,fullProfile}));
  assert.deepEqual(await tableContents(),table);
  await pd.locator('.mf-meteo-size').click();assert.deepEqual(await tableContents(),table);assert.equal(realWeatherRequests.length,profileReads);
  await pd.locator('.mf-point-close').click();
  console.log('METEOGRAM SIZES',JSON.stringify({profile:profile.userAgent||'desktop',small:small.height,large:enlarged.height,profileSmall:compactProfile.height,profileLarge:fullProfile.height,additionalReads:0}));

 }else await loading;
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
    await wait(100);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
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
   const box=page.locator('.mf-forecast-point');assert(await box.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+12,r.y+12));}),'bottom forecast box remains tappable above playback');await box.tap({position:{x:12,y:12}});await box.waitFor({state:'detached'});last.immediateTapDismissed=true;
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
async function pointPlayback(page){
 await page.evaluate(()=>window.__regionalQA("m='f';product='';series=[];wx.times=[];regionalGap=false;resetLayer();"));
 const variant='candidate';
 return page.evaluate(async variant=>window.__renderQA('('+ (async variant=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const run_utc=new Date(Math.floor(Date.now()/21600000)*21600000).toISOString();
  const run=Date.parse(run_utc),x=Array.from({length:317},(_,i)=>-49+i/4),y=Array.from({length:193},(_,i)=>17+i/4);
  const frames=Array.from({length:8},(_,i)=>{
   const step=9+i*3;return {x,y,step,resolution:.25,valid_utc:new Date(run+step*3600000).toISOString(),
    rain:y.map(()=>x.map(()=>1+i)),gust:y.map(()=>x.map(()=>10+i)),u:y.map(()=>x.map(()=>3)),v:y.map(()=>x.map(()=>1)),
    snow:y.map(()=>x.map(()=>0)),lcc:y.map(()=>x.map(()=>40)),mcc:y.map(()=>x.map(()=>20)),hcc:y.map(()=>x.map(()=>10))};
  });
  const d={run_utc,frames};
  const real=readPointProductFrames;let reads=0,ongoing=0,peak=0;
  let delay=360;
  readPointProductFrames=async (...args)=>{reads++;ongoing++;peak=Math.max(peak,ongoing);
   try{await wait(delay);return await real(...args);}finally{ongoing--;}
  };
  window.wxReset();appMap.setView([39,-8],6,{animate:false});
  for(const name of ['rain','snow','gust','cloud_profile','cloud_rgb'])productCache.set(name,d);
  selectedProducts.set('rain',d);grid=d;mode='rain';time.max=frames.length-1;time.value='0';
  await draw();await wait(100);
  const result=[];
  // Open and closed use same synthetic figures, same code path, same device.
  for(const speed of [0,1,2,3]){
   forecastSpeedIndex=speed;
   for(const opened of [false,true]){
    stop();time.value='0';forecastPoint=opened?L.latLng(39,-8):null;
    updateForecastPoint();await draw();await wait(80);
    reads=0;peak=0;
    let last=+time.value,lastAt=performance.now(),n=0,intervals=[],stale=0,loading=0,ready=0,blank=0;
    const initial=multiLayers.get('rain').canvas;
    document.getElementById('fcPlay').click();
    const timeout=performance.now()+12000;
    while(n<3&&performance.now()<timeout){
     await new Promise(r=>requestAnimationFrame(r));
     const idx=+time.value,now=performance.now(),canvas=multiLayers.get('rain')?.canvas;
     if(!canvas?.isConnected||canvas!==initial)blank++;
     if(opened&&pointMarker){
      const el=pointMarker.getElement(),boxTime=Date.parse(el.querySelector('time')?.dateTime),mapTime=Date.parse(renderedFrame?.valid_utc);
      const values=[...el.querySelectorAll('.mf-forecast-point-value')].map(e=>e.textContent);
      if(values.includes('…'))loading++;
      else if(Number.isFinite(boxTime)&&values.some(v=>v!=='-')){
       ready++;if(boxTime!==mapTime)stale++;
      }
      if(variant==='candidate'&&boxTime===mapTime&&!values.includes('…')){
       // When the rain row is populated, it must be from this exact frame.
       const row=[...el.querySelectorAll('.mf-forecast-point-row')].find(e=>e.textContent.includes('Precipitação'));
       if(row&&!row.textContent.includes(String(1+idx)+' mm')&&!row.textContent.endsWith('-'))stale++;
      }
     }
     if(idx!==last){intervals.push(now-lastAt);last=idx;lastAt=now;n++;if(n===1)appMap.setZoom(appMap.getZoom()+.5,{animate:true});if(n===2)appMap.setZoom(appMap.getZoom()-.5,{animate:true});}
    }
    stop();await wait(900);
    result.push({speed:[.5,1,1.5,2][speed],opened,intervals:intervals.map(Math.round),stale,loading,ready,blank,reads,peak,finalTime:pointMarker?.getElement()?.querySelector('time')?.dateTime??null,finalMap:renderedFrame?.valid_utc});
   }
  }
  // Manual rapid seeks during slow data, different validities, close/reopen,
  // and a drag while the play request is running.
  if(variant==='candidate'){
   forecastPoint=L.latLng(39,-8);updateForecastPoint();
   delay=450;
   for(const i of [1,5,2,6]){
    time.value=String(i);void draw(null,null,null,true);await wait(30);
   }
   await wait(1500);
   const v1=pointMarker?.getElement()?.querySelector('time')?.dateTime;
   const f1=renderedFrame?.valid_utc;
   forecastPoint=null;updateForecastPoint();const before=reads;
   for(const i of [3,4]){time.value=String(i);await draw();}
   await wait(500);
   result.push({manual:true,match:v1===f1,closedReads:reads-before,markerClosed:!pointMarker});
  }
  readPointProductFrames=real;return result;
 }).toString()+')('+JSON.stringify(variant)+')'),variant);
}
async function fixtures(page){
 await page.evaluate(()=>window.__regionalQA("m='f'; product=''; chart=false; series=[]; wx.times=[]; regionalGap=false; regionalThunderEnabled=false; resetLayer();"));
 await page.evaluate(()=>window.__renderQA('('+ (()=>{
   const base=Math.floor(Date.now()/21600000)*21600000,x=Array.from({length:317},(_,i)=>-49+i/4),y=Array.from({length:193},(_,i)=>17+i/4);
   const zero=y.map(()=>x.map(()=>0)),wet=y.map(lat=>x.map(lon=>1+Math.sin(lat*.2+lon*.15)**2*4)),score=y.map(lat=>x.map(lon=>lat>38&&lat<41&&lon>-10&&lon<-7?75:0));
   const run_utc=new Date(base).toISOString();
   const frames=Array.from({length:29},(_,i)=>({x,y,step:9+i*3,resolution:.25,valid_utc:new Date(base+(9+i*3)*3600000).toISOString(),rain:wet,snow:zero}));
   productCache.set('rain',{run_utc,frames});productCache.set('snow',{run_utc,frames:frames.slice(0,16)});
   const thunderFrames=Array.from({length:14},(_,i)=>({...frames[i],tcucb:score,c8:true,thunderRevision:'fixture'}));
   pairData={combined:true,run_utc,frames:thunderFrames,cohort:{runs:{ifs:run_utc,gfs:run_utc,icon:run_utc},run_utc},runs:[base,base,base],thunderRevision:'fixture'};
   pairChecked=Date.now();thunderSource=pairData;thunderMap=pairData;thunderChecked=Date.now();
   forecastPoint=null;updateForecastPoint();window.wxReset();appMap.setView([39,-8],6,{animate:false});
 }).toString()+')()'));
}
async function nativeCase(page){
 await fixtures(page);
 await page.evaluate(()=>window.__renderQA('document.getElementById("fcRain").click()'));
 await page.waitForFunction(()=>window.__renderQA('selectedProducts.size===3&&!!multiLayers.get("rain")'));
 const f=()=>page.evaluate(()=>window.__renderQA('('+ (()=>{
  return {keys:[...selectedProducts.keys()],mode,timeMax:+time.max,rain:el('fcRain').checked,snow:document.querySelector('[data-fc-product="snow"]').checked,thunder:document.querySelector('[data-fc-product="tcucb"]').checked,snowLayer:multiLayers.get('snow') instanceof WeatherSymbols,thunderLayer:multiLayers.get('tcucb') instanceof WeatherSymbols};
 }).toString()+')()'));
 let a=await f();assert(a.rain&&a.snow&&a.thunder&&a.snowLayer&&a.thunderLayer&&a.timeMax===28&&a.mode==='rain',JSON.stringify(a));
 await page.evaluate(()=>window.__renderQA('document.querySelector(\'[data-fc-product="snow"]\').click()'));
 await page.waitForFunction(()=>window.__renderQA('!selectedProducts.has("snow")&&!!multiLayers.get("rain")'));
 const b=await f();assert(b.rain&&!b.snow&&b.thunder&&b.mode==='rain'&&b.timeMax===28,JSON.stringify(b));
 await page.evaluate(()=>window.__renderQA('document.querySelector(\'[data-fc-product="tcucb"]\').click()'));
 await page.waitForFunction(()=>window.__renderQA('!selectedProducts.has("tcucb")&&!!multiLayers.get("rain")'));
 const c=await f();assert(c.rain&&!c.snow&&!c.thunder&&c.timeMax===28,JSON.stringify(c));
 // Changing the last explicitly enabled companion's opacity must not change
 // the primary rain timeline or any other layer's opacity.
 const call=s=>page.evaluate(s=>window.__renderQA(s),s);
 const wait=s=>page.waitForFunction(s=>window.__renderQA(s),s);
 const click=p=>call(`document.querySelector('[data-fc-product="${p}"]').click()`);
 const setOpacity=n=>call(`forecastOpacitySlider.value="${n}";forecastOpacitySlider.dispatchEvent(new Event('input',{bubbles:true}))`);
 const opacity=()=>call('({key:forecastOpacityTarget(),mode,max:+time.max,rain:multiLayers.get("rain")?.canvas.style.opacity,snow:multiLayers.get("snow")?.canvas.style.opacity,thunder:multiLayers.get("tcucb")?.canvas.style.opacity})');
 await click('snow');await wait('selectedProducts.has("snow")&&!!multiLayers.get("snow")&&!!multiLayers.get("rain")');
 await setOpacity(35);const snowOpacity=await opacity();
 assert.equal(snowOpacity.key,'snow');assert.equal(snowOpacity.rain,'0.8');assert.equal(snowOpacity.snow,'0.35');
 await click('tcucb');await wait('selectedProducts.has("tcucb")&&!!multiLayers.get("tcucb")&&!!multiLayers.get("snow")&&!!multiLayers.get("rain")');
 await setOpacity(45);const thunderOpacity=await opacity();
 assert.equal(thunderOpacity.key,'tcucb');assert.equal(thunderOpacity.rain,'0.8');assert.equal(thunderOpacity.snow,'0.35');assert.equal(thunderOpacity.thunder,'0.45');
 await click('tcucb');await wait('!selectedProducts.has("tcucb")&&!!multiLayers.get("rain")');
 const fallback=await opacity();assert.equal(fallback.key,'rain');assert.equal(fallback.rain,'0.8');assert.equal(fallback.snow,'0.35');
 for(const state of [snowOpacity,thunderOpacity,fallback]){assert.equal(state.mode,'rain');assert.equal(state.max,28);}
 await call('forecastOpacity.clear();syncForecastOpacity()');
 return {a,b,c,snowOpacity,thunderOpacity,fallback};
}
async function regionalCase(page,model){
 await fixtures(page);
 const base=await page.evaluate(()=>window.__renderQA('Date.parse(pairData.run_utc)'));
 await page.evaluate(({model,base})=>window.__regionalQA('('+ (({model,base})=>{
  window.wxReset();m=model;product='';chart=false;regionalGap=false;regionalThunderEnabled=false;series=[];wx.times=[];resetLayer();
  if(model==='g'){
   interval.value='3';
   loadHourly=async()=>({cycle:new Date(base).toISOString(),grid:Array.from({length:357},(_,i)=>[37+Math.floor(i/17)*.25,-10+(i%17)*.25]),frames:Array.from({length:54},()=>Array(357).fill(1))});
  }else{
   const rows=Array.from({length:317*193},(_,i)=>({latitude:17+Math.floor(i/317)*.25,longitude:-49+(i%317)*.25,value:2}));
   loadIcon=async()=>({run:base,steps:Array.from({length:16},(_,i)=>({time:base+(9+i*3)*3600000,rows,bounds:[[17,-49],[65,30]]}))});
  }
 }).toString()+')('+JSON.stringify({model,base})+')'),{model,base});
 // Real click, then let the existing regional controller load its synthetic fixture.
 await page.evaluate(()=>window.__renderQA('document.getElementById("fcRain").click()'));
 await page.waitForFunction(()=>window.wxTime.active&&window.wxTime.regionalThunder&&window.wxTime.renderedTime!==null);
 const matched=await page.evaluate(base=>window.wxTime.set(window.wxTime.times.indexOf(base+9*3600000)),base);
 assert(matched);
 const get=()=>page.evaluate(()=>window.__renderQA('('+ (()=>{
  const f=regionalThunderLayer?.field;
  return {enabled:window.wxTime.regionalThunder,checked:document.querySelector('[data-fc-product="tcucb"]').checked,snow:document.querySelector('[data-fc-product="snow"]').checked,active:!!f,stamp:f?.valid_utc||null,rendered:new Date(window.wxTime.renderedTime).toISOString(),bounds:f?[f.x[0],f.x.at(-1),f.y[0],f.y.at(-1)]:null,legend:!!document.querySelector('[data-regional-thunder]'),nativeGrid:!!grid,times:window.wxTime.times.length};
 }).toString()+')()'));
 let a=await get();assert(a.active&&a.checked&&!a.snow&&a.stamp===a.rendered&&!a.nativeGrid&&a.legend,JSON.stringify(a));
 if(model==='g')assert.deepEqual(a.bounds,[-10,-6,37,42],JSON.stringify(a));
 else assert.deepEqual(a.bounds,[-49,30,17,65]);
 // Toggle companion, leaving rain and timeline intact.
 await page.evaluate(()=>window.__renderQA('document.querySelector(\'[data-fc-product="tcucb"]\').click()'));
 let b=await get();assert(!b.active&&!b.checked&&!b.enabled&&b.times===a.times&&!b.legend,JSON.stringify(b));
 await page.evaluate(()=>window.__renderQA('document.querySelector(\'[data-fc-product="tcucb"]\').click()'));
 let c=await get();assert(c.active&&c.stamp===c.rendered&&c.times===a.times,JSON.stringify(c));
 // Play actual regional frames and zoom while both layers are enabled.
 const motion=await page.evaluate(()=>window.__renderQA('('+ (async()=>{
  const canvas=window.__regionalQA('layer.getElement()');let previous=window.wxTime.renderedTime,scenes=0,stale=0,blank=0;
  forecastSpeedIndex=1;el('fcPlay').click();const until=performance.now()+12000;
  while(scenes<4&&performance.now()<until){
   await new Promise(r=>requestAnimationFrame(r));
   if(!canvas.isConnected||window.__regionalQA('layer.getElement()')!==canvas)blank++;
   const stamp=window.wxTime.renderedTime;
   if(regionalThunderLayer&&Date.parse(regionalThunderLayer.field.valid_utc)!==stamp)stale++;
   if(stamp!==previous){scenes++;previous=stamp;if(scenes===1)appMap.setZoom(appMap.getZoom()+.5,{animate:true});if(scenes===2)appMap.setZoom(appMap.getZoom()-.5,{animate:true});}
  }
  stop();return {scenes,stale,blank};
 }).toString()+')()'));
 assert(motion.scenes===4&&motion.stale===0&&motion.blank===0,JSON.stringify(motion));
 // Exact instant with no corresponding V30 frame must clear old symbols.
 await page.evaluate(()=>window.__renderQA('window.wxRegionalThunderUpdate(window.wxTime.model,window.wxTime.run,window.wxTime.renderedTime+3600000,window.__regionalQA("layer.getBounds()"),false)'));
 assert(!(await get()).active);
 await page.evaluate(()=>window.wxTime.refreshThunderOverlay(false));
  // Test a slow/mismatched cohort: remove any previous symbol frame, never
 // carry it over an incompatible time or grid or pretend it is zero.
 await page.evaluate(model=>window.__renderQA('pairData.cohort.runs.'+(model==='g'?'gfs':'icon')+'=new Date(Date.parse(pairData.run_utc)-21600000).toISOString();window.wxTime.refreshThunderOverlay(false)'),model);
 let d=await get();assert(!d.active&&d.checked&&d.times===a.times,JSON.stringify(d));
 return {a,b,c,d,motion};
}

try{
 const apkProfile={...devices['Pixel 7'],userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36'};
 for(const [,profile] of [...profiles,['Android APK',apkProfile]]){
  const {context}=await setup(profile,'startup');await context.close();
 }
 for(const [name,profile] of profiles)for(const variant of ['old','previous','new']){
  const {page,context}=await setup(profile,variant);
  try{
   const r=await integration(page,variant);
   await menuGeometry(page);
   console.log('INTEGRATION',JSON.stringify({name,...r}));
   assert(r.first&&r.pointCleared&&r.exact&&r.edgeBoxes.every(b=>b.inside&&b.anchorError<=1.5)&&r.scenes>=2&&!r.blank&&!r.misaligned&&!r.moved&&r.floor&&r.pan&&r.released,JSON.stringify(r));
   if(variant==='new'&&name!=='iPhone 13'){
    const metrics=await pointPlayback(page);
    console.log('POINT PLAY',JSON.stringify({name,metrics}));
    for(const trial of metrics.filter(x=>!x.manual)){
     assert.equal(trial.intervals.length,3);assert.equal(trial.stale,0);assert.equal(trial.blank,0);
     if(trial.opened)assert.equal(trial.finalTime,trial.finalMap);else assert.equal(trial.reads,0);
    }
    const manual=metrics.find(x=>x.manual);assert(manual.match&&manual.markerClosed);assert.equal(manual.closedReads,0);
   }
   if(variant==='new'&&name!=='iPhone 13'){console.log('RAIN DEFAULT',JSON.stringify({name,...await nativeCase(page)}));for(const model of ['g','i'])console.log('REGIONAL THUNDER',JSON.stringify({name,model,...await regionalCase(page,model)}));await page.evaluate(()=>window.__regionalQA('regionalThunderEnabled=false;window.wxClearRegionalThunder?.();window.wxRegionalThunderLegend?.(false)'));}
   if(variant==='new'){const b=await regionalB(page),drags=await dragToEdges(page,name!=='desktop'),t=await edgeTouchAndRelease(page,name!=='desktop');console.log('DRAG',JSON.stringify({name,drags}));console.log('REGIONAL B',JSON.stringify({name,...b,t}));assert(b.bound&&b.image&&t.release&&t.opened&&t.checks.every(c=>c.dismissed),JSON.stringify({b,t}));}
  }finally{await context.close();}
 }
}finally{await browser.close();}
