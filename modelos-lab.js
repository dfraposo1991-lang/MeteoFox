(() => {
const MODELS=[["ifs","IFS 0.1°"],["aifs_single","AIFS Single"],["gfs","GFS 0.25°"],["icon_global","ICON Global"]];
const PRODUCTS=[["precipitation_total","Precipitação"],["wind_speed_10m_derived","Vento médio 10 m"],["wind_gust","Rajadas"],["cloud_low","Nuvens baixas"],["cloud_medium","Nuvens médias"],["cloud_high","Nuvens altas"],["cloud_total","Nebulosidade total"]];
const $=id=>document.getElementById(id);let report=null,series=null;
const state={models:new Set(MODELS.map(x=>x[0])),products:new Set(["precipitation_total","wind_speed_10m_derived","wind_gust"]),validTime:null};
const labels=Object.fromEntries(MODELS);
function makeChoices(){
 $("modelChoices").innerHTML=MODELS.map(([id,label])=>`<label class="check"><input type="checkbox" data-model="${id}" checked><span>${label}</span></label>`).join("");
 $("productChoices").innerHTML=PRODUCTS.map(([id,label])=>`<label class="check"><input type="checkbox" data-product="${id}" ${state.products.has(id)?"checked":""}><span>${label}</span></label>`).join("");
 $("modelChoices").addEventListener("change",e=>{const x=e.target;if(!x.dataset.model)return;x.checked?state.models.add(x.dataset.model):state.models.delete(x.dataset.model);count()});
 $("productChoices").addEventListener("change",e=>{const x=e.target;if(!x.dataset.product)return;x.checked?state.products.add(x.dataset.product):state.products.delete(x.dataset.product);count()});
 $("modelsAll").onclick=()=>toggleAll("model");$("productsAll").onclick=()=>toggleAll("product");
 $("apply").onclick=render;
}
function toggleAll(kind){const isModel=kind==="model",set=isModel?state.models:state.products,all=isModel?MODELS:PRODUCTS; if(set.size===all.length)set.clear();else all.forEach(x=>set.add(x[0]));document.querySelectorAll(isModel?"[data-model]":"[data-product]").forEach(x=>x.checked=set.has(x.dataset[isModel?"model":"product"]));count()}
function count(){$("selectionCount").textContent=state.models.size+" modelos · "+state.products.size+" produtos · "+(state.models.size*state.products.size)+" cartas possíveis"}
async function load(){
 try{const [r,s]=await Promise.all([fetch("./model_probe/report.json"),fetch("./model_probe/series/manifest.json")]);if(!r.ok||!s.ok)throw Error("Relatórios não encontrados. Abre esta página a partir do artefacto completo da execução.");report=await r.json();series=await s.json();makeChoices();const times=series.display_valid_times||series.valid_times||[];$("validTime").innerHTML=times.map(t=>`<option value="${t}">${t.replace("T"," · ").replace("Z","Z")}</option>`).join("");$("validTime").disabled=!times.length;state.validTime=times[0]||null;$("validTime").value=state.validTime||"";$("cycleInfo").textContent="Ciclos: "+MODELS.map(([k,n])=>n+" "+(series.models?.[k]?.cycle||report.models?.[k]?.cycle||"—").replace("T"," ")).join(" · ");$("validTime").onchange=e=>{state.validTime=e.target.value;render()};count();render()}
 catch(e){$("cards").innerHTML=`<div class="empty">${e.message}</div>`;$("cycleInfo").textContent="Dados não carregados"}
}
function fieldFile(model,product){
 const aliases={wind_gust:model==="ifs"?"wind_gust":model==="gfs"?"wind_gust":model==="icon_global"?"wind_max10":null};
 const key=product==="wind_gust"?(aliases.wind_gust||null):product;
 if(!key)return {status:"unavailable",reason:model==="aifs_single"&&product==="wind_gust"?"AIFS Single não disponibiliza um campo de rajada de 10 m no catálogo Open Data da ECMWF.":"Este modelo não disponibiliza este produto."};
 const step=series?.models?.[model]?.steps?.[state.validTime];
 const f=step?.fields?.[key];
 if(!f&&model==="aifs_single"&&step===undefined&&product==="precipitation_total")return {status:"unavailable",reason:"O AIFS fornece precipitação apenas nos prazos nativos de 6 h."};
 if(!f)return {status:"unavailable",reason:"Sem dados deste produto à hora selecionada no último ciclo validado."};
 if(f.status!=="success")return {status:"unavailable",reason:f.error||"Campo indisponível neste passo."};
 const meta=f.grib_metadata||{},temporal=f.temporal||{};
 return {status:"success",file:f.file,meta:{cycle:step.cycle,lead_hours:step.lead_hours,
  stepType:meta.stepType,startStep:meta.startStep,endStep:meta.endStep,interval_label:temporal.label},
  stats:f,units:f.units};
}
function fmt(v){return Number.isFinite(Number(v))?Number(v).toFixed(1):"—"}
async function csvRows(path){const res=await fetch("./"+path.replace(/^\.\//,""));if(!res.ok)throw Error("CSV não encontrado: "+path);const lines=(await res.text()).trim().split(/\r?\n/);const heads=lines.shift().split(",");return lines.map(l=>{const a=l.split(",");return Object.fromEntries(heads.map((h,i)=>[h,a[i]]))})}
function valueOf(row,product){if(product==="wind_speed_10m_derived")return Number(row.wind_speed_10m_ms??row.value);return Number(row.value)}
const GUST_LEVELS=[0,5,8,10,12,14,15,16,17,18,19,20,21,22,23,24,25,26,28,30,32,34,36,38,40,45,50,55,60,70,80,90,100];
const GUST_COLORS=["#ECECEC","#D7E7EE","#B9D4E4","#A4C6DA","#7FB3D7","#4CA3DC","#B5D9B8","#8FD58F","#57D84B","#24C914","#F2EDC6","#EEE7B0","#E7DEA1","#E4D88B","#E9D061","#E9C542","#F0BB1E","#F2D5D5","#E9A1A1","#EE7272","#FF4B4B","#FF2020","#D3B5E1","#C08ED4","#A567B6","#82428F","#C59A46","#B3822C","#996200","#7F5200","#B6B6B6","#9E9E9E"];
function gustColor(ms){const kt=Math.max(0,Number(ms)*1.9438444924406);let i=GUST_LEVELS.findIndex((v,n)=>n<GUST_LEVELS.length-1&&kt>=v&&kt<GUST_LEVELS[n+1]);if(i<0)i=kt>=100?GUST_COLORS.length-1:0;return GUST_COLORS[i]}
function palette(v,min,max){const t=Math.max(0,Math.min(1,(v-min)/(max-min||1)));const stops=[[35,95,170],[52,160,190],[90,180,120],[238,205,75],[224,105,55],[170,48,70]];const p=t*(stops.length-1),i=Math.min(stops.length-2,Math.floor(p)),q=p-i;const c=stops[i].map((x,j)=>Math.round(x+(stops[i+1][j]-x)*q));return `rgb(${c.join(",")})`}
function draw(canvas,rows,product,range){
 const ctx=canvas.getContext("2d"),w=canvas.width=canvas.clientWidth*devicePixelRatio,h=canvas.height=canvas.clientHeight*devicePixelRatio;ctx.clearRect(0,0,w,h);
 const latKey="latitude",lonKey="longitude";const vals=rows.map(r=>valueOf(r,product)).filter(Number.isFinite);if(!vals.length)return;
 const min=range?.min??Math.min(...vals),max=range?.max??Math.max(...vals);ctx.fillStyle="#eef4f6";ctx.fillRect(0,0,w,h);
 const x=lon=>((lon+10)/4)*w,y=lat=>((42.2-lat)/5.3)*h;
 ctx.strokeStyle="#c7d7e0";ctx.lineWidth=1*devicePixelRatio;for(let i=0;i<=4;i++){let xx=w*i/4;ctx.beginPath();ctx.moveTo(xx,0);ctx.lineTo(xx,h);ctx.stroke()}for(let i=0;i<=5;i++){let yy=h*i/5;ctx.beginPath();ctx.moveTo(0,yy);ctx.lineTo(w,yy);ctx.stroke()}
 const cell=Math.max(3,Math.min(10,Math.sqrt(w*h/rows.length)*.62));for(const r of rows){const v=valueOf(r,product);if(!Number.isFinite(v))continue;ctx.fillStyle=product==="wind_gust"?gustColor(v):palette(v,min,max);const xx=x(Number(r.longitude)),yy=y(Number(r.latitude));ctx.fillRect(xx-cell/2,yy-cell/2,cell,cell)}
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
 if(source.status!=="success")return `<article class="wx-card"><div class="wx-head"><span class="wx-title">${label} · ${productLabel(product,model)}</span><span class="wx-meta">INDISPONÍVEL</span></div><div class="availability warn">${source.reason||"Dados não disponíveis para esta combinação."}</div></article>`;
 const meta=source.meta||{},stats=source.stats||{};
 const cycle=meta.cycle||report.models?.[model]?.cycle||"";
 const lead=meta.interval_label|| (meta.stepType==="accum"?meta.startStep+"–"+meta.endStep+" h acumulados":meta.stepType==="max"?meta.startStep+"–"+meta.endStep+" h · máximo":meta.lead_hours!==undefined?"+"+meta.lead_hours+" h":"");
 const unit=product==="precipitation_total"?"mm":product.includes("cloud")?"%":product.includes("wind")||product==="wind_gust"?"m/s":"";
 return `<article class="wx-card"><div class="wx-head"><span class="wx-title">${label} · ${productLabel(product,model)}</span><span class="wx-meta">${cycle.replace("T"," ")} · ${lead}</span></div><div class="wx-body"><canvas class="mapcanvas" id="${id}"></canvas><div class="stats"><span class="stat"><small>Mínimo</small><b>${fmt(stats.minimum??stats.min_c)} ${unit}</b></span><span class="stat"><small>Médio</small><b>${fmt(stats.mean_c??stats.mean)} ${unit}</b></span><span class="stat"><small>Máximo</small><b>${fmt(stats.maximum??stats.max_c)} ${unit}</b></span><span class="stat"><small>Pontos</small><b>${stats.points??"—"}</b></span></div></div></article>`;
}
async function render(){
 if(!report||!series)return;const chosen=[...state.models],products=[...state.products];const items=[];let n=0;
 for(const product of products)for(const model of chosen){const src=fieldFile(model,product);items.push({model,product,src,id:"map-"+n++})}
 $("resultSummary").textContent=items.length+" cartas · hora válida "+(state.validTime||"—")+" UTC";
 if(!items.length){$("cards").innerHTML='<div class="empty">Seleciona pelo menos um modelo e um produto.</div>';return}
 $("cards").innerHTML=items.map((it,i)=>card(it.model,it.product,it.src,i)).join("");
 const loaded=await Promise.all(items.map(async(it,i)=>{
  if(it.src.status!=="success")return {index:i,item:it,rows:null};
  try{return {index:i,item:it,rows:await csvRows(it.src.file)}}
  catch(e){return {index:i,item:it,rows:null,error:e.message}}
 }));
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
  if(entry.error){if(canvas)canvas.outerHTML='<div class="availability error">'+entry.error+'</div>';continue}
  if(!entry.rows||!canvas)continue;
  const range=ranges[entry.item.product];
  if(entry.item.product==="wind_speed_10m_derived")drawWind(canvas,entry.rows);else draw(canvas,entry.rows,entry.item.product,range);
  if(entry.item.product==="wind_gust"){const note=document.createElement("div");note.className="scale-note";note.textContent="Escala MeteoFox de rajadas, fixa e comum a todos os modelos (kt).";canvas.insertAdjacentElement("afterend",note)}else if(range&&entry.item.product!=="wind_speed_10m_derived"){
   const note=document.createElement("div");note.className="scale-note";
   const unit=entry.item.src.units||(entry.item.product==="precipitation_total"?"mm":entry.item.product.includes("cloud")?"%":"m/s");
   note.textContent="Escala comum dos modelos selecionados: "+fmt(range.min)+"–"+fmt(range.max)+" "+unit;
   canvas.insertAdjacentElement("afterend",note);
  }
 }
}
load();
})();