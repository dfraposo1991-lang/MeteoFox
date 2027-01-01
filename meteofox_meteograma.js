/* MeteoFox · desenho do meteograma a partir dos prazos e do ciclo de previsão recebidos. */
(function () {
'use strict';
var svgNS='http://www.w3.org/2000/svg', rows=[], region='', active=0, expanded=false, previousFocus=null;
var $=function(id){return document.getElementById(id);};
// The map and Síntese read the same already-published ECMWF grids.
async function nativeOverview(lat,lon,continental,ru,{signal,onProgress,extraPoints=[],onFirst}){
 const requests=new Map();
 async function get(file){
  if(requests.has(file))return requests.get(file);
  const task=(async()=>{
  const requestSignal=AbortSignal.any([signal,AbortSignal.timeout(6000)]);
  const response=await fetch('./'+file,{cache:'no-store',signal:requestSignal});
  if(!response.ok)throw Error(file);
  return response.json();
  })();requests.set(file,task);return task;
 }
 const products=['rain','gust','temperature','cloud_rgb','snow'];
 const indexes={};
 await Promise.all(['A','B'].flatMap(region=>products.filter(p=>region==='A'||(continental&&p!=='snow')).map(async p=>{try{indexes[region+p]=await get('forecast_'+region+'_'+p+'_index.json')}catch{}})));
 signal.throwIfAborted();
 const available=Object.values(indexes).filter(i=>Array.isArray(i.frames)&&Number.isFinite(Date.parse(i.run_utc)));
 const cycle=Math.max(...available.map(i=>Date.parse(i.run_utc)));if(!Number.isFinite(cycle))throw Error('Grelha ECMWF indisponível');
 const base={run_utc:new Date(cycle).toISOString(),frames:Array.from({length:30},(_,i)=>({step:6+i*3,valid_utc:new Date(cycle+(6+i*3)*3600000).toISOString()}))};
 requests.clear();
 async function sample(region,p,step,point){
  const {lat,lon}=point;
  const idx=indexes[region+p];if(!idx||Date.parse(idx.run_utc)!==cycle)return null;
  const meta=idx.frames.find(f=>f.step===step);if(!meta)return null;
  try{const d=await get(meta.file),f=d.frame;if(Date.parse(d.run_utc)!==cycle||Date.parse(f.valid_utc)!==cycle+step*3600000||f.step!==step||f.resolution!==(region==='A'?.25:.1))return null;
   if(lon<f.x[0]||lon>f.x.at(-1)||lat<f.y[0]||lat>f.y.at(-1))return null;
   const i=f.x.reduce((a,v,j)=>Math.abs(v-lon)<Math.abs(f.x[a]-lon)?j:a,0),j=f.y.reduce((a,v,k)=>Math.abs(v-lat)<Math.abs(f.y[a]-lat)?k:a,0);
   const keys=p==='gust'?['gust','u','v']:p==='cloud_rgb'?['hcc','mcc','lcc']:[p];
   const out=Object.fromEntries(keys.map(k=>[k,f[k]?.[j]?.[i]]));return Object.values(out).some(Number.isFinite)?out:null;
  }catch{return null}
 }
 async function makeRow(meta,point={lat,lon},local=continental){
  const {lat,lon}=point;
  const rainARequest=sample('A','rain',meta.step,point);
  const vals=await Promise.all(products.map(async p=>(local&&meta.step<=54&&p!=='snow'?await sample('B',p,meta.step,point):null)||
   (p==='rain'?await rainARequest:await sample('A',p,meta.step,point))));
  if(vals.every(value=>!value))return null;
  const v=Object.assign({},...vals.filter(Boolean)),n=[v.lcc,v.mcc,v.hcc].every(Number.isFinite)?100*(1-(1-v.lcc/100)*(1-v.mcc/100)*(1-v.hcc/100)):null;
  const rainA=await rainARequest;
  const frac=Number.isFinite(v.snow)&&rainA?.rain>0?Math.max(0,Math.min(1,v.snow/rainA.rain)):v.snow===0&&rainA?.rain===0?0:null;
  const snow=frac===null||!Number.isFinite(v.rain)?null:v.rain*frac;
  const date=new Date(meta.valid_utc),rad=Math.PI/180,day=Math.floor((date-Date.UTC(date.getUTCFullYear(),0,1))/86400000)+1,decl=23.44*Math.sin(2*Math.PI*(284+day)/365)*rad,ha=(date.getUTCHours()+date.getUTCMinutes()/60+lon/15-12)*15*rad;
  const night=Math.sin(lat*rad)*Math.sin(decl)+Math.cos(lat*rad)*Math.cos(decl)*Math.cos(ha)<0;
  const icon=Number.isFinite(snow)&&snow>=.1?(frac>.9?'❄️':frac>=.1?'🌨️':n>=85?'🌧️':'🌦️'):v.rain>=.3?(n>=85?'🌧️':'🌦️'):v.hcc>=75&&v.mcc<=25&&v.lcc<=25?'🌤️':n>=85?'☁️':n>=55?'⛅':n>=25?'🌤️':'☀️';
  const sky=n===null?null:n>=85?'overcast':v.hcc>=75&&v.mcc<=25&&v.lcc<=25?'high':n>=55?'partly':n>=25?'little':'clear';
  const wind=[v.u,v.v].every(Number.isFinite)?Math.hypot(v.u,v.v)*1.9438444924406:null;
  return {run_utc:base.run_utc,step_h:meta.step,valid_utc:meta.valid_utc,temp_c:v.temperature,cloud_percent:n,rain_3h_mm:v.rain,snow_3h_mm:snow,liquid_3h_mm:snow===null?null:Math.max(0,v.rain-snow),wind_kt:wind===null?null:wind*(ru?1.852:1),gust_kt:Number.isFinite(v.gust)?v.gust*(ru?1.852:1):null,wind_dir_deg:wind===null?null:(Math.atan2(-v.u,-v.v)*180/Math.PI+360)%360,icon:n===null?null:icon,night,sky};
 }
 const now=Date.now();
 const frames=base.frames.filter(frame=>Date.parse(frame.valid_utc)>now);
 const rows=[];let firstSent=false;
 const batchSize=4;
 for(let offset=0;offset<frames.length;offset+=batchSize){
  const batch=await Promise.all(frames.slice(offset,offset+batchSize).map(meta=>makeRow(meta)));
  signal.throwIfAborted();
  rows.push(...batch.filter(Boolean));
  if(rows.length)onProgress(rows.slice(),offset+batchSize<frames.length);
  if(!firstSent&&onFirst){
   const first=batch.find(Boolean);
   if(first){firstSent=true;const meta=base.frames.find(f=>f.step===first.step_h);
    // All island cards sample these exact same Area A frame promises, not additional cycles.
    const extra=await Promise.all(extraPoints.map(point=>makeRow(meta,point,false)));
    signal.throwIfAborted();onFirst(first,extra);
   }
  }
  requests.clear();
 }
 if(!rows.length)throw Error('Sem prazos disponíveis');
 return rows;
}
// Published cloud profile already contains the surface RH (T2m and Td2m).
// Retain only the first level, not the complete profile or an extra meteorological collection.
let surfaceCache=null;
async function nativeSurfaceHumidity(lat,lon,row,signal){
 signal.throwIfAborted();
 const cycle=Date.parse(row?.run_utc),valid=Date.parse(row?.valid_utc),step=row?.step_h;
 if(!Number.isFinite(cycle)||valid!==cycle+step*3600000||!Number.isInteger(step))return null;
 const key=cycle+':'+step;
 if(surfaceCache?.key!==key){
  const get=async file=>{const response=await fetch('./'+file,{cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])});if(!response.ok)throw Error('Perfil indisponível');return response.json();};
  const idx=await get('forecast_A_cloud_profile_index.json');if(Date.parse(idx.run_utc)!==cycle)return null;
  const meta=idx.frames?.find(f=>f.step===step&&Date.parse(f.valid_utc)===valid);if(!meta||meta.file!==`forecast_A_cloud_profile_${String(step).padStart(3,'0')}.json`)return null;
  const data=await get(meta.file),f=data.frame;
  if(Date.parse(data.run_utc)!==cycle||!f||f.step!==step||Date.parse(f.valid_utc)!==valid||f.resolution!==.25||f.profile_format!==1||!Number.isInteger(f.levels)||f.levels<1||!Array.isArray(f.x)||!Array.isArray(f.y))return null;
  const n=f.x.length*f.y.length;if(!n||n>100000||typeof f.profile!=='string'||typeof f.thermodynamics!=='string'||f.profile.length!==4*Math.ceil(2*n*f.levels/3)||f.thermodynamics.length!==4*Math.ceil(3*n*f.levels/3))return null;
  const bytes=(value,length)=>atob(value.slice(0,4*Math.ceil(length/3)));
  const profile=bytes(f.profile,n*2),thermo=bytes(f.thermodynamics,n*3);
  signal.throwIfAborted();surfaceCache={key,x:f.x,y:f.y,profile,thermo};
 }
 const {x,y,profile,thermo}=surfaceCache;if(lon<x[0]||lon>x.at(-1)||lat<y[0]||lat>y.at(-1))return null;
 const ix=x.reduce((a,v,i)=>Math.abs(v-lon)<Math.abs(x[a]-lon)?i:a,0),iy=y.reduce((a,v,i)=>Math.abs(v-lat)<Math.abs(y[a]-lat)?i:a,0),j=iy*x.length+ix;
 const word=profile.charCodeAt(2*j)|(profile.charCodeAt(2*j+1)<<8),rh=thermo.charCodeAt(3*j+2);
 return (word&2047)&&Number.isFinite(rh)&&rh>=0&&rh<=100?rh:null;
}
var pointRequest=null,annualForecastPoint=null;
function node(tag,attrs,value){var el=document.createElementNS(svgNS,tag);Object.keys(attrs||{}).forEach(function(k){el.setAttribute(k,attrs[k]);});if(value!==undefined)el.textContent=value;return el;}
function add(parent,tag,attrs,value){var el=node(tag,attrs,value);parent.appendChild(el);return el;}
function txt(svg,value,x,y,size,color,weight,anchor){return add(svg,'text',{x:x,y:y,'font-family':'Inter,system-ui,sans-serif','font-size':size||13,fill:color||'#26374b','font-weight':weight||500,'text-anchor':anchor||'start'},value);}
function fmtValue(v,d){return Number.isFinite(v)?v.toFixed(d):'—';}
function dateOf(row){return new Date(row.valid_utc);}
function isRussian(){return region==='Валенсия';}
function windUnit(){return isRussian()?'км/ч':'kt';}
function dayName(d){return d.toLocaleDateString(isRussian()?'ru-RU':(window.MeteoFoxLanguage?.locale??'pt-PT'),{timeZone:'UTC',weekday:'short',day:'numeric',month:'short'});}
function hour(d){return d.toLocaleTimeString((window.MeteoFoxLanguage?.locale??'pt-PT'),{timeZone:'UTC',hour:'2-digit',hourCycle:'h23'}).slice(0,2)+'h';}
// Use the same selective thunderstorm display as the map, with V26 fallback.
// No regional-warning inference, no added model collections, exact validity.
var thunderData=null,thunderRequest=null,thunderChecked=0,forecastSerial=0,thunderTimes=new Map(),thunderSource=null;
const THUNDER_GRID={lon0:-49,lat0:22.5,resolution:.25,nx:273,ny:113};
function thunderGrid(bounds){
 if(bounds===undefined||JSON.stringify(bounds)===JSON.stringify([-49,19,22.5,50.5]))return THUNDER_GRID;
 if(JSON.stringify(bounds)===JSON.stringify([-49,25,22.5,65]))return {...THUNDER_GRID,nx:297,ny:171};
 if(JSON.stringify(bounds)===JSON.stringify([-49,30,17,65]))return {...THUNDER_GRID,lat0:17,nx:317,ny:193};
 return null;
}
const THUNDER_HOUR=3600000,THUNDER_CACHE_MS=300000;
// The exact four categories used by Potencial de Trovoada on the map.
const THUNDER_LEVELS=[25,45,65,85];
const THUNDER_LABELS={
 pt:['Potencial de Trovoada','Moderado','Elevado','Muito elevado','Extremo'],
 en:['Thunderstorm potential','Moderate','High','Very high','Extreme'],
 es:['Potencial de tormenta','Moderado','Alto','Muy alto','Extremo'],
 fr:['Potentiel orageux','Modéré','Élevé','Très élevé','Extrême'],
 de:['Gewitterpotenzial','Mäßig','Hoch','Sehr hoch','Extrem'],
 it:['Potenziale temporalesco','Moderato','Elevato','Molto elevato','Estremo'],
 ru:['Грозовой потенциал','Умеренный','Высокий','Очень высокий','Экстремальный'],
 uk:['Грозовий потенціал','Помірний','Високий','Дуже високий','Екстремальний'],
 zh:['雷暴潜势','中等','高','很高','极高']
};
function thunderDescription(level){
 const language=isRussian()?'ru':String(window.MeteoFoxLanguage?.locale??'pt').split('-')[0];
 const labels=THUNDER_LABELS[language]||THUNDER_LABELS.en;
 return labels[0]+': '+labels[level+1];
}
function thunderCohort(payload){
 if(![26,30].includes(payload?.version)||payload.models?.join(',')!=='ifs,gfs,icon')return null;
 const runs=['ifs','gfs','icon'].map(m=>Date.parse(payload.runs?.[m]));
 const reference=Date.parse(payload.run_utc),spread=reference-Math.min(...runs);
 if(runs.some(t=>!Number.isFinite(t)||t%(6*THUNDER_HOUR))||reference!==Math.max(...runs)||spread>6*THUNDER_HOUR)return null;
 const grid=thunderGrid(payload.bounds);
 return grid?{ifs:runs[0],reference,runs,count:spread?14:16,grid}:null;
}
function decodeProductThunder(payload){
 const data=thunderCohort(payload),n=data?.grid.nx*data?.grid.ny;
 if(!data||!Array.isArray(payload.frames)||payload.frames.length!==data.count)return null;
 const combined=payload.version===30;
 if(combined&&(JSON.stringify(payload.bounds)!=='[-49,30,17,65]'||payload.conv_version!=='C8'||
    payload.thunder_version!=='A+B selective + ICON-EU'||payload.icon_eu_run!==payload.runs?.icon||
    !/^[a-f0-9]{64}$/.test(payload.rain_digest)||! /^[a-f0-9]{64}$/.test(payload.source_signature)||
    payload.cloud_profile_mask_version!==1||payload.point_thunder3h_version!==1))return null;
 const frames=new Map();
 try{
  for(const [i,f] of payload.frames.entries()){
   const step=9+i*3,stamp=data.reference+step*THUNDER_HOUR;
   if(f.step!==step||f.valid_utc!==undefined&&Date.parse(f.valid_utc)!==stamp)return null;
   // Validate the same product envelope as the map; retain only the thunder
   // grid as compact bytes so the Síntese does not allocate two decoded grids.
   const raw=atob(f.tcucb),other=atob(f.k_index);
   if(raw.length!==n||other.length!==n||/[^\x00-\x64]/.test(raw)||/[^\x00-\x64]/.test(other))return null;
   if(combined){
    if(!['A+B selective','A+B selective + ICON-EU','V26:missing_previous'].includes(f.source))return null;
    for(const key of ['cloud_profile_mask','point_thunder3h']){
     const mask=atob(f[key]);
     if(mask.length!==Math.ceil(n/8)||n%8&&(mask.charCodeAt(mask.length-1)>>(n%8)))return null;
    }
   }
   frames.set(stamp,{tcucbRaw:raw,grid:data.grid});
  }
 }catch{return null;}
 return {...data,frames,cohort:{bounds:payload.bounds,run_utc:payload.run_utc,runs:payload.runs},revision:combined?payload.source_signature:null,combined};
}
function decodeSelectiveThunder(payload,base){
 const c=base?.cohort;
 if(!c||payload?.version!==1||payload.base_version!==26||payload.run_utc!==c.run_utc||
    payload.models?.join(',')!=='ifs,gfs,icon'||JSON.stringify(payload.bounds)!==JSON.stringify(c.bounds)||
    ['ifs','gfs','icon'].some(m=>payload.runs?.[m]!==c.runs?.[m])||payload.icon_eu_run!==c.runs?.icon||
    !/^[a-f0-9]{64}$/.test(payload.source_signature)||payload.frames?.length!==base.count)return null;
 const frames=new Map(),n=base.grid.nx*base.grid.ny;
 try{
  for(const [i,p] of payload.frames.entries()){
   const step=9+i*3,stamp=base.reference+step*THUNDER_HOUR,previous=base.frames.get(stamp)?.tcucbRaw,raw=atob(p.tcucb);
   if(p.step!==step||raw.length!==n||previous?.length!==n||/[^\x00-\x64]/.test(raw)||
      !['V26:missing_previous','V26:error','A+B','A+B selective','A+B + ICON-EU','A+B selective + ICON-EU'].includes(p.source))return null;
   for(let j=0;j<n;j++){
    const a=raw.charCodeAt(j),b=previous.charCodeAt(j);
    if(a<b||(p.source.startsWith('V26:')&&a!==b))return null;
   }
   frames.set(stamp,{tcucbRaw:raw,grid:base.grid});
  }
 }catch{return null;}
 return {...base,frames,revision:payload.source_signature};
}
function thunderFromMapPair(pair){
 const data=thunderCohort(pair?.cohort);
 if(!data||!Array.isArray(pair.frames)||pair.frames.length!==data.count)return null;
 const frames=new Map();
 for(const [i,f] of pair.frames.entries()){
  const step=9+i*3,stamp=data.reference+step*THUNDER_HOUR;
  if(f.step!==step||Date.parse(f.valid_utc)!==stamp||f.tcucb?.length!==data.grid.ny||!f.tcucb.every(r=>r.length===data.grid.nx))return null;
  frames.set(stamp,{...f,grid:data.grid});
 }
 return {...data,frames,revision:pair.thunderRevision??null,combined:pair.combined===true};
}
function thunderCoordinates(point,g=THUNDER_GRID){
 const lon=point?.lon??point?.lng,lat=point?.lat;
 if(!Number.isFinite(lat)||!Number.isFinite(lon))return null;
 const x=(lon-g.lon0)/g.resolution,y=(lat-g.lat0)/g.resolution;
 if(x<0||y<0||x>g.nx-1||y>g.ny-1)return null;
 return {x,y};
}
// One interpolation function for both the map popup and meteogram.
// Bilinear, on the full native Area A cell, identical to the existing map.
function thunderPotential(frame,point){
 const g=frame?.grid||THUNDER_GRID,xy=thunderCoordinates(point,g);
 if(!frame||!xy)return null;
 const {x,y}=xy,i=Math.min(g.nx-2,Math.floor(x)),j=Math.min(g.ny-2,Math.floor(y));
 const s=x-i,t=y-j,read=(a,b)=>typeof frame.tcucbRaw==='string'?frame.tcucbRaw.charCodeAt(b*g.nx+a):frame.tcucb?.[b]?.[a];
 const a=read(i,j),b=read(i+1,j),d=read(i,j+1),e=read(i+1,j+1);
 if(![a,b,d,e].every(v=>Number.isFinite(v)&&v>=0&&v<=100))return null;
 return (a+(b-a)*s)*(1-t)+(d+(e-d)*s)*t;
}
// During a normal transition, the latest complete V26 cohort can have a
// reference cycle matching IFS while one contributor is still six hours older.
// Sample only exact published validities of that same cohort; never extrapolate.
function thunderRunMatches(contributor,reference,run){
 return [contributor,reference,run].every(Number.isFinite)&&
  (run===contributor||(reference===run&&run-contributor===6*THUNDER_HOUR));
}
function localThunderTimes(data,point,records){
 const times=new Map();
 if(!data||!thunderCoordinates(point,data.grid))return times;
 for(const row of records){
  const valid=Date.parse(row.valid_utc),run=Date.parse(row.run_utc),step=row.step_h;
  if(!thunderRunMatches(data.ifs,data.reference,run)||!Number.isInteger(step)||step%3||step<9||step>54||valid!==run+step*THUNDER_HOUR)continue;
  const value=thunderPotential(data.frames.get(valid),point);
  if(value===null)continue;
  let level=-1;
  for(let i=0;i<THUNDER_LEVELS.length;i++)if(value>=THUNDER_LEVELS[i])level=i;
  if(level>=0)times.set(valid,level);
 }
 return times;
}
function loadSummaryThunder(){
 if(thunderRequest)return thunderRequest;
 if(!thunderSource&&Date.now()-thunderChecked<THUNDER_CACHE_MS)return Promise.resolve(thunderData);
 thunderChecked=Date.now();
 // On the map, reuse convectionPair() and its existing request/cache. On the
 // Síntese, retrieve that exact same already-published product once, not per hour.
 const request=name=>fetch('https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/meteofox-auto-v16d-data/'+name,{
  cache:'no-cache',signal:AbortSignal.timeout(20000)
 }).then(async r=>{if(!r.ok)throw Error(name);return r.json();});
 const requested=thunderSource?Promise.resolve().then(thunderSource).then(thunderFromMapPair):
  request('convection-thunder-v30.json')
   .then(raw=>{const next=decodeProductThunder(raw);if(!next?.combined)throw Error('Conjunto combinado inválido');return next;})
   .catch(err=>{
    if(thunderData?.combined)throw err;
    return Promise.all([request('convection-v26.json'),request('thunder-selective-eu.json').catch(()=>null)])
     .then(([raw,side])=>{const base=decodeProductThunder(raw);return decodeSelectiveThunder(side,base)||base;});
   });
 thunderRequest=requested.then(next=>{
  if(next&&(!thunderData||next.runs.every((t,i)=>t>=thunderData.runs[i])&&
     (next.runs.some((t,i)=>t>thunderData.runs[i])||next.revision||!thunderData.revision)))thunderData=next;
  return thunderData;
 }).catch(()=>thunderData).finally(()=>{thunderRequest=null;});
 return thunderRequest;
}
function refreshSummaryThunder(serial,point){
 if(!thunderCoordinates(point,{...THUNDER_GRID,lat0:17,nx:317,ny:193}))return;
 loadSummaryThunder().then(data=>{
  if(serial!==forecastSerial||!rows.length)return;
  const next=localThunderTimes(data,point,rows);
  if(next.size===thunderTimes.size&&[...next].every(([t,level])=>thunderTimes.get(t)===level))return;
  thunderTimes=next;
  draw('meteoSmallSvg',true);
  if(expanded)select(active);
 });
}
function cloudIcon(cover,rain){if(rain>=0.3&&cover>=45)return '🌧';if(cover>=85)return '☁';if(cover>=55)return '☁';if(cover>=25)return '⛅';return '☀';}
function draw(target,compact){
 var svg=$(target);if(!svg||!rows.length)return;
 svg.replaceChildren();
 var col=42, left=170, top=33, width=left+col*rows.length+10, height=420;
 svg.setAttribute('viewBox','0 0 '+width+' '+height);
 svg.setAttribute('role','img');
 add(svg,'rect',{x:0,y:0,width:width,height:height,rx:10,fill:'#ffffff'});
 var boundaries=[0,33,70,127,275,315,350,385,419];
 boundaries.forEach(function(y){add(svg,'line',{x1:0,x2:width,y1:y,y2:y,stroke:'#d9e2ea','stroke-width':1});});
 for(var i=0;i<=rows.length;i++)add(svg,'line',{x1:left+i*col,x2:left+i*col,y1:33,y2:419,stroke:'#e2e8f0','stroke-width':0.8});
 txt(svg,isRussian()?'Время UTC':'Hora UTC',12,56,13,'#475569');
 txt(svg,isRussian()?'Облачность':'Nuvens',12,107,16,'#243447',600);
 txt(svg,isRussian()?'Осадки':'Precipitação',12,193,15,'#243447',600);
 txt(svg,'(mm/3 h)',12,212,12,'#667788');
 txt(svg,isRussian()?'Температура (°C)':'Temperatura (°C)',12,303,14,'#26374b',600);
 txt(svg,isRussian()?'Направление ветра':'Direção do vento',12,338,13,'#26374b',600);
 txt(svg,isRussian()?'Ветер (км/ч)':'Vento médio (kt)',12,373,13,'#26374b',600);
 txt(svg,isRussian()?'Порывы (км/ч)':'Rajadas (kt)',12,408,14,'#26374b',600);
 var groups=[],key='';
 rows.forEach(function(r,i){var d=dateOf(r),k=r.valid_utc.slice(0,10);if(k!==key){groups.push({start:i,n:1,date:d});key=k;}else groups[groups.length-1].n++;});
 groups.forEach(function(g,j){
  var x=left+g.start*col;
  add(svg,'rect',{x:x,y:0,width:g.n*col,height:33,fill:j%2?'#f1f5f9':'#f8fafc',stroke:'#dde5ec'});
  txt(svg,dayName(g.date),x+g.n*col/2,22,14,'#26374b',700,'middle');
  add(svg,'line',{x1:x,x2:x,y1:33,y2:419,stroke:'#c5d2df','stroke-width':1.5});
 });
 var rainScale=Math.max(1,Math.ceil(Math.max.apply(null,rows.map(function(r){return Number(r.rain_3h_mm)||0;}))*2)/2);
 for(var j=0;j<=4;j++){
  var y=266-j*124/4, val=rainScale*j/4;
  add(svg,'line',{x1:left,x2:width,y1:y,y2:y,stroke:'#d2dce7','stroke-dasharray':'3 5'});
  txt(svg,val.toFixed(1),left-8,y+4,11,'#4f6477',400,'end');
 }
 rows.forEach(function(r,i){
  var x=left+i*col, mid=x+col/2, d=dateOf(r), precip=Math.max(0,Number(r.rain_3h_mm)||0), cover=Math.max(0,Number(r.cloud_percent)||0);
  txt(svg,hour(d),mid,55,13,'#26374b',500,'middle');
  if(thunderTimes.has(d.getTime())){
   const level=thunderTimes.get(d.getTime()),label=thunderDescription(level);
   const symbol=add(svg,'g',{'data-mf-thunder':'1','data-mf-thunder-level':String(level+1),'aria-label':label,role:'img'});
   add(symbol,'title',{},label);
   // Match the native SVG weather icons rather than relying on an emoji font.
   const storm=add(symbol,'g',{transform:'translate('+(mid-17)+' 78) scale(.43)'});
   add(storm,'path',{d:'M11 55 C-1 55 -1 36 15 34 C18 16 42 13 51 31 C72 24 83 54 65 55 Z',fill:'#71879d',stroke:'#60788e','stroke-width':2});
   add(storm,'path',{d:'M40 43 L29 62 H41 L35 83 L58 55 H44 L52 43 Z',fill:'#ffc83d',stroke:'#b87a0a','stroke-width':2,'stroke-linejoin':'round'});
   add(storm,'path',{d:'M15 61 l-5 12 M67 61 l-5 12',stroke:'#3889cf','stroke-width':4,'stroke-linecap':'round'});
  }else if(r.sky){
   var group=add(svg,'g',{transform:'translate('+(mid-17)+' 78) scale(.43)'});
   if(r.sky!=='overcast'){
    if(r.night)add(group,'path',{d:'M48 9 C15 4 5 41 22 58 C36 73 58 66 66 47 C34 55 25 25 48 9Z',fill:'#77b7f5',stroke:'#3d79bb','stroke-width':2});
    else{add(group,'circle',{cx:36,cy:34,r:23,fill:'#ffc83d',stroke:'#ef9a16','stroke-width':3});for(var k=0;k<8;k++){var a=k*Math.PI/4;add(group,'line',{x1:36+28*Math.cos(a),y1:34+28*Math.sin(a),x2:36+34*Math.cos(a),y2:34+34*Math.sin(a),stroke:'#efb329','stroke-width':4,'stroke-linecap':'round'});}}
   }
   if(r.sky==='high'){add(group,'path',{d:'M5 45 Q30 28 75 40 M12 56 Q40 40 77 48',fill:'none',stroke:'#b4c5d5','stroke-width':5,'stroke-linecap':'round'});}
   else if(r.sky!=='clear'||precip>=.3){add(group,'path',{d:'M15 63 C0 63 0 42 17 40 C18 23 43 20 50 38 C72 31 84 62 65 63 Z',fill:r.sky==='overcast'?'#9caec0':'#e6eef5',stroke:'#a0b4c7','stroke-width':2});}
   if(Number.isFinite(r.snow_3h_mm)&&r.snow_3h_mm>=.1)txt(group,'❄',45,83,24,'#438bc8',600,'middle');
   if(precip>=.3&&Number.isFinite(r.snow_3h_mm)&&!(Number.isFinite(r.snow_3h_mm)&&r.snow_3h_mm>=.1&&r.liquid_3h_mm<.1))add(group,'path',{d:'M20 68 l-5 12 M36 68 l-5 12 M62 68 l-5 12',stroke:'#3889cf','stroke-width':4,'stroke-linecap':'round'});
  }else txt(svg,Number.isFinite(r.cloud_percent)?(r.icon||cloudIcon(cover,precip)):'—',mid,107,23,'#d3eaf4',500,'middle');
  var snow=Number.isFinite(r.snow_3h_mm)&&r.snow_3h_mm>=.1?r.snow_3h_mm:0, liquid=snow?Math.max(0,precip-snow):precip;
  if(snow&&liquid<.1)liquid=0;
  var bar=liquid/rainScale*124, sb=snow/rainScale*124;
  if(liquid>0)add(svg,'rect',{x:x+6,y:266-Math.max(2,bar),width:col-12,height:Math.max(2,bar),rx:2,fill:Number.isFinite(r.snow_3h_mm)?'#3797ec':'#94a3b8'});
  if(snow>0){add(svg,'rect',{x:x+6,y:266-bar-Math.max(2,sb),width:col-12,height:Math.max(2,sb),rx:2,fill:'#b9dff5'});txt(svg,'❄ '+snow.toFixed(1),mid,Math.max(125,260-bar-sb),10,'#24577b',600,'middle');}
  if(!Number.isFinite(r.rain_3h_mm))txt(svg,'—',mid,210,15,'#8794a3',500,'middle');
  else if(precip>0&&!Number.isFinite(r.snow_3h_mm))txt(svg,'?',mid,Math.max(145,260-bar),11,'#64748b',600,'middle');
  txt(svg,Number.isFinite(r.temp_c)?Math.round(r.temp_c)+'°':'—',mid,303,16,'#a15b10',700,'middle');
  var degrees=Number(r.wind_dir_deg)||0;
  // Seta orientada para onde o vento sopra (180° oposto à direção meteorológica de origem).
  txt(svg,Number.isFinite(r.wind_dir_deg)?'↑':'—',mid,340,25,'#1a567b',700,'middle').setAttribute('transform','rotate('+((degrees+180)%360)+' '+mid+' 333)');
  txt(svg,fmtValue(r.wind_kt,0),mid,373,15,'#26374b',600,'middle');
  const gustLabel=Number.isFinite(r.gust_kt)?'G'+fmtValue(r.gust_kt,0):'—';
  txt(svg,gustLabel,mid,408,Math.min(15,50/gustLabel.length),'#9b4e13',700,'middle');
  if(!compact&&active===i)add(svg,'rect',{'data-mf-selected':'1',x:x+1,y:33,width:col-2,height:385,rx:3,fill:'#dbeafe','fill-opacity':0.45,stroke:'#356d9b','stroke-width':1.5,'pointer-events':'none'});
  if(!compact){var hit=add(svg,'rect',{x:x,y:33,width:col,height:385,fill:'transparent',style:'cursor:pointer'});hit.addEventListener('click',function(){select(i);});}
 });
}
// Fit the single-line header and two-line details without truncating values.
// A small bounded measurement runs once per animation-frame after text/size
// changes, never during the forecast renderer's worker or normal data RUN.
let meteoLayoutFrame=0;
function fitLayout(){
 if(meteoLayoutFrame)return;
 meteoLayoutFrame=requestAnimationFrame(()=>{
  meteoLayoutFrame=0;
  const titles=[document.getElementById('meteoModalTitle'),document.getElementById('mfPointForecastTitle')];
  for(const t of titles){
   if(!t||!t.getClientRects().length)continue;
   t.style.fontSize='';
   const base=parseFloat(getComputedStyle(t).fontSize),available=t.clientWidth;
   if(available>0&&t.scrollWidth>available){
    // Iteratively shrink only the title, retaining complete name/coordinates.
    let z=base;
    for(let i=0;i<8&&t.scrollWidth>available;i++){
     z=Math.max(6.5,z*Math.min(.97,(available-1)/t.scrollWidth));
     t.style.fontSize=z.toFixed(2)+'px';
    }
   }
  }
  const d=document.getElementById('meteoDetails');
  if(!d||!d.getClientRects().length)return;
  d.style.fontSize='';
  const st=getComputedStyle(d),base=parseFloat(st.fontSize);
  if(!Number.isFinite(base)||!d.clientWidth)return;
  // Never apply line-clamp or clipping; check the real rendered text height.
  const fits=()=>{const r=document.createRange();r.selectNodeContents(d);return new Set([...r.getClientRects()].map(x=>Math.round(x.top))).size<=2};
  if(fits())return;
  let lo=5.8,hi=base;d.style.fontSize=lo+'px';
  if(!fits())return;
  for(let i=0;i<7;i++){const m=(lo+hi)/2;d.style.fontSize=m.toFixed(2)+'px';if(fits())lo=m;else hi=m}
  d.style.fontSize=Math.floor(lo*100)/100+'px';
 });
}
// Point/location is already in the map dialog title; keep its details compact.
function detailPlace(){return $('meteoDialog')?.classList.contains('is-point')?'':region+' · ';}
function select(i){if(!rows.length)return;active=Math.max(0,Math.min(rows.length-1,i));draw('meteoLargeSvg',false);if(!$('meteoDetails'))return;var r=rows[active],d=dateOf(r);
 const thunder=thunderTimes.has(d.getTime())?' · '+thunderDescription(thunderTimes.get(d.getTime())):'';
 $('meteoDetails').textContent=isRussian()?
  detailPlace()+dayName(d)+' '+hour(d)+' UTC · Осадки '+fmtValue(r.rain_3h_mm,2)+' мм/3 ч'+thunder+' · Температура '+fmtValue(r.temp_c,1)+' °C · Ветер '+fmtValue(r.wind_kt,0)+' км/ч · Порывы '+fmtValue(r.gust_kt,0)+' км/ч · Облачность '+fmtValue(r.cloud_percent,0)+'%':
  detailPlace()+dayName(d)+' '+hour(d)+' UTC · Precipitação total '+fmtValue(r.rain_3h_mm,2)+' mm/3h'+thunder+' · Temperatura '+fmtValue(r.temp_c,1)+' °C · Vento '+fmtValue(r.wind_kt,0)+' kt · Rajadas '+fmtValue(r.gust_kt,0)+' kt · Nuvens '+fmtValue(r.cloud_percent,0)+'% · Neve '+fmtValue(r.snow_3h_mm,1)+' mm';
 $('meteoTimeSlider').value=String(active);
 fitLayout();
 if($('meteoDialog')?.classList.contains('is-point')){
  const body=$('meteoLargeSvg').parentElement, selected=$('meteoLargeSvg').querySelector('[data-mf-selected]');
  if(active===0)body.scrollLeft=0;
  else if(selected&&body.scrollWidth>body.clientWidth){
   const b=body.getBoundingClientRect(),r=selected.getBoundingClientRect();
   if(r.left<b.left)body.scrollLeft+=r.left-b.left;
   else if(r.right>b.right)body.scrollLeft+=r.right-b.right;
  }
 }
}
function open(){if(!rows.length)return;expanded=true;previousFocus=document.activeElement;$('meteoDialog').hidden=false;document.body.classList.add('meteo-dialog-open');select(active);$('meteoClose').focus();}
function close(){if(!expanded)return;window.MeteoFoxAnnual?.clear($('mfPointAnnual'));if(pointRequest){pointRequest.abort();pointRequest=null;}expanded=false;$('meteoDialog').hidden=true;document.body.classList.remove('meteo-dialog-open');if(previousFocus)previousFocus.focus();}
function fromHourly(data){
 var h=data&&data.hourly;
 if(!h||!Array.isArray(h.time))throw Error('Previsão horária não disponível');
 var required=['temperature_2m','cloud_cover','precipitation','wind_speed_10m','wind_direction_10m','wind_gusts_10m'];
 if(required.some(function(k){return !Array.isArray(h[k])||h[k].length!==h.time.length;}))throw Error('Faltam variáveis horárias do meteograma');
 var look=new Map(h.time.map(function(t,i){return [String(t).slice(0,16),i];}));
 var now=new Date(),start=new Date(now);
 start.setUTCMinutes(0,0,0);
 start.setUTCHours(Math.ceil((start.getUTCHours()+1)/3)*3);
 var output=[];
 for(var i=0;i<30;i++){
  var valid=new Date(start.getTime()+i*3*3600000);
  var indexes=[];
  for(var back=2;back>=0;back--){
   var d=new Date(valid.getTime()-back*3600000),key=d.toISOString().slice(0,16),idx=look.get(key);
   if(idx===undefined)throw Error('Períodos ECMWF incompletos para esta localidade: '+key);
   indexes.push(idx);
  }
  var last=indexes[2],v=function(key,j){var n=Number(h[key][j]);if(!Number.isFinite(n))throw Error('Valor ECMWF inválido: '+key);return n;};
  output.push({
   step_h:(i+1)*3,valid_utc:valid.toISOString(),
   temp_c:v('temperature_2m',last),
   cloud_percent:indexes.reduce(function(sum,j){return sum+v('cloud_cover',j);},0)/3,
   rain_3h_mm:indexes.reduce(function(sum,j){return sum+Math.max(0,v('precipitation',j));},0),
   wind_kt:indexes.reduce(function(sum,j){return sum+v('wind_speed_10m',j);},0)/3,
   wind_dir_deg:v('wind_direction_10m',last),
   gust_kt:Math.max.apply(null,indexes.map(function(j){return v('wind_gusts_10m',j);}))
  });
 }
 return output;
}
function reset(){annualForecastPoint=null;forecastSerial++;thunderTimes=new Map();if($('meteoRunFooter'))$('meteoRunFooter').textContent='';rows=[];if($('meteoPreview'))$('meteoPreview').disabled=true;$('meteoSmallSvg')?.replaceChildren();$('meteoLargeSvg')?.replaceChildren();}
function loading(name){region=name;reset();const info=$('meteoInfo')||$('meteoDetails');info.textContent=detailPlace()+(isRussian()?'Загрузка прогноза ECMWF…':'A consultar previsão ECMWF…');$('meteoModalTitle').textContent=(isRussian()?'Метеограмма · ':'Meteograma · ')+name;fitLayout();}
function error(name,exception){if(name!==region)return;reset();const info=$('meteoInfo')||$('meteoDetails');info.textContent=detailPlace()+(isRussian()?'Метеограмма недоступна: ':'Meteograma indisponível: ')+exception.message;}
function setForecast(name,data,{pending=false,point=null}={}){
 const serial=++forecastSerial;annualForecastPoint=point;
 var selectedTime=region===name?rows[active]?.valid_utc:null;
 region=name;rows=Array.isArray(data)?data:fromHourly(data);if(!rows.length)throw Error('Sem prazos disponíveis');
 active=Math.max(0,rows.findIndex(function(row){return row.valid_utc===selectedTime;}));
 thunderTimes=localThunderTimes(thunderData,point,rows);
 $('meteoTimeSlider').max=String(rows.length-1);
 $('meteoTimeSlider').value=String(active);
 draw('meteoSmallSvg',true);
 if(expanded||!$('meteoLargeSvg').childElementCount)select(active);
 var run=new Date(rows[0]?.run_utc),ref=Number.isFinite(run.getTime())?' · Run '+run.toISOString().slice(0,10).split('-').reverse().join('/')+' '+run.toISOString().slice(11,13)+'Z':' · Run indisponível';
 var status='ECMWF'+ref+(pending?(isRussian()?' · Загрузка остальных сроков…':' · A carregar os prazos seguintes…'):'');
 if($('meteoInfo')){
  $('meteoInfo').textContent=status;
  $('meteoInfo').style.cssText='font-size:11px;color:#8794a3;text-align:right';
 }
 $('meteoModalTitle').textContent=(isRussian()?'Метеограмма · ':'Meteograma · ')+name;fitLayout();
 var footer=$('meteoRunFooter');if(!footer){footer=document.createElement('div');footer.id='meteoRunFooter';footer.style.cssText='font-size:11px;color:#8794a3;text-align:right;padding:3px 12px';$('meteoDetails').parentElement.after(footer);}footer.textContent=status;
 if($('meteoPreview'))$('meteoPreview').disabled=false;
 refreshSummaryThunder(serial,point);
}
function rename(name){
 if(!name||name===region)return;var previous=region;region=name;
 if($('meteoModalTitle'))$('meteoModalTitle').textContent='Meteograma · '+name;
 var info=$('meteoInfo');if(info&&info.textContent.startsWith(previous+' · '))info.textContent=name+info.textContent.slice(previous.length);
 if(expanded&&rows.length)select(active);
}
// Map-only entry point: use the same graph, validity clock, icons, and controls.
async function openPoint(name,lat,lon,source=null){
 if(!$('meteoDialog')?.classList.contains('is-point'))return;
 pointRequest?.abort();
 thunderSource=typeof source==='function'?source:null;
 const request=new AbortController();pointRequest=request;
 loading(name);
 window.MeteoFoxAnnual?.bind($('mfPointAnnual'),{lat,lon},name,()=>annualSnapshot(lat,lon));
 expanded=true;previousFocus=document.activeElement;
 $('meteoDialog').hidden=false;document.body.classList.add('meteo-dialog-open');
 $('meteoLargeSvg').parentElement.scrollLeft=0;
 $('meteoTimeSlider').disabled=true;$('meteoPrevious').disabled=true;$('meteoNext').disabled=true;
 $('meteoClose').focus();fitLayout();
 try{
  const area=window.MeteoFoxLocation?.area(lat,lon);
  if(!area)throw Error('Fora da cobertura das grelhas A/B');
  await nativeOverview(lat,lon,area==='B',false,{
   signal:request.signal,
   onProgress(records,pending){
    if(pointRequest!==request||request.signal.aborted)return;
    setForecast(name,records,{pending,point:{lat,lon}});
    $('meteoTimeSlider').disabled=false;$('meteoPrevious').disabled=false;$('meteoNext').disabled=false;
   }
  });
 }catch(exception){
  if(pointRequest===request&&!request.signal.aborted)error(name,exception);
 }
}
function annualSnapshot(lat,lon){
 if(!annualForecastPoint||Math.abs(lat-annualForecastPoint.lat)>1e-6||Math.abs(lon-annualForecastPoint.lon)>1e-6)return null;
 return {rows:rows.slice(),thunder:Object.fromEntries(thunderTimes)};
}
window.MeteoFoxMeteogram={annualSnapshot,loading:loading,error:error,setForecast:setForecast,rename:rename,nativeOverview,nativeSurfaceHumidity,openPoint,fitLayout,thunderPotential,thunderRunMatches,isOpen:()=>expanded};
function init(){
 var preview=$('meteoPreview'),dialog=$('meteoDialog');if(!dialog)return;
 preview?.addEventListener('click',open);$('meteoClose').addEventListener('click',close);
 dialog.addEventListener('click',function(e){if(e.target===dialog)close();});
 $('meteoPrevious').addEventListener('click',function(){select(active-1);});
 $('meteoNext').addEventListener('click',function(){select(active+1);});
 $('meteoTimeSlider').addEventListener('input',function(e){select(Number(e.target.value));});
 document.addEventListener('keydown',function(e){if(!expanded||window.MeteoFoxAnnual?.isOpen()||e.altKey||e.ctrlKey||e.metaKey)return;if(e.key==='Escape'){e.preventDefault();close();}else if(e.key==='ArrowLeft'){e.preventDefault();select(active-1);}else if(e.key==='ArrowRight'){e.preventDefault();select(active+1);}});
 window.addEventListener('resize',fitLayout,{passive:true});
 new MutationObserver(fitLayout).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 if(preview)loading('Lisboa');
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
