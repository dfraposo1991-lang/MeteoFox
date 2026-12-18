import {csvRows, ifsField, loadModels} from "./meteofox_model_sources.js?v=produtos";

const MODELS=[["ifs","IFS 0,1°"],["aifs_single","AIFS Single"],["gfs","GFS 0,25°"],["icon_global","ICON Global"]];
const combinedWind="wind_gust_combined";
const PRODUCTS=[[combinedWind,"Vento + rajadas"],["precipitation_total","Precipitação"],["ceiling","Ceiling"],["visibility","Visibilidade"],["cloud_low","Nuvens baixas"],["cloud_medium","Nuvens médias"],["cloud_high","Nuvens altas"],["cloud_total","Nebulosidade total"]];
const $=id=>document.getElementById(id);
const mapView=document.documentElement.classList.contains("products-map");
let models={}, validTimes=[], renderVersion=0, timeRenderTimer;
const unavailable=reason=>({status:"unavailable",reason});
const state={models:new Set(MODELS.map(x=>x[0])),products:new Set(mapView?[]:[combinedWind,"precipitation_total"]),validTime:null};
const selection={models:new Set(state.models),products:new Set(state.products)};
const narrowGrid=matchMedia("(max-width:800px)");
let gridPage=0,gridPageCount=1;

function updateProductOrder(){
 const positions=new Map([...selection.products].map((id,index)=>[id,index+1]));
 for(const input of $("productChoices").querySelectorAll("[data-product]")){
  const position=positions.get(input.dataset.product);
  const marker=input.parentElement.querySelector(".choice-order");
  marker.hidden=!position;
  marker.textContent=position||"";
  if(position)input.setAttribute("aria-description",`Ordem ${position}`);
  else input.removeAttribute("aria-description");
 }
}

function applySelection(){
 state.models=new Set(selection.models);
 state.products=new Set(selection.products);
 render(0);
}
function makeChoices(){
 $("modelChoices").innerHTML=MODELS.map(([id,label])=>`<label class="check"><input type="checkbox" data-model="${id}" checked><span>${label}</span></label>`).join("");
 $("productChoices").innerHTML=PRODUCTS.map(([id,label])=>
  `<label class="check"><input type="checkbox" data-product="${id}" ${selection.products.has(id)?"checked":""}><span>${label}</span><span class="choice-order" aria-hidden="true" hidden></span></label>`
 ).join("");
 $("modelChoices").addEventListener("change",e=>{const x=e.target;if(!x.dataset.model)return;x.checked?selection.models.add(x.dataset.model):selection.models.delete(x.dataset.model);if(mapView)applySelection()});
 $("productChoices").addEventListener("change",e=>{const x=e.target;if(!x.dataset.product)return;x.checked?selection.products.add(x.dataset.product):selection.products.delete(x.dataset.product);updateProductOrder();if(mapView)applySelection()});
 $("modelsAll").onclick=()=>toggleAll("model");$("productsAll").onclick=()=>toggleAll("product");
 $("apply").onclick=applySelection;
 updateProductOrder();
}
function toggleAll(kind){
 const isModel=kind==="model";
 const set=isModel?selection.models:selection.products;
 const all=isModel?MODELS:PRODUCTS;
 if(set.size===all.length)set.clear();
 else all.forEach(([id])=>set.add(id));
 for(const input of document.querySelectorAll(`[data-${kind}]`)){
  input.checked=set.has(input.dataset[kind]);
 }
 if(!isModel)updateProductOrder();
 if(mapView)applySelection();
}
function updatePagination(busy){
 $("gridPagination").hidden=gridPageCount<2;
 $("gridPageLabel").value=`Página ${gridPage+1} de ${gridPageCount}`;
 $("gridPrevious").disabled=busy||gridPage===0;
 $("gridNext").disabled=busy||gridPage===gridPageCount-1;
}
function makeGridSettings(){
 const maxCards=MODELS.length*PRODUCTS.length;
 for(let count=1;count<=maxCards;count++){
  $("gridColumns").add(new Option(String(count),String(count)));
  $("gridRows").add(new Option(String(count),String(count)));
 }
 const resetPage=()=>render(0);
 $("gridColumns").onchange=resetPage;
 $("gridRows").onchange=resetPage;
 $("gridPrevious").onclick=()=>render(gridPage-1);
 $("gridNext").onclick=()=>render(gridPage+1);
 narrowGrid.addEventListener("change",()=>{
  if($("gridColumns").value==="0"&&$("gridRows").value!=="0")resetPage();
 });
}
const supplementaryProducts=new Set(["ceiling","visibility"]);

