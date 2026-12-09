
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
  const position=ms=>(ms-lo)/(hi-lo)*100+'%';
  body.replaceChildren();
  if(!rows.length){body.textContent='Sem avisos em vigor ou planeados nas próximas 48 horas.';return;}
  body.append(renderCards(rows,now),make('h2','Cronograma temporal · UTC','mf-wp-chart-title'));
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
   if(planned)bar.dataset.planned='';
   bar.style.left=position(start);
   bar.style.width=(end-start)/(hi-lo)*100+'%';
   track.append(bar);
   row.append(make('strong',r.id===previousUnit?'':r.id),track);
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
  labelResize=new ResizeObserver(alignLabels);
  labelResize.observe(footer,{box:'border-box'});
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
 window.MeteoFoxWarningPreview={open};
 trigger?.addEventListener('click',()=>open());
 dialog.addEventListener('close',()=>labelResize?.disconnect());
 dialog.querySelector('button').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
})();
