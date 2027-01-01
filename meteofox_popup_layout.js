
(function(){
if(!window.L)return;
const beforeOpen=new WeakMap();const originalOnAdd=L.Popup.prototype.onAdd;L.Popup.include({onAdd:function(map){beforeOpen.set(this,{center:map.getCenter(),zoom:map.getZoom()});this.options.autoPan=false;return originalOnAdd.call(this,map);}});L.Popup.mergeOptions({autoPan:false,closeOnClick:true});const style=document.createElement('style');style.textContent='.mf-warning-popup .leaflet-popup-content{width:max-content!important;min-width:min(280px,calc(100vw - 64px));max-width:calc(100vw - 64px)!important;margin:0!important}.mf-warning-popup .mf-warning-card{width:max-content;max-width:100%;max-height:70dvh;overflow:auto}.mf-warning-popup .mf-warning-body{max-width:100%;box-sizing:border-box}.mf-warning-popup pre{width:max-content;max-width:100%;overflow-x:auto;white-space:pre!important;overflow-wrap:normal!important}';style.textContent+='.leaflet-popup-content{max-width:calc(100vw - 64px)}.leaflet-popup-content pre{white-space:pre!important;overflow-x:auto;max-width:100%;overflow-wrap:normal!important}';style.textContent+="\n.mf-compact-popup .leaflet-popup-content-wrapper,\n.mf-compact-popup .leaflet-popup-content,\n.mf-compact-popup .mf-warning-card,\n.mf-compact-popup .obs-popup,\n.mf-compact-popup .obs-report {\n box-sizing:border-box;\n min-width:0!important;\n max-width:100%;\n}\n.mf-compact-popup .leaflet-popup-content-wrapper {\n max-width:var(--mf-popup-width)!important;\n}\n.mf-compact-popup .leaflet-popup-content {\n width:max-content!important;\n max-width:var(--mf-popup-width)!important;\n max-height:var(--mf-popup-height)!important;\n margin:0!important;\n padding:28px 12px 10px;\n overflow:auto!important;\n overscroll-behavior:contain;\n}\n.mf-compact-popup .mf-warning-card {\n max-height:none!important;\n overflow:visible!important;\n}\n.mf-compact-popup .leaflet-popup-content pre {\n box-sizing:border-box;\n width:auto!important;\n max-width:100%!important;\n white-space:pre-wrap!important;\n overflow-wrap:anywhere!important;\n}\n.mf-compact-popup .leaflet-popup-content :is(.aviation-map-report,.obs-report) pre {\n white-space:pre!important;\n overflow-wrap:normal!important;\n word-break:normal;\n overflow-x:auto;\n}\n.mf-compact-popup .leaflet-popup-tip-container {display:none}\n.mf-compact-popup a.leaflet-popup-close-button {\n width:32px!important;\n height:28px!important;\n line-height:28px!important;\n z-index:1;\n}\n";document.head.append(style);

const fullscreenStyle=document.createElement('style');
fullscreenStyle.textContent=`
html.mf-map-fullscreen-open {overflow:hidden;overscroll-behavior:none}
.leaflet-container.mf-map-fullscreen {
 position:fixed!important; inset:0!important; z-index:2147483647;
 width:100%!important; height:100dvh!important; min-width:0!important;
 min-height:0!important; max-width:none!important; max-height:none!important;
 margin:0!important; border:0!important; border-radius:0!important;
 box-sizing:border-box; background:#a7cad8;
}
.leaflet-container.mf-map-fullscreen:fullscreen {height:100%!important}
.leaflet-container .mf-map-fullscreen-toggle {
 display:grid;place-items:center; box-sizing:border-box; width:34px;height:34px;
 padding:0;margin-bottom:5px;border:1px solid #9db5c4;border-radius:7px;
 background:#fff;color:#16466f;cursor:pointer;font:23px/1 system-ui,sans-serif;
 box-shadow:0 1px 5px #0003; touch-action:manipulation;
}
.leaflet-container.mf-map-fullscreen .leaflet-bottom {
 bottom:env(safe-area-inset-bottom,0px);
}
.leaflet-container.mf-map-fullscreen .leaflet-right {
 right:env(safe-area-inset-right,0px);
}
@media (pointer:coarse) {
 .leaflet-container .mf-map-fullscreen-toggle {width:44px;height:44px}
}
`;
document.head.append(fullscreenStyle);

let expandedMap=null;
window.addEventListener('keydown',event=>{
 if(event.key!=='Escape'||!expandedMap)return;
 event.preventDefault();
 event.stopImmediatePropagation();
 expandedMap.exit();
},true);

function addFullscreenControl(map){
 const container=map.getContainer();
 if(!['synopMap','aviationMap'].includes(container.id)&&
    !(container.id==='map'&&location.pathname.endsWith('/avisos.html')))return;
 const control=L.control({position:'bottomright'});
 const button=L.DomUtil.create('button','mf-map-fullscreen-toggle');
 button.type='button';
 control.onAdd=()=>button;
 L.DomEvent.disableClickPropagation(button);
 L.DomEvent.disableScrollPropagation(button);
 control.addTo(map);
 let active=false,native=false,pending=false,scroll=null;
 const session={exit};
 function render(){
  const label=active?'Sair do ecrã inteiro':'Abrir mapa em ecrã inteiro';
  button.textContent=active?'↙':'⛶';
  button.title=label;
  button.setAttribute('aria-label',label);
  button.setAttribute('aria-pressed',String(active));
 }
 function resizeMap(){
  requestAnimationFrame(()=>map.invalidateSize({pan:true,animate:false}));
 }
 function finish(){
  if(!active)return;
  active=false;
  native=false;
  if(expandedMap===session)expandedMap=null;
  container.classList.remove('mf-map-fullscreen');
  document.documentElement.classList.remove('mf-map-fullscreen-open');
  window.scrollTo(scroll.x,scroll.y);
  render();
  resizeMap();
 }
 async function exit(){
  if(pending)return;
  if(native&&document.fullscreenElement===container){
   try{await document.exitFullscreen();}catch{return;}
  }
  finish();
 }
 async function enter(){
  if(active||pending||expandedMap)return;
  scroll={x:window.scrollX,y:window.scrollY};
  active=true;
  expandedMap=session;
  container.classList.add('mf-map-fullscreen');
  document.documentElement.classList.add('mf-map-fullscreen-open');
  render();
  resizeMap();
  pending=true;
  try{
   if(document.fullscreenEnabled&&container.requestFullscreen){
    await container.requestFullscreen();
    native=true;
    resizeMap();
   }
  }catch{
   // Android WebViews can reject native fullscreen. The fixed map already fills the viewport.
  }finally{pending=false;}
 }
 function onFullscreenChange(){
  if(native&&document.fullscreenElement!==container)finish();
 }
 button.addEventListener('click',()=>active?exit():enter());
 document.addEventListener('fullscreenchange',onFullscreenChange);
 map.on('unload',()=>{
  document.removeEventListener('fullscreenchange',onFullscreenChange);
  if(native&&document.fullscreenElement===container)document.exitFullscreen().catch(()=>{});
  finish();
 });
 render();
}

L.Map.addInitHook(function(){
 const map=this;addFullscreenControl(map);let active=null,observer=null,frame=0,busy=false,attempt=0,original=null,adjusted=false,restoreFrame=0;
 const compactScreen=window.matchMedia('(pointer:coarse), (max-width:680px), (max-height:480px)');
 let compact=false;
 const selectors='#mapControlsPanel,#forecastPanel,#fcBody,#mfUnifiedTime,#mapLegends,#mfObsCompact,#mapMiniTimeline,.map-header,.leaflet-control,[aria-label="Legenda de avisos"],[aria-label="Warning legend"],#toggleMapControls,#mfCategoryRail,#mfForecastPlayback,#mfModelBar,#routeTool,#mfMapMenusToggle,#pointMeteogramOptions,#mapBasePanel,.map-header>.header-buttons';
 const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
 function schedule(){if(!active||busy)return;cancelAnimationFrame(frame);frame=requestAnimationFrame(place);}
 function availableSpace(bounds,obstacles){
  const viewport=window.visualViewport;
  const left=viewport?.offsetLeft??0,top=viewport?.offsetTop??0;
  let area={
   left:Math.max(bounds.left,left)+8,
   top:Math.max(bounds.top,top)+8,
   right:Math.min(bounds.right,left+(viewport?.width??window.innerWidth))-8,
   bottom:Math.min(bounds.bottom,top+(viewport?.height??window.innerHeight))-8
  };
  const size=box=>Math.max(0,box.right-box.left)*Math.max(0,box.bottom-box.top);
  for(const obstacle of obstacles){
   if(!overlap(area,obstacle))continue;
   const choices=[
    {...area,bottom:obstacle.top-6},
    {...area,top:obstacle.bottom+6},
    {...area,right:obstacle.left-6},
    {...area,left:obstacle.right+6}
   ];
   area=choices.reduce((largest,box)=>size(box)>size(largest)?box:largest);
  }
  return area;
 }
 function placeCompact(node,bounds,obstacles){
  const area=availableSpace(bounds,obstacles);
  const width=Math.floor(area.right-area.left),height=Math.floor(area.bottom-area.top);
  // A largely scrolled-off map has no usable space for a popup.
  const fits=width>=64&&height>=48;
  node.classList.add('mf-compact-popup');
  node.style.visibility=fits?'':'hidden';
  if(!fits)return;
  node.style.setProperty('--mf-popup-width',width+'px');
  node.style.setProperty('--mf-popup-height',height+'px');
  node.style.translate='';
  active._updateLayout();
  active._updatePosition();
  const box=node.getBoundingClientRect();
  const x=Math.max(area.left,Math.min(box.left,area.right-box.width));
  const y=Math.max(area.top,Math.min(box.top,area.bottom-box.height));
  node.style.translate=(x-box.left)+'px '+(y-box.top)+'px';
 }
 function place(){
  if(!active||busy)return;const node=active.getElement();if(!node)return;
  const bounds=map.getContainer().getBoundingClientRect();
  const area={left:bounds.left+10,right:bounds.right-10,top:bounds.top+10,bottom:bounds.bottom-10};
  const obstacles=[...document.querySelectorAll(selectors)].filter(e=>!node.contains(e)&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none').map(e=>e.getBoundingClientRect()).filter(b=>overlap(b,area));
  compact=compactScreen.matches;
  if(compact){placeCompact(node,bounds,obstacles);return;}
  if(node.classList.contains('mf-compact-popup')){
   node.classList.remove('mf-compact-popup');
   node.style.translate='';
   node.style.visibility='';
  }
  active._updateLayout();active._updatePosition();
  const p=node.getBoundingClientRect();
  const w=p.width,h=p.height;if(!w||!h)return;
  const xs=[p.left,area.left,area.right-w,...obstacles.flatMap(b=>[b.left-w-8,b.right+8])],ys=[p.top,area.top,area.bottom-h,...obstacles.flatMap(b=>[b.top-h-8,b.bottom+8])];
  const anchor=map.latLngToContainerPoint(active.getLatLng());
  const candidates=[];for(const x of xs)for(const y of ys){const box={left:x,top:y,right:x+w,bottom:y+h};if(box.left<area.left||box.right>area.right||box.top<area.top||box.bottom>area.bottom||obstacles.some(o=>overlap(box,o)))continue;const dx=x-p.left,dy=y-p.top;if(anchor.x+dx<8||anchor.x+dx>bounds.width-8||anchor.y+dy<8||anchor.y+dy>bounds.height-8)continue;candidates.push({dx,dy,cost:dx*dx+dy*dy});}
  candidates.sort((a,b)=>a.cost-b.cost);
  if(!candidates.length){
   const z=map.getZoom(),step=Math.max(.5,map.options.zoomSnap||0),targetZoom=Math.max(map.getMinZoom(),z-step);
   if(attempt===0&&targetZoom<z){
    const free=[];for(const x of xs)for(const y of ys){const box={left:x,top:y,right:x+w,bottom:y+h};if(box.left<area.left||box.right>area.right||box.top<area.top||box.bottom>area.bottom||obstacles.some(o=>overlap(box,o)))continue;const dx=x-p.left,dy=y-p.top;free.push({dx,dy,cost:dx*dx+dy*dy});}
    free.sort((a,b)=>a.cost-b.cost);
    if(free.length){const {dx,dy}=free[0],desired=anchor.add(L.point(dx,dy));if(desired.x>=0&&desired.x<=bounds.width&&desired.y>=0&&desired.y<=bounds.height){attempt++;adjusted=true;busy=true;const target=map.unproject(map.project(active.getLatLng(),targetZoom).subtract(desired.subtract(map.getSize().divideBy(2))),targetZoom);map.once('moveend',()=>{busy=false;});map.flyTo(target,targetZoom,{duration:.45});return;}}
   }
   const card=node.querySelector('.mf-warning-card,.obs-popup,.popup')||node.querySelector('.leaflet-popup-content');
   if(card&&attempt<2){attempt++;const available=Math.max(100,area.bottom-area.top-40);card.style.maxHeight=Math.min(available,Math.max(100,h*.75))+'px';card.style.overflowY='auto';schedule();return;}
   return;
  }
  const {dx,dy}=candidates[0];if(Math.abs(dx)+Math.abs(dy)<=2)return;
  const zoom=map.getZoom(), center=map.getCenter(), point=map.project(center,zoom);
  const target=map.unproject(point.subtract(L.point(dx,dy)),zoom);
  adjusted=true;busy=true;map.once('moveend',()=>{busy=false;});
  const large=Math.abs(dx)>bounds.width*.45||Math.abs(dy)>bounds.height*.45;
  const nextZoom=Math.max(map.getMinZoom(),zoom-Math.max(.5,map.options.zoomSnap||0));
  map.panTo(target,{animate:true,duration:.45,easeLinearity:.35});

 }
 map.on('popupopen',e=>{if(e.popup.getElement()?.classList.contains('mf-aviation-hover-popup'))return;cancelAnimationFrame(restoreFrame);if(!original){original=beforeOpen.get(e.popup)||{center:map.getCenter(),zoom:map.getZoom()};adjusted=false;}active=e.popup;compact=compactScreen.matches;attempt=0;active.options.autoPan=false;const node=active.getElement();observer?.disconnect();if(node){observer=new ResizeObserver(schedule);observer.observe(node);node.addEventListener('mf-popup-resize',()=>{attempt=0;schedule();});}schedule();});
 map.on('popupclose',e=>{if(e.popup!==active)return;observer?.disconnect();const wasCompact=compact;active=null;map.stop();busy=false;cancelAnimationFrame(frame);restoreFrame=requestAnimationFrame(()=>{if(active)return;const saved=original,changed=adjusted;original=null;adjusted=false;if(saved&&(!wasCompact||changed)&&(changed||map.getZoom()!==saved.zoom||!map.getCenter().equals(saved.center,1e-8))){map.stop();map.flyTo(saved.center,saved.zoom,{animate:true,duration:.45});}});});
 map.on('click',()=>{if(active)map.closePopup(active);});
 const escapePopup=e=>{if(e.key!=='Escape'||e.isComposing||!active)return;e.preventDefault();e.stopImmediatePropagation();map.closePopup(active);};window.addEventListener('keydown',escapePopup,true);
 window.addEventListener('scroll',schedule,{passive:true,capture:true});
 window.addEventListener('resize',schedule);
 window.visualViewport?.addEventListener('resize',schedule);
 window.visualViewport?.addEventListener('scroll',schedule);
 map.on('unload',()=>{
  window.removeEventListener('keydown',escapePopup,true);
  window.removeEventListener('scroll',schedule,true);
  window.removeEventListener('resize',schedule);
  window.visualViewport?.removeEventListener('resize',schedule);
  window.visualViewport?.removeEventListener('scroll',schedule);
 });map.on('resize',()=>{attempt=0;schedule();});
});
})();
