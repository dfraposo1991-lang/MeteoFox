(() => {
const MODELS=[["aifs_single","AIFS"],["gfs","GFS"],["icon_global","ICON"]];
const PRODUCTS=[["temperature_2m","Temperatura 2 m"],["precipitation_total","Precipitação"],["wind_speed_10m_derived","Vento 10 m"],["wind_gust","Rajadas"],["cloud_low","Nuvens baixas"],["cloud_medium","Nuvens médias"],["cloud_high","Nuvens altas"],["cloud_total","Nebulosidade total"]];
const $=id=>document.getElementById(id);let report=null,series=null;
const state={models:new Set(MODELS.map(x=>x[0])),products:new Set(["temperature_2m","precipitation_total"]),validTime:null};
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
 try{const [r,s]=await Promise.all([fetch("./model_probe/report.json"),fetch("./model_probe/series/manifest.json")]);if(!r.ok||!s.ok)throw Error("Relatórios não encontrados. Abre esta página a partir do artefacto completo da execução.");report=await r.json();series=await s.json();makeChoices();const times=series.display_valid_times||series.valid_times||[];$("validTime").innerHTML=times.map(t=>`<option value="${t}">${t.replace("T"," · ").replace("Z","Z")}</option>`).join("");$("validTime").disabled=!times.length;state.validTime=times[0]||null;$("validTime").value=state.validTime||"";$("cycleInfo").textContent="Ciclos: "+MODELS.map(([k,n])=>n+" "+(report.models?.[k]?.cycle||"—").replace("T"," ")).join(" · ");$("validTime").onchange=e=>{state.validTime=e.target.value;render()};count();render()}
 catch(e){$("cards").innerHTML=`<div class="empty">${e.message}</div>`;$("cycleInfo").textContent="Dados não carregados"}
}
function getField(model,product){
 const fields=report?.area_b_additional_fields?.models?.[model]?.fields||{};
 const key=product==="wind_gust"?(model==="gfs"?"wind_gust":model==="icon_global"?"wind_max10":null):product;
 return key?fields[key]||null:null;
}
function fieldFile(model,product){
 const f=getField(model,product);if(!f)return {status:"unavailable",reason:"Este modelo não disponibiliza ou ainda não foi validado este produto."};
 if(f.status!=="success")return {status:f.status||"unavailable",reason:f.error||"Campo ainda não validado ou seleção temporal ambígua."};
 const cycle=report?.area_b_additional_fields?.models?.[model]?.cycle||report?.models?.[model]?.cycle;
 if(cycle&&state.validTime){
  const normalized=cycle.replace(/T(\d{2})Z$/,"T$1:00:00Z");const valid=new Date(normalized);valid.setUTCHours(valid.getUTCHours()+6);
  const expected=valid.toISOString().slice(0,13)+"Z";
  if(expected!==state.validTime)return {status:"unavailable",reason:"Este produto foi testado apenas no passo +6 h deste ciclo. Não existe ainda um campo validado para a hora selecionada."};
 }
 if(f.file)return {status:"success",file:f.file,meta:{cycle,lead_hours:6},stats:f};
 if(f.area_b_extract?.file)return {status:"success",file:f.area_b_extract.file,meta:{...(f.area_b_extract.metadata||{}),cycle,lead_hours:6},stats:f.area_b_extract};
 return {status:"unavailable",reason:"Campo sem extração utilizável."};
}
function tempFile(model){
 const f=series?.models?.[model]?.steps?.[state.validTime];
 if(f)return f.status==="success"?{status:"success",file:f.file,meta:{cycle:f.cycle,lead_hours:f.lead_hours},stats:f}:{status:f.status,reason:f.error||f.reason||"Dados indisponíveis."};
 const base=report?.models?.[model];
 if(base?.status==="success"&&base.area_b_extract?.file){const d=new Date(base.cycle.replace(/T(\\d{2})Z$/,"T$1:00:00Z"));d.setUTCHours(d.getUTCHours()+6);if(d.toISOString().slice(0,13)+"Z"===state.validTime)return {status:"success",file:base.area_b_extract.file,meta:{cycle:base.cycle,lead_hours:6},stats:base.area_b_extract};}
 return {status:"unavailable",reason:"Este modelo não tem passo correspondente à hora válida selecionada."};
}
function fmt(v){return Number.isFinite(Number(v))?Number(v).toFixed(1):"—"}
async function csvRows(path){const res=await fetch("./"+path.replace(/^\.\//,""));if(!res.ok)throw Error("CSV não encontrado: "+path);const lines=(await res.text()).trim().split(/\r?\n/);const heads=lines.shift().split(",");return lines.map(l=>{const a=l.split(",");return Object.fromEntries(heads.map((h,i)=>[h,a[i]]))})}
function valueOf(row,product){if(product==="temperature_2m")return Number(row.temperature_c??row.value);if(product==="wind_speed_10m_derived")return Number(row.wind_speed_10m_ms??row.value);return Number(row.value)}
function palette(v,min,max){const t=Math.max(0,Math.min(1,(v-min)/(max-min||1)));const stops=[[35,95,170],[52,160,190],[90,180,120],[238,205,75],[224,105,55],[170,48,70]];const p=t*(stops.length-1),i=Math.min(stops.length-2,Math.floor(p)),q=p-i;const c=stops[i].map((x,j)=>Math.round(x+(stops[i+1][j]-x)*q));return `rgb(${c.join(",")})`}
function draw(canvas,rows,product){
 const ctx=canvas.getContext("2d"),w=canvas.width=canvas.clientWidth*devicePixelRatio,h=canvas.height=canvas.clientHeight*devicePixelRatio;ctx.clearRect(0,0,w,h);
 const latKey="latitude",lonKey="longitude";const vals=rows.map(r=>valueOf(r,product)).filter(Number.isFinite);if(!vals.length)return;
 const min=Math.min(...vals),max=Math.max(...vals);ctx.fillStyle="#eef4f6";ctx.fillRect(0,0,w,h);
 const x=lon=>((lon+10)/4)*w,y=lat=>((42.2-lat)/5.3)*h;
 ctx.strokeStyle="#c7d7e0";ctx.lineWidth=1*devicePixelRatio;for(let i=0;i<=4;i++){let xx=w*i/4;ctx.beginPath();ctx.moveTo(xx,0);ctx.lineTo(xx,h);ctx.stroke()}for(let i=0;i<=5;i++){let yy=h*i/5;ctx.beginPath();ctx.moveTo(0,yy);ctx.lineTo(w,yy);ctx.stroke()}
 const cell=Math.max(3,Math.min(10,Math.sqrt(w*h/rows.length)*.62));for(const r of rows){const v=valueOf(r,product);if(!Number.isFinite(v))continue;ctx.fillStyle=palette(v,min,max);const xx=x(Number(r.longitude)),yy=y(Number(r.latitude));ctx.fillRect(xx-cell/2,yy-cell/2,cell,cell)}
 ctx.fillStyle="#36566b";ctx.font=`${10*devicePixelRatio}px Inter`;ctx.fillText("42.2°N",6*devicePixelRatio,13*devicePixelRatio);ctx.fillText("36.9°N",6*devicePixelRatio,h-6*devicePixelRatio);ctx.fillText("10°W",6*devicePixelRatio,h-18*devicePixelRatio);ctx.fillText("6°W",w-34*devicePixelRatio,h-18*devicePixelRatio);
}
function productLabel(p){return PRODUCTS.find(x=>x[0]===p)?.[1]||p}
function card(model,product,source,index){
 const label=MODELS.find(x=>x[0]===model)?.[1]||model;const id="map-"+index;
 if(source.status!=="success")return `<article class="wx-card"><div class="wx-head"><span class="wx-title">${label} · ${productLabel(product)}</span><span class="wx-meta">INDISPONÍVEL</span></div><div class="availability warn">${source.reason||"Dados não disponíveis para esta combinação."}</div></article>`;
 const meta=source.meta||{},stats=source.stats||{};
 const cycle=meta.cycle||report.models?.[model]?.cycle||"";
 const lead=meta.stepType==="accum"?meta.startStep+"–"+meta.endStep+" h acumulados":meta.stepType==="max"?meta.startStep+"–"+meta.endStep+" h · máximo":meta.lead_hours!==undefined?"+"+meta.lead_hours+" h":(meta.startStep!==undefined?meta.startStep+"–"+meta.endStep+" h":"");
 const unit=product==="temperature_2m"?"°C":product==="precipitation_total"?"mm":product.includes("cloud")?"%":product.includes("wind")||product==="wind_gust"?"m/s":"";
 return `<article class="wx-card"><div class="wx-head"><span class="wx-title">${label} · ${productLabel(product)}</span><span class="wx-meta">${cycle.replace("T"," ")} · ${lead}</span></div><div class="wx-body"><canvas class="mapcanvas" id="${id}"></canvas><div class="stats"><span class="stat"><small>Mínimo</small><b>${fmt(stats.minimum??stats.min_c)} ${unit}</b></span><span class="stat"><small>Médio</small><b>${fmt(stats.mean_c??stats.mean)} ${unit}</b></span><span class="stat"><small>Máximo</small><b>${fmt(stats.maximum??stats.max_c)} ${unit}</b></span><span class="stat"><small>Pontos</small><b>${stats.points??"—"}</b></span></div></div></article>`;
}
async function render(){
 if(!report||!series)return;const chosen=[...state.models],products=[...state.products];const items=[];let n=0;
 for(const product of products)for(const model of chosen){const src=product==="temperature_2m"?tempFile(model):fieldFile(model,product);items.push({model,product,src,id:"map-"+n++})}
 $("resultSummary").textContent=items.length+" cartas · hora válida "+(state.validTime||"—")+" UTC";
 if(!items.length){$("cards").innerHTML='<div class="empty">Seleciona pelo menos um modelo e um produto.</div>';return}
 $("cards").innerHTML=items.map((it,i)=>card(it.model,it.product,it.src,i)).join("");
 await Promise.all(items.map(async(it,i)=>{if(it.src.status!=="success")return;try{const rows=await csvRows(it.src.file);const canvas=document.getElementById("map-"+i);if(canvas)draw(canvas,rows,it.product)}catch(e){const c=document.getElementById("map-"+i);if(c)c.outerHTML='<div class="availability error">'+e.message+'</div>'}}));
}
load();
})();