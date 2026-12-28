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
async function nativePlay(page,variant,group){
 return page.evaluate(async ({variant,group})=>window.__renderQA('('+ (async ({variant,group})=>{
  const metrics=[],products=group==='native1'?['rain','gust','ceiling','cloud_rgb']:['snow','tcucb','k_index','thetae'];
  const run_utc=new Date(Math.floor(Date.now()/21600000)*21600000).toISOString();
  for(const p of products){
   window.wxReset();
   const stepSize=p==='thetae'?.5:.25, newA=variant==='new';
   const limits=newA?[-49,30,17,65]:variant==='previous'?[-49,25,22.5,65]:p==='thetae'?[-65,25,25,65]:[-49,19,22.5,50.5];
   const axis=(a,b,h)=>Array.from({length:Math.round((b-a)/h)+1},(_,i)=>+(a+i*h).toFixed(3));
   const makeFrame=(n,local=false)=>{
    const x=local?axis(-10,-6,.1):axis(limits[0],limits[1],stepSize);
    const y=local?axis(36.9,42.2,.1):axis(limits[2],limits[3],stepSize);
    const step=9+n*3, sample=(lon,lat)=>Math.sin(lon*.25+lat*.12+n*.25)**2;
    const value=(lon,lat)=>{
     const v=sample(lon,lat);
     const unrounded=p==='thetae'?260+100*v:p==='gust'?22+60*v:p==='ceiling'?5000*v:p==='snow'?(v>.7?20*(v-.7):0):p==='rain'?(v>.35?40*(v-.35):0):100*v;
     return +unrounded.toFixed(2);
    };
    const f={x,y,step,valid_utc:new Date(Date.parse(run_utc)+step*3600000).toISOString(),resolution:local?.1:stepSize,[p]:y.map(lat=>x.map(lon=>p==='ceiling'&&sample(lon,lat)<.15?null:value(lon,lat)))};
    if(p==='cloud_rgb')for(const [k,name] of cloudFields.entries())f[name]=f[p].map(row=>row.map(q=>+((q+k*20)%100).toFixed(1)));
    if(p==='gust'){f.u=y.map(lat=>x.map(lon=>+(8*Math.sin(lon*.11+lat*.03+n*.11)).toFixed(2)));f.v=y.map(lat=>x.map(lon=>+(5*Math.cos(lon*.08-lat*.02+n*.11)).toFixed(2)));}
    return f;
   };
   const frames=Array.from({length:9},(_,n)=>makeFrame(n));
   if(['rain','gust','ceiling','cloud_rgb'].includes(p)){
    const local=Array.from({length:9},(_,n)=>makeFrame(n,true));
    localIndexes.set(run_utc+'|'+p,Promise.resolve({run_utc,frames:local}));
   }
   const d={run_utc,frames};
   selectedProducts.set(p,d);grid=d;mode=p;time.max=frames.length-1;time.value='0';
   for(const speed of [.5,1,1.5,2])for(const zoom of [true]){
    stop();rasterCache.clear();time.value='0';await draw();
    const canvas=multiLayers.get(p)?.canvas;
    const actual=multiLayers.get(p)?.bounds;if(!actual?.equals(L.latLngBounds([[limits[2],limits[0]],[limits[3],limits[1]]])))throw Error('Incorrect native bounds '+p);
    if(!canvas)throw Error('Missing initial native '+p);
    const ref=L.imageOverlay('data:image/svg+xml,%3Csvg xmlns=%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22 width=%221%22 height=%221%22%2F%3E',actual,{opacity:0,interactive:false}).addTo(appMap);
    let align=0,alignmentSamples=0;

    while(forecastSpeeds[forecastSpeedIndex]!==speed)el('fcSpeed').click();
    const intervals=[],raf=[],commits=[];let last=performance.now(),lastDraw=last,previous=9,blank=0,invalid=0,replaced=0;
    appMap.setView([42,-11],4,{animate:false});let zoomCount=0;el('fcPlay').click();const begin=last;
    while(performance.now()-begin<5500&&timer){
     await new Promise(resolve=>requestAnimationFrame(resolve));
     const now=performance.now(),step=renderedFrame?.step,layer=multiLayers.get(p);
     raf.push(now-lastDraw);lastDraw=now;
     if(!layer?.canvas?.isConnected)blank++;
     if(layer?.canvas?.isConnected&&ref.getElement()?.isConnected&&raf.length%3===0){
      const a=layer.canvas.getBoundingClientRect(),b=ref.getElement().getBoundingClientRect();
      align=Math.max(align,Math.abs(a.left-b.left),Math.abs(a.top-b.top),Math.abs(a.right-b.right),Math.abs(a.bottom-b.bottom));alignmentSamples++;
     }

     if(grid.frames[+time.value]?.step!==step)invalid++;
     if(layer?.canvas!==canvas)replaced++;
     if(zoom&&zoomCount<4&&!appMap._animatingZoom&&now-begin>400+zoomCount*1000){appMap.setZoom(zoomCount%2?Math.max(appMap.getMinZoom(),4):Math.max(appMap.getMinZoom()+.8,5),{animate:true});zoomCount++;}
     if(step!==previous){if(step!==(previous===33?9:previous+3))invalid++;commits.push(step);intervals.push(now-last);last=now;previous=step;}
    }
    stop();while(appMap._animatingZoom)await new Promise(r=>requestAnimationFrame(r));ref.remove();
    if(commits.length<2||blank||invalid||replaced||(zoom?zoomCount!==4:zoomCount!==0))throw Error('Native sequence '+p+' '+speed+' '+JSON.stringify({commits,blank,invalid,replaced}));
    const pct=(v,q)=>[...v].sort((a,b)=>a-b)[Math.min(v.length-1,Math.floor(v.length*q))];
    metrics.push({product:p,speed,zoom,zoomCount,points:frames[0].x.length*frames[0].y.length,width:canvas.width,height:canvas.height,commits:commits.length,alignmentSamples,align:Math.round(align*100)/100,fps:Math.round(1000*raf.length/raf.reduce((a,b)=>a+b,0)*10)/10,medianMs:Math.round(pct(intervals,.5)),worstMs:Math.round(Math.max(...intervals)),rafP95:Math.round(pct(raf,.95))});
   }
  }
  window.wxReset();
  return metrics;
 }).toString()+')('+JSON.stringify({variant,group})+')'),{variant,group});
}
async function regionalPlay(page,variant){
 await page.waitForFunction(()=>typeof window.__regionalQA==='function');
 return page.evaluate(async variant=>window.__regionalQA('('+ (async variant=>{
  window.wxReset();
  const metrics=[];
  const run= Math.floor(Date.now()/21600000)*21600000;
  for(const [code,name] of [['g','GFS'],['i','ICON']]){
   resetLayer();m=code;product='rain';chart=false;regionalGap=false;interval.value=code==='g'?'1':'3';
   const north=variant==='old'?50.5:65,east=variant==='new'?30:variant==='previous'?25:19,south=variant==='new'?17:22.5, coords=[];
   if(code==='g'){
    for(let latitude=south;latitude<=north;latitude+=.25)for(let longitude=-49;longitude<=east;longitude+=.25)coords.push({latitude,longitude});
   }else{
    // Match the actual 115,184 cells in today's wide ICON series,
    // with an equal-area longitudinal step and an interpolation fringe.
    for(let latitude=south-.5,j=0;latitude<=north+.5;latitude+=.118,j++){
     const delta=.118/Math.cos(latitude*Math.PI/180);
     for(let longitude=-49.5+(j%2)*delta*.5;longitude<=east+.5;longitude+=delta)coords.push({latitude,longitude});
    }
   }
   let frames;
   if(code==='i'){
    const count=coords.length,buffer=new ArrayBuffer(12+18*count*4),d=new DataView(buffer);
    d.setUint32(0,variant==='new'?0x49433035:variant==='previous'?0x49433034:0x49433033);d.setUint32(4,run/1000,true);d.setUint32(8,count,true);
    const v=new Float32Array(buffer,12);
    for(let i=0;i<count;i++){v[i]=coords[i].latitude;v[count+i]=coords[i].longitude;}
    for(let n=0;n<16;n++)for(let i=0;i<count;i++){
     const {latitude,longitude}=coords[i],band=Math.sin(longitude*.27+n*.22)+Math.cos(latitude*.43-n*.1);
     v[(n+2)*count+i]=band>.1?+Math.max(.1,band**2*4).toFixed(2):0;
    }
    frames=decodeIcon(buffer).steps.slice(0,9);
   }else frames=Array.from({length:9},(_,n)=>{
    const rows=coords.map(({latitude,longitude})=>{
     const band=Math.sin(longitude*.27+n*.22)+Math.cos(latitude*.43-n*.1);
     return {latitude,longitude,value:band>.1?+Math.max(.1,band**2*4).toFixed(2):0};
    });
    const lead=9+n*(code==='g'?1:3);
    return {rows,bounds:[[south,-49],[north,east]],lead_hours:lead,time:run+lead*3600000};
   });
   series=frames;wx.times=frames.map(f=>f.time);wx.run=run;wx.index=0;
   for(const speed of [.5,1,1.5,2])for(const zoom of [true]){
    await wx.set(0);
    const initial=layer?.getElement();
    if(!initial?.isConnected)throw Error('Missing regional layer '+name);
    const ref=L.imageOverlay('data:image/svg+xml,%3Csvg xmlns=%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22 width=%221%22 height=%221%22%2F%3E',layer.getBounds(),{opacity:0,interactive:false}).addTo(map);
    let align=0,alignmentSamples=0;

    if(!layer.getBounds().equals(L.latLngBounds([[south,-49],[north,east]])))throw Error('Incorrect regional bounds '+name);
    const button=document.getElementById('fcSpeed');
    for(let i=0;i<5&&!button.textContent.includes(' '+speed+'×');i++)button.click();
    let last=0,start=performance.now(),previous=start,lastDraw=start,blank=0,invalid=0,replaced=0;
    const intervals=[],raf=[],commits=[];
    map.setView([42,-11],4,{animate:false});let zoomCount=0;document.getElementById('fcPlay').click();
    while(performance.now()-start<5500){
     await new Promise(resolve=>requestAnimationFrame(resolve));const now=performance.now();raf.push(now-lastDraw);lastDraw=now;
     const image=layer?.getElement();
     if(!image?.isConnected)blank++;
     if(image?.isConnected&&ref.getElement()?.isConnected&&raf.length%3===0){
      const a=image.getBoundingClientRect(),b=ref.getElement().getBoundingClientRect();
      align=Math.max(align,Math.abs(a.left-b.left),Math.abs(a.top-b.top),Math.abs(a.right-b.right),Math.abs(a.bottom-b.bottom));alignmentSamples++;
     }

     if(wx.renderedTime!==wx.times[wx.index])invalid++;
     if(image!==initial)replaced++;
     if(zoom&&zoomCount<4&&!map._animatingZoom&&now-start>400+zoomCount*1000){map.setZoom(zoomCount%2?Math.max(map.getMinZoom(),4):Math.max(map.getMinZoom()+.8,5),{animate:true});zoomCount++;}
     if(wx.index!==last){if(wx.index!==(last+1)%frames.length)invalid++;commits.push(wx.index);intervals.push(now-previous);previous=now;last=wx.index;}
    }
    window.wxStop();while(map._animatingZoom)await new Promise(r=>requestAnimationFrame(r));ref.remove();
    if(commits.length<2||blank||invalid||replaced||(zoom?zoomCount!==4:zoomCount!==0))throw Error('Regional sequence '+JSON.stringify({name,speed,commits,blank,invalid,replaced}));
    const pct=(v,p)=>[...v].sort((a,b)=>a-b)[Math.min(v.length-1,Math.floor(v.length*p))];
    metrics.push({product:name,speed,zoom,zoomCount,points:coords.length,width:initial.width,height:initial.height,commits:commits.length,alignmentSamples,align:Math.round(align*100)/100,fps:Math.round(1000*raf.length/raf.reduce((a,b)=>a+b,0)*10)/10,medianMs:Math.round(pct(intervals,.5)),worstMs:Math.round(Math.max(...intervals)),rafP95:Math.round(pct(raf,.95))});
   }
  }
  window.wxStop();resetLayer();
  return metrics;
 }).toString()+')('+JSON.stringify(variant)+')'),variant);
}

