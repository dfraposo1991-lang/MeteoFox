/* MeteoFox — Satélite EUMETSAT, radar e descargas sincronizados.
   Usa apenas datas UTC confirmadas. Sem imagens fictícias ou animação com horas inventadas.
   Observações de satélite com WMS; radar com frames históricos RainViewer.
*/
(function(){
'use strict';
const WMS='https://view.eumetsat.int/geoserver/wms';
const SAT_MANIFEST='https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/main/data/satellite_times.json';
const OCA_ROOT='https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/oca-global-data/';
const OCA_BOUNDS=[[-82,-82],[82,82]];
const OCA_REGIONAL_ROOT='https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/oca-animation-data/';
const OCA_REGIONAL_BOUNDS=[[25,-40],[50,0]];
const ARCHIVE='https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/main/';
// The immutable static geographic pack preserves every Natural Earth coordinate.
const BORDER_PACK={"A":[{"file":"ne50m-v1-A-1.json.gz","sha256":"bcececaf8279c27db1364e6cd224b9171775d7df2343836837f001085c1561a5","bytes":88046,"features":17},{"file":"ne50m-v1-A-2.json.gz","sha256":"8d5eb4b98813a6b3e6e212944be1e6bdbb3df5d3c3757a9c02ff467e3d1fc95e","bytes":141383,"features":30},{"file":"ne50m-v1-A-3.json.gz","sha256":"0f51b61132a1b3fa0ee4943084b9a1481178cd862d3dfc3ef95350b4088b26b7","bytes":52126,"features":18}],"world":[{"file":"ne50m-v1-world-1.json.gz","sha256":"6fe75284913bc2f5315c5d6703c09f5d1a914532e42a6e60285307b36febb74b","bytes":136262,"features":80},{"file":"ne50m-v1-world-2.json.gz","sha256":"f9e9dd4fc49f75a3c718cb7597556df0a60609b898a5c803778c0a0462f0bfb6","bytes":140117,"features":56},{"file":"ne50m-v1-world-3.json.gz","sha256":"17f435ba4c52369a1fa5021f071aeb8f34bc2078da168519253c1c987504516b","bytes":55509,"features":9},{"file":"ne50m-v1-world-4.json.gz","sha256":"8d011c5b27563fce71fa27f3f9c20fb735942041c949ede2eab37230d4a76401","bytes":144077,"features":18},{"file":"ne50m-v1-world-5.json.gz","sha256":"16e497977d74837dfa9020658cb7466235f903b4a6f34dd432b3fae24a279c1d","bytes":74436,"features":14}]};
const BORDER_AREA=[-49,17,30,65];
const LAYER='mtg_fd:rgb_geocolour';
const FOG_LAYER='mtg_fd:rgb_fog';
const BLANK_TILE='data:image/svg+xml,%3Csvg xmlns=%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22 width=%221%22 height=%221%22%2F%3E';
const FOG_STATUS='https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/main/data/satellite_fog_status.json';
const RADAR_API='https://api.rainviewer.com/public/weather-maps.json';
const OBSERVATION_ROOT='https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/observations-data/';
const LI_SLOT=5*60000,LI_WINDOW=2*LI_SLOT,LI_RADIUS=20;
const SAT_MAX_DIFF=8*60*1000;
const SAT_FRAME_INTERVAL=10*60*1000;
// Meteosat has a ten-minute cadence. Keep the latest uninterrupted sequence:
// a stale archive must not create a jump into the current live animation.
function recentSatelliteSequence(live,archive,now=Date.now()){
 const times=[...new Set([...live,...archive])].filter(t=>Number.isFinite(t)&&t<=now).sort((a,b)=>a-b);
 let first=Math.max(0,times.length-1);
 while(first>0&&times[first]-times[first-1]<=SAT_FRAME_INTERVAL)first--;
 return times.slice(first);
}
const DATE=s=>{const n=Date.parse(s);return Number.isFinite(n)?n:null;};
const fmt=ms=>new Date(ms).toLocaleString((window.MeteoFoxLanguage?.locale??'pt-PT'),{timeZone:'UTC',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+' UTC';
const short=ms=>new Date(ms).toLocaleTimeString((window.MeteoFoxLanguage?.locale??'pt-PT'),{timeZone:'UTC',hour:'2-digit',minute:'2-digit'}).replace(':00','')+'Z';
function add(tag,parent,label,attrs={}){const n=document.createElement(tag);if(label!==null)n.textContent=label;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);parent.append(n);return n;}
function firstChild(node,name){return [...node.children].find(x=>x.localName===name);}
function findLayer(node,name){if(node.localName==='Layer'&&firstChild(node,'Name')?.textContent?.trim()===name)return node;for(const c of node.children){const x=findLayer(c,name);if(x)return x;}return null;}
function parseTimes(text){const items=[];for(const part of String(text||'').split(',')){
  const p=part.trim();if(!p)continue;
  if(!p.includes('/')){const n=DATE(p);if(n!==null)items.push(n);continue;}
  const [a,b,interval]=p.split('/');const from=DATE(a),to=DATE(b);const m=/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(interval||'');
  if(from===null||to===null||!m)continue;const step=((+m[1]||0)*3600+(+m[2]||0)*60+(+m[3]||0))*1000;
  if(step<=0)continue;let count=0;for(let t=to;t>=from&&count<150;t-=step,count++)items.push(t);
 }
 return [...new Set(items)].filter(n=>n<=Date.now()+600000).sort((a,b)=>a-b).slice(-36);
}
async function actualSatelliteTimesDirect(product=LAYER){const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),10000);
 try{
  const r=await fetch(WMS+'?service=WMS&version=1.1.1&request=GetCapabilities',{signal:controller.signal,mode:'cors',cache:'no-store'});
  if(!r.ok)throw Error('HTTP '+r.status);const xml=new DOMParser().parseFromString(await r.text(),'text/xml');
  const layer=findLayer(xml.documentElement,product);if(!layer)throw Error('Camada Meteosat não encontrada');
  let current=layer,dim=null;
  while(current && !dim){dim=[...current.children].find(x=>['Dimension','Extent'].includes(x.localName)&&x.getAttribute('name')?.toLowerCase()==='time'&&x.textContent.trim());current=current.parentElement;}
  const times=parseTimes(dim?.textContent);if(!times.length)throw Error('Sem horas UTC publicadas');return times;
 }finally{clearTimeout(timeout);}
}
async function actualSatelliteTimes(product=LAYER){
 // A lista de horários é recolhida pelo GitHub Actions: evita falhas de CORS do GetCapabilities no navegador.
 try{
  const r=await fetch(SAT_MANIFEST+'?v='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Manifesto HTTP '+r.status);
  const d=await r.json();
  const sourceTimes=product===LAYER?d.times_utc:d.fog_times_utc;
  if(d.layer!==LAYER||!Array.isArray(sourceTimes))throw Error('Formato do manifesto inválido');
  const checked=DATE(d.checked_utc);
  if(checked===null||Date.now()-checked>90*60000||checked>Date.now()+5*60000)throw Error('Manifesto de horários desatualizado');
  const times=[...new Set(sourceTimes.map(DATE).filter(x=>x!==null&&x<=Date.now()+120000&&x>=Date.now()-6*3600000))].sort((a,b)=>a-b);
  if(times.length<2)throw Error('Sem sequência recente confirmada');
  if(Date.now()-checked>10*60000||Date.now()-times.at(-1)>40*60000){
   try{const live=await actualSatelliteTimesDirect(product);if(live.at(-1)>times.at(-1))return live;}catch(e){console.warn('MeteoFox: consulta direta indisponível',e.message);}
  }
  return times;
 }catch(manifestError){
  // Alternativa direta: funciona apenas quando o serviço permitir CORS.
  try{return await actualSatelliteTimesDirect(product);}
  catch(directError){throw Error('Manifesto: '+manifestError.message+'; EUMETSAT: '+directError.message);}
 }
}
const liWindowEnd=time=>Math.floor(time/LI_SLOT)*LI_SLOT;
const mercY=lat=>Math.log(Math.tan(Math.PI/4+lat*Math.PI/360));
function inObservationBounds(bounds,{lat,lng},latMargin=0,lonMargin=0){
 return Array.isArray(bounds)&&bounds.length===2&&
  lat>=bounds[0][0]+latMargin&&lat<bounds[1][0]-latMargin&&
  lng>=bounds[0][1]+lonMargin&&lng<bounds[1][1]-lonMargin;
}
function flashDistance(point,lat,lon){
 const rad=Math.PI/180;
 const a=Math.sin((lat-point.lat)*rad/2)**2+
  Math.cos(point.lat*rad)*Math.cos(lat*rad)*Math.sin((lon-point.lng)*rad/2)**2;
 return 12742*Math.asin(Math.sqrt(Math.min(1,a)));
}
class ObservationData{
 constructor(changed){
  this.changed=changed;this.files=new Map();this.lastAttempt=-Infinity;
 }
 async fetch(name){
  const response=await fetch(OBSERVATION_ROOT+name,{signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Observações HTTP '+response.status);
  return response;
 }
 manifest(){
  if(this.pending)return this.pending;
  if(Date.now()-this.lastAttempt<60000)return Promise.resolve(this.data);
  this.lastAttempt=Date.now();
  this.pending=this.fetch('observations.json?t='+Math.floor(Date.now()/60000)).then(r=>r.json()).then(data=>{
   if(data.version!==1)throw Error('Versão de observações desconhecida');
   this.data=data;
   this.liFrames=(data.lightning?.frames||[]).map(frame=>({...frame,from:DATE(frame.start),to:DATE(frame.end)}))
    .filter(frame=>frame.from!==null&&frame.to!==null&&frame.to>frame.from&&
     /^flashes-\d{8}T\d{6}Z\.json$/.test(frame.file)).sort((a,b)=>a.from-b.from);
   return data;
  }).catch(()=>this.data).finally(()=>{
   this.pending=null;
   this.changed();
  });
  return this.pending;
 }
 async operaFrames(){
  const data=await this.manifest();
  return (data?.radar?.frames||[]).flatMap(frame=>{
   const stamp=DATE(frame.time);
   if(stamp===null||stamp>Date.now()||Date.now()-stamp>4*3600000||
      !/^radar-\d{8}T\d{4}Z-rate\.bin\.gz$/.test(frame.rate))return [];
   const rateStart=DATE(frame.rate_start),rateEnd=DATE(frame.rate_end);
   // Instantaneous OPERA rates have equal start and end times.
   if(rateStart===null||rateEnd===null||rateEnd<rateStart||rateEnd!==stamp)return [];
   return [{...frame,time:stamp/1000,rateStart,rateEnd,bounds:data.radar.grid.bounds,grid:data.radar.grid}];
  }).sort((a,b)=>a.time-b.time);
 }
 cached(name,read){
  if(!this.files.has(name)){
   const entry={};
   this.files.set(name,entry);
   this.fetch(name).then(read).then(value=>{
    entry.value=value;
    this.changed();
   }).catch(()=>{
    // Keep an unavailable result briefly so a drag cannot retry on every pixel.
    setTimeout(()=>{if(this.files.get(name)===entry)this.files.delete(name);},60000);
   });
   if(this.files.size>10)this.files.delete(this.files.keys().next().value);
  }
  return this.files.get(name).value;
 }
 rain(frame,point){
  const g=frame.grid;
  if(!g||!inObservationBounds(g.bounds,point)||
     ![g.width,g.height].every(n=>Number.isInteger(n)&&n>0&&n<=4096))return {};
  const [[south,west],[north,east]]=g.bounds;
  const x=Math.floor((point.lng-west)/(east-west)*g.width);
  const y=Math.min(g.height-1,Math.floor((mercY(north)-mercY(point.lat))/(mercY(north)-mercY(south))*g.height));
  const read=name=>{
   if(!/^radar-\d{8}T\d{4}Z-(rate|acrr)\.bin\.gz$/.test(name))return null;
   const data=this.cached(name,async response=>{
    const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
    const bytes=await new Response(stream).arrayBuffer();
    if(bytes.byteLength!==g.width*g.height*2)throw Error('Grelha OPERA incompleta');
    return new DataView(bytes);
   });
   const code=data?.getUint16(2*(y*g.width+x),true);
   return code===undefined||code===g.nodata?null:code*g.scale;
  };
  return {rate:read(frame.rate),accumulation:read(frame.accumulation)};
 }
 flashes(time,point){
  if(!this.pending&&Date.now()-this.lastAttempt>=60000)void this.manifest();
  const data=this.data?.lightning;
  const delta=LI_RADIUS/110;
  if(!inObservationBounds(data?.bounds,point,delta,delta/Math.cos(point.lat*Math.PI/180)))return null;
  const end=liWindowEnd(time),start=end-LI_WINDOW;
  const frames=this.lightningCoverage(end);
  if(!frames)return null;
  const tiles=frames.map(frame=>this.cached(frame.file,async response=>{
   const tile=await response.json();
   if(DATE(tile.start)!==frame.from||DATE(tile.end)!==frame.to||!Array.isArray(tile.flashes))throw Error('Período LI incompatível');
   return tile.flashes;
  }));
  if(tiles.some(tile=>!tile))return null;
  const seen=new Set();
  let nearest=null;
  for(const tile of tiles)for(const [stamp,lat,lon,id] of tile){
   if(stamp<start||stamp>=end||!Number.isFinite(stamp)||!Number.isFinite(lat)||!Number.isFinite(lon)||
      Math.abs(lat-point.lat)>delta)continue;
   const key=stamp+'|'+id;
   if(seen.has(key))continue;
   const distance=flashDistance(point,lat,lon);
   if(distance<=LI_RADIUS){
    seen.add(key);
    if(!nearest||distance<nearest.distance)nearest={distance,time:stamp};
   }
  }
  return {count:seen.size,nearest,start,end};
 }
 lightningCoverage(end){
  const start=end-LI_WINDOW;
  const frames=(this.liFrames||[]).filter(frame=>frame.to>start&&frame.from<end);
  let covered=start;
  for(const frame of frames){
   if(frame.from>covered)return null;
   covered=Math.max(covered,frame.to);
  }
  return covered>=end?frames:null;
 }
 lightningTimeline(){
  const last=Math.min(Date.now(),Math.max(...(this.liFrames||[]).map(frame=>frame.to)));
  const times=[];
  for(let t=liWindowEnd(last);Number.isFinite(t)&&t>=Date.now()-4*3600000;t-=LI_SLOT){
   if(this.lightningCoverage(t))times.push(t);
  }
  return times.reverse();
 }
}
// Keep exactly one visible tile zoom until the replacement level is complete.
// Leaflet 1.9.4 normally reveals individual new tiles while pruning the old
// ones; transparent weather overlays can then dim or flash as levels overlap.
function smoothWeatherZoom(layer){
 const prune=layer._pruneTiles,updateLevels=layer._updateLevels;
 let displayed=null;
 const ready=()=>{const tiles=Object.values(layer._tiles||{}).filter(t=>t.current&&t.coords.z===layer._tileZoom);
  return tiles.length>0&&tiles.every(t=>t.loaded&&t.el.classList.contains('leaflet-tile-loaded'));};
 function sync(promote=true){
  const target=layer._tileZoom,levels=layer._levels||{};
  if(target===undefined){displayed=null;return;}
  if(displayed===null||(promote&&ready()))displayed=target;
  for(const [z,level] of Object.entries(levels))level.el.style.opacity=Number(z)===displayed?'1':'0';
 }
 layer._updateLevels=function(){const result=updateLevels.call(this);sync(false);return result;};
 layer._pruneTiles=function(){
  if(!this._map)return;
  sync();
  if(displayed!==null&&this._tileZoom!==undefined&&displayed!==this._tileZoom){
   // Bounded by the displayed level and the most recent requested level,
   // including repeated wheel zooms before the first load has completed.
   for(const [key,tile] of Object.entries(this._tiles))
    if(tile.coords.z!==displayed&&tile.coords.z!==this._tileZoom)this._removeTile(key);
   return;
  }
  return prune.call(this);
 };
 // The native 200 ms fade resets already-loaded tile opacity on subsequent
 // zooms. These products swap whole levels instead, so use full tile opacity
 // and keep the user-selected opacity on the layer container only.
 layer._updateOpacity=function(){
  if(!this._map||!this._container)return;
  L.DomUtil.setOpacity(this._container,this.options.opacity);
  if(!this._tiles)return;
  for(const tile of Object.values(this._tiles||{})){
   if(!tile.loaded||!tile.el.classList.contains('leaflet-tile-loaded'))continue;
   tile.el.style.setProperty('opacity','1','important');
   tile.active=true;
  }
  if(!this._noPrune)this._pruneTiles();
 };
 // Scale the existing level during zoom; request the final resolution once.
 layer._animateZoom=function(e){this._setView(e.center,e.zoom,true,true);};
 layer.on('tileload',e=>{
  e.tile.style.setProperty('transition','none','important');
  e.tile.style.setProperty('opacity','1','important');
  sync();
 });
 layer.on('load',()=>{sync();});
 layer.on('remove',()=>{displayed=null;});
 layer.meteofoxViewportReady=()=>displayed===layer._tileZoom&&ready();
 layer.meteofoxZoomPending=()=>displayed!==layer._tileZoom&&layer.isLoading();
 return layer;
}
class MeteoFoxSatellite{
 constructor(map,host){this.map=map;this.host=host;this.satOn=false;this.radarOn=false;this.satTimes=[];this.radarFrames=[];this.operaFrames=[];this.timeline=[];this.index=0;this.interval=null;this.satLayer=null;this.radarLayer=null;this.pending=0;this.satKnown=false;this.ready=false;this.radarLayers=new Set();this.radarEpoch=0;this.satRequestSeq=0;this.satRenderedTime=null;this.renderedTimelineTime=null;this.satPendingTime=null;this.satPendingLayer=null;this.transition=null;this.transitionSeq=0;this.frameTimeout=null;this.playing=false;this.fadeTimer=null;this.fadeOutLayers=[];this.prefetchSat=null;this.prefetchTimer=null;this.speedIndex=1;this.speeds=[.5,1,1.5,2,3];this.satOpacity=1;this.radarOpacity=.66;this.satMode='geo';this.satRenderedMode=null;this.fogLayer=null;this.fogRenderedTime=null;this.fogStatus=null;
  // Fronteiras discretas sobre a nebulosidade: só com satélite ativo.
  this.tileCache=new Map();this.tileWarmEpoch=0;this.tileCacheLimit=256;
  // Only transient staging canvases belong to this pool, never visible tiles
  // or cached decoded images. At most four 512px canvases (~4 MiB).
  this.stagingTilePool=[];this.stagingTileLeases=new WeakSet();
  this.bordersLayer=null;this.bordersRequest=null;
  this.bordersPane=map.getPane('meteofoxCountryBorders')||map.createPane('meteofoxCountryBorders');
  this.bordersPane.style.zIndex='650';
  this.bordersPane.style.pointerEvents='none';
  this.radarPane=map.getPane('meteofoxRadar')||map.createPane('meteofoxRadar');
  this.radarPane.style.zIndex='450';
  this.radarPane.style.pointerEvents='none';
  const productRow=add('div',host,null,{class:'mf-observation-products'});
  productRow.style.cssText='display:flex;align-items:center;flex-wrap:wrap;gap:7px;width:100%';
  this.sat=add('button',productRow,'☀ VIS: desligado',{'type':'button','aria-pressed':'false','title':'GeoColour RGB','data-mf-analytics-layer':'satellite'});
  this.oca=add('button',productRow,'Cloud Type Modified',{'type':'button','aria-pressed':'false','data-mf-analytics-layer':'satellite'});
  this.fog=add('button',productRow,'☾ RGB Fog: desligado',{'type':'button','aria-pressed':'false','data-mf-analytics-layer':'satellite'});
  this.radar=add('button',productRow,'🌧 Radar: desligado',{'type':'button','aria-pressed':'false','data-mf-analytics-layer':'radar'});
  this.liOn=false;this.liLayers=[];this.liSeq=0;this.liTimes=[];this.liChecked=0;
  this.observations=new ObservationData(()=>this.observationChanged());
  this.liButton=add('button',productRow,'⚡ Descargas: desligado',{type:'button','aria-pressed':'false',title:'MTG Lightning Imager · atividade elétrica observada'});
  const timelineControls=add('div',productRow,null,{class:'mf-observation-timeline',role:'group','aria-label':'Cursor temporal de observação UTC'});
  timelineControls.style.cssText='display:inline-flex;align-items:center;gap:6px;flex:0 1 auto;max-width:100%;white-space:nowrap';
  this.back=add('button',timelineControls,'◀',{'type':'button','title':'Imagem anterior'});this.back.disabled=true;
  this.start=add('span',timelineControls,'—',{'class':'sat-clock'});
  this.slider=add('input',timelineControls,null,{type:'range',min:'0',max:'0',step:'1',value:'0','aria-label':'Navegação temporal UTC'});this.slider.disabled=true;this.slider.style.cssText='width:min(270px,30vw);min-width:70px;accent-color:#07518b';
  this.end=add('span',timelineControls,'—',{'class':'sat-clock'});
  this.forward=add('button',timelineControls,'▶',{'type':'button','title':'Imagem seguinte'});this.forward.disabled=true;
  this.liStatus=add('span',host,'',{class:'sat-status','aria-live':'polite'});
  this.liButton.onclick=()=>this.setLightning(!this.liOn);
  this.ocaLegend=add('div',host,null,{class:'sat-status','aria-label':'Altura do topo das nuvens · Cloud Type Modified'});
  for(const [color,label] of [['#ffd64e','● < 6 562 ft'],['#ffaee6','● 6 562 a < 19 685 ft'],['#fff8df','● ≥ 19 685 ft']]){
   const item=add('span',this.ocaLegend,label);item.style.color=color;item.style.marginRight='.65em';
  }
  this.ocaLegend.hidden=true;
  const animationRow=add('div',host,null,{class:'mf-observation-animation'});
  animationRow.style.cssText='display:flex;align-items:center;flex-wrap:wrap;gap:7px;width:100%';
  this.play=add('button',animationRow,'▶ Animar',{'type':'button'});this.play.disabled=true;
  this.speedButton=add('button',animationRow,'Velocidade: 1×',{'type':'button','title':'Alterar velocidade da animação','aria-label':'Velocidade da animação: 1 vez'});
  this.opacityButton=add('button',animationRow,'◐ Opacidade',{'type':'button','aria-expanded':'true','title':'Mostrar ou ocultar opções de opacidade'});
  const opacityControls=add('div',animationRow,null,{'class':'mf-opacity-controls','role':'group','aria-label':'Opacidade das camadas'});
  this.opacityButton.onclick=()=>{
   const hide=!opacityControls.hidden;
   opacityControls.hidden=hide;
   this.opacityButton.setAttribute('aria-expanded',String(!hide));
   this.opacityButton.textContent=hide?'◐ Opacidade':'◐ Opacidade ▴';
   if(!hide)opacityControls.scrollIntoView({block:'nearest',behavior:'auto'});
  };
  const makeOpacity=(name,initial,key)=>{
   const label=add('label',opacityControls,null,{'class':'mf-opacity-item'});
   const text=add('span',label,name+' '+initial+'%',{'class':'mf-opacity-label'});
   const slider=add('input',label,null,{type:'range',min:'0',max:'100',step:'5',value:String(initial),'aria-label':'Opacidade '+name.toLowerCase()});
   slider.oninput=()=>{
    const value=Number(slider.value);
    text.textContent=name+' '+value+'%';
    if(key==='sat'){
     this.satOpacity=value/100;
     for(const layer of [this.satLayer,this.fogLayer,this.prefetchSat?.layer,...(this.transition?.layers||[]).filter(x=>x.wmsParams)])
      if(layer)layer.setOpacity(this.satOpacity);
     this.refreshAutoMasks();
    }else{
     this.radarOpacity=value/100;
     for(const layer of [this.radarLayer,...this.radarLayers,...(this.transition?.layers||[]).filter(x=>!x.wmsParams)])
      if(layer)layer.setOpacity(this.radarOpacity);
    }
   };
   return slider;
  };
  this.satOpacitySlider=makeOpacity('Satélite',100,'sat');
  this.radarOpacitySlider=makeOpacity('Radar',66,'radar');
  this.status=add('span',host,'Ativa o radar e/ou o satélite. As horas apresentadas são UTC verificadas.',{'class':'sat-status','aria-live':'polite'});
  this.attr=add('span',host,'Fonte: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA · Radar © EUMETNET OPERA / RainViewer · dados de observação. ',{'class':'sat-attribution'});
  const a=add('a',this.attr,'EUMETView',{href:'https://view.eumetsat.int/',target:'_blank',rel:'noopener noreferrer'});a.style.color='#07518b';
  this.sat.onclick=()=>this.setSatellite(!(this.satOn&&this.satMode==='geo'),'geo');this.oca.onclick=()=>this.setSatellite(!(this.satOn&&this.satMode==='oca'),'oca');this.fog.onclick=()=>this.setSatellite(!(this.satOn&&this.satMode==='fog'),'fog');this.radar.onclick=()=>this.setRadar(!this.radarOn);
  this.play.onclick=()=>this.togglePlay();this.speedButton.onclick=()=>this.cycleSpeed();this.back.onclick=()=>this.select(this.index-1);this.forward.onclick=()=>this.select(this.index+1);
  this.slider.oninput=()=>{this.stop();this.select(+this.slider.value)};
  this.satelliteRefresh=setInterval(()=>this.refreshSatelliteAutomatically(),10*60000);
  document.addEventListener('visibilitychange',()=>{
   if(document.hidden){this.stop();this.dropPrefetch();}
   else this.refreshSatelliteAutomatically();
  });
  this.cameraEpoch=0;this.cameraMoving=false;this.cameraSettledAt=0;
  map.on('zoomstart movestart',()=>{this.cameraEpoch++;this.cameraMoving=true;this.tileWarmEpoch++;this.dropPrefetch();});
  map.on('moveend',()=>{this.cameraMoving=false;this.cameraSettledAt=performance.now()+75;});
  map.on('resize',()=>{this.cameraEpoch++;this.cameraSettledAt=performance.now()+75;});
 }
 state(s){this.status.textContent=s;}
 observationChanged(){this.onObservationChange?.();this.onTimelineChange?.();}
 operaAt(time){
  return this.radarOn?this.operaFrames.findLast(frame=>frame.rateEnd<=time&&time-frame.rateEnd<=30*60000&&Date.now()-frame.rateEnd<=4*3600000):null;
 }
 observationAt(point){
  const time=this.renderedTimelineTime;
  const opera=Number.isFinite(time)?this.operaAt(time):null;
  return {
   time,radar:this.radarOn,lightning:this.liOn,
   operaTime:opera?.rateEnd,radarTime:this.radarRenderedTime,
   rain:opera?this.observations.rain(opera,point):{},
   flashes:this.liOn&&Number.isFinite(time)?this.observations.flashes(time,point):null,
  };
 }
 async lightningTimes(needed=[]){
  if(Date.now()-this.liChecked<300000&&needed.every(v=>this.liTimes.includes(v)))return this.liTimes;
  if(!this.liRequest)this.liRequest=(async()=>{
   let values=[];
   try{
    const r=await fetch(SAT_MANIFEST+'?v='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error('manifest');
    const d=await r.json();
    if(Date.now()-Date.parse(d.checked_utc)<90*60000)values=(d.lightning_times_utc||[]).map(DATE).filter(Number.isFinite);
   }catch{}
   if(values.length<2||!needed.every(v=>values.includes(v))){
    try{values=[...new Set([...values,...await actualSatelliteTimesDirect('mtg_fd:li_afa')])];}catch{}
   }
   this.liTimes=values.sort((a,b)=>a-b);this.liChecked=Date.now();
   return this.liTimes;
  })().finally(()=>{this.liRequest=null;});
  return this.liRequest;
 }
 async setLightning(on){
  this.liOn=on;
  this.liButton.textContent='⚡ Descargas: '+(on?'ligado':'desligado');
  this.liButton.setAttribute('aria-pressed',String(on));
  this.observationChanged();
  if(on)void this.observations.manifest();
  if(this.satOn||this.radarOn||!on)void this.syncLightning();
  if(!this.satOn&&(!this.radarOn||!(this.radarFrames.length||this.operaFrames.length))){
   this.stop();
   if(on)await Promise.all([this.lightningTimes(),this.observations.manifest()]);
   if(this.liOn===on&&!this.satOn&&(!this.radarOn||!(this.radarFrames.length||this.operaFrames.length)))this.refreshTimeline();
  }
 }
 async syncLightning(){
  const seq=++this.liSeq;
  for(const l of this.liLayers)this.map.removeLayer(l);
  this.liLayers=[];
  if(!this.liOn){this.liStatus.textContent='';return;}
  const t=this.renderedTimelineTime;
  if(!Number.isFinite(t)){this.liStatus.textContent='LI: sem horários disponíveis';return;}
  const end=liWindowEnd(t),times=[end-LI_WINDOW,end-LI_SLOT];
  this.liStatus.textContent='LI: a verificar '+fmt(times[0])+' – '+fmt(end);
  try{
   await this.lightningTimes(times);
   if(seq!==this.liSeq||!this.liOn)return;
   if(!times.every(v=>this.liTimes.includes(v))||end>Date.now()){this.liStatus.textContent='LI: dados indisponíveis para '+fmt(times[0])+' – '+fmt(end);return;}
   const pane=this.map.getPane('meteofoxLightning')||this.map.createPane('meteofoxLightning');
   pane.style.zIndex='640';pane.style.pointerEvents='none';
   const layers=times.map(v=>L.tileLayer.wms(WMS,{layers:'mtg_fd:li_afa',styles:'',format:'image/png',transparent:true,version:'1.1.1',time:new Date(v).toISOString().replace('.000Z','Z'),pane:'meteofoxLightning',tileSize:512,opacity:1,attribution:'Lightning Imager © EUMETSAT',keepBuffer:0,updateWhenIdle:true}));
   this.liLayers=layers;
   await Promise.all(layers.map(l=>new Promise((resolve,reject)=>{
    let bad=false;const timer=setTimeout(()=>reject(Error('timeout')),15000);
    l.on('tileerror',()=>{bad=true;});
    l.once('load',()=>{clearTimeout(timer);bad?reject(Error('WMS')):resolve();});
    l.once('add',()=>{const c=l.getContainer();if(c)c.style.visibility='hidden';});
    l.addTo(this.map);
   })));
   if(seq!==this.liSeq||!this.liOn)return;
   for(const l of layers){const c=l.getContainer();if(c)c.style.visibility='visible';}
   this.liStatus.textContent='LI observado · '+fmt(times[0])+' – '+fmt(end)+' · 10 min (áreas)';
  }catch(e){if(seq!==this.liSeq)return;for(const l of this.liLayers)this.map.removeLayer(l);this.liLayers=[];this.liStatus.textContent='LI: dados indisponíveis para '+fmt(end);}
 }
 async readFogStatus(){
  const r=await fetch(FOG_STATUS+'?v='+Date.now(),{cache:'no-store'});
  if(!r.ok)throw Error('Diagnóstico Fog HTTP '+r.status);
  const d=await r.json();
  const timestamp=DATE(d.checked_utc);
  if(!d.ready||d.geo_layer!==LAYER||d.fog_layer!==FOG_LAYER||
     timestamp===null||Math.abs(Date.now()-timestamp)>2*3600000)
   throw Error('Fog MTG sem validação recente de imagens e horário UTC');
  const verified=DATE(d.matching_time_utc);
  if(verified===null||verified>Date.now()+120000)throw Error('Fog sem instante UTC validado');
  this.fogStatus=d;return d;
 }
 fallbackToGeoColour(reason){
  if(this.satMode==='geo')return;
  this.stop();this.dropPrefetch();
  this.satMode='geo';this.satRenderedMode=null;
  this.sat.textContent='☁ GeoColour (Fog indisponível)';
  this.sat.title='Fog RGB não validado; apenas GeoColour, sem mistura VIS / FOG';
  this.state('Fog RGB indisponível ('+reason+'). Reposição segura do GeoColour.');
  if(this.satOn&&this.timeline.length)this.select(this.index);
 }
 borderStyle(){return {color:'#343b43',weight:1.6,opacity:.95,fill:false,lineCap:'round',lineJoin:'round'};}
 // Only create border paths for countries in the padded view. The complete
 // unmodified source geometry is loaded progressively, without clipping,
 // simplification or removal of already-rendered paths.
 ensureVisibleBorders(){
  if(!this.bordersLayer||!this.bordersPending?.length||(!this.satOn&&!this.forecastBordersOn))return;
  const b=this.map.getBounds().pad(.5),w=b.getWest(),e=b.getEast(),south=b.getSouth(),north=b.getNorth();
  const visible=[],remaining=[];
  for(const f of this.bordersPending){
   const box=f.bbox;
   if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite)||box[0]>box[2]||box[1]>box[3]||
      (box[0]<=e&&box[2]>=w&&box[1]<=north&&box[3]>=south))visible.push(f);
   else remaining.push(f);
  }
  this.bordersPending=remaining;if(visible.length)this.bordersLayer.addData(visible);
 }
 needsWorldBorders(){
  const b=this.map.getBounds(),[w,s,e,n]=BORDER_AREA;
  return b.getWest()<w||b.getEast()>e||b.getSouth()<s||b.getNorth()>n;
 }
 queueVisibleBorders(){
  if(this.bordersUpdateFrame||(!this.satOn&&!this.forecastBordersOn))return;
  this.bordersUpdateFrame=requestAnimationFrame(()=>{
   this.bordersUpdateFrame=null;
   this.ensureVisibleBorders();
   if(this.needsWorldBorders())void this.loadBorderGroup('world');
  });
 }
 addBorderFeatures(features){
  this.bordersIds??=new Set();this.bordersPending??=[];
  for(const f of features){if(!this.bordersIds.has(f.id)){this.bordersIds.add(f.id);this.bordersPending.push(f);}}
  if(!this.bordersLayer){
   const renderer=L.svg({pane:'meteofoxCountryBorders',padding:.5});
   this.bordersLayer=L.geoJSON(null,{pane:'meteofoxCountryBorders',renderer,interactive:false,style:()=>this.borderStyle()});
  }
  if(this.satOn||this.forecastBordersOn){
   this.ensureVisibleBorders();
   if(!this.map.hasLayer(this.bordersLayer))this.bordersLayer.addTo(this.map);
  }
 }
 async borderPart(meta){
  const r=await fetch(ARCHIVE+'data/map_borders/'+meta.file,{cache:'force-cache',priority:'low',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Natural Earth HTTP '+r.status);
  const bytes=await r.arrayBuffer();
  if(bytes.byteLength!==meta.bytes)throw Error('Dimensão do ficheiro de fronteiras incorreta');
  if(typeof DecompressionStream!=='function'||!globalThis.crypto?.subtle)throw Error('Leitor de fronteiras comprimidas indisponível');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(hash!==meta.sha256)throw Error('Integridade do ficheiro de fronteiras');
  const d=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  if(d.type!=='FeatureCollection'||!Array.isArray(d.features)||d.features.length!==meta.features||
     d.features.some(f=>!Number.isInteger(f.id)||f.id<0||f.id>=242||!f.geometry||!Array.isArray(f.bbox)))throw Error('Formato de fronteiras inválido');
  return d.features;
 }
 loadBorderFallback(){
  if(this.bordersRequest)return this.bordersRequest;
  // Same original data, e.g. if the browser lacks gzip support. Source IDs
  // match the pack, so a partially loaded pack cannot duplicate paths.
  const url='https://raw.githubusercontent.com/nvkelso/natural-earth-vector/9380cca83db5f9aef52d5e762765100745f84b27/geojson/ne_50m_admin_0_countries.geojson';
  this.bordersRequest=fetch(url,{cache:'force-cache',priority:'low',signal:AbortSignal.timeout(10000)}).then(r=>{
   if(!r.ok)throw Error('Natural Earth HTTP '+r.status);return r.json();
  }).then(d=>{
   if(d.type!=='FeatureCollection'||!Array.isArray(d.features)||d.features.length!==242)throw Error('GeoJSON inválido');
   this.addBorderFeatures(d.features.map((f,id)=>({...f,id})));
   this.bordersLoaded??=new Set();this.bordersLoaded.add('A');this.bordersLoaded.add('world');
  }).catch(e=>{this.bordersRetryAfter=Date.now()+60000;console.warn('MeteoFox: contornos de países indisponíveis:',e.message);}).finally(()=>{this.bordersRequest=null;});
  return this.bordersRequest;
 }
 loadBorderGroup(group){
  this.bordersLoaded??=new Set();this.bordersLoads??=new Map();
  if(this.bordersLoaded.has(group)||Date.now()<(this.bordersRetryAfter||0))return Promise.resolve();
  if(this.bordersLoads.has(group))return this.bordersLoads.get(group);
  if(this.bordersRequest)return this.bordersRequest;
  if(typeof DecompressionStream!=='function'||!globalThis.crypto?.subtle)return this.loadBorderFallback();
  const promise=Promise.all(BORDER_PACK[group].map(meta=>this.borderPart(meta))).then(parts=>{
   this.addBorderFeatures(parts.flat());this.bordersLoaded.add(group);
  }).catch(()=>this.loadBorderFallback()).finally(()=>this.bordersLoads.delete(group));
  this.bordersLoads.set(group,promise);return promise;
 }
 scheduleOtherBorders(){
  if(this.bordersWorldTimer||!this.bordersLoaded?.has('A')||this.bordersLoaded.has('world')||navigator.connection?.saveData)return;
  // First show the user's actual region. Cache the remaining global static
  // shapes at low priority afterwards, without blocking map/animation.
  this.bordersWorldTimer=setTimeout(()=>{
   this.bordersWorldTimer=null;
   if(!document.hidden&&(this.satOn||this.forecastBordersOn)){if(this.playing)this.scheduleOtherBorders();else void this.loadBorderGroup('world');}
  },1800);
 }
 async syncSatelliteBorders(){
  if(!this.satOn&&!this.forecastBordersOn){
   clearTimeout(this.bordersWorldTimer);this.bordersWorldTimer=null;
   if(this.bordersLayer&&this.map.hasLayer(this.bordersLayer))this.map.removeLayer(this.bordersLayer);
   return;
  }
  if(!this.bordersListeners){
   this.bordersListeners=true;
   this.map.on('move zoom resize',()=>this.queueVisibleBorders());
   this.map.on('moveend zoomend',()=>{this.ensureVisibleBorders();if((this.satOn||this.forecastBordersOn)&&this.needsWorldBorders())void this.loadBorderGroup('world');});
  }
  if(this.bordersLayer&&!this.map.hasLayer(this.bordersLayer)){this.ensureVisibleBorders();this.bordersLayer.addTo(this.map);}
  if(this.needsWorldBorders())void this.loadBorderGroup('world');
  await this.loadBorderGroup('A');
  if(this.satOn||this.forecastBordersOn)this.scheduleOtherBorders();
 }
 async archiveTimes(mode){
  const r=await fetch(ARCHIVE+'data/satellite_archive_disk/manifest.json',{cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error('archive manifest');
  const d=await r.json();
  if(JSON.stringify(d.bbox)!=='[-82,-82,82,82]')throw Error('archive bounds');
  return new Map((d.layers[mode]||[]).filter(f=>/^data\/satellite_archive_disk\/(geo|fog)\/[\dTZ_-]+\.jpg$/.test(f.path)&&f.path.includes('/'+mode+'/')).map(f=>[DATE(f.time),ARCHIVE+f.path]));
 }
 async ocaTimes(root=OCA_ROOT,bounds=OCA_BOUNDS){
  const response=await fetch(root+'manifest.json?v='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('Cloud Type Modified HTTP '+response.status);
  const manifest=await response.json();
  if(JSON.stringify(manifest.bounds)!==JSON.stringify(bounds)||!Array.isArray(manifest.frames)||manifest.frames.length>25)throw Error('Índice OCA inválido');
  const frames=new Map();
  for(const frame of manifest.frames){
   const time=DATE(frame.start);
   if(time===null||time>Date.now()||DATE(frame.end)!==time+600000||
     frame.file!==new Date(time).toISOString().replace(/[-:]|\.000/g,'')+'.webp')continue;
   frames.set(time,root+frame.file);
  }
  if(!frames.size)throw Error('Sem passagens OCA disponíveis');
  return {frames,bounds,root};
 }
 takeStagingTile(size){
  const i=this.stagingTilePool.findIndex(c=>c.width===size&&c.height===size);
  const c=i<0?document.createElement('canvas'):this.stagingTilePool.splice(i,1)[0];
  if(c.width!==size)c.width=size;if(c.height!==size)c.height=size;
  const ctx=c.getContext('2d');ctx.setTransform(1,0,0,1,0,0);ctx.globalCompositeOperation='source-over';ctx.clearRect(0,0,size,size);
  this.stagingTileLeases.add(c);return c;
 }
 releaseStagingTile(c){
  if(!c||!this.stagingTileLeases.has(c))return;
  this.stagingTileLeases.delete(c);
  if(this.stagingTilePool.length<4)this.stagingTilePool.push(c);
 }
 async ocaTile(layer,coords,time){
  const size=layer.getTileSize(),z=coords.z;
  const [[south,west],[north,east]]=this.ocaBounds;
  const nw=this.map.project([north,west],z);
  const se=this.map.project([south,east],z);
  const x=coords.x*size.x,y=coords.y*size.y;
  const left=Math.max(x,nw.x),top=Math.max(y,nw.y);
  const right=Math.min(x+size.x,se.x),bottom=Math.min(y+size.y,se.y);
  if(right<=left||bottom<=top)return this.takeStagingTile(512);
  const url=this.ocaFrames?.get(time);
  if(!url)throw Error('Passagem OCA indisponível');
  const img=await this.cachedTile(url).promise;
  const sx=img.width/(se.x-nw.x),sy=img.height/(se.y-nw.y),tile=this.takeStagingTile(512);
  try{tile.getContext('2d').drawImage(img,(left-nw.x)*sx,(top-nw.y)*sy,(right-left)*sx,(bottom-top)*sy,
   (left-x)*512/size.x,(top-y)*512/size.y,(right-left)*512/size.x,(bottom-top)*512/size.y);}catch(e){this.releaseStagingTile(tile);throw e;}
  return tile;
 }
 async satelliteTile(layer,coords,time){
  if(layer.meteofoxMode==='oca')return this.ocaTile(layer,coords,time);
  const url=new URL(layer.getTileUrl(coords));url.searchParams.set('time',new Date(time).toISOString().replace('.000Z','Z'));
  const archive=layer.meteofoxMode===this.satMode?this.archiveFrames?.get(time):null;
  let timer;
  try{
   return await Promise.race([this.cachedTile(url.toString()).promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('WMS timeout')),archive?3500:12000);})]);
  }catch(e){
   if(!archive)throw e;
   const img=await Promise.race([this.cachedTile(archive).promise,new Promise((_,reject)=>setTimeout(()=>reject(Error('archive timeout')),10000))]);
   const canvas=this.takeStagingTile(512);
   try{const ctx=canvas.getContext('2d'),size=layer.getTileSize(),z=coords.z;
   const west=this.map.unproject(L.point(coords.x*size.x,coords.y*size.y),z).lng;
   const east=this.map.unproject(L.point((coords.x+1)*size.x,coords.y*size.y),z).lng;
   const a=Math.max(-82,west),b=Math.min(82,east);
   if(b<=a)return canvas;
   for(let y=0;y<512;y++){
    const lat=this.map.unproject(L.point(coords.x*size.x,coords.y*size.y+y*size.y/512),z).lat;
    const next=this.map.unproject(L.point(coords.x*size.x,coords.y*size.y+(y+1)*size.y/512),z).lat;
    if(next>=82||lat<=-82)continue;
    const top=Math.min(82,lat),bottom=Math.max(-82,next);
    ctx.drawImage(img,(a+82)/164*img.width,(82-top)/164*img.height,(b-a)/164*img.width,Math.max(.01,(top-bottom)/164*img.height),(a-west)/(east-west)*512,y,(b-a)/(east-west)*512,1);
   }
   layer.meteofoxArchiveUsed=true;
   return canvas;}catch(error){this.releaseStagingTile(canvas);throw error;}
  }finally{clearTimeout(timer);}
 }
 canRefreshSatellite(){
  return this.satOn&&!document.hidden&&!this.playing&&!this.transition&&
   (!this.timeline.length||this.index===this.timeline.length-1);
 }
 async refreshSatelliteAutomatically(){
  if(!this.satOn&&!document.hidden&&!this.playing&&!this.transition&&!this.satelliteRefreshPending&&
     (!this.timeline.length||this.index===this.timeline.length-1)&&(this.radarOn||this.liOn)){
   this.satelliteRefreshPending=true;
   try{
    if(this.radarOn){
     const request=this.radarRequest;
     const result=await this.radarTimes();
     if(this.radarOn&&request===this.radarRequest&&this.updateRadarFrames(result))this.refreshTimeline();
    }else{
     const previous=this.timeline.at(-1);
     await Promise.all([this.lightningTimes(),this.observations.manifest()]);
     const latest=Math.max(this.liTimes.at(-1)+LI_SLOT||0,this.observations.lightningTimeline().at(-1)||0);
     if(this.liOn&&!this.radarOn&&!this.satOn&&latest>(previous||0))this.refreshTimeline();
    }
    if(this.liOn)void this.observations.manifest();
   }catch{}
   finally{this.satelliteRefreshPending=false;}
   return;
  }
  if(!this.canRefreshSatellite()||this.satelliteRefreshPending||
    Date.now()-(this.satelliteLastChecked||0)<10*60000)return;
  this.satelliteRefreshPending=true;
  try{await this.setSatellite(true,this.satMode,true);}
  finally{this.satelliteRefreshPending=false;}
 }
 async radarTimes(){
  const imageManifest=fetch(RADAR_API+'?t='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(10000)}).then(r=>{
   if(!r.ok)throw Error('HTTP '+r.status);
   return r.json();
  });
  const [images,readings]=await Promise.allSettled([imageManifest,this.observations.operaFrames()]);
  const d=images.value;
  const frames=images.status==='rejected'?this.radarFrames:
   (d?.radar?.past||[]).filter(f=>Number.isFinite(f.time)&&typeof f.path==='string').sort((a,b)=>a.time-b.time);
  const opera=readings.value||[];
  if(!frames.length&&!opera.length)throw images.reason||Error('Sem instantes disponíveis');
  return {frames,opera,host:String(d?.host||(images.status==='rejected'&&this.radarHost)||'https://tilecache.rainviewer.com').replace(/\/$/,'')};
 }
 updateRadarFrames(result){
  if(!result)return false;
  if(this.radarHost===result.host&&JSON.stringify(this.radarFrames)===JSON.stringify(result.frames)&&
     JSON.stringify(this.operaFrames)===JSON.stringify(result.opera))return false;
  this.radarFrames=result.frames;this.operaFrames=result.opera;this.radarHost=result.host;
  return true;
 }
 async setSatellite(on,mode=this.satMode,automatic=false){
  if(!automatic){this.stop();this.dropPrefetch();this.cancelTransition();}
  const satRequest=Symbol('sat');this.satRequest=satRequest;
  if(on)this.satelliteLastChecked=Date.now();
  const isCurrent=()=>this.satRequest===satRequest&&(!automatic||this.canRefreshSatellite());
  const radarRequest=this.radarRequest;
  const radarUpdate=automatic&&this.radarOn?this.radarTimes().catch(()=>null):null;
  const updateRadar=result=>{
   if(!result||!this.radarOn||this.radarRequest!==radarRequest)return false;
   return this.updateRadarFrames(result);
  };
  const changed=this.satMode!==mode;
  this.satMode=mode;this.satOn=on;
  this.ocaLegend.hidden=!(on&&mode==='oca');
  if(on&&mode==='oca'&&changed)this.onOcaSelected?.();
  for(const [button,key,label] of [[this.sat,'geo','☀ VIS'],[this.oca,'oca','Cloud Type Modified'],[this.fog,'fog','☾ RGB Fog']]){
   const active=on&&mode===key;button.textContent=label+': '+(active?'ligado':'desligado');button.setAttribute('aria-pressed',String(active));
  }
  this.syncSatelliteBorders();
  if(!on){this.satRequestSeq++;this.satRenderedTime=null;this.satRenderedMode=null;this.fogRenderedTime=null;if(this.fogLayer&&this.map.hasLayer(this.fogLayer))this.map.removeLayer(this.fogLayer);this.fogLayer=null;this.satPendingTime=null;if(this.satPendingLayer&&this.map.hasLayer(this.satPendingLayer))this.map.removeLayer(this.satPendingLayer);this.satPendingLayer=null;if(this.satLayer&&this.map.hasLayer(this.satLayer))this.map.removeLayer(this.satLayer);this.satLayer=null;this.satKnown=false;this.satTimes=[];if(!this.radarOn&&!this.liOn)this.renderedTimelineTime=null;
   if(this.liOn&&!this.radarOn)await Promise.all([this.lightningTimes(),this.observations.manifest()]);
   if(this.satRequest===satRequest)this.refreshTimeline();
   return;
  }

  if(changed){this.satKnown=false;this.satTimes=[];this.satRenderedMode=null;if(this.satLayer&&this.map.hasLayer(this.satLayer))this.map.removeLayer(this.satLayer);this.satLayer=null;this.satRenderedTime=null;if(!this.radarOn&&!this.liOn)this.renderedTimelineTime=null;}
  this.ensureRadarAbove();
  if(mode==='oca'){
   try{
    const {frames,bounds,root}=await this.ocaTimes().catch(error=>{
     if(this.satKnown&&this.ocaRoot===OCA_ROOT)throw error;
     return this.ocaTimes(OCA_REGIONAL_ROOT,OCA_REGIONAL_BOUNDS);
    });
    const radar=radarUpdate?await radarUpdate:null;
    if(!isCurrent())return;
    const radarChanged=updateRadar(radar);
    if(this.satKnown&&root===this.ocaRoot&&this.satTimes.at(-1)>Math.max(...frames.keys())){
     if(radarChanged)this.refreshTimeline();
     return;
    }
    if(this.satKnown&&frames.size===this.ocaFrames?.size&&[...frames].every(([t,url])=>this.ocaFrames.get(t)===url)){
     if(radarChanged)this.refreshTimeline();
     return;
    }
    this.ocaFrames=frames;
    this.ocaBounds=bounds;
    this.ocaRoot=root;
    this.satTimes=[...frames.keys()].sort((a,b)=>a-b);
    this.satKnown=true;
    this.refreshTimeline();
   }catch(error){
    if(this.satRequest===satRequest)this.state((this.satKnown?'Imagem anterior mantida · ':'Cloud Type Modified indisponível · ')+error.message);
   }
   return;
  }
  this.state('A consultar horários UTC '+(mode==='fog'?'RGB Fog':'GeoColour')+'…');
  try{
   let liveError;
   const [live,archive,radar]=await Promise.all([
    actualSatelliteTimes(mode==='fog'?FOG_LAYER:LAYER).catch(error=>{liveError=error;return [];}),
    this.archiveTimes(mode).catch(()=>new Map()),radarUpdate
   ]);
   if(!isCurrent())return;
   const times=recentSatelliteSequence(live,archive.keys());
   if(automatic&&this.satKnown&&(!times.length||times.at(-1)<this.satTimes.at(-1))){
    this.state('Imagem anterior mantida · sem horários mais recentes confirmados');
    return;
   }
   if(!times.length&&liveError)throw liveError;
   updateRadar(radar);
   this.archiveFrames=archive;
   this.satTimes=times;
   this.satKnown=times.length>0;
  }
  catch(e){if(!isCurrent())return;if(automatic&&this.satKnown){this.state('Imagem anterior mantida · '+e.message);return;}this.satKnown=false;this.satTimes=[];this.state('Horários indisponíveis: '+e.message);}
  if(this.satRequest===satRequest)this.refreshTimeline();
 }
 async setRadar(on){this.stop();this.dropPrefetch();this.cancelTransition();this.clearRadar();this.radarOn=on;this.radar.textContent='🌧 Radar: '+(on?'ligado':'desligado');this.radar.setAttribute('aria-pressed',String(on));
  this.observationChanged();
  if(!on){
   this.radarRequest=null;this.radarFrames=[];this.operaFrames=[];
   if(this.liOn&&!this.satOn)await Promise.all([this.lightningTimes(),this.observations.manifest()]);
   if(!this.radarOn)this.refreshTimeline();
   return;
  }
  this.state('A consultar horários do radar…');
  const radarRequest=Symbol('radar');this.radarRequest=radarRequest;
  try{const result=await this.radarTimes();
   if(this.radarRequest!==radarRequest||!this.radarOn)return;
   this.updateRadarFrames(result);
  }catch(e){
   if(this.radarRequest!==radarRequest||!this.radarOn)return;
   this.radarFrames=[];this.operaFrames=[];this.state('Radar indisponível: '+e.message);
   if(this.liOn&&!this.satOn)await Promise.all([this.lightningTimes(),this.observations.manifest()]);
   if(this.radarRequest!==radarRequest)return;
  }
  if(!this.radarOn)return;this.refreshTimeline();
 }
 refreshTimeline(){
  const resume=this.playing,previous=this.renderedTimelineTime??this.timeline[this.index];
  if(resume)this.stop();
  this.dropPrefetch();
  this.cancelTransition();
  const sat=this.satOn&&this.satKnown?this.satTimes:[];
  const rad=this.radarOn?this.radarFrames.map(x=>x.time*1000):[];
  const opera=this.radarOn?this.operaFrames.map(frame=>frame.rateEnd):[];
  if(sat.length&&rad.length){
   // As duas camadas só animam quando há pares temporalmente compatíveis (máx. 8 min).
   const paired=rad.filter(t=>this.nearestSat(t)!==null);
   this.timeline=paired.length?paired:rad;
  }else if(rad.length)this.timeline=rad;
  else if(sat.length)this.timeline=sat;
  else if(this.liOn&&!opera.length){
   const images=this.liTimes.filter(t=>this.liTimes.includes(t+LI_SLOT)&&t+LI_WINDOW<=Date.now()).map(t=>t+LI_WINDOW);
   this.timeline=[...new Set([...images,...this.observations.lightningTimeline()])].sort((a,b)=>a-b);
  }
  else this.timeline=[];
  if(opera.length)this.timeline=[...new Set([...this.timeline,...opera])].sort((a,b)=>a-b);
  const ok=this.timeline.length>0;
  this.play.disabled=!ok;this.back.disabled=!ok;this.forward.disabled=!ok;this.slider.disabled=!ok;
  this.slider.max=String(Math.max(0,this.timeline.length-1));
  this.start.textContent=ok?short(this.timeline[0]):'—';
  this.end.textContent=ok?short(this.timeline.at(-1)):'—';
  if(ok){
   const index=resume?this.timeline.indexOf(previous):-1,epoch=this.playEpoch;
   const ready=this.select(index>=0?index:this.timeline.length-1);
   if(resume)void ready.then(success=>{
    if(success&&this.playEpoch===epoch&&!this.playing&&!document.hidden)this.togglePlay();
   });
  }else{
   this.renderedTimelineTime=null;
   if(this.radarOn)this.clearRadar();
   if(this.satOn&&this.satLayer&&this.map.hasLayer(this.satLayer)){this.map.removeLayer(this.satLayer);this.satLayer=null;this.satRenderedTime=null;}
   if(this.fogLayer&&this.map.hasLayer(this.fogLayer)){this.map.removeLayer(this.fogLayer);this.fogLayer=null;this.fogRenderedTime=null;}
   this.syncLightning();
   this.observationChanged();
   this.state(this.satOn&&this.radarOn?'Sem imagens radar/Meteosat com horários UTC compatíveis. Desliga uma camada para a consultar isoladamente.':this.satOn?'Meteosat sem horários recentes confirmados. A imagem fica oculta para não apresentar uma hora errada.':'Ativa uma camada com imagens temporais disponíveis.');
  }
 }
 nearestSat(time){if(!this.satKnown||!this.satTimes.length)return null;let best=null,delta=Infinity;
  for(const t of this.satTimes){const d=Math.abs(t-time);if(d<delta){delta=d;best=t;}}
  return delta<=SAT_MAX_DIFF?best:null;
 }
 rainViewerAt(time){
  return this.radarFrames.findLast(frame=>frame.time*1000<=time);
 }
 // Pré-carregamento limitado: um único fotograma Meteosat seguinte, nunca
 // a sequência inteira. A camada fica invisível enquanto recebe os mosaicos.
 modeForTime(time){return this.satMode;}
 // Cache decoded image resources by the complete WMS URL, never by layer index.
 cachedTile(url){
  let entry=this.tileCache.get(url);
  if(entry){this.tileCache.delete(url);this.tileCache.set(url,entry);return entry;}
  const img=new Image();entry={img,ready:false};
  entry.promise=new Promise((resolve,reject)=>{
   img.onload=()=>{entry.ready=true;resolve(img);};
   img.onerror=()=>{if(this.tileCache.get(url)===entry)this.tileCache.delete(url);reject(Error('WMS tile failed'));};
   img.src=url;
  });
  this.tileCache.set(url,entry);
  while(this.tileCache.size>this.tileCacheLimit)this.tileCache.delete(this.tileCache.keys().next().value);
  return entry;
 }
 // Images already loaded by the network can be decoded before commit without
 // a temporary second canvas. On older browsers use the established staging copy.
 async preparedTile(img,size){
  if(img instanceof HTMLCanvasElement)return img;
  if(typeof img.decode==='function'){
   try{await img.decode();return img;}catch{/* Keep the original staging path. */}
  }
  const canvas=this.takeStagingTile(size);
  try{canvas.getContext('2d').drawImage(img,0,0,size,size);return canvas;}catch(e){this.releaseStagingTile(canvas);throw e;}
 }
 radarTile(layer,coords,url){
  // Use the identical RainViewer URL and ordinary HTTP cache, not another
  // application cache or speculative download. Leaflet wraps world coordinates.
  const c=layer._wrapCoords(coords);
  const target=L.Util.template(url,{z:c.z,x:c.x,y:c.y});
  return new Promise((resolve,reject)=>{
   const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('Radar tile failed'));image.src=target;
  });
 }
 // One persistent canvas per visible RainViewer tile, with precisely the same
 // zoom-level policy as satellite. Old pixels remain until every new tile is ready.
 createRadarLayer(url){
  const layer=L.tileLayer(url,{pane:'meteofoxRadar',opacity:this.radarOpacity,zIndex:450,maxNativeZoom:10,maxZoom:18,attribution:'Radar © RainViewer',keepBuffer:0,updateWhenIdle:true,updateWhenZooming:false});
  layer.meteofoxUrl=url;
  layer.createTile=(coords,done)=>{
   const tile=document.createElement('canvas');tile.width=tile.height=256;
   tile.setAttribute('aria-hidden','true');tile.style.setProperty('transition','none','important');tile.style.setProperty('opacity','1','important');
   this.radarTile(layer,coords,layer.meteofoxUrl).then(img=>this.preparedTile(img,256)).then(img=>{
    try{tile.getContext('2d').drawImage(img,0,0,256,256);}finally{this.releaseStagingTile(img);}done(null,tile);
   }).catch(error=>done(error,tile));
   return tile;
  };
  layer._abortLoading=function(){
   for(const [key,tile] of Object.entries(this._tiles||{})){
    if(tile.coords.z===this._tileZoom||(tile.loaded&&tile.el.classList.contains('leaflet-tile-loaded')))continue;
    this._removeTile(key);this.fire('tileabort',{tile:tile.el,coords:tile.coords});
   }
  };
  layer.meteofoxPersistentRadar=true;
  return smoothWeatherZoom(layer);
 }
 createSatLayer(time){
  const mode=this.modeForTime(time);
  const layer=L.tileLayer.wms(WMS,{
   layers:mode==='fog'?FOG_LAYER:LAYER,styles:'',format:'image/png',transparent:true,version:'1.1.1',detectRetina:false,
   time:new Date(time).toISOString().replace('.000Z','Z'),opacity:this.satOpacity,zIndex:300,maxZoom:16,
   tileSize:512,keepBuffer:0,updateWhenIdle:true,updateWhenZooming:false,attribution:'© EUMETSAT / NASA'
  });
  const originalUrl=layer.getTileUrl.bind(layer);
  layer.getTileUrl=coords=>{const url=new URL(originalUrl(coords));url.searchParams.set('time',new Date(layer.meteofoxTime??time).toISOString().replace('.000Z','Z'));url.searchParams.set('width','512');url.searchParams.set('height','512');return url.toString();};
  if(mode==='auto'){
   const original=layer.getTileUrl.bind(layer);
   layer.getTileUrl=coords=>window.MeteoFoxFogMask?.tileLighting(time,coords)==='night'?BLANK_TILE:original(coords);
   layer.on('tileload',e=>this.applyAutoGeoMask(e.tile,e.coords,time));
  }
  layer.createTile=(coords,done)=>{
   const tile=document.createElement('canvas');
   tile.width=512;tile.height=512;
   tile.setAttribute('aria-hidden','true');tile.style.setProperty('transition','none','important');tile.style.setProperty('opacity','1','important');
   this.satelliteTile(layer,coords,layer.meteofoxTime??time).then(img=>{
    try{tile.getContext('2d').drawImage(img,0,0,512,512);}finally{this.releaseStagingTile(img);}done(null,tile);
   }).catch(error=>done(error,tile));
   return tile;
  };
  // TileLayer's native abort checks img.complete, which is undefined for
  // a canvas: it otherwise discards even successfully drawn satellite tiles.
  // Keep loaded canvases through zoom and invalidate only unfinished tiles.
  layer._abortLoading=function(){
   for(const [key,tile] of Object.entries(this._tiles||{})){
    if(tile.coords.z===this._tileZoom||(tile.loaded&&tile.el.classList.contains('leaflet-tile-loaded')))continue;
    this._removeTile(key);
    this.fire('tileabort',{tile:tile.el,coords:tile.coords});
   }
  };
  layer.meteofoxAutoGeo=mode==='auto';
  layer.meteofoxTime=time;layer.meteofoxMode=mode;
  return smoothWeatherZoom(layer);
 }
 applyAutoGeoMask(tile,coords,time){
  const mask=window.MeteoFoxFogMask?.tileMask(time,coords,128,'geo',this.satOpacity);
  if(!mask||!tile)return;
  tile.style.webkitMaskImage='url("'+mask+'")';
  tile.style.maskImage='url("'+mask+'")';
  tile.style.webkitMaskSize='100% 100%';tile.style.maskSize='100% 100%';
 }
 refreshAutoMasks(){
  // GeoColour necessita de nova máscara quando muda a opacidade.
  // _tiles é a coleção de mosaicos carregados do Leaflet 1.9.
  const candidates=[this.satLayer,this.prefetchSat?.layer,...(this.transition?.layers||[])];
  for(const layer of new Set(candidates)){
   if(!layer?.meteofoxAutoGeo||!layer._tiles)continue;
   for(const entry of Object.values(layer._tiles))
    if(entry?.loaded&&entry.el&&entry.coords)
     this.applyAutoGeoMask(entry.el,entry.coords,layer.meteofoxTime);
  }
 }
 createFogOverlay(time){
  const layer=L.tileLayer.wms(WMS,{
   layers:FOG_LAYER,styles:'',format:'image/png',transparent:true,version:'1.1.1',detectRetina:false,
   time:new Date(time).toISOString(),opacity:this.satOpacity,zIndex:325,maxZoom:16,
   keepBuffer:0,updateWhenIdle:true,updateWhenZooming:false,attribution:'Fog RGB © EUMETSAT'
  });
  layer.setParams({width:512,height:512},true);
  const original=layer.getTileUrl.bind(layer);
  layer.getTileUrl=coords=>window.MeteoFoxFogMask?.tileLighting(time,coords)==='day'?BLANK_TILE:original(coords);
  layer.on('tileload',e=>{
   const url=window.MeteoFoxFogMask?.tileMask(time,e.coords,128);
   if(url&&e.tile){
    e.tile.style.webkitMaskImage='url("'+url+'")';
    e.tile.style.maskImage='url("'+url+'")';
    e.tile.style.webkitMaskSize='100% 100%';e.tile.style.maskSize='100% 100%';
   }
  });
  return smoothWeatherZoom(layer);
 }
 dropPrefetch(keep=null){
  if(this.prefetchTimer){clearTimeout(this.prefetchTimer);this.prefetchTimer=null;}
  const item=this.prefetchSat;this.prefetchSat=null;
  if(item&&item.layer!==keep&&this.map.hasLayer(item.layer))this.map.removeLayer(item.layer);
 }
 schedulePrefetch(){
  if(!this.satOn||document.hidden||this.timeline.length<2)return;
  const next=this.timeline[(this.index+1)%this.timeline.length];
  const satTime=this.nearestSat(next);
  if(satTime===null||satTime===this.satRenderedTime)return;
  if(this.prefetchSat?.time===satTime&&this.prefetchSat?.mode===this.modeForTime(satTime))return;
  this.dropPrefetch();
  this.prefetchTimer=setTimeout(()=>{
   this.prefetchTimer=null;
   if(!this.satOn||document.hidden||this.nearestSat(this.timeline[(this.index+1)%this.timeline.length])!==satTime)return;
   const layer=this.createSatLayer(satTime);
   const item={time:satTime,mode:this.modeForTime(satTime),layer,ready:false,error:false};
   this.prefetchSat=item;
   layer.on('tileerror',()=>{item.error=true;});
   layer.on('load',()=>{item.ready=!item.error;});
   layer.once('add',()=>{
    const c=layer.getContainer();if(c){c.style.transition='none';c.style.opacity='0';}
   });
   layer.addTo(this.map);
  },180);
 }
 cycleSpeed(){
  this.speedIndex=(this.speedIndex+1)%this.speeds.length;
  const value=this.speeds[this.speedIndex];
  this.speedButton.textContent='Velocidade: '+value+'×';
  this.speedButton.setAttribute('aria-label','Velocidade da animação: '+value+' vezes');
  // Aplica-se no tick seguinte. Nunca acelera artificialmente imagens ainda incompletas.
 }
 // A transição só revela novas imagens quando TODOS os mosaicos das camadas ativas
 // estiverem prontos. As imagens anteriores mantêm-se visíveis até esse instante.
 clearFades(){
  if(this.fadeTimer){clearTimeout(this.fadeTimer);this.fadeTimer=null;}
  // Se o utilizador mudar de imagem durante o fade, terminar a anterior
  // primeiro. Caso contrário a remoção da imagem antiga expõe o mapa vazio.
  for(const layer of [this.satLayer,this.fogLayer,this.radarLayer]){
   const container=layer?.getContainer?.();
   if(container){container.style.transition='none';container.style.opacity=String(layer===this.radarLayer?this.radarOpacity:this.satOpacity);}
  }
  for(const layer of this.fadeOutLayers){
   if(this.map.hasLayer(layer))this.map.removeLayer(layer);
  }
  this.fadeOutLayers=[];
 }
 cancelTransition(){
  this.clearFades();
  this.transitionSeq++;
  const job=this.transition;this.transition=null;
  if(!job)return;
  clearTimeout(job.timeout);job.abort?.();
  for(const layer of job.layers){
   layer.off('load');layer.off('tileerror');
   if(this.map.hasLayer(layer))this.map.removeLayer(layer);
  }
 }
 clearRadar(){
  this.radarEpoch++;
  for(const layer of this.radarLayers){if(this.map.hasLayer(layer))this.map.removeLayer(layer);}
  if(this.radarLayer&&this.map.hasLayer(this.radarLayer))this.map.removeLayer(this.radarLayer);
  this.radarLayers.clear();this.radarLayer=null;this.radarRenderedFrame=null;this.radarRenderedTime=null;if(!this.satLayer&&!this.liOn)this.renderedTimelineTime=null;
 }
 ensureRadarAbove(){
  // Os símbolos METAR permanecem sobre as imagens meteorológicas.
  if(this.radarLayer&&this.map.hasLayer(this.radarLayer))this.radarLayer.setZIndex(450);
 }
 // Persistent canvas grid: prepare pixels offscreen, then replace all visible
 // tile contents in one synchronous paint transaction, without replacing the layer.
 async stageFrame(time,play=null){
  this.dropPrefetch();this.cancelTransition();
  const seq=this.transitionSeq,mode=this.satMode;
  const playValid=()=>!play||(this.playing&&this.playEpoch===play.epoch&&this.timeline[play.index]===time);
  // Do not change validity while a previous zoom level is still displayed.
  // This wait also coalesces rapid gestures and does not issue tile requests.
  const deadline=performance.now()+20000;
  while(this.cameraMoving||performance.now()<this.cameraSettledAt||
       (this.satLayer?.meteofoxZoomPending?.())||
       (this.radarLayer?.meteofoxZoomPending?.())){
   if(!playValid()||seq!==this.transitionSeq||performance.now()>deadline)return false;
   await new Promise(resolve=>setTimeout(resolve,35));
  }
  if(!playValid()||seq!==this.transitionSeq)return false;
  const cameraEpoch=this.cameraEpoch;
  const satTime=this.satOn?this.nearestSat(time):null;
  const radFrame=this.radarOn?this.rainViewerAt(time):null;
  const opera=this.operaAt(time);
  if(satTime===null&&!radFrame&&!opera&&!this.liOn)return false;
  const oldSat=this.satLayer,oldRadar=this.radarLayer;
  const persistent=!!(satTime!==null&&oldSat&&this.map.hasLayer(oldSat)&&oldSat.meteofoxMode===mode&&oldSat.meteofoxViewportReady());
  const satLayer=satTime!==null?(persistent?oldSat:this.createSatLayer(satTime)):null;
  const radarUrl=radFrame?this.radarHost+radFrame.path+'/256/{z}/{x}/{y}/2/1_1.png':null;
  const reuseRadar=!!(radarUrl&&oldRadar?.meteofoxUrl===radarUrl&&this.map.hasLayer(oldRadar));
  const persistentRadar=!!(radarUrl&&!reuseRadar&&oldRadar?.meteofoxPersistentRadar&&this.map.hasLayer(oldRadar)&&oldRadar.meteofoxViewportReady());
  const radarLayer=!radarUrl?null:(reuseRadar||persistentRadar)?oldRadar:this.createRadarLayer(radarUrl);
  const fresh=[persistent?null:satLayer,(reuseRadar||persistentRadar)?null:radarLayer].filter(Boolean);
  const job={layers:fresh,timeout:null,abort:()=>{},play};this.transition=job;
  const valid=()=>this.transition===job&&seq===this.transitionSeq&&playValid();
  const mount=layer=>new Promise((resolve,reject)=>{
   let errors=0;
   layer.on('tileerror',()=>errors++);
   layer.once('error',()=>reject(Error('imagem indisponível')));
   layer.once('load',()=>errors?reject(Error('tile error')):resolve());
   layer.once('add',()=>{const c=layer.getContainer?.()||layer.getElement?.();if(c)c.style.visibility='hidden';});
   layer.addTo(this.map);
  });
  if(satLayer)satLayer.meteofoxArchiveUsed=false;
  const stagedTiles=new Set();
  const prepare=async(layer,enabled,load,size)=>{
   if(!enabled)return [];
   const tiles=Object.values(layer._tiles||{}).filter(t=>t.current&&t.coords&&t.el);
   if(!tiles.length)throw Error('No visible tiles');
   return Promise.all(tiles.map(async t=>{
    const img=await this.preparedTile(await load(t.coords),size);
    if(!valid()){this.releaseStagingTile(img);throw Error('cancelled');}
    stagedTiles.add(img);return {tile:t,img};
   }));
  };
  const sameViewport=(layer,prepared)=>{
   const current=Object.values(layer._tiles||{}).filter(t=>t.current&&t.coords&&t.el);
   return layer.meteofoxViewportReady()&&current.length===prepared.length&&current.every(t=>prepared.some(p=>p.tile===t));
  };
  const commitTiles=(layer,prepared,size)=>{
   for(const [key,tile] of Object.entries(layer._tiles))if(!tile.current)layer._removeTile(key);
   for(const p of prepared){const ctx=p.tile.el.getContext('2d');ctx.globalCompositeOperation='copy';ctx.drawImage(p.img,0,0,size,size);ctx.globalCompositeOperation='source-over';}
  };
  try{
   const [prepared,preparedRadar]=await Promise.race([
    Promise.all([prepare(satLayer,persistent,coords=>this.satelliteTile(satLayer,coords,satTime),512),
      prepare(radarLayer,persistentRadar,coords=>this.radarTile(radarLayer,coords,radarUrl),256),...fresh.map(mount)]),
    new Promise((_,reject)=>{job.timeout=setTimeout(()=>reject(Error('timeout')),20000);job.abort=()=>reject(Error('cancelled'));})
   ]);
   clearTimeout(job.timeout);
   if(play&&performance.now()<play.due)await new Promise((resolve,reject)=>{
    job.timeout=setTimeout(resolve,Math.max(0,play.due-performance.now()));
    job.abort=()=>reject(Error('cancelled'));
   });
   clearTimeout(job.timeout);
   if(!valid())return false;
   if(cameraEpoch!==this.cameraEpoch||this.cameraMoving)throw Error('Viewport changed');
   // Validate BOTH viewports before changing any displayed pixels. The two
   // products and their UTC label still commit together, with no intermediate wait.
   if(persistent&&!sameViewport(satLayer,prepared)||persistentRadar&&!sameViewport(radarLayer,preparedRadar))throw Error('Viewport changed');
   if(persistent){
    commitTiles(satLayer,prepared,512);
    satLayer.meteofoxTime=satTime;satLayer.wmsParams.time=new Date(satTime).toISOString().replace('.000Z','Z');
   }
   if(persistentRadar){
    commitTiles(radarLayer,preparedRadar,256);
    radarLayer.meteofoxUrl=radarUrl;radarLayer._url=radarUrl;
   }
   for(const layer of fresh){const c=layer.getContainer?.()||layer.getElement?.();if(c){for(const tile of c.querySelectorAll('.leaflet-tile')){tile.style.setProperty('transition','none','important');tile.style.setProperty('opacity','1','important');}c.style.visibility='visible';}}
   if(oldSat&&oldSat!==satLayer&&this.map.hasLayer(oldSat))this.map.removeLayer(oldSat);
   if(oldRadar&&oldRadar!==radarLayer&&this.map.hasLayer(oldRadar))this.map.removeLayer(oldRadar);
   this.radarLayers.clear();if(radarLayer)this.radarLayers.add(radarLayer);
   this.satLayer=satLayer;this.radarLayer=radarLayer;this.radarRenderedTime=radarLayer?Number(radFrame.time)*1000:null;this.fogLayer=null;this.satRenderedTime=satTime;this.satRenderedMode=mode;
   this.radarRenderedFrame=radFrame;this.renderedTimelineTime=time;
   if(play){this.index=play.index;this.slider.value=String(play.index);}
   this.transition=null;this.syncSatelliteBorders();
   const lightning=this.syncLightning();
   this.observationChanged();
   const info=[];if(satLayer)info.push((mode==='oca'?'Cloud Type Modified':mode==='fog'?'RGB Fog':'GeoColour RGB')+' · '+fmt(satTime)+' · idade '+Math.max(0,Math.round((Date.now()-satTime)/60000))+' min');
   if(this.radarOn){
    info.push('RainViewer · '+(radFrame?fmt(radFrame.time*1000):'—'));
    info.push('OPERA · '+(opera?fmt(opera.rateEnd):'—'));
   }
   this.state(info.length?info.join(' · ')+' · '+(satLayer?.meteofoxArchiveUsed?'Arquivo MeteoFox / WMS':'carregado'):'Descargas · '+fmt(time));
   // With the optional LI overlay active, serialize its existing requests too.
   // Slow lightning data must not start a backlog as playback gets faster.
   if(play&&this.liOn)await lightning;
   return playValid();
  }catch(e){
   clearTimeout(job.timeout);if(!valid())return false;
   for(const layer of fresh)if(this.map.hasLayer(layer))this.map.removeLayer(layer);
   this.transition=null;
   if(e.message==='Viewport changed'&&(play?playValid():this.timeline[this.index]===time))return this.stageFrame(time,play);
   this.state('Imagem anterior mantida · '+e.message);return false;
  }finally{for(const image of stagedTiles)this.releaseStagingTile(image);}
 }
 select(i){
  if(this.playing)this.stop();
  if(!this.timeline.length)return Promise.resolve(false);
  this.index=Math.max(0,Math.min(this.timeline.length-1,i));
  this.slider.value=String(this.index);
  const time=this.timeline[this.index];
  this.onTimelineChange?.(); // seek thumb moves immediately; observations belong to the displayed frame
  const pending=this.stageFrame(time),seq=this.transitionSeq;
  return pending.then(ok=>{
   if(!ok&&seq===this.transitionSeq&&this.timeline[this.index]===time){
    const previous=this.timeline.indexOf(this.renderedTimelineTime);
    if(previous>=0){this.index=previous;this.slider.value=String(previous);}
    this.onTimelineChange?.();
   }
   return ok;
  });
 }
 stop(){
  this.playing=false;this.playEpoch=(this.playEpoch||0)+1;this.tileWarmEpoch++;
  if(this.transition?.play)this.cancelTransition();
  this.dropPrefetch();
  if(this.frameTimeout){clearTimeout(this.frameTimeout);this.frameTimeout=null;}
  this.play.textContent='▶ Animar';
 }
 togglePlay(){
  if(this.playing){this.stop();return;}
  if(!this.timeline.length)return;
  this.playing=true;this.play.textContent='Ⅱ Pausar';
  const epoch=this.playEpoch=(this.playEpoch||0)+1;
  const tick=async()=>{
   while(this.playing&&this.playEpoch===epoch&&!document.hidden&&this.timeline.length>1){
    const index=(this.index+1)%this.timeline.length,time=this.timeline[index];
    const due=performance.now()+Math.round(300/this.speeds[this.speedIndex]);
    const ok=await this.stageFrame(time,{epoch,index,due});
    if(!this.playing||this.playEpoch!==epoch)return;
    if(!ok){this.stop();return;} // do not silently skip a failed validity
    // Yield to the browser between commits, including when a slow load exceeded the target.
    await new Promise(resolve=>requestAnimationFrame(resolve));
   }
   if(this.playEpoch===epoch)this.stop();
  };
  void tick();
 }

}
window.MeteoFoxSatellite=MeteoFoxSatellite;
})();
