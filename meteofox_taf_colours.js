/* Hourly flight-category interpretation of original TAFs. No external data requests.
 * Time and change groups: NOAA AWC https://aviationweather.gov/help/data/
 * International groups: https://www.weather.gov/media/publications/front/11jul-front.pdf
 * INTER: Australian Bureau of Meteorology https://www.bom.gov.au/aviation/data/education/taf.pdf
 * The existing MeteoFox colour thresholds are injected from meteofox_aviation_codes.js.
 */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.MeteoFoxTafColours=api;
})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const HOUR=3600000,MIN=60000,UNKNOWN='#89939e';
 const emptyState=()=>({visibility:null,ceiling:null});
 const timeParts=(t)=>/^\d{4}(?:\d{2})?$/.test(t)?[+t.slice(0,2),+t.slice(2,4),+(t.slice(4)||0)]:null;
 function candidates(t,anchor){
  const parts=timeParts(t);if(!parts)return [];
  const [day,hour,minute]=parts;
  if(day<1||day>31||hour>24||minute>59||(hour===24&&minute!==0))return [];
  const d=new Date(anchor);
  return [-1,0,1,2].flatMap(k=>{
   const base=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+k,day));
   return base.getUTCDate()===day?[+base+hour*HOUR+minute*MIN]:[];
  });
 }
 function nearest(t,anchor){
  return candidates(t,anchor).sort((a,b)=>Math.abs(a-anchor)-Math.abs(b-anchor))[0];
 }
 function within(t,anchor,lo,hi){
  return candidates(t,anchor).filter(x=>x>=lo&&x<=hi).sort((a,b)=>a-b)[0];
 }
 function range(token,anchor,lo,hi){
  if(!/^\d{4}\/\d{4}$/.test(token||''))return null;
  const [a,b]=token.split('/');
  const start=within(a,anchor,lo,hi);
  const end=within(b,anchor,start+MIN,hi);
  return Number.isFinite(start)&&Number.isFinite(end)&&start<end?[start,end]:null;
 }
 function parseState(tokens){
  const out={};let cloud=false,ceiling=Infinity,cloudUnknown=false;
  for(let i=0;i<tokens.length;i++){
   const t=tokens[i],next=tokens[i+1]||'';
   if(t==='CAVOK'){out.visibility=10000;cloud=true;ceiling=Infinity;cloudUnknown=false;continue;}
   if(/^(?:NSC|NCD|SKC|CLR)$/.test(t)){cloud=true;continue;}
   if(t==='////'||t==='////SM'){out.visibility=null;continue;}
   if(/^\d{4}(?:NDV)?$/.test(t)){
    const v=+t.slice(0,4);out.visibility=v===9999?10000:v;continue;
   }
   if(/^\d{4}[NSEW]{1,2}$/.test(t))continue; // directional minimum, not prevailing visibility
   // Mixed whole and fractional statute miles; process as one group.
   if(/^\d+$/.test(t)&&/^\d+\/\d+SM$/.test(next)){
    const [n,k]=next.slice(0,-2).split('/').map(Number);
    out.visibility=k>0?(+t+n/k)*1609.344:null;i++;continue;
   }
   const v=t.match(/^([PM]?)(\d+(?:\/\d+)?)SM$/);
   if(v){
    const [a,b]=v[2].split('/').map(Number),m=b===undefined?a:b>0?a/b:NaN;
    // P and M are strict inequalities; epsilon resolves exact category boundaries.
    out.visibility=Number.isFinite(m)?Math.max(0,m*1609.344+(v[1]==='P'?0.001:v[1]==='M'?-0.001:0)):null;continue;
   }
   const layer=t.match(/^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(?:CB|TCU|\/\/\/)?$/);
   if(layer){
    cloud=true;
    if(/^(BKN|OVC|VV)$/.test(layer[1])){
     if(layer[2]==='///')cloudUnknown=true;else ceiling=Math.min(ceiling,+layer[2]*100);
    }
    continue;
   }
   if(/^(?:BKN|OVC|VV)(?:\/|\d)/.test(t)){cloud=true;cloudUnknown=true;}
  }
  if(cloud)out.ceiling=cloudUnknown?null:ceiling;
  return out;
 }
 function merge(state,patch){return Object.assign({},state,patch);}
 const marker=t=>/^(?:FM\d{6}|BECMG|TEMPO|INTER|PROB30|PROB40)$/.test(t||'');
 function parse(item,expectedIcao){
  const raw=String(item?.raw||'').trim();
  if(!raw)return {error:'missing'};
  const anchor=Date.parse(item.utc);
  if(!Number.isFinite(anchor))return {error:'invalid',raw};
  const tok=raw.toUpperCase().replace(/=+\s*$/,'').split(/\s+/).filter(Boolean);
  if(tok.some(t=>t==='NIL'||t==='CNL'))return {error:'cancelled',raw};
  // Unknown international change indicators must not silently become prevailing.
  if(tok.some(t=>/^(?:INTER|PROB\d{2}|FM\d+|BECMG|TEMPO)$/.test(t)&&!marker(t)))return {error:'unsupported',raw};
  const issueIndex=tok.findIndex(t=>/^\d{6}Z$/.test(t));
  if(issueIndex<1||!/^\d{4}\/\d{4}$/.test(tok[issueIndex+1]||''))return {error:'invalid',raw};
  const header=tok.slice(0,issueIndex).filter(t=>/^[A-Z]{4}$/.test(t));
  if(expectedIcao&&!header.includes(expectedIcao))return {error:'invalid',raw};
  const issued=nearest(tok[issueIndex].slice(0,6),anchor);
  if(!Number.isFinite(issued)||Math.abs(issued-anchor)>24*HOUR)return {error:'invalid',raw};
  const [a,b]=tok[issueIndex+1].split('/');
  const start=nearest(a,issued);
  const end=within(b,issued,start+MIN,start+48*HOUR);
  if(!Number.isFinite(start)||!Number.isFinite(end)||Math.abs(start-issued)>36*HOUR||issued>=end)return {error:'invalid',raw};
  // RMK terminates coded forecast groups.
  const body=tok.slice(issueIndex+2);
  const remark=body.indexOf('RMK');if(remark>=0)body.length=remark;
  const groups=[];let i=0;
  while(i<body.length&&!marker(body[i]))i++;
  const initial=merge(emptyState(),parseState(body.slice(0,i)));
  
  const changes=[],conditions=[];
  while(i<body.length){
   const head=body[i++];let label=head,period;
   if(head.startsWith('FM')){
    const t=within(head.slice(2),issued,start,end-MIN);
    if(!Number.isFinite(t))return {error:'invalid',raw};
    period=[t,t];
   }else{
    if(/^PROB[34]0$/.test(head)&&['TEMPO','INTER'].includes(body[i])){label+=' '+body[i];i++;}
    period=range(body[i++],issued,start,end);
    if(!period)return {error:'invalid',raw};
   }
   let j=i;while(j<body.length&&!marker(body[j]))j++;
   if(j===i)return {error:'invalid',raw};
   const patch=parseState(body.slice(i,j));
   const group={label,start:period[0],end:period[1],patch,raw:[head,...(label.includes(' ')?[label.split(' ')[1]]:[]),...(head.startsWith('FM')?[]:[body[i-1]]),...body.slice(i,j)].join(' ')};
   groups.push(group);i=j;
   if(head.startsWith('FM')||head==='BECMG'){
    changes.push(group);
   }else conditions.push(group);
  }
  // FM resets the entire forecast including previous conditional groups.
  for(const g of conditions){
   const next=groups.slice(groups.indexOf(g)+1).find(x=>x.label.startsWith('FM'));
   if(next)g.end=Math.min(g.end,next.start);
  }
  changes.sort((a,b)=>a.start-b.start);
  return {raw,issued,start,end,initial,changes,conditions:conditions.filter(g=>g.end>g.start)};
 }
 function prevailingAt(f,t){
  // Overlapping BECMG groups are legal in received international bulletins.
  // During a transition, both old and target conditions can apply; after the
  // end only the new conditions remain. Deduplicate possible combinations
  // of the two relevant elements instead of guessing the exact transition.
  let states=[f.initial];
  for(const g of f.changes){
   if(t<g.start)break;
   if(g.label.startsWith('FM'))states=[merge(emptyState(),g.patch)];
   else{
    const next=states.map(s=>merge(s,g.patch));
    states=t<g.end?[...states,...next]:next;
    states=[...new Map(states.map(s=>[String(s.visibility)+'/'+String(s.ceiling),s])).values()];
   }
  }
  return states;
 }
 function category(state,mode,scale,flight){
  const v=state.visibility,c=state.ceiling;
  if(!Number.isFinite(v)||v<0||!(Number.isFinite(c)||c===Infinity)||c<0)return {code:'—',color:UNKNOWN,rank:Infinity};
  if(mode==='military'){
   const i=scale.findIndex(([, ,vis,base])=>v>=vis&&c>=base);
   const idx=i<0?scale.length-1:i;
   return {code:scale[idx][0],color:scale[idx][1],rank:idx};
  }
  const miles=v/1609.344;
  const code=miles<1||c<500?'LIFR':miles<3||c<1000?'IFR':miles<=5||c<=3000?'MVFR':'VFR';
  return {code,color:flight[code],rank:['VFR','MVFR','IFR','LIFR'].indexOf(code)};
 }
 function worst(list,mode,scale,flight){
  return list.map(s=>category(s,mode,scale,flight)).sort((a,b)=>b.rank-a.rank)[0]||{code:'—',color:UNKNOWN,rank:Infinity};
 }
 function intervals(f,start,end){
  const cuts=[start,end];
  for(const g of f.changes)for(const t of [g.start,g.end])if(t>start&&t<end)cuts.push(t);
  const sorted=[...new Set(cuts)].sort((a,b)=>a-b);
  return sorted.slice(0,-1).flatMap((a,i)=>prevailingAt(f,(a+sorted[i+1])/2));
 }
 function cell(f,hour,mode,scale,flight){
  if(!f||f.error||hour<f.start||hour>=f.end)return null;
  const end=Math.min(hour+HOUR,f.end);
  const prevailing=intervals(f,hour,end);
  const main=worst(prevailing,mode,scale,flight);
  const mainParts=[...new Map(prevailing.map(s=>category(s,mode,scale,flight)).map(c=>[c.code,c])).values()];
  const transition=f.changes.some(g=>g.label==='BECMG'&&g.start<end&&g.end>hour);
  const bands=f.conditions.filter(g=>g.start<end&&g.end>hour).flatMap(g=>{
   const spanA=Math.max(hour,g.start),spanB=Math.min(end,g.end);
   const baseStates=intervals(f,spanA,spanB);
   const states=baseStates.map(s=>merge(s,g.patch));
   // Compare each possible prevailing state with its own conditional result.
   // Wind-only groups and changes within the same category do not get a band.
   // During BECMG, keep a band if either possible state changes category.
   if(!states.some((s,i)=>category(s,mode,scale,flight).code!==category(baseStates[i],mode,scale,flight).code))return [];
   return [{label:g.label,raw:g.raw,start:g.start,end:g.end,...worst(states,mode,scale,flight)}];
  });
  return {main,mainParts,transition,bands};
 }
 // Browser UI: data providers share the existing Aerodromes snapshot/cache.
 function mount(options){
  const d=document,btn=d.getElementById('tafColoursOpen'),panel=d.getElementById('tafColoursPanel');
  if(!btn||!panel)return;
  const $=id=>d.getElementById(id),input=$('tafColoursIcao'),scaleSelect=$('tafColoursScale'),grid=$('tafColoursGrid'),notice=$('tafColoursStatus'),detail=$('tafColoursDetail'),form=$('tafColoursForm');
  const legend=$('tafColoursLegend');
  const en=d.documentElement.lang==='en-GB',tr=(pt,eng)=>en?eng:pt;
  if(en){
   btn.textContent='Colour table';$('tafColoursIcaoLabel').textContent='Aerodromes · ICAO';
   $('tafColoursScaleLabel').textContent='Colour scale';$('tafColoursSubmit').textContent='Show forecasts';
   $('tafColoursNote').textContent='UTC hour · diagonal for transitions · TEMPO/PROB/INTER bands only if the category changes. Derived from the TAF; refer to the original bulletin.';
   grid.setAttribute('aria-label','Forecast table');
  }
  const short=t=>new Date(t).toISOString().slice(11,16)+'Z';
  const date=t=>new Date(t).toISOString().slice(8,10)+'/'+new Date(t).toISOString().slice(5,7);
  const stamp=t=>date(t)+' '+short(t);
  let selected=[],revision=0,waiting=false,invalid=[],lastWidth=0,resizeFrame=0;
  function el(tag,cls,content){const a=d.createElement(tag);if(cls)a.className=cls;if(content!==undefined)a.textContent=content;return a;}
  const errors={missing:tr('TAF indisponível','No TAF available'),invalid:tr('TAF sem interpretação segura','TAF could not be interpreted safely'),unsupported:tr('Grupo não suportado','Unsupported group'),cancelled:tr('TAF cancelado / NIL','TAF cancelled / NIL'),expired:tr('TAF expirado','TAF expired'),future:tr('Emissão futura','Future issue time')};
  function showDetail(id,f,h,c){
   detail.replaceChildren(
    el('strong','',id+' · '+stamp(h)+'–'+short(h+HOUR)),
    el('p','',tr('Predominante: ','Prevailing: ')+c.mainParts.map(p=>p.code).join(' → ')+(c.bands.length?' · '+c.bands.map(g=>g.label+': '+g.code).join(' · '):'')),
    el('pre','',f.raw.replace(/\s+(?=(?:BECMG|PROB[34]0|FM\d{6}|TEMPO|INTER)\b)/g,(m,offset,s)=>/PROB[34]0$/.test(s.slice(0,offset))?' ':'\n'))
   );detail.hidden=false;
  }
  function swatch(c,label){
   const b=el('span','taf-colour-part');b.style.backgroundColor=c.color;b.style.color=['WHT','YLO','AMB'].includes(c.code)?'#172532':'#fff';
   if(label)b.append(el('span','taf-band-label',label));
   return b;
  }
  function render(){
   if(panel.hidden||waiting)return;
   const oldScroll=grid.querySelector('.taf-mobile-scroll .taf-time-scroll')?.scrollLeft||0;
   lastWidth=grid.clientWidth;
   grid.replaceChildren();detail.hidden=true;
   if(legend){
    legend.replaceChildren();
    const entries=scaleSelect.value==='military'?options.military.map(([code,color])=>[code,color]):Object.entries(options.flight);
    for(const [code,color] of [...entries,['—',UNKNOWN]]){
     const key=el('span','taf-legend-key');const patch=el('i','');patch.style.backgroundColor=color;patch.setAttribute('aria-hidden','true');
     key.append(patch,el('span','',code));legend.append(key);
    }
   }
   const now=Date.now();
   const local=options.getLocal(),world=options.getWorld(),localSet=options.localCodes;
   const forecasts=selected.map(id=>{
    const f=parse((localSet.has(id)?local:world)?.taf?.[id],id);
    if(!f.error&&f.end<=now)f.error='expired';
    if(!f.error&&f.issued>now+5*MIN)f.error='future';
    return {id,f};
   });
   const usable=forecasts.filter(x=>!x.f.error);
   const messages=invalid.length?[tr('ICAO inválidos: ','Invalid ICAO: ')+invalid.join(' ')]:[];
   notice.textContent=messages.join(' · ');
   if(!selected.length){notice.textContent=tr('Introduz um ou vários códigos ICAO.','Enter one or more ICAO codes.');return;}
   if(!usable.length){
    const list=el('ul','taf-colour-errors');for(const {id,f} of forecasts)list.append(el('li','',id+' · '+errors[f.error]));grid.append(list);return;
   }
   const start=Math.min(...usable.map(x=>x.f.start)),end=Math.max(...usable.map(x=>x.f.end));
   const hours=[];for(let h=start;h<end;h+=HOUR)hours.push(h);
   const mode=scaleSelect.value;
   // Compute all valid hours first. Android/APK and Apple touch devices
   // use one uninterrupted row per ICAO with a horizontally scrollable timeline.
   const rows=forecasts.map(({id,f})=>({id,f,cells:hours.map(h=>cell(f,h,mode,options.military,options.flight))}));
   const maxBands=rows.reduce((n,r)=>r.cells.reduce((m,c)=>Math.max(m,c?.bands.length||0),n),0);
   const rowSize=Math.max(48,13+17*maxBands);
   const available=Math.max(34,lastWidth-rowSize);
   const mobile=d.documentElement.classList.contains('mf-mobile-layout')||navigator.userAgentData?.platform?.toLowerCase()==='android'||/\bAndroid\b|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)||d.documentElement.classList.contains('mf-apk-webview')||matchMedia('(max-width:650px), (pointer:coarse) and (hover:none)').matches;
   const perBlock=mobile?hours.length:Math.max(1,Math.floor(available/34));
   const hourSize=Math.max(34,Math.min(36,Math.floor(available/Math.min(hours.length,perBlock))));
   grid.style.setProperty('--taf-size',rowSize+'px');
   grid.style.setProperty('--taf-hour-size',hourSize+'px');
   for(let offset=0;offset<hours.length;offset+=perBlock){
   const blockHours=hours.slice(offset,offset+perBlock),block=el('div','taf-grid-block'+(mobile?' taf-mobile-scroll':''));
   // Two sibling tables: the ICAO column never overlays the time columns.
   const labels=el('table','taf-colour-table taf-label-table');labels.setAttribute('aria-label','ICAO');
   const leftHead=labels.createTHead().insertRow(),leftTitle=el('th','taf-colour-icao');leftTitle.scope='col';
   leftTitle.append(el('div','taf-label-box','ICAO'));leftHead.append(leftTitle);
   const labelBody=labels.createTBody(),timeScroll=el('div','taf-time-scroll');
   timeScroll.setAttribute('aria-label',mobile?tr('Períodos horários, deslocar horizontalmente','Hourly periods, scroll horizontally'):tr('Períodos horários','Hourly periods'));
   if(mobile)timeScroll.tabIndex=0;
   const table=el('table','taf-colour-table taf-time-table');table.setAttribute('aria-label',tr('Previsão horária TAF UTC','Hourly TAF forecast UTC'));
   const thead=table.createTHead(),header=thead.insertRow();
   for(const h of blockHours){
    const th=el('th','taf-hour');th.scope='col';if(h+HOUR<=now)th.classList.add('taf-hour-past');th.append(el('small','',date(h)),el('strong','',short(h).slice(0,2)+'–'+short(h+HOUR).slice(0,2)));th.title=stamp(h)+'–'+stamp(h+HOUR);header.append(th);
   }
   const tbody=table.createTBody();
   for(const {id,f,cells} of rows){
    const row=tbody.insertRow(),labelRow=labelBody.insertRow(),th=el('th','taf-colour-icao');th.scope='row';
    row.dataset.icao=id;
    const box=el('div','taf-label-box',id);box.id='taf-label-'+offset+'-'+id;
    const compactError={missing:tr('Sem TAF','No TAF'),invalid:tr('TAF inválido','Invalid TAF'),unsupported:tr('Não suportado','Unsupported'),cancelled:tr('TAF NIL/CNL','TAF NIL/CNL'),expired:tr('TAF expirado','TAF expired'),future:tr('Emissão futura','Future issue')};
    if(f.error){box.append(el('small','taf-row-status',compactError[f.error]));box.title=errors[f.error];}
    else {box.append(el('small','taf-row-status',date(f.issued)+'\n'+short(f.issued)));box.title=tr('Emissão ','Issued ')+stamp(f.issued);}
    th.append(box);labelRow.append(th);row.setAttribute('aria-labelledby',box.id);
    for(let i=0;i<blockHours.length;i++){
     const h=blockHours[i],td=row.insertCell(),c=cells[offset+i];
     if(!c){td.className='taf-outside';td.setAttribute('aria-label',f.error?errors[f.error]:tr('Fora da validade','Outside validity'));continue;}
     const button=el('button','taf-colour-cell');button.type='button';
     if(h+HOUR<=now)button.classList.add('taf-past');
     button.title=id+' '+stamp(h)+': '+c.mainParts.map(p=>p.code).join(' → ')+(c.bands.length?' · '+c.bands.map(g=>g.label+' '+g.code).join(' · '):'');
     button.setAttribute('aria-label',button.title);
     const main=swatch(c.main);main.classList.add('taf-base');
     if(c.mainParts.length>1){
      // Left denotes earlier/initial conditions, right the target. BECMG
      // does not imply the target is already reached. Diagonal boundaries
      // communicate the transition without assigning an exact time.
      const n=c.mainParts.length;
      const stops=c.mainParts.flatMap((p,i)=>[p.color+' '+(100*i/n)+'%',p.color+' '+(100*(i+1)/n)+'%']);
      main.style.backgroundImage='linear-gradient('+(c.transition?'135deg':'90deg')+', '+stops.join(', ')+')';
      main.dataset.transition=c.transition?'becmg':'fm';
     }
     button.append(main);
     for(const g of c.bands)button.append(swatch(g,g.label));
     button.addEventListener('click',()=>showDetail(id,f,h,c));
     td.append(button);
    }
   }
   timeScroll.append(table);block.append(labels,timeScroll);grid.append(block);
   if(mobile)timeScroll.scrollLeft=oldScroll;
   }
  }
  async function submit(event){
   event.preventDefault();
   const tokens=input.value.toUpperCase().trim().split(/[\s,;]+/).filter(Boolean);
   const rev=++revision;
   selected=[...new Set(tokens.filter(t=>/^[A-Z]{4}$/.test(t)))];
   invalid=[...new Set(tokens.filter(t=>!/^[A-Z]{4}$/.test(t)))];
   // Retain every valid requested code, with a transparent complexity limit.
   if(selected.length>100){selected=[];waiting=false;grid.replaceChildren();notice.textContent=tr('Consulta até 100 ICAO de cada vez.','Enter up to 100 ICAO codes at a time.');return;}
   waiting=true;detail.hidden=true;grid.replaceChildren();notice.textContent=tr('A consultar TAF…','Loading TAF…');
   try{
    await Promise.allSettled([
     selected.some(id=>options.localCodes.has(id))?options.loadLocal():null,
     selected.some(id=>!options.localCodes.has(id))?options.loadWorld():null
    ]);
   }finally{
    if(rev===revision){waiting=false;render();}
   }
  }
  form.addEventListener('submit',submit);
  scaleSelect.addEventListener('change',render);
  btn.hidden=false;btn.addEventListener('click',()=>{panel.hidden=!panel.hidden;btn.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden){render();input.focus();}});
  // Width can change with browser resizing, phone rotation or the host layout.
  // This is a visual reflow only; no extra data requests are made.
  if(typeof ResizeObserver==='function')new ResizeObserver(()=>{
   if(panel.hidden||waiting||!grid.clientWidth||grid.clientWidth===lastWidth)return;
   cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(render);
  }).observe(grid);
  // Only re-render when the existing source updates; never initiate a fetch.
  return {refresh:render};
 }
 return {parseState,parse,category,cell,mount,HOUR};
});
