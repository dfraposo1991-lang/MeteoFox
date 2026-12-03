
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
  const candidates=[];for(const x of xs)for(const y of ys){const b={left:x,top:y,right:x+w,bottom:y+h};if(b.left<area.left||b.right>area.right||b.top<area.top||b.bottom>area.bottom||obstacles.some(o=>overlap(b,o)))continue;const dx=x-p.left,dy=y-p.top;if(anchor.x+dx<8||anchor.x+dx>bounds.width-8||anchor.y+dy<8||anchor.y+dy>bounds.height-8)continue;candidates.push({dx,dy,cost:dx*dx+dy*dy});}
  candidates.sort((a,b)=>a.cost-b.cost);
  if(candidates.length){const {dx,dy}=candidates[0];if(Math.abs(dx)+Math.abs(dy)>2){adjusted=true;busy=true;map.once('moveend',()=>{busy=false;schedule();});map.panBy([-dx,-dy],{animate:true,duration:.3,easeLinearity:.35});}return;}
  if(attempt<3&&map.getZoom()>map.getMinZoom()){attempt++;adjusted=true;busy=true;const target=Math.max(map.getMinZoom(),map.getZoom()-Math.max(.5,map.options.zoomSnap||0));map.once('moveend',()=>{busy=false;schedule();});map.setZoom(target,{animate:true});return;}
  const card=node.querySelector('.mf-warning-card,.obs-popup,.popup')||node.querySelector('.leaflet-popup-content');if(card){const top=Math.max(area.top,...obstacles.filter(b=>b.top<=area.top+80).map(b=>b.bottom+8));const available=Math.max(100,area.bottom-top-24);if(card.style.maxHeight!==available+'px'){card.style.maxHeight=available+'px';schedule();return;}}
  const dx=Math.max(area.left-p.left,Math.min(0,area.right-p.right)),dy=Math.max(area.top-p.top,Math.min(0,area.bottom-p.bottom));if(Math.abs(dx)+Math.abs(dy)>2){adjusted=true;busy=true;map.once('moveend',()=>{busy=false;schedule();});map.panBy([-dx,-dy],{animate:true,duration:.3,easeLinearity:.35});}
 }
 map.on('popupopen',e=>{cancelAnimationFrame(restoreFrame);if(!original){original=beforeOpen.get(e.popup)||{center:map.getCenter(),zoom:map.getZoom()};adjusted=false;}active=e.popup;attempt=0;active.options.autoPan=false;const node=active.getElement();observer?.disconnect();if(node){observer=new ResizeObserver(schedule);observer.observe(node);node.addEventListener('mf-popup-resize',()=>{attempt=0;schedule();});}schedule();});
 map.on('popupclose',e=>{if(e.popup!==active)return;observer?.disconnect();active=null;map.stop();busy=false;cancelAnimationFrame(frame);restoreFrame=requestAnimationFrame(()=>{if(active)return;const saved=original,changed=adjusted;original=null;adjusted=false;if(saved&&(changed||map.getZoom()!==saved.zoom||!map.getCenter().equals(saved.center,1e-8))){map.stop();map.flyTo(saved.center,saved.zoom,{animate:true,duration:.45});}});});
 map.on('click',()=>{if(active)map.closePopup(active);});
 const escapePopup=e=>{if(e.key!=='Escape'||e.isComposing||!active)return;e.preventDefault();e.stopImmediatePropagation();map.closePopup(active);};window.addEventListener('keydown',escapePopup,true);map.on('unload',()=>window.removeEventListener('keydown',escapePopup,true));map.on('resize',()=>{attempt=0;schedule();});
});
})();
