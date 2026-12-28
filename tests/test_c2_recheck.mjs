import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
const root='http://127.0.0.1:8765';
const html=await readFile('mapa.html','utf8'),satJs=await readFile('meteofox_satelite.js','utf8');
const modelJs=await readFile('meteofox_map_models.js','utf8');
const files=['mapa.html','meteofox_forecast_worker.js','meteofox_render_tasks.js','meteofox_rain_worker.js','meteofox_map_models.js','meteofox_satelite.js'];
const baseline=Object.fromEntries(files.map(f=>[f,execFileSync('git',['show','2801d7f894c478cce15efddda50b0dd6bc9ae041:'+f],{encoding:'utf8'})]));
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
  if(p.endsWith('/mapa.html'))return r.fulfill({contentType:'text/html',body:(variant==='baseline'?baseline['mapa.html']:html).replace(hook,hook+'window.__renderQA=source=>eval(source);')});
  if(p.endsWith('/meteofox_map_models.js')){
   let code=variant==='baseline'?baseline['meteofox_map_models.js']:modelJs;
   const end=code.lastIndexOf('})();');
   return r.fulfill({contentType:'application/javascript',body:code.slice(0,end)+'window.__regionalQA=source=>eval(source);\n'+code.slice(end)});
  }
  if(p.endsWith('/meteofox_satelite.js')){
   let code=(variant==='baseline'?baseline['meteofox_satelite.js']:satJs).replace('https://view.eumetsat.int/geoserver/wms',root+'/fixture-wms')
    .replace('https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/oca-global-data/',root+'/fixture-oca/');
   return r.fulfill({contentType:'application/javascript',body:code});
  }
  if(variant==='baseline'&&files.includes(p.slice(1)))return r.fulfill({contentType:'application/javascript',body:baseline[p.slice(1)]});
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
async function pixels(page){
 const native=await page.evaluate(()=>window.__renderQA('('+ (async()=>{
  const results=[];
  const ax=Array.from({length:17},(_,i)=>-11+i*.25),ay=Array.from({length:13},(_,i)=>37+i*.25);
  const bx=Array.from({length:11},(_,i)=>-9+i*.1),by=Array.from({length:11},(_,i)=>38+i*.1);
  const make=(x,y,p,fn)=>({x,y,step:9,resolution:.25,[p]:y.map((lat,j)=>x.map((lon,i)=>fn(i,j)))});
  const sample=(i,j)=>((i+j)%7===0?0:Math.sin(i*.25+j*.2)**2);
  const definitions=[
   ['snow',false,(i,j)=>20*sample(i,j)],
   ['tcucb',false,(i,j)=>100*sample(i,j)],
   ['k_index',false,(i,j)=>100*sample(i,j)],
   ['gust',false,(i,j)=>22+80*sample(i,j)],
   ['gust',true,(i,j)=>22+80*sample(i,j)],
   ['ceiling',false,(i,j)=>(i+j)%6?2000*sample(i,j):null],
   ['thetae',false,(i,j)=>260+100*sample(i,j)],
   ['cloud_rgb',false,(i,j)=>100*sample(i,j)]
  ];
  for(const [p,outline,fn] of definitions){
   const f=make(ax,ay,p,fn),b=['cloud_rgb','gust','ceiling'].includes(p)?make(bx,by,p,fn):null;
   if(p==='cloud_rgb')for(const v of [f,b])for(const [n,k] of cloudFields.entries())v[k]=v[p].map(row=>row.map(q=>(q+n*20)%100));
   const a=performance.now(),old=makeRaster({run_utc:'worker-all-pixels'},p,f,b,outline),legacyMs=performance.now()-a;
   const now=performance.now(),res=await window.MeteoFoxRender.render('native',{f,local:b,mode:p,outline,z:scales[p],cloudMask:cloudMask.slice()});
   if(!res?.bitmap&&!res?.pixels)throw Error('Worker unavailable '+p);
   const workerMs=performance.now()-now;
   const from=(img)=>{const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);return ctx.getImageData(0,0,canvas.width,canvas.height).data;};
   let rendered=res.bitmap;
   if(!rendered){rendered=document.createElement('canvas');rendered.width=res.width;rendered.height=res.height;rendered.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(res.pixels),res.width,res.height),0,0);}
   const v1=from(old.canvas),v2=from(rendered);let different=0,maxDelta=0;
   for(let k=0;k<v1.length;k++)if(v1[k]!==v2[k]){different++;maxDelta=Math.max(maxDelta,Math.abs(v1[k]-v2[k]));}
   results.push({p,outline,pixels:v1.length/4,different,maxDelta,legacyMs:Math.round(legacyMs),workerMs:Math.round(workerMs),thetaMatch:p!=='thetae'||JSON.stringify(old.thetaContours)===JSON.stringify(res.thetaContours)});
   res.bitmap?.close();window.MeteoFoxRender.recycle?.(res.pixels);rasterCache.clear();
  }
  return results;
 }).toString()+')()'));
 console.log('NATIVE RASTER EQUALITY',JSON.stringify(native));
 for(const r of native){assert.equal(r.different,0,JSON.stringify(r));assert.equal(r.thetaMatch,true);}
 const regional=await page.evaluate(async()=>{
  const result=[],g=window.MeteoFoxGrid;
  const bounds=[[36.9,-10],[42.2,-6]],[[south,west],[north,east]]=bounds,width=480,merc=lat=>Math.asinh(Math.tan(lat*Math.PI/180));
  const height=Math.round(width*(merc(north)-merc(south))*180/Math.PI/(east-west));
  const x=lon=>(lon-west)*width/(east-west),y=lat=>(merc(north)-merc(lat))*height/(merc(north)-merc(south));
  const colorsRain=g.scale([.2,.5,1,2,3,4,5,7,10,15,20,50],['#48D0EF','#17BCCC','#19AA80','#21A54A','#57B913','#9AD90B','#DBF000','#FFE324','#FF9D1C','#EF482C','#C8131C','#710A0C'],'mm');colorsRain.continuousRain=true;
  const colorsGust=g.scale([22,30,40,50,60,100],['#E4D88B','#EE7272','#D3B5E1','#B3822C','#996200','#7C7C7C'],'kt');colorsGust.continuousGust=true;
  for(const model of ['ifs','gfs','icon_global','aifs_single']){
   const rows=Array.from({length:12},(_,j)=>Array.from({length:9},(_,i)=>({latitude:Math.round((south+j*.5)*10)/10,longitude:west+i*.5}))).flat();
   const tests=[['rain',colorsRain],['gust',colorsGust],...Object.keys(g.names).map(k=>[k,g.cloudScale(k)])];
   for(const [product,colors] of tests){
    const values=rows.map((r,i)=>product==='rain'?(Math.sin(i*.1)>0?Math.sin(i*.2)**2*20:0):product==='gust'?Math.sin(i*.1)**2*85:Math.sin(i*.2)**2*100);
    const c=document.createElement('canvas');c.width=width;c.height=height;
    const iconRainWidth=model==='icon_global'&&product==='rain'?240:undefined;
    const begin=performance.now();g.drawField(c.getContext('2d'),rows,model,{width,height,x,y,iconRainWidth},colors,values,true);const legacyMs=performance.now()-begin;
    const next=performance.now(),res=await window.MeteoFoxRender.render('regional',{rows,values,model,bounds,width,height,colors,iconRainWidth});
    if(!res?.bitmap&&!res?.pixels)throw Error('Regional Worker unavailable '+model);
    const workerMs=performance.now()-next;
    const output=document.createElement('canvas');output.width=width;output.height=height;if(res.bitmap){output.getContext('2d').drawImage(res.bitmap,0,0);res.bitmap.close();}else output.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(res.pixels),res.width,res.height),0,0);
    const old=document.createElement('canvas');old.width=width;old.height=height;old.getContext('2d').drawImage(c,0,0);
    const a=old.getContext('2d').getImageData(0,0,width,height).data,b=output.getContext('2d').getImageData(0,0,width,height).data;
    let different=0;for(let k=0;k<a.length;k++)if(a[k]!==b[k])different++;
    result.push({model,product,pixels:a.length/4,different,legacyMs:Math.round(legacyMs),workerMs:Math.round(workerMs)});window.MeteoFoxRender.recycle?.(res.pixels);
   }
  }
  return result;
 });
 console.log('REGIONAL RASTER EQUALITY',JSON.stringify(regional));for(const r of regional)assert.equal(r.different,0,JSON.stringify(r));
 const recycling=await page.evaluate(()=>window.__reuses.filter(x=>x.reused));assert.ok(recycling.filter(x=>x.kind==='native').length>0&&recycling.filter(x=>x.kind==='regional').length>0,JSON.stringify(recycling));console.log('REUSE VERIFIED',JSON.stringify(recycling));
}
async function nativePlay(page,variant){
 return page.evaluate(async variant=>window.__renderQA('('+ (async variant=>{
  const metrics=[],products=['rain','snow','tcucb','k_index','gust','ceiling','thetae','cloud_rgb'];
  const run_utc=new Date(Math.floor(Date.now()/21600000)*21600000).toISOString();
  for(const p of products){
   window.wxReset();
   const stepSize=p==='thetae'?.5:.25;
   const x=Array.from({length:17},(_,i)=>-11+i*stepSize),y=Array.from({length:13},(_,i)=>37+i*stepSize);
   const frames=Array.from({length:9},(_,n)=>{
    const step=9+n*3,sample=(i,j)=>Math.sin(i*.25+j*.2+n*.3)**2;
    const field=p==='snow'?20:p==='gust'?80:p==='ceiling'?5000:100;
    const f={x,y,step,valid_utc:new Date(Date.parse(run_utc)+step*3600000).toISOString(),resolution:stepSize,[p]:y.map((lat,j)=>x.map((lon,i)=>p==='thetae'?260+100*sample(i,j):p==='gust'?22+field*sample(i,j):p==='ceiling'&&(i+j)%6===0?null:field*sample(i,j)))};
    if(p==='cloud_rgb')for(const [k,name] of cloudFields.entries())f[name]=f[p].map(row=>row.map(q=>(q+k*20)%100));
    if(p==='gust'){f.u=y.map(()=>x.map(()=>8));f.v=y.map(()=>x.map(()=>4));}
    return f;
   });
   const d={run_utc,frames};
   selectedProducts.set(p,d);grid=d;mode=p;time.max=frames.length-1;time.value='0';
   for(const zoom of [false,true]){
    const speed=3;
    stop();rasterCache.clear();time.value='0';await draw();
    const canvas=multiLayers.get(p)?.canvas;
    if(!canvas)throw Error('Missing initial native '+p);
    while(forecastSpeeds[forecastSpeedIndex]!==speed)el('fcSpeed').click();
    const intervals=[],raf=[],commits=[];let last=performance.now(),lastDraw=last,previous=9,blank=0,invalid=0,replaced=0;
    appMap.setView([39,-11],6,{animate:false});let zoomCount=0;el('fcPlay').click();const begin=last;
    while(performance.now()-begin<8000&&timer){
     await new Promise(resolve=>requestAnimationFrame(resolve));
     const now=performance.now(),step=renderedFrame?.step,layer=multiLayers.get(p);
     raf.push(now-lastDraw);lastDraw=now;
     if(!layer?.canvas?.isConnected)blank++;
     if(grid.frames[+time.value]?.step!==step)invalid++;
     if(layer?.canvas!==canvas)replaced++;
     if(zoom&&zoomCount<4&&!appMap._animatingZoom&&now-begin>500+zoomCount*1300){appMap.setZoom(appMap.getZoom()===6?7:6,{animate:true});zoomCount++;}
     if(step!==previous){if(step!==(previous===33?9:previous+3))invalid++;commits.push(step);intervals.push(now-last);last=now;previous=step;}
    }
    stop();while(appMap._animatingZoom)await new Promise(r=>requestAnimationFrame(r));
    if(commits.length<4||blank||invalid||replaced||(zoom?zoomCount!==4:zoomCount!==0))throw Error('Native sequence '+p+' '+speed+' '+JSON.stringify({commits,blank,invalid,replaced}));
    const pct=(v,q)=>[...v].sort((a,b)=>a-b)[Math.min(v.length-1,Math.floor(v.length*q))];
    metrics.push({product:p,speed,zoom,zoomCount,commits:commits.length,fps:Math.round(1000*raf.length/raf.reduce((a,b)=>a+b,0)*10)/10,medianMs:Math.round(pct(intervals,.5)),worstMs:Math.round(Math.max(...intervals)),rafP95:Math.round(pct(raf,.95))});
   }
  }
  window.wxReset();
  return metrics;
 }).toString()+')('+JSON.stringify(variant)+')'),variant);
}
async function regionalPlay(page,variant){
 await page.waitForFunction(()=>typeof window.__regionalQA==='function');
 return page.evaluate(async variant=>window.__regionalQA('('+ (async variant=>{
  window.wxReset();
  const metrics=[];
  const run= Math.floor(Date.now()/21600000)*21600000;
  for(const [code,name] of [['g','GFS'],['i','ICON'],['a','AIFS']]){
   resetLayer();m=code;product='rain';chart=false;regionalGap=false;interval.value='3';
   const wide=code==='i',count=wide?19040:357;
   const frames=Array.from({length:9},(_,n)=>{
    const rows=Array.from({length:count},(_,i)=>{
     const latitude=wide?22.5+Math.floor(i/140)*28/135:37+Math.floor(i/17)*.25;
     const longitude=wide?-49+(i%140)*68/139:-10+(i%17)*.25;
     const band=Math.sin(longitude*.27+n*.22)+Math.cos(latitude*.43-n*.1);
     return {latitude,longitude,value:band>.1?Math.max(.1,band**2*4):0};
    });
    const lead=9+n*3;
    return {rows,lead_hours:lead,time:run+lead*3600000};
   });
   series=frames;wx.times=frames.map(f=>f.time);wx.run=run;wx.index=0;
   for(const zoom of [false,true]){
    const speed=3;
    await wx.set(0);
    const initial=layer?.getElement();
    if(!initial?.isConnected)throw Error('Missing regional layer '+name);
    const button=document.getElementById('fcSpeed');
    for(let i=0;i<5&&!button.textContent.includes(' '+speed+'×');i++)button.click();
    let last=0,start=performance.now(),previous=start,lastDraw=start,blank=0,invalid=0,replaced=0;
    const intervals=[],raf=[],commits=[];
    map.setView([39,-11],6,{animate:false});let zoomCount=0;document.getElementById('fcPlay').click();
    while(performance.now()-start<8000){
     await new Promise(resolve=>requestAnimationFrame(resolve));const now=performance.now();raf.push(now-lastDraw);lastDraw=now;
     const image=layer?.getElement();
     if(!image?.isConnected)blank++;
     if(wx.renderedTime!==wx.times[wx.index])invalid++;
     if(image!==initial)replaced++;
     if(zoom&&zoomCount<4&&!map._animatingZoom&&now-start>500+zoomCount*1300){map.setZoom(map.getZoom()===6?7:6,{animate:true});zoomCount++;}
     if(wx.index!==last){if(wx.index!==(last+1)%frames.length)invalid++;commits.push(wx.index);intervals.push(now-previous);previous=now;last=wx.index;}
    }
    window.wxStop();while(map._animatingZoom)await new Promise(r=>requestAnimationFrame(r));
    if(commits.length<4||blank||invalid||replaced||(zoom?zoomCount!==4:zoomCount!==0))throw Error('Regional sequence '+JSON.stringify({name,speed,commits,blank,invalid,replaced}));
    const pct=(v,p)=>[...v].sort((a,b)=>a-b)[Math.min(v.length-1,Math.floor(v.length*p))];
    metrics.push({product:name,speed,zoom,zoomCount,commits:commits.length,fps:Math.round(1000*raf.length/raf.reduce((a,b)=>a+b,0)*10)/10,medianMs:Math.round(pct(intervals,.5)),worstMs:Math.round(Math.max(...intervals)),rafP95:Math.round(pct(raf,.95))});
   }
  }
  window.wxStop();resetLayer();
  return metrics;
 }).toString()+')('+JSON.stringify(variant)+')'),variant);
}
async function observation(page,mode,speed,variant,zoom){
 const data=await page.evaluate(async({mode,speed,variant,zoom})=>{
  sat.map.setView([39,-11],6,{animate:false});
  if(!sat.radarOn)await sat.setRadar(true);
  if(!sat.satOn||sat.satMode!==mode)await sat.setSatellite(true,mode);
  const limit=performance.now()+15000;
  while((sat.transition||!sat.satLayer||!sat.radarLayer||!sat.satLayer?.meteofoxViewportReady()||!sat.radarLayer?.meteofoxViewportReady())&&performance.now()<limit)await new Promise(r=>setTimeout(r,25));
  if(!await sat.select(0))throw Error('Initial observation missing');
  while(sat.speeds[sat.speedIndex]!==speed)sat.speedIndex=(sat.speedIndex+1)%sat.speeds.length;
  const initialSat=sat.satLayer,initialRadar=sat.radarLayer;
  let zoomCount=0;
  let prev=0,last=performance.now(),lastDraw=last,blank=0,invalid=0,replaced=0;
  const start=last,raf=[],intervals=[],commits=[];
  sat.togglePlay();
  while(performance.now()-start<8000&&sat.playing){
   await new Promise(resolve=>requestAnimationFrame(resolve));const now=performance.now();raf.push(now-lastDraw);lastDraw=now;
   const idx=sat.index,time=sat.timeline[idx];
   if(!sat.satLayer?.getContainer()?.isConnected||!sat.radarLayer?.getContainer()?.isConnected)blank++;
   if(sat.satRenderedTime!==sat.nearestSat(time)||sat.radarRenderedTime!==sat.rainViewerAt(time)?.time*1000||sat.operaAt(time)?.rateEnd!==time||sat.renderedTimelineTime!==time)invalid++;
   if(zoom&&!sat.map._animatingZoom&&zoomCount<4&&now-start>500+zoomCount*1300){sat.map.setZoom(sat.map.getZoom()===6?7:6,{animate:true});zoomCount++;}
   if(!sat.satLayer?.getContainer()?.isConnected||!sat.radarLayer?.getContainer()?.isConnected)replaced++;
   if(idx!==prev){
    if(idx!==(prev+1)%sat.timeline.length)invalid++;commits.push(idx);intervals.push(now-last);last=now;prev=idx;
    const t=Object.values(sat.radarLayer._tiles).find(t=>t.current&&t.loaded&&t.el instanceof HTMLCanvasElement)?.el;
    if(t){const pixel=t.getContext('2d').getImageData(0,0,1,1).data;if(Math.abs(pixel[0]-(idx*20+15))>1||pixel[3]!==180)invalid++;}
   }
  }
  sat.stop();while(sat.map._animatingZoom)await new Promise(r=>requestAnimationFrame(r));
  return {commits,blank,invalid,replaced,raf,intervals,zoomCount,pool:sat.stagingTilePool?.length||0};
 },{mode,speed,variant,zoom});
 assert.ok(data.commits.length>=4&&data.zoomCount===(zoom?4:0),JSON.stringify(data));
 assert.equal(data.blank+data.invalid+data.replaced,0,JSON.stringify(data));
 const pct=(v,p)=>[...v].sort((a,b)=>a-b)[Math.min(v.length-1,Math.floor(v.length*p))];
 return {speed,zoom,commits:data.commits.length,zoomCount:data.zoomCount,pool:data.pool,fps:Math.round(1000*data.raf.length/data.raf.reduce((a,b)=>a+b,0)*10)/10,medianMs:Math.round(pct(data.intervals,.5)),worstMs:Math.round(Math.max(...data.intervals)),rafP95:Math.round(pct(data.raf,.95))};
}
const phase=process.argv[2]||'native',selectedProfiles=profiles.filter(([name])=>name===process.argv[3]||!process.argv[3]);
import {readdirSync,readFileSync} from 'node:fs';
function browserMem(){
 let kb=0;
 for(const p of readdirSync('/proc').filter(x=>/^\d+$/.test(x))){try{
 const cmd=readFileSync('/proc/'+p+'/cmdline','utf8');if(!cmd.includes('/ms-playwright/')&&!cmd.includes('/chrome-headless-shell'))continue;
 const m=/^RssAnon:\s+(\d+)/m.exec(readFileSync('/proc/'+p+'/status','utf8'));if(m)kb+=+m[1];
 }catch{}}
 return kb/1024;
}
try{
 for(const [name,profile] of selectedProfiles)for(const round of [1,2])for(const variant of ((round===1)===(name==='desktop')?['baseline','candidate']:['candidate','baseline'])){
  const {page,context,requestCounts}=await setup(profile,variant);const mem=[];
  const memTimer=setInterval(()=>mem.push(browserMem()),500);
  try{
   let metrics=[];
   if(phase==='native')metrics=await nativePlay(page,variant);
   if(phase==='regional')metrics=await regionalPlay(page,variant);
   if(phase==='observations'){
    for(const mode of ['geo','fog','oca'])for(const zoom of [false,true]){
     const before={...requestCounts},r=await observation(page,mode,3,variant,zoom);
     metrics.push({mode,...r,requests:Object.fromEntries(Object.keys(before).map(k=>[k,requestCounts[k]-before[k]]))});
    }
   }
   const memory=mem.sort((a,b)=>a-b)[Math.floor(mem.length/2)];
   console.log('C2 RECHECK '+JSON.stringify({phase,name,variant,round,memMiB:memory,metrics}));
  }finally{clearInterval(memTimer);await context.close();}
 }
}finally{await browser.close();}