async function geometryChecks(page,variant){
 const result=await page.evaluate(async variant=>window.__regionalQA('('+ (async variant=>{
   const nx=variant==='new'?317:variant==='previous'?297:273,ny=variant==='new'?193:variant==='previous'?171:113,n=variant==='old'?50.5:65,e=variant==='new'?30:variant==='previous'?25:19,s=variant==='new'?17:22.5, bounds=[[s,-49],[n,e]];
   const grid=Array.from({length:ny},(_,j)=>Array.from({length:nx},(_,i)=>[n-j/4,-49+i/4])).flat();
   const v=Array(grid.length).fill(3), cycle=new Date(Math.floor(Date.now()/21600000)*21600000).toISOString();
   const data={cycle,grid,frames:Array(120).fill(v),...(variant!=='old'?{bounds:[-49,e,s,n]}:{})};
   const g=hourlySeries(data,1),b=hourlySeries(data,3);
   if(JSON.stringify(g[0].bounds)!==JSON.stringify(bounds)||g[0].rows.length!==nx*ny||b[0].rows.length!==357||b[0].bounds!==null)throw Error('GFS geometry');
   const count=grid.length,buf=new ArrayBuffer(12+18*count*4),d=new DataView(buf);d.setUint32(0,variant==='new'?0x49433035:variant==='previous'?0x49433034:0x49433033);d.setUint32(4,Date.parse(cycle)/1000,true);d.setUint32(8,count,true);
   const fields=new Float32Array(buf,12);for(let i=0;i<count;i++){fields[i]=grid[i][0];fields[count+i]=grid[i][1];}
   fields.fill(3,2*count);
   const icon=decodeIcon(buf);
   if(icon.steps.length!==16||JSON.stringify(icon.steps[0].bounds)!==JSON.stringify(bounds)||icon.steps[0].rows.length!==count)throw Error('ICON geometry');
   if(variant!=='new'){d.setUint32(0,0x49433035);let refused=false;try{decodeIcon(buf)}catch{refused=true;}if(!refused)throw Error('Accepted relabelled old ICON');}
   return {gfsPoints:grid.length,gfsB:b[0].rows.length,iconPoints:count};
 }).toString()+')('+JSON.stringify(variant)+')'),variant);
 const profile=await page.evaluate(variant=>window.__renderQA('('+ (variant=>{
   const w=variant==='new'?317:variant==='previous'?297:273,h=variant==='new'?193:variant==='previous'?171:113,N=w*h,n=variant==='old'?50.5:65,e=variant==='new'?30:variant==='previous'?25:19,s=variant==='new'?17:22.5;
   const x=Array.from({length:w},(_,i)=>-49+i/4),y=Array.from({length:h},(_,j)=>s+j/4);
   const f={x,y,resolution:.25};
   const cell=mfCloudProfileV2c.areaCell(f,{lng:e,lat:n});
   if(!cell||cell.k!==N-1||cell.W!==w||cell.H!==h)throw Error('profile cell');
   const raw=new Uint8Array(Math.ceil(N/8));raw[raw.length-1]=1<<((N-1)%8);
   const pack=a=>btoa(Array.from(a,v=>String.fromCharCode(v)).join(''));
   const scores=pack(new Uint8Array(N).fill(70)), mask=pack(raw);
   const time=new Date(Math.floor(Date.now()/21600000)*21600000).toISOString();
   const payload={version:26,run_utc:time,models:['ifs','gfs','icon'],runs:{ifs:time,gfs:time,icon:time},cloud_profile_mask_version:1,...(variant!=='old'?{bounds:[-49,e,s,n]}:{}),frames:Array.from({length:16},(_,i)=>({step:9+i*3,k_index:scores,tcucb:scores,cloud_profile_mask:mask}))};
   const data=decodePair(payload);
   if(data.frames[0].tcucb[h-1][w-1]!==70||!mfCloudProfileV2c.bit(data.frames[0].cloudProfileMask,N-1,N))throw Error('mask index');
   raw[raw.length-1]|=128;if(mfCloudProfileV2c.decodeMask(pack(raw),w,h)!==null)throw Error('Bad padding');
   if(variant!=='new'&&mfCloudProfileV2c.areaCell(f,{lng:0,lat:17})!==null)throw Error('Old coverage falsely enlarged');
   return {w,h,N,last:cell.k};
 }).toString()+')('+JSON.stringify(variant)+')'),variant);
 return {result,profile};
}
const phase=process.argv[2]||'native1',selected=process.argv[3]||'desktop';
const selectedProfiles=profiles.filter(([name])=>name===(selected==='pixel'?'Pixel 7':selected));
import {readdirSync,readFileSync,appendFileSync} from 'node:fs';
function browserMem(){
 let kb=0;
 for(const p of readdirSync('/proc').filter(x=>/^\d+$/.test(x))){try{
 const cmd=readFileSync('/proc/'+p+'/cmdline','utf8');if(!cmd.includes('/ms-playwright/')&&!cmd.includes('/chrome-headless-shell'))continue;
 const m=/^RssAnon:\s+(\d+)/m.exec(readFileSync('/proc/'+p+'/status','utf8'));if(m)kb+=+m[1];
 }catch{}}
 return kb/1024;
}
try{
 for(const [name,profile] of selectedProfiles)for(const round of [1])for(const variant of ((round===1)===(name==='desktop')?['previous','new']:['new','previous'])){
  const {page,context}=await setup(profile,variant);const mem=[];
  const memTimer=setInterval(()=>mem.push(browserMem()),500);
  try{
   if(variant==='previous')console.log('AREA A1 LEGACY',JSON.stringify(await geometryChecks(page,'old')));
   const contract=await geometryChecks(page,variant);console.log('AREA A3 CONTRACT',name,variant,JSON.stringify(contract));
   const metrics=phase==='regional'?await regionalPlay(page,variant):await nativePlay(page,variant,phase);
   const memory=mem.sort((a,b)=>a-b)[Math.floor(mem.length/2)];
   const data={phase,name,variant,round,memMiB:memory,metrics};
   appendFileSync('area-ab-results.jsonl',JSON.stringify(data)+'\n');
   console.log('AREA AB '+JSON.stringify(data));
  }finally{clearInterval(memTimer);await context.close();}
 }
}finally{await browser.close();}
