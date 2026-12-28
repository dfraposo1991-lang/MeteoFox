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
  for(const area of [[[22.5,-49],[50.5,19]],[[22.5,-49],[65,25]],[[36.9,-10],[42.2,-6]],[[25,-40],[50,0]]]){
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
