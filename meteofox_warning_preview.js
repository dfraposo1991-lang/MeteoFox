
(()=>{
 document.body.insertAdjacentHTML('beforeend',"<style>\n#mfWarningPreview{width:calc(100% - 24px);max-height:calc(100dvh - 24px);box-sizing:border-box;padding:0;border:1px solid var(--line,#bfd3e2);border-radius:14px;background:#fff;color:#16466f}\n#mfWarningPreview::backdrop{background:#10263d99}\n.mf-wp-header{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:6px 16px;border-bottom:1px solid #d5e4ed}\n\n.mf-wp-actions{display:flex;align-items:center;gap:8px;margin-left:auto}\n#mfWarningPreview .mf-wp-actions a,#mfWarningPreview .mf-wp-actions a:visited{display:inline-flex;align-items:center;padding:6px 10px;border:1px solid #bdd4e5;border-radius:6px;background:#fff;color:#07518b;font-size:13px;font-weight:700;line-height:1.35;text-decoration:none}\n.mf-wp-actions button{width:32px;height:32px;border:0;border-radius:6px;background:#edf5fa;color:#16466f;font-size:20px}\n#mfWarningPreviewBody{padding:12px 16px 16px}\n\n.mf-wp-axis,.chartAxis{position:relative;display:block;min-height:17px;font-size:11px;white-space:nowrap}\n.mf-wp-axis span[data-tick],.chartAxis span[data-tick]{position:absolute;top:0;transform:translateX(-50%)}\n.mf-wp-axis span[data-tick=\"start\"],.chartAxis span[data-tick=\"start\"]{transform:none}\n.mf-wp-axis span[data-tick=\"end\"],.chartAxis span[data-tick=\"end\"]{transform:translateX(-100%)}\n.mf-wp-axis[data-overlap],.chartAxis[data-overlap]{min-height:33px}\n.mf-wp-axis span[data-overlap],.chartAxis span[data-overlap]{top:16px}\n.warning-day-line{position:absolute;top:-3px;bottom:-3px;border-left:1px solid #718a9f;pointer-events:none;z-index:1}\n\n.mf-wp-cards{display:grid;grid-auto-rows:1fr;align-items:stretch;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:14px;margin-bottom:16px}\n.mf-wp-card{max-height:440px;box-sizing:border-box;display:flex;flex-direction:column;min-width:0;border:1px solid #dfe7ed;border-radius:11px;overflow:hidden}\n.mf-wp-card h3{flex:none;margin:0;padding:7px 14px;background:#16446a;color:white;font-size:19px;line-height:1.35}\n.mf-wp-card-content{min-height:0;overflow:auto;overscroll-behavior:contain}\n.mf-wp-report{padding:10px 13px;border-bottom:1px solid #dfe7ed;overflow-wrap:anywhere}\n.mf-wp-report:last-child{border-bottom:0}\n.mf-wp-report-status{display:grid;grid-template-columns:max-content minmax(0,1fr);align-items:center;gap:8px;margin:5px 0}.mf-wp-phenomena{display:flex;flex-wrap:wrap;justify-content:space-evenly;gap:4px 8px;text-align:center}\n.mf-wp-icon{display:block;font-size:17px}\n.mf-wp-dates{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:6px 0 8px;padding:8px 0;border-block:1px solid #dfe7ed}\n.mf-wp-dates small,.mf-wp-dates time{display:block}\n.mf-wp-dates small{color:#546372}\n.mf-wp-dates time{font-weight:700}\n.mf-wp-note{margin:4px 0 0;white-space:pre-wrap}\n.mf-wp-chart-title{margin:0 12px 10px;font-size:16px}\n@media(max-width:470px){.mf-wp-cards{grid-template-columns:1fr}}\n.mf-wp-scroll{overflow-x:auto;padding:0 12px}\n.mf-wp-chart{min-width:630px}\n.mf-wp-row{display:grid;grid-template-columns:80px minmax(0,1fr);align-items:center;min-height:29px;gap:8px}\n\n.mf-wp-table,.mf-wp-rows{position:relative}\n.mf-wp-day-lines{position:absolute;inset:2.5px 0 2.5px 88px;pointer-events:none}\n.mf-wp-day-lines .warning-day-line{top:0;bottom:0}\n.mf-wp-axis{z-index:2}\n.mf-wp-axis span[data-tick]{background:#fff}\n.mf-wp-track{position:relative;height:24px;background:#edf3f8;border-radius:4px}\n.mf-wp-bar{position:absolute;height:20px;top:2px;box-sizing:border-box;padding:0 4px;border-radius:4px;color:#fff;background:#dc2626;overflow:hidden;white-space:nowrap;font-size:12px;display:grid;place-items:center}\n.mf-wp-bar[data-planned]{background:#dc262620;border:1px dashed #dc2626}\n.mf-wp-lines{position:absolute;inset:2.5px 0 0 88px;pointer-events:none}\n.mf-wp-footer{position:relative;margin-left:88px;font-size:11px}\n.mf-wp-line{position:absolute;top:0;bottom:0;border-left:1px dashed #16466f}\n.mf-wp-label{position:absolute;transform:translateX(-50%);white-space:nowrap;font-variant-numeric:tabular-nums}\n#mfWarningPreview[open]{display:flex;flex-direction:column;overflow:hidden}\n#mfWarningPreview .mf-wp-header{flex:none}\n#mfWarningPreviewBody{min-height:0;min-width:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior-y:contain;touch-action:pan-y pinch-zoom}\n#mfWarningPreview .mf-wp-card-content{overflow-x:hidden;overflow-y:auto;overscroll-behavior-y:auto;touch-action:pan-y pinch-zoom}\n#mfWarningPreview .mf-wp-scroll{overflow-y:hidden;overscroll-behavior-x:contain;overscroll-behavior-y:auto;touch-action:pan-x pan-y pinch-zoom}\n@media (pointer:coarse),(max-height:520px){\n #mfWarningPreview{position:fixed;inset:0;margin:auto;width:min(calc(100% - 12px),100%);max-height:calc(100dvh - 12px)}\n #mfWarningPreviewBody{padding:8px 10px 12px;touch-action:pan-x pan-y pinch-zoom}\n #mfWarningPreview .mf-wp-header{padding:4px 10px}\n #mfWarningPreview .mf-wp-cards{gap:8px}\n}\n</style>\n<dialog id=\"mfWarningPreview\" aria-label=\"Avisos\">\n <div class=\"mf-wp-header\">\n  <div class=\"mf-wp-actions\"><a href=\"./avisos.html\">Mais informações</a><button type=\"button\" aria-label=\"Fechar\">×</button></div>\n </div>\n <div id=\"mfWarningPreviewBody\" aria-live=\"polite\"></div>\n</dialog>\n");
 const dialog=document.getElementById('mfWarningPreview');
 const body=document.getElementById('mfWarningPreviewBody');
 const trigger=document.getElementById('openAvisos');
 const hour=3600000;
 const months=(document.documentElement.lang==='en-GB'?['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC']:['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ']);
 const stamp=ms=>{
  const date=new Date(ms);
  const two=value=>String(value).padStart(2,'0');
  return two(date.getUTCDate())+' '+months[date.getUTCMonth()]+' - '+two(date.getUTCHours())+'Z';
 };
 function make(tag,text,className){
  const element=document.createElement(tag);
  if(text)element.textContent=text;
  if(className)element.className=className;
  return element;
 }
 function previewRows(records,now,lo,hi){
  const visibleDuration=r=>Math.min(r.end,hi)-Math.max(r.start,lo);
  const units='ER1 ER2 ER3 ER4 BA8 BA5 CFMTFA UAL CA DGMFA CT BA1 BA6 BA11 BA4 PS'.split(' ');
  return records.filter(r=>r.type==='Gravoso'&&r.end>now&&r.start<hi)
   .sort((a,b)=>units.indexOf(a.id)-units.indexOf(b.id)||visibleDuration(b)-visibleDuration(a)||a.start-b.start||a.end-b.end);
 }
function warningDays(lo,hi){
 const day=86400000,times=[];
 for(let ms=(Math.floor(lo/day)+1)*day;ms<hi;ms+=day)times.push(ms);
 return times;
}
function warningAxis(axis,lo,hi,days,format){
 const ticks=[lo,...days,hi];
 for(const [index,ms] of ticks.entries()){
  const label=document.createElement('span');
  const inside=index>0&&index<ticks.length-1;
  label.textContent=inside?format(ms).slice(0,6):format(ms);
  label.style.left=(ms-lo)/(hi-lo)*100+'%';
  label.dataset.tick=inside?'day':index===0?'start':'end';
  axis.append(label);
 }
 requestAnimationFrame(()=>{
  if(!axis.isConnected)return;
  const labels=[...axis.children],first=labels[0].getBoundingClientRect(),last=labels.at(-1).getBoundingClientRect();
  for(const label of labels.slice(1,-1)){
   const box=label.getBoundingClientRect();
   if(box.left<first.right||box.right>last.left){
    label.dataset.overlap='';
    axis.dataset.overlap='';
   }
  }
 });
}
 function boundaryTimes(rows,lo,hi){
  return [...new Set(rows.flatMap(r=>[r.start,r.end]))].filter(ms=>ms>lo&&ms<hi).sort((a,b)=>a-b);
 }
 function labelLanes(boxes){
  const rightEdges=[];
  const lanes=boxes.map(box=>{
   let lane=rightEdges.findIndex(right=>right<=box.left);
   if(lane===-1)lane=rightEdges.length;
   rightEdges[lane]=box.right;
   return lane;
  });
  return {lanes,count:rightEdges.length};
 }

 function cardGroups(rows,now){
  const planned=report=>Number(report.start>now);
  const identical=new Map();
  for(const row of rows){
   const phenomena=String(row.phen).split(/[;,\n]+/).map(x=>x.trim().toLowerCase()).sort();
   const key=JSON.stringify([row.type,row.start,row.end,phenomena,row.note.trim()]);
   if(!identical.has(key))identical.set(key,{...row,units:new Set()});
   identical.get(key).units.add(row.id);
  }
  const groups=[];
  for(const report of identical.values()){
   const matching=groups.filter(group=>[...report.units].some(id=>group.units.has(id)));
   const group={units:new Set(report.units),reports:[report]};
   for(const match of matching){
    groups.splice(groups.indexOf(match),1);
    for(const id of match.units)group.units.add(id);
    group.reports.push(...match.reports);
   }
   groups.push(group);
  }
  const units=[...new Set(rows.map(r=>r.id))];
  const order=id=>units.indexOf(id);
  for(const group of groups){
   group.ids=[...group.units].sort((a,b)=>order(a)-order(b));
   group.reports.sort((a,b)=>planned(a)-planned(b)||a.start-b.start||a.end-b.end);
  }
  return groups.sort((a,b)=>planned(a.reports[0])-planned(b.reports[0])||order(a.ids[0])-order(b.ids[0]));
 }
 function renderCards(rows,now){
  const cards=make('div','','mf-wp-cards');
  for(const group of cardGroups(rows,now)){
   const card=make('article','','mf-wp-card');
   const content=make('div','','mf-wp-card-content');
   for(const report of group.reports){
    const block=make('section','','mf-wp-report');
    if(report.units.size!==group.ids.length)block.append(make('strong',group.ids.filter(id=>report.units.has(id)).join(' · ')));
    const status=make('div','','mf-wp-report-status');
    status.append(make('span',report.start>now?'Planeado':'Em vigor'));
    const phenomena=make('div','','mf-wp-phenomena');
    const names=String(report.phen).split(/[;,\n]+/).map(x=>x.trim()).filter(Boolean);
    report.symbols.forEach((icon,index)=>{
     const item=make('div');
     const symbol=make('span',icon,'mf-wp-icon');
     const name=(names[index]||'').replace(icon,'').trim();
     if(name){
      symbol.setAttribute('role','img');
      symbol.setAttribute('aria-label',name);
      symbol.title=name;
     }
     item.append(symbol);
     phenomena.append(item);
    });
    const dates=make('div','','mf-wp-dates');
    for(const [label,ms] of [['Início da validade',report.start],['Fim da validade',report.end]]){
     const column=make('div'),time=make('time',stamp(ms));
     time.dateTime=new Date(ms).toISOString();
     column.append(make('small',label),time);
     dates.append(column);
    }
    status.append(phenomena);
    block.append(status,dates);
    if(report.note.trim())block.append(make('strong','Descrição do aviso'),make('p',report.note,'mf-wp-note'));
    content.append(block);
   }
   card.append(make('h3',group.ids.join(' · ')),content);
   cards.append(card);
  }
  return cards;
 }
 let labelResize;
 function render(records){
  labelResize?.disconnect();
  const now=Date.now(),lo=Math.floor(now/hour)*hour,hi=lo+48*hour;
  const rows=previewRows(records,now,lo,hi);
  body.replaceChildren();
  if(!rows.length){body.textContent='Sem avisos em vigor ou planeados nas próximas 48 horas.';return;}
  body.append(renderCards(rows,now),make('h2','Cronograma temporal · UTC','mf-wp-chart-title'));
  labelResize=timeline(body,rows,now,lo,hi);
 }
 function timeline(body,rows,now,lo,hi){
  const position=ms=>(ms-lo)/(hi-lo)*100+'%';
  const scroller=make('div','','mf-wp-scroll');
  const chart=make('div','','mf-wp-chart');
  const axisRow=make('div','','mf-wp-row'),axis=make('div','','mf-wp-axis');
  const days=warningDays(lo,hi);
  warningAxis(axis,lo,hi,days,stamp);
  axisRow.append(make('span','UTC'),axis);
  const table=make('div','','mf-wp-table');
  table.append(axisRow);
  const rowGroup=make('div','','mf-wp-rows');
  let previousUnit='';
  for(const r of rows){
   const start=Math.max(r.start,lo),end=Math.min(r.end,hi);
   const row=make('div','','mf-wp-row'),track=make('div','','mf-wp-track');
   const bar=make('div',r.symbols.join(' '),'mf-wp-bar');
   const planned=r.start>now;
   const description=r.id+' · '+r.phen+' · '+(planned?'Planeado':'Em vigor')+' · '+stamp(r.start)+' — '+stamp(r.end);
   bar.title=description;
   bar.setAttribute('role','img');
   bar.setAttribute('aria-label',description);
   if(r.color){
    bar.style.background=r.color;
    bar.style.border=planned?'1px dashed #153e62':'none';
    bar.title=description+' · '+r.detail;
    bar.setAttribute('aria-label',bar.title);
    bar.tabIndex=0;
   }else if(planned)bar.dataset.planned='';
   bar.style.left=position(start);
   bar.style.width=(end-start)/(hi-lo)*100+'%';
   track.append(bar);
   const label=make('strong',r.id===previousUnit?'':r.id);
   row.append(label,track);
   rowGroup.append(row);
   previousUnit=r.id;
  }
  const lines=make('div','','mf-wp-lines'),footer=make('div','','mf-wp-footer');
  lines.setAttribute('aria-hidden','true');
  const dayLines=make('div','','mf-wp-day-lines');
  dayLines.setAttribute('aria-hidden','true');
  for(const ms of days){
   const line=make('span','','warning-day-line');
   line.style.left=position(ms);
   dayLines.append(line);
  }
  const labels=[];
  for(const ms of boundaryTimes(rows,lo,hi).filter(ms=>!days.includes(ms))){
   const line=make('span','','mf-wp-line'),label=make('time',stamp(ms),'mf-wp-label');
   line.style.left=label.style.left=position(ms);
   label.dateTime=new Date(ms).toISOString();
   labels.push(label);
   lines.append(line);
   footer.append(label);
  }
  rowGroup.append(dayLines,lines);
  table.append(rowGroup);
  chart.append(table,footer);
  scroller.append(chart);
  body.append(scroller);
  function alignLabels(){
   const {lanes,count}=labelLanes(labels.map(label=>label.getBoundingClientRect()));
   labels.forEach((label,index)=>{label.style.top=5+lanes[index]*16+'px';});
   footer.style.height=5+count*16+'px';
  }
  alignLabels();
  const observer=new ResizeObserver(alignLabels);
  observer.observe(footer,{box:'border-box'});
  return observer;
 }
 async function mfCentralWarnings(){
 const response=await fetch('https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/main/data/avisos.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('HTTP '+response.status);
 const data=await response.json();if(data.schema!==1||!Array.isArray(data.avisos))throw Error('Formato invalido');
 const units='ER1 ER2 ER3 ER4 BA8 BA5 CFMTFA UAL CA DGMFA CT BA1 BA6 BA11 BA4 PS'.split(' ');
 const phen=['💧 Chuva','⚡ Trovoada','💨 Vento','🌨️ Granizo','❄️ Neve','🌡️ Tempo quente','🥶 Tempo frio','🧊 Saraiva'];
 return data.avisos.flatMap(r=>{const ids=[...new Set(String(r.local).split(/[;,\n]+/).map(x=>x.trim().toUpperCase()).filter(Boolean))];const start=Date.parse(r.inicio),end=Date.parse(r.fim);const symbols=String(r.fenomeno).split(/[;,\n]+/).map(x=>x.trim()).filter(Boolean).map(p=>{const m=phen.find(x=>x===p||x.slice(x.indexOf(' ')+1).toLowerCase()===p.toLowerCase());if(!m)throw Error('Fenomeno invalido');return m.split(' ')[0];});if(!ids.length||ids.some(x=>!units.includes(x))||!symbols.length||!['Bandeira','Gravoso'].includes(r.nivel)||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)throw Error('Aviso invalido');return ids.map(id=>({id,type:r.nivel,start,end,symbols,phen:String(r.fenomeno),note:String(r.aviso||'')}));});
}

 let pending;
 async function open(loadRecords=mfCentralWarnings){
  if(dialog.open)return;
  body.textContent='A carregar avisos…';
  dialog.showModal();
  try{
   pending??=loadRecords().finally(()=>{pending=null;});
   const records=await pending;
   if(!Array.isArray(records))throw Error('Avisos indisponíveis');
   if(dialog.open)render(records);
  }catch{if(dialog.open)body.textContent='Não foi possível carregar os avisos.';}
 }
 window.MeteoFoxWarningPreview={open,timeline};
 trigger?.addEventListener('click',()=>open());
 dialog.addEventListener('close',()=>labelResize?.disconnect());
 dialog.querySelector('button').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
})();

;(()=>{
const el=id=>document.getElementById(id),home=!!el('openAvisos'),trigger=el(home?'openAvisos':'warningToggle');
document.body.insertAdjacentHTML('beforeend',`<style>
#waModels:not([hidden]){display:flex;flex-wrap:wrap;justify-content:center;gap:3px;margin:6px 0}
#waBox #waModels button{padding:6px 7px;border-radius:20px;font-size:12px}
#waModels button[aria-pressed=true]{background:#12689a;color:white;border-color:#12689a}
@media(min-width:1181px) and (max-width:1600px){#mfModelBar.waChoosing{top:56px}}
#mfModelBar.waChoosing #tracado{display:none!important}
#mapMain #mfModelBar.waChoosing{visibility:visible!important}
#mfModelBar.waChoosing button{padding-inline:clamp(4px,1.8vw,12px)}
#waMenu,#waBox,#waDialog{font:13px/1.35 system-ui;color:#173652;text-align:left;background:#f8fbfffa;border:1px solid #b5cddd;box-shadow:0 6px 26px #102e4c33;border-radius:13px}
#waMenu,#waBox{position:fixed;z-index:100000;padding:8px}#waMenu[hidden],#waBox[hidden]{display:none!important}
#waMenu button,#waBox button,#waBox select{font:600 13px system-ui;border:1px solid #bfd1df;background:white;color:#133b5e;border-radius:8px;padding:7px;cursor:pointer}
#waMenu button:hover,#waBox button:hover{background:#e2eefb}
#waMenu button{display:block;width:100%;text-align:left;margin:3px 0}
#waBox{right:14px;left:auto;top:118px;width:min(254px,calc(100vw - 38px));max-height:48vh;overflow:auto;box-sizing:content-box}
#waBox .waHeading,#waBox .waRow{display:flex;align-items:center;justify-content:space-between;gap:4px;margin:3px 0 6px}
#waBox .waHeading{background:none;color:#153a59;position:static;padding:0;box-shadow:none;height:auto}
#waBox strong{font:750 14px system-ui}#waBox small{display:block;font:12px/1.35 system-ui;color:#465d71}
#waBox select{min-width:0;max-width:100%;width:100%}#waBox #waKind{width:100%}#waBox .waHeading{flex-wrap:wrap}#waBox #waKind{order:3}#waBox small[hidden]{display:none}#waBox summary{cursor:pointer;margin-top:5px;font-weight:650}
#waDialog{padding:0;width:min(1000px,96vw);height:90dvh;max-width:96vw;max-height:94dvh;overflow:hidden}
#waDialog::backdrop{background:#09233999}#waMap{height:100%;width:100%}
#waDialog #waBox{position:absolute;top:10px;left:10px;max-height:80%}
#waBox .waKey{display:flex;gap:9px;font-size:12px;padding:6px 0}
.waKey i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:3px}
#waBox b{color:#8e4117}#waBox #waInfo{margin:5px 0}
#waBox #waMapMore{display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:100%;margin-top:7px;min-height:34px;padding:7px 10px;border:1px solid #bfd1df;border-radius:8px;background:white;color:#133b5e;font:600 13px system-ui;text-decoration:none;text-align:center}
#waBox #waMapMore:hover,#waBox #waMapMore:focus-visible{background:#e2eefb}
@media(pointer:coarse){#waBox #waMapMore{min-height:44px}}
.mf-warning-popup .leaflet-popup-content{margin:0!important;width:min(360px,calc(100vw - 76px))!important}
.mf-warning-popup .leaflet-popup-content-wrapper{padding:0;overflow:hidden;border-radius:12px}
.mf-warning-popup .leaflet-popup-close-button{color:white!important;z-index:2}
.mf-warning-card{color:#16466f;font:14px/1.45 system-ui,sans-serif;max-height:65vh;overflow:auto}
.mf-warning-head{background:#16466f;color:white;padding:12px 30px 12px 15px}
.mf-warning-head strong{display:block;font-size:21px}
.mf-warning-head small{display:block;color:#e0edf8}
.mf-warning-body{padding:14px;border-bottom:1px solid #dce7ef}
.mf-warning-level{display:block;font-size:17px;margin-bottom:10px}
.mf-warning-phen{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:12px}
.mf-warning-phen span{display:flex;flex-direction:column;align-items:center;flex:1;min-width:65px}
.mf-warning-phen b{font-size:25px}
.mf-warning-dates{display:grid;grid-template-columns:1fr 1fr;gap:8px;border-block:1px solid #dce7ef;padding:10px 0;margin-bottom:12px}
.mf-warning-dates small,.mf-warning-dates strong{display:block}
.mf-warning-dates small{color:#52677a;font-size:11px}
.mf-warning-note{white-space:pre-wrap;overflow-wrap:anywhere;color:#253b4d;margin-top:5px}
.mf-warning-popup .leaflet-popup-content{max-height: min(65dvh, 480px);overflow-y:auto;overscroll-behavior:contain}
.mf-warning-popup .leaflet-popup-close-button{z-index:10!important}
#waHigher{font-size:12px;border-top:1px solid #bfd1df;margin:6px 0;padding-top:4px}
#waHigher summary{color:#15476e}
#waHigher div{margin-top:5px;line-height:1.45;white-space:pre-line}
.mf-warning-popup.waCompact .leaflet-popup-content{width:max-content!important;padding:0!important;max-width:min(290px,calc(100vw - 50px),var(--mf-popup-width,290px))!important;min-width:0!important;max-height:min(58dvh,410px)}
.waCompact .mf-warning-card{display:block!important;width:100%!important;box-sizing:border-box;overflow-wrap:anywhere;font:12px/1.32 system-ui,sans-serif;max-height:none;overflow:visible}
.waCompact .mf-warning-head{display:block;width:100%;box-sizing:border-box;padding:7px 26px 7px 11px}
.waCompact .mf-warning-head strong{font-size:15px}
.waCompact .mf-warning-body{padding:7px 11px}
.waCompact .mf-warning-level{font-size:13px;margin:0}
.waCompact .mf-warning-body small{color:#516579;font-size:11px}
.waCompact .waIntensity{display:block;font-size:13px;margin:2px 0}
.waCompact .waPeriod{font-size:11px;font-variant-numeric:tabular-nums}
@media(max-width:650px){#waBox,#waDialog #waBox{top:auto;bottom:94px;max-height:30vh;left:6px;width:calc(100vw - 38px)}#waDialog #waBox{bottom:9px;width:calc(100% - 32px)}}
body.waOverview :is(#waKind,#waClock,#waModels,#mfUnifiedTime,#mfModelBar,#mapMiniTimeline,#mfForecastCompact,#mfObsCompact,.fc-mobile-nav){display:none!important}
body.waOverview #waBox{width:min(218px,calc(100vw - 38px))}
body.waOverview #waInfo{font-size:11px}
#waSummary,#waDialog{padding:0;margin:auto;box-sizing:border-box;background:white;border:1px solid #c4d6e5;border-radius:13px;font:14px/1.4 system-ui;color:#16466f;overflow:auto;overscroll-behavior:contain}
#waSummary{width:min(1120px,96vw);max-height:90dvh}
#waSummary::backdrop{background:#09233999}
#waDialog{width:100vw;height:100dvh;max-height:100dvh;max-width:100vw;border:0;border-radius:0}
#waSummary .mf-wp-header,#waDialog .mf-wp-header{position:sticky;top:0;background:white;z-index:100001;padding:9px 16px}
#waMore,#waDialog #waBack{width:auto;height:auto;background:#edf5fa;color:#124c78;font:600 13px system-ui;text-decoration:none;padding:8px 12px;border-radius:7px;cursor:pointer}
#waDialog #waClose{display:none}
#waDialog #waBox{top:68px;right:auto;left:12px;max-height:calc(59dvh - 26px)}
#waMap{height:59dvh;min-height:320px}
#waBrief,#waDetail{padding:14px 18px 22px;text-align:left}
.waToolbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:12px}
.waToolbar strong{margin-right:auto;font-size:16px}
.waToolbar input,.waToolbar select{font:13px system-ui;min-width:0;max-width:100%;padding:7px;border-radius:7px;border:1px solid #bfd1df;background:white;color:#16466f}
.waChron .mf-wp-chart{min-width:780px}
.waChron .mf-wp-row{grid-template-columns:166px minmax(0,1fr);min-height:32px}
.waChron .mf-wp-row strong{font:650 13px system-ui}
.waChron .mf-wp-lines,.waChron .mf-wp-day-lines{left:174px}
.waChron .mf-wp-footer{margin-left:174px}
.waChron .mf-wp-bar{font-size:14px;cursor:help}
.waChron .mf-wp-scroll{padding:0}
.waLegend{font-size:12px;color:#496580;margin-bottom:10px}
.waLegend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin:0 4px 0 9px}
#waClock{flex-wrap:wrap}
#waRange{flex:1;min-width:75px}
#waTime{white-space:nowrap}
@media(max-width:650px){
 body>#waBox{right:7px;left:auto;max-width:230px;max-height:39dvh}
 #waDialog #waBox{bottom:auto;left:7px;position:static;margin:5px auto;width:calc(100% - 32px);max-height:40dvh}
 #waMap{height:42dvh;min-height:250px}
 #waDialog #waBox .waHeading{margin:0}
 #waDialog #waBox .waHeading strong{display:none}
 #waDialog #waBox #waKind,#waDialog #waArea{padding:5px}
 #waBrief,#waDetail{padding:10px}
 #waSummary .mf-wp-header,#waDialog .mf-wp-header{padding:6px;gap:3px;font-size:12px}
 #waMore{padding:6px}
}
</style>
<div id="waMenu" hidden><button id="waCimfa">Avisos CIMFA</button><button id="waAuto">Avisos AUTO</button></div>
<dialog id="waSummary" aria-label="Síntese de avisos AUTO">
 <div class="mf-wp-header"><strong>Avisos AUTO · Combinado</strong><div class="mf-wp-actions"><a id="waMore" href="?avisos=auto">Mais informações</a><button type="button" aria-label="Fechar">×</button></div></div>
 <div id="waBrief"></div>
</dialog>
<dialog id="waDialog" aria-label="Avisos AUTO">
 <div class="mf-wp-header"><strong>Avisos AUTO</strong><div class="mf-wp-actions"><button id="waBack">Voltar à síntese</button><button id="waExit" aria-label="Fechar">×</button></div></div>
 <div id="waMap"></div><div id="waDetail"></div>
</dialog>
<section id="waBox" hidden>
<div class="waHeading"><strong>Avisos AUTO</strong><select id="waKind" aria-label="Fenómeno"><option value="rain">Precipitação</option><option value="gust">Rajadas</option><option value="heat">Temperatura elevada</option><option value="cold">Temperatura baixa</option><option value="snow">Neve</option><option value="thunder">Trovoada</option></select><button id="waClose" aria-label="Fechar avisos">×</button></div>
<div class="waRow"><select id="waArea" aria-label="Divisão administrativa"><option value="municipalities">Municípios</option><option value="districts">Distritos / ilhas</option></select></div>

<div id="waModels" role="group" aria-label="Modelo dos avisos AUTO" hidden></div><small id="waRun" hidden></small>
<div id="waClock" class="waRow"><input aria-label="Hora" type="range" min="0" max="15" id="waRange"><strong id="waTime"></strong></div>
<div class="waKey"><span><i style="background:#ffdb00"></i>Amarelo</span><span><i style="background:#ff8700"></i>Laranja</span><span><i style="background:#dc2637"></i>Vermelho</span></div>
<small id="waInfo" role="status"></small>
${home?'':'<a id="waMapMore" href="./index.html?avisos=auto">Mais informações</a>'}
<details id="waHigher" hidden><summary></summary><div></div></details>
<small id="waLand" hidden></small>

</section>`);
const menu=el('waMenu'),box=el('waBox'),dialog=el('waDialog'),area=el('waArea'),info=el('waInfo');
if(!trigger)return;
const root='https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/main/';
const fmt=t=>new Date(t).toISOString().slice(5,13).replace(/(\d\d)-(\d\d)T/,'$2/$1 ')+'Z';
let map,layer,db,forecast,version=0;
const auto=window.mfAuto={active:false,i:0,times:[],set(i){this.i=i;this.date=null;render()}};
const choices={combined:'Combinado',f:'IFS',a:'AIFS',g:'GFS',i:'ICON'};
const buttons=el(home?'waModels':'modelSet'),bar=el('mfModelBar');
let chosen='combined',saved=null;
function setupModels(){
 saved=[...buttons.children].map(b=>[b,b.hidden,b.getAttribute('aria-pressed')]);
 if(home) buttons.hidden=false;
 else bar.classList.add('waChoosing');
 for(const [key,label] of Object.entries(choices)){
  if(!home&&key!=='combined')continue;
  const b=document.createElement('button');
  b.type='button';b.dataset.m=key;b.textContent=label;b.dataset.waExtra='';
  if(home)buttons.append(b);else buttons.prepend(b)
 }
}
function restoreModels(){
 if(!saved)return;
 buttons.querySelectorAll('[data-wa-extra]').forEach(b=>b.remove());
 for(const [b,hidden,pressed] of saved){
  b.hidden=hidden;b.setAttribute('aria-pressed',pressed)
 }
 if(home)buttons.hidden=true;
 else bar.classList.remove('waChoosing');
 saved=null;
}
buttons.addEventListener('click',event=>{
 if(!auto.active)return;
 const b=event.target.closest('button[data-m]');
 if(!b||b.hidden)return;
 event.preventDefault();event.stopImmediatePropagation();
 chosen=b.dataset.m;
 render();
},true);
let bypass=false;
trigger.addEventListener('click',e=>{
 if(bypass)return;
 e.preventDefault();e.stopImmediatePropagation();
 const r=trigger.getBoundingClientRect();
 menu.hidden=!menu.hidden;menu.style.left=Math.max(4,Math.min(innerWidth-190,r.left))+'px';menu.style.top=Math.max(4,Math.min(innerHeight-105,r.bottom+5))+'px'
},true);
document.addEventListener('pointerdown',e=>{if(!trigger.contains(e.target)&&!menu.contains(e.target))menu.hidden=true});
function original(){bypass=true;try{trigger.click()}finally{bypass=false}}

function close(){
 version++;auto.overview=false;clearTimeout(expiry);
 document.body.classList.remove('waOverview');
 auto.active=false;box.hidden=true;restoreModels();
 if(layer)layer.remove();layer=null;
 if(home){dialog.close();chartObserver?.disconnect();if(onPage())route(false,true)}else if(map){window.wxStop();window.wxEndAuto?.();window.wxSync()}
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!home&&!box.hidden)close()});
el('waClose').onclick=close;dialog.oncancel=close;
el('waCimfa').onclick=()=>{menu.hidden=true;close();original()};

const kind=el('waKind');
const gustUrl=root.replace('/main/','/meteofox-auto-gust/')+'avisos_rajadas.json';
const thermal=k=>k==='heat'||k==='cold';
const symbols={rain:'💧',gust:'💨',heat:'🌡️',cold:'🥶',snow:'❄️',thunder:'⚡'};
const names=Object.fromEntries([...kind.options].map(o=>[o.value,o.textContent]));
const labelFor=k=>symbols[k]+' '+names[k];
for(const o of kind.options)o.textContent=labelFor(o.value);

// One shared snapshot per existing AUTO product, including both IFS extremes.
const snapshots={},pending={},checked={};
function loadForecast(k){
 const source=thermal(k)||k==='snow'?'heat':k==='thunder'?'rain':k;
 if(!pending[source]&&(!checked[source]||Date.now()-checked[source]>=300000)){
  pending[source]=readForecast(source).then(data=>{
   const save=(key,item)=>{
    if(!snapshots[key]||Date.parse(item.run)>=Date.parse(snapshots[key].run))snapshots[key]=item
   };
   if(source==='heat'){
    if(data.snow?.version===25&&Number.isFinite(Date.parse(data.snow.run)))save('snow',data.snow);
    if(data.version===20&&Number.isFinite(Date.parse(data.run))){
     for(const key of ['heat','cold'])save(key,{version:20,key,run:data.run,fine:data.fine,regions:data[key]})
    }
   }else{
    save(source,data);
    if(source==='rain'&&data.thunder?.version===27&&Number.isFinite(Date.parse(data.thunder.run)))save('thunder',data.thunder)
   }
   checked[source]=Date.now()
  }).finally(()=>delete pending[source])
 }
 return Promise.resolve(pending[source]).then(()=>{if(!snapshots[k])throw Error();return snapshots[k]})
}
const kinds=['rain','gust','heat','cold','snow','thunder'];
const step=10800000;
const regions=['PT','Açores','Madeira'];
function territory(f){
 const district=f.properties?.district||f.properties?.name;
 return regions.includes(district)?district:'PT'
}
// Forecast positions 0–327 are immutable. Island features are appended and
// receive independently calculated warning series; never substitute a region
// or municipality's colour for island-level forecast data.
function assignGeography(data){
 data.districts.concat(data.municipalities,data.islands||[]).forEach((f,i)=>f.pos=i);
 return data
}
function publishedCombined(region,now){
 return kinds.map(k=>{
  const v=snapshots[k]?.regions?.[region]?.[thermal(k)||k==='snow'?'IFS':'combined'];
  if(!v?.times?.length)return null;
  const end=thermal(k)?Date.parse(v.ends?.at(-1)):Date.parse(v.times.at(-1))+step;
  return end>now?v:null
 }).filter(Boolean)
}
function islandReady(data,region,extra,now){
 const islands=(data.islands||[]).filter(f=>territory(f)===region);
 const views=[...publishedCombined(region,now),...extra];
 return islands.length>0&&views.length>0&&views.every(v=>islands.every(f=>Array.isArray(v.values?.[f.pos])&&v.values[f.pos].length===v.times.length))
}
function districtDisplay(data,extra=new Map(),now=Date.now()){
 const result=[],pending=[];
 for(const f of data.districts){
  const r=territory(f);
  if(r==='PT'){result.push(f);continue}
  if(islandReady(data,r,extra.get(r)||[],now))result.push(...data.islands.filter(i=>territory(i)===r));
  else{result.push(f);pending.push(r)}
 }
 return {features:result,pending}
}
function isIsland(f){return (db?.islands||[]).includes(f)||f.pos>=328}
function districtNote(pending){return pending.length?' · Dados por ilha pendentes: '+pending.join(', '):''}

function indexAt(view,t,daily){
 if(!view)return -1;
 return view.times.findIndex((a,i)=>daily?Date.parse(a)<=t&&t<Date.parse(view.ends[i]):Date.parse(a)===t)
}
function nationalClock(views,daily,productTimes){
 const times=new Set(views.flatMap(v=>v.times.map(Date.parse)));
 if(daily){
  // Include local midnight changes and chart times inside a published day.
  for(const t of [...productTimes,...views.flatMap(v=>v.ends.map(Date.parse))]){
   if(views.some(v=>indexAt(v,t,true)>=0))times.add(t)
  }
 }
 return [...times].sort((a,b)=>a-b)
}
function warningRows(f,now){
 const rows=[];
 for(const k of kinds){
  // Snow and temperature only have the IFS series in the combined view.
  const source=thermal(k)||k==='snow'?'IFS':'combined';
  const v=snapshots[k]?.regions?.[territory(f)]?.[source];
  const values=v?.values?.[f.pos];
  if(!values)continue;
  const fields=k==='thunder'?['score','mm1','mm3']:thermal(k)?['celsius']:k==='gust'?['kmh']:k==='snow'?['mm6','mm24']:['mm1','mm6'];
  let row;
  for(let i=0;i<v.times.length;i++){
   const n=values[i];
   if(![1,2,3].includes(n)){row=null;continue}
   const a=Date.parse(v.times[i]);
   // Daily boundaries follow the region's local calendar, including DST.
   // Gust samples have no explicit end. Mark their 3-hour display window as estimated.
   const b=thermal(k)?Date.parse(v.ends[i]):a+step;
   if(!(b>a)){row=null;continue}
   if(!row||row.n!==n||row.b!==a){
    row={k,n,a,b,source,peak:{}};
    rows.push(row)
   }
   row.b=b;
   for(const field of fields){
    const value=v[field]?.[f.pos]?.[i];
    if(!Number.isFinite(value))continue;
    const reduce=k==='cold'?Math.min:Math.max;
    row.peak[field]=reduce(row.peak[field]??value,value)
   }
  }
 }
 return rows.filter(r=>r.b>now).sort((a,b)=>b.n-a.n||a.a-b.a)
}
function areaSummary(f,now){
 const rows=warningRows(f,now).sort((a,b)=>a.a-b.a||b.n-a.n||a.b-b.b);
 return {rows,level:Math.max(0,...rows.map(r=>r.n))}
}
function intensity({k,peak}){
 const num=x=>x.toLocaleString('pt-PT',{maximumFractionDigits:1});
 if(k==='thunder')return ['Índice '+num(peak.score)+'/100',...[1,3].filter(h=>peak['mm'+h]>0)
  .map(h=>num(peak['mm'+h])+' mm/'+h+'h')].join(' · ');
 if(k==='gust')return peak.kmh==null?'—':Math.round(peak.kmh/1.852)+' kt ('+num(peak.kmh)+' km/h)';
 if(k==='snow')return [6,24].filter(h=>peak['mm'+h]!=null)
  .map(h=>num(peak['mm'+h])+' mm/'+h+'h').join(' · ')+' (eq. água)';
 if(thermal(k))return peak.celsius==null?'—':num(peak.celsius)+' °C';
 return [['mm1','mm/1h'],['mm6','mm/6h']].filter(([field])=>peak[field]!=null)
  .map(([field,unit])=>num(peak[field])+' '+unit).join(' · ')||'—'
}
function autoCard(f,rows,now){
 const make=(tag,cls,txt)=>{
  const e=document.createElement(tag);e.className=cls;if(txt!=null)e.textContent=txt;return e
 };
 const root=make('div','mf-warning-card'),head=make('div','mf-warning-head');
 const type=area.value==='municipalities'?'Município':territory(f)==='PT'?'Distrito':isIsland(f)?'Ilha':'Região';
 head.append(make('strong','',f.properties.name),make('small','',type+' · AUTO'));
 root.append(head);
 for(const r of rows){
  const body=make('div','mf-warning-body');
  const level=make('strong','mf-warning-level',labelFor(r.k)+' · '+levels[r.n]);
  level.style.color=r.n===1?'#806000':r.n===2?'#a44700':'#bb202c';
  const state=r.a>now?'Planeado':'Em vigor';
  const source=r.source==='combined'?'Combinado':'Combinado · IFS';
  const period=make('div','waPeriod',fmt(r.a)+' - '+fmt(r.b));
  if(r.k==='gust'){
   period.title='Hora de fim estimada a partir do intervalo de previsão.';
   period.setAttribute('aria-label','Início '+fmt(r.a)+'; fim estimado '+fmt(r.b))
  }
  body.append(level,make('small','',state+' · '+source),make('strong','waIntensity',intensity(r)),period);
  root.append(body)
 }
 return root
}
let activeCard;
function bindAutoCard(l,f){
 let popup,timer;
 const cancel=()=>clearTimeout(timer);
 const close=()=>{cancel();if(activeCard===popup)activeCard=null;popup?.remove();popup=null};
 function open(e){
  cancel();
  const now=Date.now();
  const {rows}=areaSummary(f,now);
  if(!rows.length){activeCard?.remove();activeCard=null;return}
  if(popup?.isOpen())return;
  popup=L.popup({className:'mf-warning-popup waCompact',minWidth:0,maxWidth:290,autoPan:false})
   .setLatLng(e.latlng).setContent(autoCard(f,rows,now)).openOn(map);
  activeCard=popup;
  const el=popup.getElement();
  el.onmouseenter=cancel;
  el.onmouseleave=close;
  const bounds=map.getContainer().getBoundingClientRect();
  const rect=el.getBoundingClientRect();
  const shift=(min,max,left,right)=>Math.max(min+6-left,Math.min(0,max-6-right));
  el.style.translate=shift(bounds.left,bounds.right,rect.left,rect.right)+'px '+shift(bounds.top,bounds.bottom,rect.top,rect.bottom)+'px'
 }
 l.on('mouseover',e=>{
  if(matchMedia('(hover: hover)').matches&&e.originalEvent?.pointerType!=='touch')open(e)
 });
 l.on('click',open);
 l.on('mouseout',()=>{cancel();timer=setTimeout(close,300)});
 l.on('remove',close)
}

async function readForecast(key){
 if(thermal(key)){
  const response=await fetch('./avisos_temperatura.json',{cache:'no-cache',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error();
  const data=await response.json();
  if(data.version===20)for(const k of ['heat','cold'])for(const reg of regions){
   const v=data[k]?.[reg]?.IFS;
   if(v&&(v.times.length<2||v.ends.length!==v.times.length||v.dates.length!==v.times.length))throw Error()
  }
  return data
 }
 const wind=key==='gust';
 const response=await fetch(wind?gustUrl:root+'avisos_precipitacao.json',{cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error();
 const data=await response.json();
 if(wind&&data.version!==18)throw Error();
 return data
}
function showKind(){
 const wind=forecast?.version===18;
 const temp=forecast?.version===20;
 const snow=forecast?.version===25,storm=forecast?.version===27;
 kind.value=storm?'thunder':snow?'snow':temp?forecast.key:wind?'gust':'rain';
}
kind.onchange=async()=>{
 const selected=kind.value,request=++version;
 kind.disabled=true;
 try{
  const [geo,next]=await Promise.all([db||geography(),loadForecast(selected)]);
  if(request!==version)return;
  db=assignGeography(geo);
  forecast=next;chosen='combined';
  if(!auto.active){setupModels();auto.active=true;auto.times=[];el('waRange').hidden=!home}
  showKind();render()
 }catch{
  if(request===version){
   showKind();
   info.textContent=labelFor(selected)+' — dados indisponíveis. '+(auto.active?'Mantém-se a vista anterior.':'')
  }
 }finally{if(request===version)kind.disabled=false}
};
const palette=['transparent','#ffdb00','#ff8700','#dc2637'];
const levels=['Sem aviso AUTO','Amarelo','Laranja','Vermelho'];
const fetchData=async file=>{
 const response=await fetch(root+file+'.json',{cache:'no-store'});
 if(!response.ok)throw Error(file);
 return response.json()
};
function higherWarnings(f,series,index){
 const groups=[[],[],[],[]],districtLevel=series[f.pos][index];
 for(const m of db.municipalities){
  if(isIsland(f)?String(m.properties.code).slice(0,2)!==String(f.properties.code):m.properties.district!==f.properties.name)continue;
  const level=series[m.pos]?.[index];
  if(level>districtLevel&&level<=3)groups[level].push(m.properties.name)
 }
 return [3,2,1].filter(k=>groups[k].length).map(k=>
  levels[k]+' ('+groups[k].length+') · '+groups[k].sort((a,b)=>a.localeCompare(b,'pt')).join(', ')
 ).join('\n')
}
let expiry;
function overview(){
 if(layer)layer.remove();
 clearTimeout(expiry);
 const now=Date.now(),values={};
 let end=Infinity;
 const division=districtDisplay(db,new Map(),now);
 for(const f of division.features.concat(db.municipalities)){
  const {rows,level}=areaSummary(f,now);
  values[f.pos]=[level];
  for(const row of rows)end=Math.min(end,row.b)
 }
 if(Number.isFinite(end))expiry=setTimeout(()=>{if(auto.overview)overview()},end-now+50);
 const pane=map.getPane('waOverlay')||map.createPane('waOverlay');pane.style.zIndex=635;
 layer=L.geoJSON(area.value==='districts'?division.features:db.municipalities,{pane:'waOverlay',bubblingMouseEvents:false,onEachFeature:(f,l)=>{
  const n=values[f.pos][0],district=area.value==='districts';
  const higher=district&&higherWarnings(f,values,0);
  l.setStyle({color:'#24425d',opacity:.8,weight:higher?2.5:district?1.5:.75,
   dashArray:higher?'5 4':null,fillColor:palette[n],fillOpacity:n?0.51:0});
  bindAutoCard(l,f)
 }}).addTo(map);
 const missing=kinds.filter(k=>!regions.some(r=>{
  const v=snapshots[k]?.regions?.[r]?.[thermal(k)||k==='snow'?'IFS':'combined'];
  return v?.times?.length&&(thermal(k)?Date.parse(v.ends.at(-1)):Date.parse(v.times.at(-1))+step)>now
 }));
 info.textContent=missing.length===kinds.length?'Sem dados disponíveis':
  'Combinado · Máximo em todo o período'+(missing.length?' · Sem dados '+missing.map(k=>symbols[k]).join(' '):'')+(area.value==='districts'?districtNote(division.pending):'')
}
function render(){
 if(auto.overview)return overview();
 if(!auto.active)return;
 const higher=el('waHigher'),land=el('waLand');
 higher.hidden=land.hidden=true;
 higher.querySelector('div').textContent='';
 const wind=forecast.version===18,temp=forecast.version===20;
 auto.dayLabel=auto.date=null;
 const source=k=>k==='combined'?k:choices[k];
 const lookup=(r,k)=>forecast.regions?.[r]?.[forecast.version===25&&k==='combined'?'IFS':source(k)];
 const supported=k=>regions.some(r=>lookup(r,k)?.times?.length);
 const current=auto.times[auto.i]??(!home?window.wxProductStamp?.():null)??Date.now();
 if(!supported(chosen))chosen=Object.keys(choices).find(supported);
 if(layer)layer.remove();layer=null;
 if(!chosen){info.textContent='Sem previsão disponível.';return}
 const key=chosen;
 const views=regions.map(r=>lookup(r,key)).filter(v=>v?.times?.length);
 const productTimes=home?[]:window.wxProductTimes?.()||[];
 const times=nationalClock(views,temp,productTimes);
 auto.times=times;
 auto.i=temp?times.findLastIndex(t=>t<=current):times.findIndex(t=>wind?t>=current:t+step>current);
 if(auto.i<0)auto.i=temp?0:times.length-1;
 if(current<times[0]){
  const common=t=>views.every(v=>indexAt(v,t,temp)>=0);
  const match=times.findIndex(t=>common(t)&&productTimes.includes(t));
  const first=match>=0?match:times.findIndex(common);
  if(first>=0)auto.i=first
 }
 const t=times[auto.i];
 el('waTime').textContent=wind||temp?fmt(t):fmt(t)+' – '+fmt(t+step);
 el('waRange').max=times.length-1;
 el('waRange').value=auto.i;
 for(const b of buttons.children){
  b.hidden=!supported(b.dataset.m);
  b.setAttribute('aria-pressed',String(b.dataset.m===key));
 }
 const frames=new Map(),missing=[],labels=new Map(),runs=new Set();
 for(const r of regions){
  const v=lookup(r,key),i=indexAt(v,t,temp);
  const end=i<0?0:temp?Date.parse(v.ends.at(-1)):Date.parse(v.times.at(-1))+step;
  if(i<0||end<=Date.now()){missing.push(r);continue}
  frames.set(r,{v,i});
  const entries=Object.entries(v.runs);
  for(const [,run] of entries)runs.add(Date.parse(run));
  const latest=Math.max(...entries.map(([,run])=>Date.parse(run)));
  const retained=v.retained||key==='combined'&&Object.entries(forecast.regions[r]).some(([m,item])=>
   m!=='combined'&&Date.parse(item.runs[m])>latest);
  const label=(retained?'Último combinado válido':'')+' '+entries.map(([m,run])=>m+' '+fmt(run)).join(' · ');
  if(!labels.has(label))labels.set(label,[]);
  labels.get(label).push(r)
 }
 auto.run=runs.size?Math.max(...runs):NaN;
 auto.runLabel=[...runs].map(fmt).join(' / ')||'Sem dados';
 el('waRun').textContent=[...labels].map(([label,rs])=>(labels.size>1?rs.join(', ')+' · ':'')+label.trim()).join(' | ');
 if(temp)el('waRun').textContent+=forecast.fine?' · PT 0,1° até +54 h · restantes 0,25°':' · 0,25°';
 if(!home){
  auto.pending=window.wxFollowAuto?.(t);
  const pending=auto.pending;
  const done=()=>{if(auto.pending===pending)auto.pending=null};
  pending?.then(done,done);
  window.wxSync()
 }
 const counts=[0,0,0,0];
 const pane=map.getPane('waOverlay')||map.createPane('waOverlay');pane.style.zIndex=635;
 // The active layer controls colour only. Keep other combined hazards
 // reachable even in regions outside this model's current coverage.
 const division=districtDisplay(db,new Map([...frames].map(([r,{v}])=>[r,[v]])));
 const features=area.value==='districts'?division.features:db.municipalities;
 const districts=area.value==='districts'&&!temp;
 const summaries=[];
 layer=L.geoJSON(features,{pane:'waOverlay',bubblingMouseEvents:false,onEachFeature:(f,l)=>{
 const frame=frames.get(territory(f));
 const v=frame?.v,i=frame?.i;
 const n=v?.values?.[f.pos]?.[i];
 if(![0,1,2,3].includes(n)){
  l.setStyle({opacity:0,fillOpacity:0});
  bindAutoCard(l,f);
  return
 }
 counts[n]++;
 const detail=districts?higherWarnings(f,v.values,i):'';
 if(detail)summaries.push(f.properties.name+' · '+levels[n]+'\n'+detail);
 l.setStyle({color:'#24425d',opacity:.8,weight:detail?2.5:area.value==='districts'?1.5:.75,dashArray:detail?'5 4':null,fillColor:palette[n],fillOpacity:n>0?.51:0});
 bindAutoCard(l,f)
 }}).addTo(map);
 if(summaries.length){
  higher.querySelector('summary').textContent='Municípios com aviso superior';
  higher.querySelector('div').textContent=summaries.sort((a,b)=>a.localeCompare(b,'pt')).join('\n\n');
  higher.hidden=false
 }
 info.textContent=counts[1]+' amarelo · '+counts[2]+' laranja · '+counts[3]+' vermelho'+(missing.length?' · Sem dados · '+missing.join(', '):'')+(area.value==='districts'?districtNote(division.pending):'');
}
area.onchange=render;
el('waRange').oninput=e=>auto.set(+e.target.value);
const summary=el('waSummary');
let chartObserver,geoRequest;
function geography(){
 return geoRequest??=Promise.all([fetchData('avisos_limites'),fetchData('avisos_ilhas').catch(()=>[])])
 .then(([data,islands])=>{
  const codes=['48','49','47','46','45','44','43','42','41','31','32'];
  data.islands=data.districts.length===20&&data.municipalities.length===308&&Array.isArray(islands)&&islands.length===11&&islands.every((f,i)=>f.properties?.code===codes[i])?islands:[];
  return db=assignGeography(data)
 }).catch(e=>{geoRequest=null;throw e})
}
// Only the chronology presentation is reordered. Keep the original f.pos
// indices used by the forecast matrices and never mutate the GeoJSON arrays.
const geographicWarningCache=new WeakMap();
function warningGeographicOrder(data){
 if(geographicWarningCache.has(data))return geographicWarningCache.get(data);
 function center(f){
  let west=Infinity,east=-Infinity,north=-Infinity,south=Infinity;
  function visit(coords){
   if(typeof coords?.[0]==='number'){
    const [lon,lat]=coords;
    if(Number.isFinite(lon)&&Number.isFinite(lat)){
     west=Math.min(west,lon);east=Math.max(east,lon);
     north=Math.max(north,lat);south=Math.min(south,lat)
    }
   }else if(Array.isArray(coords))coords.forEach(visit)
  }
  visit(f.geometry?.coordinates);
  return {lat:Number.isFinite(north)?(north+south)/2:-90,lon:Number.isFinite(west)?(west+east)/2:180}
 }
 const entries=['districts','municipalities'].flatMap(key=>(key==='districts'?data.districts.concat(data.islands||[]):data.municipalities).map(f=>{
  const {name,code,district}=f.properties;
  const region=territory(f);
  return {key,f,name,code:String(code),district:district||name,region,...center(f)}
 }));
 const districts=new Map(entries.filter(e=>e.key==='districts'&&e.region==='PT').map(e=>[e.district,e.lat]));
 const areaRank=e=>regions.indexOf(e.region);
 const typeRank=e=>Number(e.key==='municipalities');
 // DICO island prefixes, ordered west to east: Western, Central, Eastern.
 const islands=['48','49','47','46','45','44','43','42','41'];
 const islandRank=e=>{const i=islands.indexOf(e.code.slice(0,2));return i===-1?islands.length:i};
 const nameOrder=(a,b)=>a.name.localeCompare(b.name,'pt')||a.code.localeCompare(b.code);
 entries.sort((a,b)=>{
  const area=areaRank(a)-areaRank(b);
  if(area)return area;
  if(a.region==='PT'){
   const district=(districts.get(b.district)??-90)-(districts.get(a.district)??-90)||a.district.localeCompare(b.district,'pt');
   return district||typeRank(a)-typeRank(b)||b.lat-a.lat||a.lon-b.lon||nameOrder(a,b)
  }
  if(a.region==='Açores')return typeRank(a)-typeRank(b)||islandRank(a)-islandRank(b)||a.lon-b.lon||b.lat-a.lat||nameOrder(a,b);
  return typeRank(a)-typeRank(b)||b.lat-a.lat||a.lon-b.lon||nameOrder(a,b)
 });
 geographicWarningCache.set(data,entries);
 return entries
}
function chronology(host){
 const filter=host.querySelector('input')?.value||'';
 const division=host.querySelector('select')?.value||'all';
 host.innerHTML='<div class="waToolbar"><strong>Cronograma temporal · UTC</strong><select aria-label="Áreas do cronograma"><option value="all">Todas as áreas</option><option value="districts">Distritos e ilhas</option><option value="municipalities">Municípios</option></select><input type="search" aria-label="Procurar área" placeholder="Procurar área"></div><div class="waLegend">Combinado · <i style="background:#ffdb00"></i>Amarelo <i style="background:#ff8700"></i>Laranja <i style="background:#dc2637"></i>Vermelho · Contorno tracejado para avisos planeados</div><div class="waChron"></div>';
 const search=host.querySelector('input'),scope=host.querySelector('select'),chart=host.querySelector('.waChron');
 search.value=filter;scope.value=division;
 const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 function draw(){
  chartObserver?.disconnect();chart.replaceChildren();
  const now=Date.now(),lo=Math.floor(now/3600000)*3600000;
  const rows=[];
  const division=districtDisplay(db,new Map(),now),shown=new Set(division.features);
  for(const {key,f,name} of warningGeographicOrder(db)){
   if(key==='districts'&&!shown.has(f))continue;
   if(scope.value!=='all'&&scope.value!==key)continue;
   if(!norm(name).includes(norm(search.value.trim())))continue;
   const suffix=key==='districts'?(isIsland(f)?'ilha':territory(f)==='PT'?'distrito':'região'):'município';
   for(const r of warningRows(f,now).sort((a,b)=>a.a-b.a||b.n-a.n)){
    rows.push({id:name+' · '+suffix,start:r.a,end:r.b,symbols:[symbols[r.k]],phen:names[r.k],
     color:palette[r.n],detail:levels[r.n]+' · '+intensity(r),n:r.n})
   }
  }
  if(scope.value!=='municipalities'&&division.pending.length){const note=document.createElement('p');note.textContent='Dados por ilha pendentes: '+division.pending.join(', ');chart.append(note)}
  const missing=kinds.filter(k=>!regions.some(r=>{
   const v=snapshots[k]?.regions?.[r]?.[thermal(k)||k==='snow'?'IFS':'combined'];
   return v?.times?.length&&(thermal(k)?Date.parse(v.ends.at(-1)):Date.parse(v.times.at(-1))+step)>now
  }));
  if(missing.length){
   const note=document.createElement('p');note.textContent='Sem dados · '+missing.map(labelFor).join(' · ');chart.append(note)
  }
  if(missing.length===kinds.length)return;
  if(!rows.length){chart.append('Sem avisos em vigor ou planeados para esta seleção nos dados disponíveis.');return}
  const hi=rows.reduce((end,r)=>Math.max(end,r.end),lo+48*3600000);
  chartObserver=window.MeteoFoxWarningPreview.timeline(chart,rows,now,lo,hi);
 }
 search.oninput=scope.onchange=draw;draw()
}
const onPage=()=>new URL(location.href).searchParams.get('avisos')==='auto';
function route(detail,replace=false){
 const url=new URL(location.href);
 if(detail)url.searchParams.set('avisos','auto');else url.searchParams.delete('avisos');
 history[replace?'replaceState':'pushState'](history.state,'',url);
}
async function brief(){
 menu.hidden=true;
 const host=el('waBrief');
 host.textContent='A carregar avisos…';summary.showModal();summary.scrollTop=0;
 try{
  await Promise.all([geography(),Promise.allSettled(['rain','gust','heat'].map(loadForecast))]);
  if(summary.open)chronology(host)
 }catch{host.textContent='Avisos AUTO indisponíveis.'}
}
summary.querySelector('button').onclick=()=>summary.close();
summary.onclose=()=>{if(!dialog.open)chartObserver?.disconnect()};
summary.onclick=e=>{if(e.target===summary)summary.close()};
el('waMore').onclick=e=>{
 if(e.ctrlKey||e.metaKey||e.shiftKey)return;
 e.preventDefault();summary.close();route(true);openMap()
};
el('waBack').onclick=()=>{close();brief()};
el('waExit').onclick=close;
if(home)window.addEventListener('popstate',()=>{
 if(onPage()){summary.close();if(!dialog.open)openMap()}
 else if(dialog.open){close();brief()}
});
el('waAuto').onclick=home?brief:openMap;
async function openMap(){
 menu.hidden=true;if(!box.hidden){close();return}
 auto.date=auto.dayLabel=null;forecast=null;showKind();kind.disabled=true;
 const request=++version;
 if(!home&&trigger.getAttribute('aria-pressed')==='true')original();
 el('waHigher').hidden=el('waLand').hidden=true;box.hidden=false;info.textContent='A carregar avisos…';el('waRun').textContent=el('waTime').textContent='';el('waRange').hidden=true;
 try{
 if(home){dialog.showModal();dialog.scrollTop=0;dialog.insertBefore(box,el("waMap"));
 if(!map){map=L.map('waMap',{zoomControl:false,zoomSnap:0});L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',{attribution:'Esri'}).addTo(map)}
 map.invalidateSize()
 }else{
  map=appMap;window.wxStop();document.body.classList.add('waOverview');
  await Promise.all([geography(),Promise.allSettled(['rain','gust','heat'].map(loadForecast))]);
  if(request!==version)return;
  auto.overview=true;overview();return
 }
 const [geo,fc]=await Promise.all([db||geography(),loadForecast('rain'),Promise.allSettled([loadForecast('gust'),loadForecast('heat')])]);
 if(request!==version)return;
 db=geo;forecast=fc;kind.disabled=false;
 const features=db.districts.concat(db.municipalities);
 if([17,19].includes(fc.version)){
  for(const reg of ['PT','Açores','Madeira']){
   const entries=Object.values(fc.regions[reg]||{});
   if(entries.some(v=>!v.times.length||!Object.keys(v.runs).length||
      v.times.some(t=>!Number.isFinite(Date.parse(t)))))throw Error();
  }
 }else if(features.length!==fc.values.length||fc.values.some(row=>row.length!==fc.times.length))throw Error();
 assignGeography(db);
 auto.times=[];auto.i=0;
 el('waRange').hidden=!home;
 setupModels();auto.active=true;render();
 if(home){
  chronology(el('waDetail'));
  const bounds=L.geoJSON(db.districts).getBounds();
  const narrow=map.getSize().x<=650;
  map.fitBounds(bounds,{paddingTopLeft:narrow?[16,16]:[294,24],paddingBottomRight:narrow?[16,16]:[24,24],animate:false})
 }
 }catch(err){if(request===version){kind.disabled=false;restoreModels();auto.active=false;info.textContent='Avisos AUTO indisponíveis. Consulte o IPMA.'}}
};
setInterval(async()=>{
 if(!auto.active&&!auto.overview)return;
 const request=version;
 try{
  await Promise.allSettled(['rain','gust','heat'].map(loadForecast));
  if(request!==version)return;
  if(auto.overview){overview();return}
  if(home&&!el('waDetail').contains(document.activeElement))chronology(el('waDetail'));
  const next=snapshots[kind.value];
  if(request===version&&auto.active&&(next.version===forecast.version||(forecast.version===17&&next.version===19))&&Date.parse(next.run)>=Date.parse(forecast.run)){
   if(next.fine!==forecast.fine||JSON.stringify(next.regions)!==JSON.stringify(forecast.regions)){forecast=next;render();return}
  }
 }catch{}
 if(auto.active&&layer&&Date.now()>=auto.times.at(-1)+(forecast.version===18?0:10800000))render()
},300000);
if(home&&onPage())openMap();
})();
