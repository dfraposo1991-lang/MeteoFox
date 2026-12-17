import {csvRows, ifsField, loadModels} from "./meteofox_model_sources.js";

const MODELS=[["ifs","IFS 0.1°"],["aifs_single","AIFS Single"],["gfs","GFS 0.25°"],["icon_global","ICON Global"]];
const PRODUCTS=[["precipitation_total","Precipitação"],["wind_speed_10m_derived","Vento médio 10 m"],["wind_gust","Rajadas"],["ceiling","Teto de nuvens (Ceiling)"],["visibility","Visibilidade"],["cloud_low","Nuvens baixas"],["cloud_medium","Nuvens médias"],["cloud_high","Nuvens altas"],["cloud_total","Nebulosidade total"]];
const $=id=>document.getElementById(id);
let models={}, validTimes=[], renderVersion=0, timeRenderTimer;
const unavailable=reason=>({status:"unavailable",reason});
const state={models:new Set(MODELS.map(x=>x[0])),products:new Set(["precipitation_total","wind_speed_10m_derived","wind_gust"]),validTime:null,windCombined:false};
function makeChoices(){
 $("modelChoices").innerHTML=MODELS.map(([id,label])=>`<label class="check"><input type="checkbox" data-model="${id}" checked><span>${label}</span></label>`).join("");
 $("productChoices").innerHTML=PRODUCTS.map(([id,label])=>`<label class="check"><input type="checkbox" data-product="${id}" ${state.products.has(id)?"checked":""}><span>${label}</span></label>`).join("");
 $("modelChoices").addEventListener("change",e=>{const x=e.target;if(!x.dataset.model)return;x.checked?state.models.add(x.dataset.model):state.models.delete(x.dataset.model);count()});
 $("productChoices").addEventListener("change",e=>{const x=e.target;if(!x.dataset.product)return;x.checked?state.products.add(x.dataset.product):state.products.delete(x.dataset.product);count()});
 $("modelsAll").onclick=()=>toggleAll("model");$("productsAll").onclick=()=>toggleAll("product");
 $("apply").onclick=render;
 $("windCombined").onclick=()=>{
  state.windCombined=!state.windCombined;
  count();
  render();
 };
 count();
}
function toggleAll(kind){const isModel=kind==="model",set=isModel?state.models:state.products,all=isModel?MODELS:PRODUCTS; if(set.size===all.length)set.clear();else all.forEach(x=>set.add(x[0]));document.querySelectorAll(isModel?"[data-model]":"[data-product]").forEach(x=>x.checked=set.has(x.dataset[isModel?"model":"product"]));count()}
const gustProducts=new Set(["wind_gust","wind_gust_combined"]);
const supplementaryProducts=new Set(["ceiling","visibility"]);

