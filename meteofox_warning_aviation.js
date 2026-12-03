/* Warning aviation: real UTC, independent of map cursor. */
(function(){
const units={BA1:'LPST',BA5:'LPMR',BA6:'LPMT',BA8:'LPOV',BA11:'LPBJ',BA4:'LPLA',PS:'LPPS'};
function validity(item){
 const issue=Date.parse(item?.utc), m=String(item?.raw||'').match(/\b\d{6}Z\s+(\d{2})(\d{2})\/(\d{2})(\d{2})\b/);
 if(!m||!Number.isFinite(issue))return null;
 const d=new Date(issue);
 function candidates(day,h){if(day<1||day>31||h>24)return [];return [-1,0,1,2].flatMap(k=>{const x=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+k,day));return x.getUTCDate()===day?[+x+h*3600000]:[];});}
 const start=candidates(+m[1],+m[2]).sort((a,b)=>Math.abs(a-issue)-Math.abs(b-issue))[0];
 const end=candidates(+m[3],+m[4]).filter(x=>x>start).sort((a,b)=>a-b)[0];
 return Number.isFinite(start)&&Number.isFinite(end)&&end-start<=72*3600000?[start,end]:null;
}
function select(d,id,r,now){
 const start=Number(r.start),end=Number(r.end);
 if(!(start<end&&now<end))return [];
 const obs=[['METAR',d?.metar?.[id]],['SPECI',d?.speci?.[id]]].filter(([,v])=>v?.raw&&Number.isFinite(Date.parse(v.utc))&&Date.parse(v.utc)<=now).sort((a,b)=>Date.parse(b[1].utc)-Date.parse(a[1].utc));
 const out=[], latest=obs[0], cadence=['LPBJ','LPLA','LPOV','LPMR','LPAR','LPST','LPMT'].includes(id)?60:30;
 if(latest&&now>=start&&!/\bNIL\b/.test(latest[1].raw)&&Date.parse(latest[1].utc)>=start&&now-Date.parse(latest[1].utc)<(cadence+10)*60000)out.push(latest);
 const taf=d?.taf?.[id],v=validity(taf);
 if(v&&Date.parse(taf.utc)<=now&&!/\b(?:CNL|NIL)\b/.test(taf.raw)&&v[1]>Math.max(now,start)&&v[0]<end)out.push([/\bAMD\b/.test(taf.raw)?'TAF AMD':'TAF',taf]);
 return out;
}
let cache=null, fetched=0,pending=null;
async function load(){if(window.MFAviation)return MFAviation.latest();if(cache&&Date.now()-fetched<30000)return cache;if(!pending)pending=fetch('./data/aviation.json?t='+Date.now(),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json();}).then(d=>{cache=d;fetched=Date.now();return d;}).finally(()=>pending=null);return pending;}
function attach(body,unit,r){
 const id=units[unit];if(!id)return;
 const host=document.createElement('mf-warning-aviation');host.style.display='block';body.append(host);
 let timer=null,expanded=false;
 const toggle=document.createElement('button'), panel=document.createElement('div');
 host.style.display='none';
 toggle.type='button';
 toggle.style.cssText='display:block;margin:6px 0 0 auto;padding:2px 4px;border:0;background:transparent;color:#174568;font:600 10px/1.3 system-ui;cursor:pointer;';
 toggle.setAttribute('aria-label','Mostrar ou ocultar boletins aeronáuticos');
 function sync(){toggle.textContent=expanded?'HIDE':'SHOW';toggle.setAttribute('aria-expanded',String(expanded));panel.hidden=!expanded;panel.style.display=expanded?'block':'none';host.dispatchEvent(new Event('mf-popup-resize',{bubbles:true}));}
 toggle.addEventListener('click',e=>{e.stopPropagation();expanded=!expanded;sync();});
 host.append(toggle,panel);sync();
 async function render(){if(!host.isConnected)return;try{const d=await load();if(!host.isConnected)return;const reports=select(d,id,r,Date.now());host.style.display=reports.length?'block':'none';panel.replaceChildren();if(!reports.length){expanded=false;sync();return;}for(const [kind,item] of reports){const title=document.createElement('strong');title.textContent=kind+' · '+id;const pre=document.createElement('pre');pre.style.cssText='white-space:pre;overflow-x:auto;max-width:100%;font:12px/1.4 monospace;margin:4px 0 8px';pre.textContent=kind.startsWith('TAF')?item.raw.replace(/\s+(?=(?:BECMG|PROB[34]0|FM\d{6}|TEMPO)\b)/g,(m,offset,s)=>/PROB[34]0$/.test(s.slice(0,offset))?' ':'\n'):item.raw;panel.append(title,pre);}sync();}catch(e){if(!window.MFAviation){host.style.display='none';panel.replaceChildren();}} }
 host.startReports=()=>{clearInterval(timer);render();timer=setInterval(render,30000);};
 host.stopReports=()=>{clearInterval(timer);expanded=false;sync();};
 if(host.isConnected)host.startReports();
}
if(!customElements.get('mf-warning-aviation'))customElements.define('mf-warning-aviation',class extends HTMLElement{connectedCallback(){this.startReports?.();}disconnectedCallback(){this.stopReports?.();}});
window.MeteoFoxWarningAviation={attach,select,validity};
})();
(function(){
if(!window.L)return;
const style=document.createElement('style');style.textContent='.mf-warning-popup .leaflet-popup-content{width:max-content!important;min-width:min(280px,calc(100vw - 64px));max-width:calc(100vw - 64px)!important;margin:0!important}.mf-warning-popup .mf-warning-card{width:max-content;max-width:100%;max-height:70dvh;overflow:auto}.mf-warning-popup .mf-warning-body{max-width:100%;box-sizing:border-box}.mf-warning-popup pre{width:max-content;max-width:100%;overflow-x:auto;white-space:pre!important;overflow-wrap:normal!important}';document.head.append(style);
L.Map.addInitHook(function(){
 const map=this;let active=null,observer=null,frame=0,busy=false,attempt=0;
 const selectors='#mapControlsPanel,#forecastPanel,#fcBody,#mfUnifiedTime,#mapLegends,#mfObsCompact,#mapMiniTimeline,.map-header,.leaflet-control,[aria-label="Legenda de avisos"],#toggleMapControls';
 const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
 function schedule(){if(!active||busy)return;cancelAnimationFrame(frame);frame=requestAnimationFrame(place);}
 function place(){
  if(!active||busy)return;const node=active.getElement();if(!node)return;
  const bounds=map.getContainer().getBoundingClientRect(),p=node.getBoundingClientRect();
  const area={left:bounds.left+10,right:bounds.right-10,top:bounds.top+10,bottom:bounds.bottom-10};
  const obstacles=[...document.querySelectorAll(selectors)].filter(e=>!node.contains(e)&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none').map(e=>e.getBoundingClientRect()).filter(b=>overlap(b,area));
  const w=p.width,h=p.height;if(!w||!h)return;
  const xs=[p.left,area.left,area.right-w,...obstacles.flatMap(b=>[b.left-w-8,b.right+8])],ys=[p.top,area.top,area.bottom-h,...obstacles.flatMap(b=>[b.top-h-8,b.bottom+8])];
  const anchor=map.latLngToContainerPoint(active.getLatLng());
  const candidates=[];for(const x of xs)for(const y of ys){const b={left:x,top:y,right:x+w,bottom:y+h};if(b.left<area.left||b.right>area.right||b.top<area.top||b.bottom>area.bottom||obstacles.some(o=>overlap(b,o)))continue;const dx=x-p.left,dy=y-p.top;if(anchor.x+dx<8||anchor.x+dx>bounds.width-8||anchor.y+dy<8||anchor.y+dy>bounds.height-8)continue;candidates.push({dx,dy,cost:dx*dx+dy*dy});}
  candidates.sort((a,b)=>a.cost-b.cost);
  if(candidates.length){const {dx,dy}=candidates[0];if(Math.abs(dx)+Math.abs(dy)>2){busy=true;map.panBy([-dx,-dy],{animate:false});busy=false;}return;}
  if(attempt<3&&map.getZoom()>map.getMinZoom()){attempt++;busy=true;map.setZoom(Math.max(map.getMinZoom(),map.getZoom()-.5),{animate:false});busy=false;schedule();return;}
  const card=node.querySelector('.mf-warning-card');if(card){const top=Math.max(area.top,...obstacles.filter(b=>b.top<=area.top+80).map(b=>b.bottom+8));const available=Math.max(100,area.bottom-top-24);if(card.style.maxHeight!==available+'px'){card.style.maxHeight=available+'px';schedule();return;}}
  const dx=Math.max(area.left-p.left,Math.min(0,area.right-p.right)),dy=Math.max(area.top-p.top,Math.min(0,area.bottom-p.bottom));if(Math.abs(dx)+Math.abs(dy)>2){busy=true;map.panBy([-dx,-dy],{animate:false});busy=false;}
 }
 map.on('popupopen',e=>{if(!e.popup.options.className?.includes('mf-warning-popup'))return;active=e.popup;attempt=0;active.options.autoPan=false;const node=active.getElement();observer?.disconnect();if(node){observer=new ResizeObserver(schedule);observer.observe(node);node.addEventListener('mf-popup-resize',schedule);}schedule();});
 map.on('popupclose',e=>{if(e.popup!==active)return;observer?.disconnect();active=null;cancelAnimationFrame(frame);});
 map.on('resize',()=>{attempt=0;schedule();});
});
})();