const formatTime=time=>time.replace("T"," · ").replace("Z"," UTC");
function showChartStatus(message,busy=false){
 $("cards").setAttribute("aria-busy",String(busy));
 updatePagination(busy);
 const status=$("chartStatus");
 status.textContent=message;
 status.hidden=!message;
}
function syncTimeControls(){
 const index=validTimes.indexOf(state.validTime);
 const label=state.validTime?formatTime(state.validTime):"Sem horas disponíveis";
 $("timeLabel").value=label;
 $("timeSlider").max=String(Math.max(0,validTimes.length-1));
 $("timeSlider").value=String(Math.max(0,index));
 $("timeSlider").disabled=validTimes.length<2;
 $("timeSlider").setAttribute("aria-valuetext",label);
 $("timeBack").disabled=index<=0;
 $("timeForward").disabled=index<0||index>=validTimes.length-1;
 window.dispatchEvent(new Event("meteofox-time"));
}
function setTime(index,dragging=false){
 const time=validTimes[index];
 if(!time||time===state.validTime)return;
 state.validTime=time;
 syncTimeControls();
 clearTimeout(timeRenderTimer);
 if(dragging){
  renderVersion++;
  showChartStatus(`A carregar ${formatTime(time)}…`,true);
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
  if(!step||!entry.regionalSteps?.has(step.lead_hours))return unavailable("Carta IFS indisponível nesta hora.");
  return {status:"success",meta:step,chart:()=>productMaps.chart(product,new Date(entry.run).toISOString(),step.lead_hours,mapView)};
 }
 const rain=product==="precipitation_total";
 const interval=precipitationHours(model);
 if(model==="ifs"){
  const source=ifsField(entry,product,state.validTime,interval);
  if(!source)return unavailable(product==="cloud_total"?"A Área B do IFS não publica nebulosidade total.":"Produto IFS indisponível nesta hora.");
  return source;
 }
 if(!entry?.cycle)return unavailable("Ainda não há um ciclo validado para este modelo.");
 const key=rain&&interval===3?"precipitation_3h"
  :product===combinedWind?(model==="icon_global"?"wind_max10":"wind_gust"):product;
 const field=step?.fields?.[key],wind=step?.fields?.wind_speed_10m_derived;
 const rainHours=field?.temporal?.end_step-field?.temporal?.start_step;
 if(field?.status!=="success"||!field.url||(rain&&rainHours!==interval)){
  if(model==="aifs_single"&&product==="precipitation_total"&&!step)return unavailable("Precipitação AIFS apenas nos prazos nativos de 6 h.");
  return unavailable(rain&&interval===3?"Acumulado de 3 h indisponível neste ciclo e hora.":"Produto indisponível nesta hora no último ciclo validado.");
 }
 const source={status:"success",meta:{cycle:entry.cycle,lead_hours:step.lead_hours,
  interval_label:field.temporal?.label},rows:()=>csvRows(field.url),
 };
 if(product===combinedWind){
  if(wind?.status!=="success"||!wind.url)return unavailable("Vento e rajadas não estão ambos disponíveis nesta hora.");
  source.windRows=()=>csvRows(wind.url);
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
const gustLabels=new Set([0,5,10,15,20,25,30,40,50,60,80,100]);
gustScale.labels=GUST_LIMITS.map(value=>gustLabels.has(value)?String(value):"");
const cloudScale=scale(CLOUD_LIMITS,CLOUD_COLORS,"%");
function productScale(product){
 return product==="precipitation_total"?rainScale:product===combinedWind?gustScale:cloudScale;
}
function gridAxis(positions, project, size, edgeCells){
 const coordinates=positions.map(project);
 const spacing=Math.min(...positions.slice(1).map((value,index)=>Math.abs(value-positions[index])));
 const direction=Math.sign(coordinates.at(-1)-coordinates[0]);
 const first=coordinates[0]*direction,last=coordinates.at(-1)*direction;
 const before=Math.abs(project(positions[0]-spacing*edgeCells)-coordinates[0]);
 const after=Math.abs(project(positions.at(-1)+spacing*edgeCells)-coordinates.at(-1));
 return Array.from({length:size},(_,pixel)=>{
  const center=(pixel+.5)*direction;
  if(center<first-before||center>last+after)return null;
  if(center<=first)return [0,0,0];
  if(center>=last)return [positions.length-1,positions.length-1,0];
  const upper=coordinates.findIndex(position=>position*direction>=center);
  const lower=upper-1;
  if(Math.abs(positions[upper]-positions[lower])>spacing+1e-6)return null;
  return [lower,upper,(pixel+.5-coordinates[lower])/(coordinates[upper]-coordinates[lower])];
 });
}

function regularSampler(rows,values,{x,y,width,height},edgeCells){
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
 const across=gridAxis(longitudes,x,width,edgeCells);
 const down=gridAxis(latitudes,y,height,edgeCells);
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
 const key=width+"x"+height+"|"+rows.map(({latitude,longitude})=>latitude+"/"+longitude).join("|");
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
 const factor=product===combinedWind?KNOTS_PER_MS:1;
 const values=rows.map(row=>valueOf(row,product)*factor);
 // Coarse CSVs are cut at Area B. Hold the last row/column for up to one grid interval at the cut.
 const edgeCells=mapView&&(model==="aifs_single"||model==="gfs")?1:.5;
 const sample=model==="icon_global"?iconSampler(rows,values,geometry):regularSampler(rows,values,geometry,edgeCells);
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
  pixels.data[pixel+3]=255;
 }
 ctx.putImageData(pixels,0,0);
}
function drawWind(ctx,rows,{x,y,width,height,pixelRatio}){
 const step=48*pixelRatio;
 const cells=new Map();
 for(const {latitude,longitude,u10_ms:u,v10_ms:v} of rows){
  if(![latitude,longitude,u,v].every(Number.isFinite))continue;
  const px=x(longitude),py=y(latitude);
  if(px<0||px>width||py<0||py>height)continue;
  const col=Math.floor(px/step),line=Math.floor(py/step);
  const distance=Math.hypot(px-(col+.5)*step,py-(line+.5)*step);
  const key=line+"/"+col;
  if(!cells.has(key)||distance<cells.get(key).distance)cells.set(key,{px,py,u,v,distance});
 }
 ctx.save();
 ctx.scale(pixelRatio,pixelRatio);
 ctx.lineCap="round";
 ctx.lineJoin="round";
 for(const {px,py,u,v} of cells.values()){
  const speed=Math.hypot(u,v);
  let knots=Math.round(speed*KNOTS_PER_MS/5)*5;
  const x0=px/pixelRatio,y0=py/pixelRatio;
  const lines=new Path2D(),flags=new Path2D();
  if(!knots)lines.arc(x0,y0,2.4,0,Math.PI*2);
  else{
   const dx=-u/speed,dy=v/speed;
   const length=Math.max(15,Math.floor(knots/50)*5+Math.floor(knots%50/10)*3+5);
   const tipX=x0+dx*length,tipY=y0+dy*length;
   lines.moveTo(x0,y0);
   lines.lineTo(tipX,tipY);
   let offset=0;
   while(knots>=50){
    const fx=tipX-dx*offset,fy=tipY-dy*offset;
    flags.moveTo(fx,fy);
    flags.lineTo(fx-dx*5,fy-dy*5);
    flags.lineTo(fx-dx*5-dy*7,fy-dy*5+dx*7);
    flags.closePath();
    knots-=50;
    offset+=5;
   }
   while(knots>=5){
    const full=knots>=10;
    if(!full&&offset===0)offset=3;
    const fx=tipX-dx*offset,fy=tipY-dy*offset,barb=full?7:4;
    lines.moveTo(fx,fy);
    lines.lineTo(fx+dx*2-dy*barb,fy+dy*2+dx*barb);
    knots-=full?10:5;
    offset+=3;
   }
  }
  ctx.strokeStyle="#ffffff";
  ctx.lineWidth=2.7;
  ctx.stroke(lines);
  ctx.stroke(flags);
  ctx.strokeStyle="#172b3d";
  ctx.fillStyle="#172b3d";
  ctx.lineWidth=1.15;
  ctx.stroke(lines);
  ctx.fill(flags);
 }
 ctx.restore();
}
function drawChart(canvas,rows,windRows,product,model){
 const wind=product==="wind_speed_10m_derived";
 const combined=product===combinedWind;
 const style=wind?{}:productScale(product);
 productMaps.renderGrid(canvas,(ctx,geometry)=>{
  if(!wind)drawField(ctx,rows,product,model,geometry);
  if(wind||combined)drawWind(ctx,windRows??rows,geometry);
 },style,mapView);
}
function productLabel(product,model){
 if(product==="precipitation_total")return "Precipitação · "+precipitationHours(model)+" h";
 if(product==="wind_speed_10m_derived")return "Vento médio 10 m";
 return PRODUCTS.find(([id])=>id===product)?.[1]||product;
}
const chartMonths=["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"];
const chartWeekdays=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
function chartTimestamp(date,run){
 const pad=value=>String(value).padStart(2,"0");
 const day=pad(date.getUTCDate());
 const month=chartMonths[date.getUTCMonth()];
 const clock=pad(date.getUTCHours())+":"+pad(date.getUTCMinutes())+"Z";
 const time=document.createElement("time");
 time.dateTime=date.toISOString();
 time.textContent=`${run?"RUN":chartWeekdays[date.getUTCDay()]} ${day} ${month} ${clock}`;
 return time;
}
function card(item,validTime){
 const {model,source,chart}=item;
 const label=MODELS.find(([id])=>id===model)[1];
 const title=`${item.label==="Visibilidade"?"ECMWF ENS":label} - ${item.label}`;
 const article=document.createElement("article");
 article.className="wx-card";
 article.dataset.validTime=validTime;
 const head=document.createElement("div");
 head.className="wx-head";
 const name=document.createElement("span");
 name.className="wx-title";
 name.textContent=title;
 const detail=document.createElement("span");
 detail.className="wx-meta";
 const body=document.createElement("div");
 if(chart){
  const hour=new Date(source.meta.cycle.replace(/T(\d{2})Z$/,'T$1:00:00Z'));
  const valid=new Date(validTime.replace(/T(\d{2})Z$/,'T$1:00:00Z'));
  detail.append(chartTimestamp(hour,true),chartTimestamp(valid,false));
  body.className="wx-body";
  chart.className="mapcanvas published-chart";
  chart.setAttribute("role","img");
  chart.setAttribute("aria-label",item.label+" · Área B");
  body.append(chart);
 }else{
  detail.textContent="INDISPONÍVEL";
  body.className="availability warn";
  body.textContent=source.reason||"Carta indisponível para este ciclo e hora válida.";
 }
 head.append(name,detail);
 article.append(head,body);
 return article;
}
async function render(requestedPage=gridPage){
 clearTimeout(timeRenderTimer);
 const version=++renderVersion;
 const validTime=state.validTime;
 const cards=$("cards");
 const columns=Number($("gridColumns").value);
 const rows=Number($("gridRows").value);
 const pairs=validTime?[...state.products].flatMap(product=>
  [...state.models].map(model=>({model,product:product===combinedWind&&model==="aifs_single"
   ?"wind_speed_10m_derived":product}))
 ):[];
 const capacity=rows?(columns||(narrowGrid.matches?1:2))*rows:pairs.length||1;
 const pageCount=Math.max(1,Math.ceil(pairs.length/capacity));
 const page=Math.max(0,Math.min(requestedPage,pageCount-1));
 const items=pairs.slice(page*capacity,(page+1)*capacity).map(({model,product})=>({
  model,product,label:productLabel(product,model),source:fieldFile(model,product)
 }));
 if(!items.length){
  gridPage=0;
  gridPageCount=1;
  const empty=document.createElement("div");
  empty.className="empty";
  empty.textContent=validTime?"Seleciona pelo menos um modelo e um produto.":"Sem previsões disponíveis para a Área B.";
  cards.replaceChildren(empty);
  delete cards.dataset.validTime;
  showChartStatus("");
  return;
 }
 const previous=cards.dataset.validTime;
 showChartStatus(previous&&previous!==validTime
  ?`A carregar ${formatTime(validTime)} · em exibição ${formatTime(previous)}.`
  :`A carregar ${formatTime(validTime)}…`,true);
 await Promise.all(items.map(async item=>{
  const {model,product,source}=item;
  if(source.status!=="success")return;
  try{
   if(source.chart){
    item.chart=await source.chart();
   }else{
    const [rows,windRows]=await Promise.all([source.rows(),source.windRows?.()]);
    if(version!==renderVersion)return;
    if(product===combinedWind&&(!rows.some(row=>Number.isFinite(row.value))||
      !(windRows??rows).some(row=>Number.isFinite(row.u10_ms)&&Number.isFinite(row.v10_ms))))return;
    const chart=document.createElement("canvas");
    drawChart(chart,rows,windRows,product,model);
    item.chart=chart;
   }
  }catch{
   // Keep the displayed batch if any requested chart failed to load.
  }
 }));
 if(version!==renderVersion)return;
 if(previous&&cards.querySelector("canvas")&&items.some(({source,chart})=>source.status==="success"&&!chart)){
  showChartStatus(`Sem cartas completas para ${formatTime(validTime)} · em exibição ${formatTime(previous)}.`);
  return;
 }
 gridPage=page;
 gridPageCount=pageCount;
 cards.classList.toggle("fixed-columns",columns>0);
 if(columns)cards.style.setProperty("--chart-columns",String(columns));
 else cards.style.removeProperty("--chart-columns");
 cards.replaceChildren(...items.map(item=>card(item,validTime)));
 cards.dataset.validTime=validTime;
 showChartStatus("");
}
function setupMapView(){
 const backdrop=$("productsBackdrop");
 const css=document.createElement("link");
 css.rel="stylesheet";
 css.href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
 document.head.append(css);
 const script=document.createElement("script");
 script.src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
 script.onload=()=>{
  const map=L.map(backdrop,{
   zoomControl:false,attributionControl:false,tapHold:false
  }).setView([16.8,-168],window.innerWidth>850?5:4);
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",{minZoom:2,maxZoom:18}).addTo(map);
  const out=$("mapZoomOut"), inButton=$("mapZoomIn");
  function syncMapZoom(){
   out.disabled=map.getZoom()<=map.getMinZoom();
   inButton.disabled=map.getZoom()>=map.getMaxZoom();
  }
  out.onclick=()=>map.zoomOut();
  inButton.onclick=()=>map.zoomIn();
  map.on("zoomend",syncMapZoom);
  syncMapZoom();
 };
 document.head.append(script);

 const settings=$("modelSettings");
 const left=$("toggleModels");
 left.classList.add("map-toggle");
 left.setAttribute("aria-label","Modelos e produtos");
 $("mapLayout").prepend(document.querySelector(".grid-settings"));
 const right=$("mapLayoutToggle");
 right.onclick=()=>{
  const panel=$("mapLayout");
  panel.hidden=!panel.hidden;
  right.setAttribute("aria-expanded",String(!panel.hidden));
 };
 $("apply").textContent="Concluir";
 $("apply").addEventListener("click",()=>{
  settings.hidden=true;
  left.setAttribute("aria-expanded","false");
 });

 const play=$("timePlay");
 $("timeSlider").before($("timeForward"));
 let playback;
 play.onclick=()=>{
  if(playback){
   clearInterval(playback);
   playback=undefined;
  }else if(validTimes.length>1){
   playback=setInterval(()=>{
    if($("cards").getAttribute("aria-busy")!=="true")
     setTime((validTimes.indexOf(state.validTime)+1)%validTimes.length);
   },800);
  }
  play.dataset.playing=String(Boolean(playback));
  play.setAttribute("aria-label",playback?"Pausar animação":"Reproduzir animação");
 };
 window.addEventListener("meteofox-time",()=>{play.disabled=validTimes.length<2});
 document.addEventListener("visibilitychange",()=>{
  if(document.hidden&&playback)play.click();
 });

 const board=$("chartBoard");
 let chartZoom=100;
 const zoomOut=$("chartZoomOut"),zoomIn=$("chartZoomIn");
 function setChartZoom(level){
  chartZoom=Math.max(50,Math.min(200,level));
  board.style.setProperty("--chart-zoom",chartZoom+"%");
  board.style.setProperty("--min-card-width",1.8*chartZoom+"px");
  $("chartZoomLevel").value=chartZoom+"%";
  zoomOut.disabled=chartZoom===50;
  zoomIn.disabled=chartZoom===200;
 }
 zoomOut.onclick=()=>setChartZoom(chartZoom-25);
 zoomIn.onclick=()=>setChartZoom(chartZoom+25);
 const handle=$("gridDragHandle");
 const margin=6, timelineSpace=68;
 const clamp=(value,min,max)=>Math.min(Math.max(value,min),Math.max(min,max));
 const rightLimit=()=>window.innerWidth-margin;
 const bottomLimit=()=>window.innerHeight-timelineSpace;
 let x=0,y=0,adjustment;
 function move(left,top){
  x=clamp(left,margin,rightLimit()-board.offsetWidth);
  y=clamp(top,margin,bottomLimit()-board.offsetHeight);
  board.style.left=x+"px";
  board.style.top=y+"px";
 }
 function resize(edge,frame,dx,dy){
  let {left,right,top,bottom}=frame;
  const minWidth=Math.min(180,rightLimit()-margin);
  const minHeight=Math.min(110,bottomLimit()-margin);
  if(edge==="left")left=clamp(left+dx,margin,right-minWidth);
  if(edge==="right")right=clamp(right+dx,left+minWidth,rightLimit());
  if(edge==="top")top=clamp(top+dy,margin,bottom-minHeight);
  if(edge==="bottom")bottom=clamp(bottom+dy,top+minHeight,bottomLimit());
  if(edge==="left"||edge==="right"){
   board.style.width=(right-left)+"px";
  }else{
   board.classList.add("height-resized");
   board.style.height=(bottom-top)+"px";
  }
  move(left,top);
 }
 function bindAdjustment(button,apply,direction){
  button.onpointerdown=event=>{
   if(event.button!==0||adjustment)return;
   adjustment={id:event.pointerId,clientX:event.clientX,clientY:event.clientY,frame:board.getBoundingClientRect()};
   button.setPointerCapture(event.pointerId);
  };
  button.onpointermove=event=>{
   if(adjustment?.id!==event.pointerId)return;
   apply(adjustment.frame,event.clientX-adjustment.clientX,event.clientY-adjustment.clientY);
  };
  button.onlostpointercapture=event=>{
   if(adjustment?.id===event.pointerId)adjustment=undefined;
  };
  button.onkeydown=event=>{
   const delta={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]}[event.key];
   if(!delta||(direction!==undefined&&!delta[direction]))return;
   event.preventDefault();
   apply(board.getBoundingClientRect(),...delta);
  };
 }
 function reposition(){
  if(!adjustment)move(x,y);
 }
 move((window.innerWidth-board.offsetWidth)/2,64);
 new ResizeObserver(reposition).observe(board);
 window.addEventListener("resize",reposition);
 bindAdjustment(handle,(frame,dx,dy)=>move(frame.left+dx,frame.top+dy));
 for(const grip of board.querySelectorAll(".grid-resize")){
  const edge=grip.dataset.edge;
  bindAdjustment(grip,(frame,dx,dy)=>resize(edge,frame,dx,dy),
   edge==="top"||edge==="bottom"?1:0);
 }
}
makeChoices();
makeGridSettings();
if(mapView)setupMapView();
$("toggleModels").onclick=()=>{
 const settings=$("modelSettings");
 settings.hidden=!settings.hidden;
 $("toggleModels").setAttribute("aria-expanded",String(!settings.hidden));
};
$("timeSlider").oninput=event=>setTime(Number(event.target.value),true);
$("timeSlider").onchange=event=>setTime(Number(event.target.value));
$("timeBack").onclick=()=>setTime(validTimes.indexOf(state.validTime)-1);
$("timeForward").onclick=()=>setTime(validTimes.indexOf(state.validTime)+1);
$("rainHours").onchange=()=>render();
$("refresh").onclick=load;
load();
