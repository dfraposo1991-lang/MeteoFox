import {csvRows, ifsField, loadModels} from "./meteofox_model_sources.js";

const MODELS=[["ifs","IFS 0.1°"],["aifs_single","AIFS Single"],["gfs","GFS 0.25°"],["icon_global","ICON Global"]];
const PRODUCTS=[["precipitation_total","Precipitação"],["wind_speed_10m_derived","Vento médio 10 m"],["wind_gust","Rajadas"],["cloud_low","Nuvens baixas"],["cloud_medium","Nuvens médias"],["cloud_high","Nuvens altas"],["cloud_total","Nebulosidade total"]];
const $=id=>document.getElementById(id);
let models={}, renderVersion=0;
const unavailable=reason=>({status:"unavailable",reason});
const state={models:new Set(MODELS.map(x=>x[0])),products:new Set(["precipitation_total","wind_speed_10m_derived","wind_gust"]),validTime:null};
function makeChoices(){
 $("modelChoices").innerHTML=MODELS.map(([id,label])=>`<label class="check"><input type="checkbox" data-model="${id}" checked><span>${label}</span></label>`).join("");
 $("productChoices").innerHTML=PRODUCTS.map(([id,label])=>`<label class="check"><input type="checkbox" data-product="${id}" ${state.products.has(id)?"checked":""}><span>${label}</span></label>`).join("");
 $("modelChoices").addEventListener("change",e=>{const x=e.target;if(!x.dataset.model)return;x.checked?state.models.add(x.dataset.model):state.models.delete(x.dataset.model);count()});
 $("productChoices").addEventListener("change",e=>{const x=e.target;if(!x.dataset.product)return;x.checked?state.products.add(x.dataset.product):state.products.delete(x.dataset.product);count()});
 $("modelsAll").onclick=()=>toggleAll("model");$("productsAll").onclick=()=>toggleAll("product");
 $("apply").onclick=render;
 count();
}
function toggleAll(kind){const isModel=kind==="model",set=isModel?state.models:state.products,all=isModel?MODELS:PRODUCTS; if(set.size===all.length)set.clear();else all.forEach(x=>set.add(x[0]));document.querySelectorAll(isModel?"[data-model]":"[data-product]").forEach(x=>x.checked=set.has(x.dataset[isModel?"model":"product"]));count()}
function count(){$("selectionCount").textContent=state.models.size+" modelos · "+state.products.size+" produtos · "+(state.models.size*state.products.size)+" cartas possíveis"}
async function load(){
 const refresh=$("refresh");
 refresh.disabled=true;
 try{
  models=await loadModels(models);
  const loaded=Object.values(models).filter(model=>model.cycle&&Object.keys(model.steps).length);
  const times=[...new Set(loaded.flatMap(model=>Object.keys(model.steps)))].sort();
  const common=times.find(time=>loaded.every(model=>model.steps[time]));
  if(!times.includes(state.validTime))state.validTime=common||times[0]||null;
  $("validTime").replaceChildren(...times.map(time=>new Option(time.replace("T"," · "),time)),
   ...(!times.length?[new Option("Sem horas disponíveis","")]:[]));
  $("validTime").disabled=!times.length;
  $("validTime").value=state.validTime||"";
  $("cycleInfo").replaceChildren(...MODELS.map(([key,label])=>{
   const info=models[key];
   const span=document.createElement("span");
   span.dataset.cycle=info.cycle||"";
   span.textContent=label+" "+(info.cycle?.replace("T"," · ")||"indisponível");
   if(info.cycle&&info.status?.state==="pending"){
    span.title="Último ciclo validado. Há um ciclo mais recente em recuperação.";
    span.textContent+=" · em recuperação";
   }
   return span;
  }));
  render();
 } finally {
  refresh.disabled=false;
 }
}
function fieldFile(model,product){
 const entry=models[model];
 if(model==="ifs")return ifsField(entry,product,state.validTime)
  ||unavailable(product==="cloud_total"?"A Área B do IFS não publica nebulosidade total.":"Produto IFS indisponível nesta hora.");
 if(model==="aifs_single"&&product==="wind_gust")return unavailable("O AIFS Single não disponibiliza rajadas de 10 m.");
 if(!entry?.cycle)return unavailable("Ainda não há um ciclo validado para este modelo.");
 const key=product==="wind_gust"&&model==="icon_global"?"wind_max10":product;
 const step=entry.steps[state.validTime], field=step?.fields?.[key];
 if(field?.status!=="success"||!field.url){
  if(model==="aifs_single"&&product==="precipitation_total"&&!step)return unavailable("Precipitação AIFS apenas nos prazos nativos de 6 h.");
  return unavailable("Produto indisponível nesta hora no último ciclo validado.");
 }
 return {status:"success",meta:{cycle:entry.cycle,lead_hours:step.lead_hours,
  interval_label:field.temporal?.label},rows:()=>csvRows(field.url),
  stats:field,units:field.units};
}
function fmt(v){return Number.isFinite(v)?v.toFixed(1):"—"}
function escapeHtml(text){
 return String(text??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
function valueOf(row,product){if(product==="wind_speed_10m_derived")return Number(row.wind_speed_10m_ms??row.value);return Number(row.value)}
const GUST_LEVELS=[0,5,8,10,12,14,15,16,17,18,19,20,21,22,23,24,25,26,28,30,32,34,36,38,40,45,50,55,60,70,80,90,100];
const GUST_COLORS=["#ECECEC","#D7E7EE","#B9D4E4","#A4C6DA","#7FB3D7","#4CA3DC","#B5D9B8","#8FD58F","#57D84B","#24C914","#F2EDC6","#EEE7B0","#E7DEA1","#E4D88B","#E9D061","#E9C542","#F0BB1E","#F2D5D5","#E9A1A1","#EE7272","#FF4B4B","#FF2020","#D3B5E1","#C08ED4","#A567B6","#82428F","#C59A46","#B3822C","#996200","#7F5200","#B6B6B6","#9E9E9E"];
function gustColor(ms){const kt=Math.max(0,Number(ms)*1.9438444924406);let i=GUST_LEVELS.findIndex((v,n)=>n<GUST_LEVELS.length-1&&kt>=v&&kt<GUST_LEVELS[n+1]);if(i<0)i=kt>=100?GUST_COLORS.length-1:0;return GUST_COLORS[i]}
function palette(v,min,max){const t=Math.max(0,Math.min(1,(v-min)/(max-min||1)));const stops=[[35,95,170],[52,160,190],[90,180,120],[238,205,75],[224,105,55],[170,48,70]];const p=t*(stops.length-1),i=Math.min(stops.length-2,Math.floor(p)),q=p-i;const c=stops[i].map((x,j)=>Math.round(x+(stops[i+1][j]-x)*q));return `rgb(${c.join(",")})`}
function projectedCells(rows,coordinate,project){
 const positions=[...new Set(rows.map(row=>row[coordinate]).filter(Number.isFinite))].sort((a,b)=>a-b);
 if(positions.length<2)return null;

 const spacing=Math.min(...positions.slice(1).map((value,index)=>value-positions[index]));
 const half=spacing/2;

 // Share the rounded edge between adjacent cells, but keep gaps in the source grid.
 return new Map(positions.map((center,index)=>{
  const previous=positions[index-1],next=positions[index+1];
  const lower=center-previous<=spacing+1e-6?(previous+center)/2:center-half;
  const upper=next-center<=spacing+1e-6?(center+next)/2:center+half;
  const start=Math.round(project(lower)),end=Math.round(project(upper));
  return [center,[Math.min(start,end),Math.abs(start-end)]];
 }));
}
function draw(canvas,rows,product,range,model){
 const ctx=canvas.getContext("2d"),w=canvas.width=canvas.clientWidth*devicePixelRatio,h=canvas.height=canvas.clientHeight*devicePixelRatio;ctx.clearRect(0,0,w,h);
 const vals=rows.map(r=>valueOf(r,product)).filter(Number.isFinite);if(!vals.length)return;
 const min=range?.min??Math.min(...vals),max=range?.max??Math.max(...vals);ctx.fillStyle="#eef4f6";ctx.fillRect(0,0,w,h);
 const x=lon=>((lon+10)/4)*w,y=lat=>((42.2-lat)/5.3)*h;
 ctx.strokeStyle="#c7d7e0";ctx.lineWidth=1*devicePixelRatio;for(let i=0;i<=4;i++){let xx=w*i/4;ctx.beginPath();ctx.moveTo(xx,0);ctx.lineTo(xx,h);ctx.stroke()}for(let i=0;i<=5;i++){let yy=h*i/5;ctx.beginPath();ctx.moveTo(0,yy);ctx.lineTo(w,yy);ctx.stroke()}
 const columns=model==="icon_global"?null:projectedCells(rows,"longitude",x);
 const lines=columns?projectedCells(rows,"latitude",y):null;
 const marker=Math.max(3,Math.min(10,Math.sqrt(w*h/rows.length)*.62));

 for(const row of rows){
  const value=valueOf(row,product);
  if(!Number.isFinite(value))continue;
  ctx.fillStyle=product==="wind_gust"?gustColor(value):palette(value,min,max);
  if(columns&&lines){
   const column=columns.get(row.longitude),line=lines.get(row.latitude);
   if(column&&line)ctx.fillRect(column[0],line[0],column[1],line[1]);
  }else{
   const px=x(row.longitude),py=y(row.latitude);
   if(Number.isFinite(px)&&Number.isFinite(py))ctx.fillRect(px-marker/2,py-marker/2,marker,marker);
  }
 }
 ctx.fillStyle="#36566b";ctx.font=`${10*devicePixelRatio}px Inter`;ctx.fillText("42.2°N",6*devicePixelRatio,13*devicePixelRatio);ctx.fillText("36.9°N",6*devicePixelRatio,h-6*devicePixelRatio);ctx.fillText("10°W",6*devicePixelRatio,h-18*devicePixelRatio);ctx.fillText("6°W",w-34*devicePixelRatio,h-18*devicePixelRatio);
}
function drawWind(canvas,rows){
 const ctx=canvas.getContext("2d"),w=canvas.width=canvas.clientWidth*devicePixelRatio,h=canvas.height=canvas.clientHeight*devicePixelRatio,dpr=devicePixelRatio;
 ctx.clearRect(0,0,w,h);ctx.fillStyle="#eef4f6";ctx.fillRect(0,0,w,h);
 const x=lon=>((lon+10)/4)*w,y=lat=>((42.2-lat)/5.3)*h;
 ctx.strokeStyle="#c7d7e0";ctx.lineWidth=dpr;for(let i=0;i<=4;i++){let xx=w*i/4;ctx.beginPath();ctx.moveTo(xx,0);ctx.lineTo(xx,h);ctx.stroke()}for(let i=0;i<=5;i++){let yy=h*i/5;ctx.beginPath();ctx.moveTo(0,yy);ctx.lineTo(w,yy);ctx.stroke()}
 const stride=Math.max(1,Math.ceil(rows.length/420)),toKt=1.9438444924406;
 ctx.strokeStyle="#173f5b";ctx.fillStyle="#173f5b";ctx.lineWidth=1.25*dpr;ctx.lineCap="round";
 for(let i=0;i<rows.length;i+=stride){
  const r=rows[i],u=Number(r.u10_ms),v=Number(r.v10_ms),speed=Math.hypot(u,v),kt=speed*toKt;
  if(!Number.isFinite(u)||!Number.isFinite(v)||speed<0.8)continue;
  const px=x(Number(r.longitude)),py=y(Number(r.latitude)),len=20*dpr;
  const dx=(-u/speed)*len,dy=(v/speed)*len;
  ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px+dx,py+dy);ctx.stroke();
  let units=Math.round(kt/5)*5,used=0;
  while(units>=50){const bx=px+dx*(1-used/len),by=py+dy*(1-used/len),ex=bx-dx*(5/len),ey=by-dy*(5/len);ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(ex,ey);ctx.lineTo(ex-dy*.48,ey+dx*.48);ctx.closePath();ctx.fill();units-=50;used+=5}
  while(units>=10){const bx=px+dx*(1-used/len),by=py+dy*(1-used/len);ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(bx-dy*.48,by+dx*.48);ctx.stroke();units-=10;used+=4}
  if(units>=5){const bx=px+dx*(1-used/len),by=py+dy*(1-used/len);ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(bx-dy*.25,by+dx*.25);ctx.stroke()}
 }
 ctx.fillStyle="#36566b";ctx.font=`${10*dpr}px Inter`;ctx.fillText("Barbelas em kt",8*dpr,14*dpr);ctx.fillText("42.2°N",6*dpr,27*dpr);ctx.fillText("36.9°N",6*dpr,h-6*dpr);ctx.fillText("10°W",6*dpr,h-18*dpr);ctx.fillText("6°W",w-34*dpr,h-18*dpr);
}
function productLabel(p,model){if(p==="wind_gust"&&model==="ifs")return "Rajada máxima 10 m";if(p==="wind_gust"&&model==="gfs")return "Rajada instantânea";if(p==="wind_gust"&&model==="icon_global")return "Vento máximo 10 m";if(p==="wind_gust"&&model==="aifs_single")return "Rajadas · não disponível";return PRODUCTS.find(x=>x[0]===p)?.[1]||p}
function card(model,product,source,index){
 const label=MODELS.find(x=>x[0]===model)?.[1]||model;const id="map-"+index;
 if(source.status!=="success")return `<article class="wx-card"><div class="wx-head"><span class="wx-title">${label} · ${productLabel(product,model)}</span><span class="wx-meta">INDISPONÍVEL</span></div><div class="availability warn">${escapeHtml(source.reason)}</div></article>`;
 const meta=source.meta||{},stats=source.stats||{};
 const cycle=meta.cycle||"";
 const lead=meta.interval_label|| (meta.stepType==="accum"?meta.startStep+"–"+meta.endStep+" h acumulados":meta.stepType==="max"?meta.startStep+"–"+meta.endStep+" h · máximo":meta.lead_hours!==undefined?"+"+meta.lead_hours+" h":"");
 const unit=product==="precipitation_total"?"mm":product.includes("cloud")?"%":product.includes("wind")||product==="wind_gust"?"m/s":"";
 return `<article class="wx-card"><div class="wx-head"><span class="wx-title">${label} · ${productLabel(product,model)}</span><span class="wx-meta">${escapeHtml(cycle.replace("T"," "))} · ${escapeHtml(lead)}</span></div><div class="wx-body"><canvas class="mapcanvas" id="${id}"></canvas><div class="stats"><span class="stat"><small>Mínimo</small><b>${fmt(stats.minimum)} ${unit}</b></span><span class="stat"><small>Médio</small><b>${fmt(stats.mean)} ${unit}</b></span><span class="stat"><small>Máximo</small><b>${fmt(stats.maximum)} ${unit}</b></span><span class="stat"><small>Pontos</small><b>${stats.points??"—"}</b></span></div></div></article>`;
}
async function render(){
 if(!state.validTime){$("cards").innerHTML='<div class="empty">Sem previsões disponíveis para a Área B.</div>';return}
 const version=++renderVersion;
 const chosen=[...state.models],products=[...state.products];const items=[];let n=0;
 for(const product of products)for(const model of chosen){const src=fieldFile(model,product);items.push({model,product,src,id:"map-"+n++})}
 $("resultSummary").textContent=items.length+" cartas · hora válida "+(state.validTime||"—")+" UTC";
 if(!items.length){$("cards").innerHTML='<div class="empty">Seleciona pelo menos um modelo e um produto.</div>';return}
 $("cards").innerHTML=items.map((it,i)=>card(it.model,it.product,it.src,i)).join("");
 const loaded=await Promise.all(items.map(async(it,i)=>{
  if(it.src.status!=="success")return {index:i,item:it,rows:null};
  try{return {index:i,item:it,rows:await it.src.rows()}}
  catch{return {index:i,item:it,rows:null,error:"Não foi possível carregar esta carta."}}
 }));
 if(version!==renderVersion)return;
 const ranges={};
 for(const entry of loaded){
  if(!entry.rows)continue;
  const vals=entry.rows.map(r=>valueOf(r,entry.item.product)).filter(Number.isFinite);
  if(!vals.length)continue;
  const p=entry.item.product;
  if(!ranges[p])ranges[p]={min:Math.min(...vals),max:Math.max(...vals)};
  else{ranges[p].min=Math.min(ranges[p].min,...vals);ranges[p].max=Math.max(ranges[p].max,...vals)}
 }
 for(const entry of loaded){
  const canvas=document.getElementById("map-"+entry.index);
  if(entry.error){
   if(canvas){
    const error=document.createElement("div");
    error.className="availability error";
    error.textContent=entry.error;
    canvas.replaceWith(error);
   }
   continue;
  }
  if(!entry.rows||!canvas)continue;
  if(!entry.item.src.stats){
   const values=entry.rows.map(row=>valueOf(row,entry.item.product)).filter(Number.isFinite);
   const fields=canvas.parentElement.querySelectorAll(".stat b");
   const stats=[Math.min(...values),values.reduce((sum,value)=>sum+value,0)/values.length,Math.max(...values)];
   stats.forEach((value,i)=>fields[i].textContent=fmt(value)+" "+entry.item.src.units);
   fields[3].textContent=values.length;
  }
  const range=ranges[entry.item.product];
  if(entry.item.product==="wind_speed_10m_derived")drawWind(canvas,entry.rows);else draw(canvas,entry.rows,entry.item.product,range,entry.item.model);
  if(entry.item.product==="wind_gust"){const note=document.createElement("div");note.className="scale-note";note.textContent="Escala MeteoFox de rajadas, fixa e comum a todos os modelos (kt).";canvas.insertAdjacentElement("afterend",note)}else if(range&&entry.item.product!=="wind_speed_10m_derived"){
   const note=document.createElement("div");note.className="scale-note";
   const unit=entry.item.src.units||(entry.item.product==="precipitation_total"?"mm":entry.item.product.includes("cloud")?"%":"m/s");
   note.textContent="Escala comum dos modelos selecionados: "+fmt(range.min)+"–"+fmt(range.max)+" "+unit;
   canvas.insertAdjacentElement("afterend",note);
  }
 }
}
makeChoices();
$("validTime").onchange=event=>{state.validTime=event.target.value;render()};
$("refresh").onclick=load;
load();
