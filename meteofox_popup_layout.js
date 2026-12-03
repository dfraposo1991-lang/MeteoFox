
(function(){
if(!window.L)return;
const beforeOpen=new WeakMap();const originalOnAdd=L.Popup.prototype.onAdd;L.Popup.include({onAdd:function(map){beforeOpen.set(this,{center:map.getCenter(),zoom:map.getZoom()});this.options.autoPan=false;return originalOnAdd.call(this,map);}});L.Popup.mergeOptions({autoPan:false,closeOnClick:true});const style=document.createElement('style');style.textContent='.mf-warning-popup .leaflet-popup-content{width:max-content!important;min-width:min(280px,calc(100vw - 64px));max-width:calc(100vw - 64px)!important;margin:0!important}.mf-warning-popup .mf-warning-card{width:max-content;max-width:100%;max-height:70dvh;overflow:auto}.mf-warning-popup .mf-warning-body{max-width:100%;box-sizing:border-box}.mf-warning-popup pre{width:max-content;max-width:100%;overflow-x:auto;white-space:pre!important;overflow-wrap:normal!important}';style.textContent+='.leaflet-popup-content{max-width:calc(100vw - 64px)}.leaflet-popup-content pre{white-space:pre!important;overflow-x:auto;max-width:100%;overflow-wrap:normal!important}';document.head.append(style);
L.Map.addInitHook(function(){
 const map=this;let active=null,observer=null,frame=0,busy=false,attempt=0,original=null,adjusted=false,restoreFrame=0;
 const selectors='#mapControlsPanel,#forecastPanel,#fcBody,#mfUnifiedTime,#mapLegends,#mfObsCompact,#mapMiniTimeline,.map-header,.leaflet-control,[aria-label="Legenda de avisos"],#toggleMapControls';
 const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
 function schedule(){if(!active||busy)return;cancelAnimationFrame(frame);frame=requestAnimationFrame(place);}
 function place(){
  if(!active||busy)return;const node=active.getElement();if(!node)return;
  active._updateLayout();active._updatePosition();const bounds=map.getContainer().getBoundingClientRect(),p=node.getBoundingClientRect();
  const area={left:bounds.left+10,right:bounds.right-10,top:bounds.top+10,bottom:bounds.bottom-10};
  const obstacles=[...document.querySelectorAll(selectors)].filter(e=>!node.contains(e)&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none').map(e=>e.getBoundingClientRect()).filter(b=>overlap(b,area));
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
  if(large&&nextZoom<zoom){const desired=anchor.add(L.point(dx,dy));const nextCenter=map.unproject(map.project(active.getLatLng(),nextZoom).subtract(desired.subtract(map.getSize().divideBy(2))),nextZoom);map.flyTo(nextCenter,nextZoom,{duration:.45});}
  else map.panTo(target,{animate:true,duration:.45,easeLinearity:.35});

 }
 map.on('popupopen',e=>{cancelAnimationFrame(restoreFrame);if(!original){original=beforeOpen.get(e.popup)||{center:map.getCenter(),zoom:map.getZoom()};adjusted=false;}active=e.popup;attempt=0;active.options.autoPan=false;const node=active.getElement();observer?.disconnect();if(node){observer=new ResizeObserver(schedule);observer.observe(node);node.addEventListener('mf-popup-resize',()=>{attempt=0;schedule();});}schedule();});
 map.on('popupclose',e=>{if(e.popup!==active)return;observer?.disconnect();active=null;map.stop();busy=false;cancelAnimationFrame(frame);restoreFrame=requestAnimationFrame(()=>{if(active)return;const saved=original,changed=adjusted;original=null;adjusted=false;if(saved&&(changed||map.getZoom()!==saved.zoom||!map.getCenter().equals(saved.center,1e-8))){map.stop();map.flyTo(saved.center,saved.zoom,{animate:true,duration:.45});}});});
 map.on('click',()=>{if(active)map.closePopup(active);});
 const escapePopup=e=>{if(e.key!=='Escape'||e.isComposing||!active)return;e.preventDefault();e.stopImmediatePropagation();map.closePopup(active);};window.addEventListener('keydown',escapePopup,true);map.on('unload',()=>window.removeEventListener('keydown',escapePopup,true));map.on('resize',()=>{attempt=0;schedule();});
});
})();
