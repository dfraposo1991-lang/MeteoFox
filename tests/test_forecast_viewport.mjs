import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const html=await readFile('mapa.html','utf8');
const start=html.indexOf(' function installForecastViewport(map){'),end=html.indexOf(' window.mfForecastViewport=installForecastViewport(appMap);',start);
assert(start>=0&&end>start,'controller is in the real map entry point');
const code=html.slice(start,end);
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try {
 for(const [name,device] of [['desktop',{viewport:{width:1440,height:840}}],['Pixel',devices['Pixel 7']],['iPhone',devices['iPhone 13']]]){
  const c=await browser.newContext(device);
  const p=await c.newPage();
  await p.setContent('<html><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{height:100%;margin:0}#map{width:100%;height:100%}</style><div id="map"></div></html>');
  await p.addScriptTag({path:'node_modules/leaflet/dist/leaflet.js'});
  await p.addStyleTag({path:'node_modules/leaflet/dist/leaflet.css'});
  await p.addScriptTag({content:code+'\nwindow.map=L.map("map",{zoomSnap:0,zoomControl:false}).setView([0,150],2);window.limiter=installForecastViewport(map);'});
  const metrics=[];
  for(const area of [[[22.5,-49],[50.5,19]],[[22.5,-49],[65,25]],[[17,-49],[65,30]],[[36.9,-10],[42.2,-6]],[[25,-40],[50,0]]]){
   const result=await p.evaluate(async area=>{
    const b=L.latLngBounds(area);limiter.set(area);
    const settle=()=>new Promise(r=>setTimeout(r,350));
    await settle();
    const edge=()=>{const m=map.getBounds(),z=map.getZoom(),nw=map.project(m.getNorthWest(),z),se=map.project(m.getSouthEast(),z),a=map.project(b.getNorthWest(),z),c=map.project(b.getSouthEast(),z);return Math.max(0,a.x-nw.x,a.y-nw.y,se.x-c.x,se.y-c.y);};
    const inside=()=>edge()<=1.01;
    const first=inside(),firstEdge=edge();
    const zoom=map.getMinZoom();
    map.setZoom(0,{animate:false});await settle();const constrained=map.getZoom()>=zoom-1e-8&&inside(),zoomEdge=edge(),actualZoom=map.getZoom();
    map.setView([75,160],map.getZoom(),{animate:false});await settle();const pan=inside(),edgePixels=edge();
    let moves=0;map.on('move',()=>moves++);const before=map.getZoom();for(let i=0;i<60;i++)limiter.set(area);const stable=before===map.getZoom()&&moves===0;
    return {area,zoom,actualZoom,first,firstEdge,constrained,zoomEdge,pan,edgePixels,stable,allows:limiter.allows(b.getCenter()),rejects:!limiter.allows(L.latLng(80,100))};
   },area);
   assert(result.first&&result.constrained&&result.pan&&result.stable&&result.allows&&result.rejects,JSON.stringify(result));metrics.push(result);
  }
  // Actual wheel/touch gestures at an off-centre corner, including elastic
  // excursion and a single atomic centre+zoom correction on release.
  await p.evaluate(()=>{
   limiter.set([[17,-49],[65,30]]);
   map.setView([65,30],map.getMinZoom(),{animate:false});
   window.trace=[];
   map.on('zoomanim moveend',e=>trace.push({type:e.type,z:e.zoom??map.getZoom(),center:(e.center??map.getCenter()).toArray?.()??[(e.center??map.getCenter()).lat,(e.center??map.getCenter()).lng]}));
  });
  const w=device.viewport.width,h=device.viewport.height;
  const edge=()=>p.evaluate(()=>{
   const b=limiter.bounds,m=map.getBounds(),z=map.getZoom(),nw=map.project(m.getNorthWest(),z),se=map.project(m.getSouthEast(),z),a=map.project(b.getNorthWest(),z),c=map.project(b.getSouthEast(),z);
   return {z,min:map.getMinZoom(),outside:Math.max(0,a.x-nw.x,a.y-nw.y,se.x-c.x,se.y-c.y)};
  });
  let during;
  if(name==='desktop'){
   await p.mouse.move(w*.82,h*.23);
   await p.mouse.wheel(0,320);
   await p.waitForTimeout(125);
   during=await edge();
   assert(during.z<during.min-.05&&during.outside>5,JSON.stringify({name,during}));
   // Observe the final correction after the native overshoot has settled.
   await p.waitForTimeout(850);
  }else{
   const cdp=await c.newCDPSession(p);
   const cx=Math.floor(w*.68),cy=Math.floor(h*.38);
   const touch=(type,d)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:cx-d,y:cy,id:1},{x:cx+d,y:cy,id:2}]});
   await touch('touchStart',Math.floor(w*.22));
   for(const d of [Math.floor(w*.18),Math.floor(w*.13),Math.floor(w*.09)]){await touch('touchMove',d);await p.waitForTimeout(60);}
   during=await edge();
   assert(during.z<during.min-.05&&during.outside>5,JSON.stringify({name,during}));
   await p.evaluate(()=>trace=[]);
   await touch('touchEnd',0);
   await p.waitForTimeout(800);
  }
  const after=await edge(),trace=await p.evaluate(()=>window.trace);
  assert(after.outside<=1.01&&Math.abs(after.z-after.min)<.00001,JSON.stringify({name,after,trace}));
  // For touch the only release animation and moveend must be the final
  // clamped view; wheel includes the overshoot itself before the correction.
  const finalMoves=trace.filter(x=>x.type==='moveend'&&Math.abs(x.z-after.min)<.00001);
  const finalAnim=trace.filter(x=>x.type==='zoomanim'&&Math.abs(x.z-after.min)<.00001);
  assert.equal(finalMoves.length,1,JSON.stringify({name,after,trace}));
  assert.equal(finalAnim.length,1,JSON.stringify({name,after,trace}));
  assert(Math.abs(finalMoves[0].center[0]-finalAnim[0].center[0])<.001&&Math.abs(finalMoves[0].center[1]-finalAnim[0].center[1])<.001,JSON.stringify({name,trace}));
  console.log('ELASTIC',JSON.stringify({name,during,after,trace}));
  await p.setViewportSize({width:device.viewport.height,height:device.viewport.width});
  const landscape=await p.evaluate(async()=>{
    map.invalidateSize({animate:false});await new Promise(r=>setTimeout(r,500));
    const b=limiter.bounds,m=map.getBounds(),z=map.getZoom(),nw=map.project(m.getNorthWest(),z),se=map.project(m.getSouthEast(),z),a=map.project(b.getNorthWest(),z),c=map.project(b.getSouthEast(),z),inside=Math.max(0,a.x-nw.x,a.y-nw.y,se.x-c.x,se.y-c.y)<=1.01;
    limiter.set(null);map.setView([0,140],2,{animate:false});
    return {inside,global:limiter.bounds===null&&map.getZoom()===2&&Math.abs(map.getCenter().lng-140)<.1};
  });
  assert(landscape.inside&&landscape.global,JSON.stringify(landscape));console.log('VIEWPORT',JSON.stringify({name,metrics,landscape}));await c.close();
 }
} finally {await browser.close();}