function selectedProducts(){
 if(!state.windCombined)return [...state.products];
 return [...state.products].filter(product=>product!=="wind_speed_10m_derived"&&product!=="wind_gust")
  .concat("wind_gust_combined");
}
function count(){
 const button=$("windCombined");
 button.disabled=![...state.models].some(model=>model!=="aifs_single");
 if(button.disabled)state.windCombined=false;
 button.setAttribute("aria-pressed",String(state.windCombined));

}
function syncTimeControls(){
 const index=validTimes.indexOf(state.validTime);
 const label=state.validTime?state.validTime.replace("T"," · ").replace("Z"," UTC"):"Sem horas disponíveis";
 $("timeLabel").value=label;
 $("timeSlider").max=String(Math.max(0,validTimes.length-1));
 $("timeSlider").value=String(Math.max(0,index));
 $("timeSlider").disabled=validTimes.length<2;
 $("timeSlider").setAttribute("aria-valuetext",label);
 $("timeBack").disabled=index<=0;
 $("timeForward").disabled=index<0||index>=validTimes.length-1;
}
function setTime(index,dragging=false){
 const time=validTimes[index];
 if(!time||time===state.validTime)return;
 state.validTime=time;
 syncTimeControls();
 clearTimeout(timeRenderTimer);
 if(dragging){
  renderVersion++;
  if(!$("cards").firstElementChild?.matches(".time-loading")){
   $("cards").innerHTML='<div class="empty time-loading">A atualizar cartas…</div>';
  }
  timeRenderTimer=setTimeout(render,100);
 }else render();
}
async function load(){
 const refresh=$("refresh");
 refresh.disabled=true;
 try{
  models=await loadModels(models);
  const loaded=Object.values(models).filter(model=>model.cycle&&Object.keys(model.steps).length);
  const times=validTimes=[...new Set(loaded.flatMap(model=>Object.keys(model.steps)))].sort();
  const common=times.find(time=>loaded.every(model=>model.steps[time]));
  if(!times.includes(state.validTime))state.validTime=common||times[0]||null;
  syncTimeControls();
  render();
 } finally {
  refresh.disabled=false;
 }
}
function precipitationHours(model){
 return model==="aifs_single"||$("rainHours").value==="6"?6:3;
}
function fieldFile(model,product){
 const entry=models[model],step=entry?.steps?.[state.validTime];
 if(supplementaryProducts.has(product)){
  if(model!=="ifs")return unavailable("Carta publicada para o IFS 0,1° na Área B.");
  if(!step)return unavailable("Carta IFS indisponível nesta hora.");
  return {status:"success",meta:step,chart:()=>productMaps.chart(product,new Date(entry.run).toISOString(),step.lead_hours)};
 }
 const rain=product==="precipitation_total";
 const interval=precipitationHours(model);
 if(model==="ifs"){
  const source=ifsField(entry,product,state.validTime,interval);
  if(!source)return unavailable(product==="cloud_total"?"A Área B do IFS não publica nebulosidade total.":"Produto IFS indisponível nesta hora.");
  if(rain&&interval===3||product==="wind_gust_combined"){
   const run=new Date(entry.run).toISOString();
   source.published=()=>productMaps.publishedChart(rain?"rain":"gust",run,step.lead_hours);
  }
  return source;
 }
 if(model==="aifs_single"&&gustProducts.has(product))return unavailable("O AIFS Single não disponibiliza rajadas de 10 m.");
 if(!entry?.cycle)return unavailable("Ainda não há um ciclo validado para este modelo.");
 const key=rain&&interval===3?"precipitation_3h"
  :gustProducts.has(product)?(model==="icon_global"?"wind_max10":"wind_gust"):product;
 const field=step?.fields?.[key],wind=step?.fields?.wind_speed_10m_derived;
 const rainHours=field?.temporal?.end_step-field?.temporal?.start_step;
 if(field?.status!=="success"||!field.url||(rain&&rainHours!==interval)){
  if(model==="aifs_single"&&product==="precipitation_total"&&!step)return unavailable("Precipitação AIFS apenas nos prazos nativos de 6 h.");
  return unavailable(rain&&interval===3?"Acumulado de 3 h indisponível neste ciclo e hora.":"Produto indisponível nesta hora no último ciclo validado.");
 }
 const source={status:"success",meta:{cycle:entry.cycle,lead_hours:step.lead_hours,
  interval_label:field.temporal?.label},rows:()=>csvRows(field.url),
 };
 if(product==="wind_gust_combined"){
  if(wind?.status!=="success"||!wind.url)return unavailable("Vento e rajadas não estão ambos disponíveis nesta hora.");
  source.rows=async()=>{
   const [gustRows,windRows]=await Promise.all([csvRows(field.url),csvRows(wind.url)]);
   const pointKey=row=>row.latitude+"/"+row.longitude;
   const byPoint=new Map(windRows.map(row=>[pointKey(row),row]));
   return gustRows.map(row=>{
    const point=byPoint.get(pointKey(row));
    return point?{...row,u10_ms:point.u10_ms,v10_ms:point.v10_ms}:row;
   });
  };
 }
 return source;
}
function escapeHtml(text){
 return String(text??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
function valueOf(row,product){if(product==="wind_speed_10m_derived")return Number(row.wind_speed_10m_ms??row.value);return Number(row.value)}
const KNOTS_PER_MS=1.9438444924406;
const RAIN_LIMITS=[0.2,0.5,1,2,3,4,5,7,10,15,20,50];
const RAIN_COLORS=["#48D0EF","#17BCCC","#19AA80","#21A54A","#57B913","#9AD90B","#DBF000","#FFE324","#FF9D1C","#EF482C","#C8131C","#710A0C"];
const GUST_LIMITS=[0,5,8,10,12,14,15,16,17,18,19,20,21,22,23,24,25,26,28,30,32,34,36,38,40,45,50,55,60,70,80,90,100];
const GUST_COLORS=["#ECECEC","#D7E7EE","#B9D4E4","#A4C6DA","#7FB3D7","#4CA3DC","#B5D9B8","#8FD58F","#57D84B","#24C914","#F2EDC6","#EEE7B0","#E7DEA1","#E4D88B","#E9D061","#E9C542","#F0BB1E","#F2D5D5","#E9A1A1","#EE7272","#FF4B4B","#FF2020","#D3B5E1","#C08ED4","#A567B6","#82428F","#C59A46","#B3822C","#996200","#7F5200","#B6B6B6","#9E9E9E","#7C7C7C"];
const CLOUD_LIMITS=[0,20,40,60,80,100];
const CLOUD_COLORS=["#f5f8fa","#cbdae6","#9eb9ce","#7896b3","#507395","#31516f"];
function scale(limits,colors,units){
 return {limits,colors,units,labels:limits.map(n=>String(n).replace(".",","))};
}
const rainScale=scale(RAIN_LIMITS,RAIN_COLORS,"mm");
const gustScale=scale(GUST_LIMITS,GUST_COLORS,"kt");
const cloudScale=scale(CLOUD_LIMITS,CLOUD_COLORS,"%");
function productScale(product){
 return product==="precipitation_total"?rainScale:gustProducts.has(product)?gustScale:cloudScale;
}
function gridAxis(positions, project, size){
 const coordinates=positions.map(project);
 const spacing=Math.min(...positions.slice(1).map((value,index)=>Math.abs(value-positions[index])));
 const direction=Math.sign(coordinates.at(-1)-coordinates[0]);
 return Array.from({length:size},(_,pixel)=>{
  const center=(pixel+.5)*direction;
  const first=coordinates[0]*direction,last=coordinates.at(-1)*direction;
  const before=Math.abs(coordinates[1]-coordinates[0])/2;
  const after=Math.abs(coordinates.at(-1)-coordinates.at(-2))/2;
  if(center<first-before||center>last+after)return null;
  if(center<=first)return [0,0,0];
  if(center>=last)return [positions.length-1,positions.length-1,0];
  const upper=coordinates.findIndex(position=>position*direction>=center);
  const lower=upper-1;
  if(Math.abs(positions[upper]-positions[lower])>spacing+1e-6)return null;
  return [lower,upper,(pixel+.5-coordinates[lower])/(coordinates[upper]-coordinates[lower])];
 });
}

function regularSampler(rows,values,{x,y,width,height}){
 const longitudes=[...new Set(rows.map(row=>row.longitude).filter(Number.isFinite))].sort((a,b)=>a-b);
 const latitudes=[...new Set(rows.map(row=>row.latitude).filter(Number.isFinite))].sort((a,b)=>a-b);
 if(longitudes.length<2||latitudes.length<2)return ()=>NaN;
 const columns=new Map(longitudes.map((lon,i)=>[lon,i]));
 const lines=new Map(latitudes.map((lat,i)=>[lat,i]));
 const stride=longitudes.length;
 const grid=new Float64Array(stride*latitudes.length).fill(NaN);
 rows.forEach((row,i)=>{
  grid[lines.get(row.latitude)*stride+columns.get(row.longitude)]=values[i];
 });
 const across=gridAxis(longitudes,x,width);
 const down=gridAxis(latitudes,y,height);
 const mix=(a,b,fraction)=>fraction===0?a:fraction===1?b:a+(b-a)*fraction;
 return (col,line)=>{
  const horizontal=across[col],vertical=down[line];
  if(!horizontal||!vertical)return NaN;
  const [west,east,tx]=horizontal,[south,north,ty]=vertical;
  return mix(
   mix(grid[south*stride+west],grid[south*stride+east],tx),
   mix(grid[north*stride+west],grid[north*stride+east],tx),ty
  );
 };
}

let iconGrid=null;
function nearestTree(points,depth=0){
 if(!points.length)return null;
 const axis=depth%2;
 points.sort((a,b)=>a[axis]-b[axis]);
 const middle=Math.floor(points.length/2);
 return {point:points[middle],axis,left:nearestTree(points.slice(0,middle),depth+1),right:nearestTree(points.slice(middle+1),depth+1)};
}

const ICON_NEIGHBORS=5;
function nearestPoints(node,x,y,indices,distances){
 if(!node)return;
 const [px,py,index]=node.point;
 const dx=x-px,dy=y-py,score=dx*dx+dy*dy;
 for(let i=0;i<ICON_NEIGHBORS;i++){
  if(score>=distances[i])continue;
  for(let j=ICON_NEIGHBORS-1;j>i;j--){
   distances[j]=distances[j-1];
   indices[j]=indices[j-1];
  }
  distances[i]=score;
  indices[i]=index;
  break;
 }
 const delta=node.axis===0?dx:dy;
 nearestPoints(delta<0?node.left:node.right,x,y,indices,distances);
 if(delta*delta<distances[ICON_NEIGHBORS-1]){
  nearestPoints(delta<0?node.right:node.left,x,y,indices,distances);
 }
}
function iconSampler(rows,values,{x,y,width,height}){
 const key=rows.map(({latitude,longitude})=>latitude+"/"+longitude).join("|");
 const count=ICON_NEIGHBORS-1;
 if(iconGrid?.key!==key){
  const points=rows.map((row,index)=>[x(row.longitude),y(row.latitude),index])
   .filter(([px,py])=>Number.isFinite(px)&&Number.isFinite(py));
  if(points.length<ICON_NEIGHBORS)return ()=>NaN;
  const tree=nearestTree(points);
  const indices=new Uint32Array(width*height*count);
  const weights=new Float32Array(indices.length);
  const nearby=new Uint32Array(ICON_NEIGHBORS);
  const distances=new Float64Array(ICON_NEIGHBORS);
  for(let iy=0;iy<height;iy++)for(let ix=0;ix<width;ix++){
   distances.fill(Infinity);
   nearestPoints(tree,ix+.5,iy+.5,nearby,distances);
   const offset=(iy*width+ix)*count;
   // The fifth point defines the radius. A point enters or leaves with zero weight.
   const radius=distances[count];
   for(let j=0;j<count;j++){
    indices[offset+j]=nearby[j];
    weights[offset+j]=distances[0]===0?Number(j===0):1/distances[j]-1/radius;
   }
  }
  iconGrid={key,indices,weights};
 }
 const {indices,weights}=iconGrid;
 return (col,line)=>{
  const offset=(line*width+col)*count;
  let sum=0,total=0;
  for(let j=offset;j<offset+count;j++){
   const weight=weights[j];
   if(weight<=0)continue;
   sum+=weight*values[indices[j]];
   total+=weight;
  }
  return total?sum/total:NaN;
 };
}

function drawField(ctx,rows,product,model,geometry){
 const {width,height}=geometry;
 const colors=productScale(product);
 const factor=gustProducts.has(product)?KNOTS_PER_MS:1;
 const values=rows.map(row=>valueOf(row,product)*factor);
 const sample=model==="icon_global"?iconSampler(rows,values,geometry):regularSampler(rows,values,geometry);
 const pixels=ctx.getImageData(0,0,width,height);
 const palette=colors.colors.map(color=>parseInt(color.slice(1),16));
 for(let line=0;line<height;line++)for(let col=0;col<width;col++){
  const value=sample(col,line);
  if(!Number.isFinite(value))continue;
  const rgb=palette[colors.limits.findLastIndex(limit=>value>=limit)];
  if(rgb===undefined)continue;
  const pixel=(line*width+col)*4;
  pixels.data[pixel]=rgb>>16;
  pixels.data[pixel+1]=(rgb>>8)&255;
  pixels.data[pixel+2]=rgb&255;
 }
 ctx.putImageData(pixels,0,0);
}
function drawWind(ctx,rows,{x,y}){
 const occupied=[];
 const stride=Math.max(1,Math.ceil(rows.length/420));
 ctx.strokeStyle="#172b3d";ctx.fillStyle="#172b3d";ctx.lineWidth=1.25;ctx.lineCap="round";
 for(let i=0;i<rows.length;i+=stride){
  const r=rows[i],u=Number(r.u10_ms),v=Number(r.v10_ms),speed=Math.hypot(u,v),kt=speed*KNOTS_PER_MS;
  if(!Number.isFinite(u)||!Number.isFinite(v)||!Number.isFinite(r.latitude)||!Number.isFinite(r.longitude))continue;
  const px=x(Number(r.longitude)),py=y(Number(r.latitude)),len=20;
  if(occupied.some(point=>Math.hypot(point.x-px,point.y-py)<31))continue;
  occupied.push({x:px,y:py});
  let units=Math.round(kt/5)*5,used=0;
  if(!units){ctx.beginPath();ctx.arc(px,py,3,0,Math.PI*2);ctx.stroke();continue;}
  const dx=(-u/speed)*len,dy=(v/speed)*len;
  ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px+dx,py+dy);ctx.stroke();
  while(units>=50){const bx=px+dx*(1-used/len),by=py+dy*(1-used/len),ex=bx-dx*(5/len),ey=by-dy*(5/len);ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(ex,ey);ctx.lineTo(ex-dy*.48,ey+dx*.48);ctx.closePath();ctx.fill();units-=50;used+=5}
  while(units>=10){const bx=px+dx*(1-used/len),by=py+dy*(1-used/len);ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(bx-dy*.48,by+dx*.48);ctx.stroke();units-=10;used+=4}
  if(units>=5){const bx=px+dx*(1-used/len),by=py+dy*(1-used/len);ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(bx-dy*.25,by+dx*.25);ctx.stroke()}
 }
}
function drawChart(canvas,rows,product,model){
 const wind=product==="wind_speed_10m_derived";
 productMaps.renderGrid(canvas,(ctx,geometry)=>{
  if(!wind)drawField(ctx,rows,product,model,geometry);
  if(wind||product==="wind_gust_combined")drawWind(ctx,rows,geometry);
 },wind?{title:"Vento a 10 m · barbelas em kt"}:productScale(product));
}
function productLabel(p,model){if(p==="precipitation_total")return "Precipitação · "+precipitationHours(model)+" h";if(p==="wind_gust_combined")return "Vento + rajadas";if(p==="wind_gust"&&model==="ifs")return "Rajada máxima 10 m";if(p==="wind_gust"&&model==="gfs")return "Rajada instantânea";if(p==="wind_gust"&&model==="icon_global")return "Vento máximo 10 m";if(p==="wind_gust"&&model==="aifs_single")return "Rajadas · não disponível";return PRODUCTS.find(x=>x[0]===p)?.[1]||p}
function card(model,product,source,index){
 const label=MODELS.find(x=>x[0]===model)?.[1]||model;const id="map-"+index;
 const time=`data-valid-time="${escapeHtml(state.validTime)}"`;
 if(source.status!=="success")return `<article class="wx-card" ${time}><div class="wx-head"><span class="wx-title">${label} · ${productLabel(product,model)}</span><span class="wx-meta">INDISPONÍVEL</span></div><div class="availability warn">${escapeHtml(source.reason)}</div></article>`;
 const meta=source.meta;
 const cycle=meta.cycle||"";
 const lead=meta.interval_label||"+"+meta.lead_hours+" h";
 return `<article class="wx-card" ${time}><div class="wx-head"><span class="wx-title">${label} · ${productLabel(product,model)}</span><span class="wx-meta">${escapeHtml(cycle.replace("T"," "))} · ${escapeHtml(lead)}</span></div><div class="wx-body" id="${id}">A carregar…</div></article>`;
}
async function render(){
 const version=++renderVersion;
 if(!state.validTime){$("cards").innerHTML='<div class="empty">Sem previsões disponíveis para a Área B.</div>';return}
 const items=selectedProducts().flatMap(product=>[...state.models].map(model=>({model,product,source:fieldFile(model,product)})));
 if(!items.length){$("cards").innerHTML='<div class="empty">Seleciona pelo menos um modelo e um produto.</div>';return}
 $("cards").innerHTML=items.map(({model,product,source},i)=>card(model,product,source,i)).join("");
 await Promise.all(items.map(async({model,product,source},i)=>{
  if(source.status!=="success")return;
  let chart;
  try{
   if(source.chart)chart=await source.chart();
   else {
    chart=await source.published?.().catch(()=>null);
    if(!chart){
     const rows=await source.rows();
     if(product==="wind_gust_combined"&&!rows.some(row=>Number.isFinite(row.value)&&Number.isFinite(row.u10_ms)&&Number.isFinite(row.v10_ms)))
      throw new Error("Sem vento e rajadas válidos na mesma grelha.");
     if(version!==renderVersion)return;
     chart=document.createElement("canvas");
     drawChart(chart,rows,product,model);
    }
   }
  }catch{chart=null;}
  if(version!==renderVersion)return;
  const target=document.getElementById("map-"+i);
  if(!chart){
   target.className="availability warn";
   target.textContent="Carta indisponível para este ciclo e hora válida.";
   return;
  }
  chart.className="mapcanvas published-chart";
  chart.setAttribute("role","img");
  chart.setAttribute("aria-label",productLabel(product,model)+" · Área B");
  target.replaceChildren(chart);
 }));
}
makeChoices();
$("toggleModels").onclick=()=>{
 const settings=$("modelSettings");
 settings.hidden=!settings.hidden;
 $("toggleModels").setAttribute("aria-expanded",String(!settings.hidden));
};
$("timeSlider").oninput=event=>setTime(Number(event.target.value),true);
$("timeBack").onclick=()=>setTime(validTimes.indexOf(state.validTime)-1);
$("timeForward").onclick=()=>setTime(validTimes.indexOf(state.validTime)+1);
$("rainHours").onchange=render;
$("refresh").onclick=load;
load();
