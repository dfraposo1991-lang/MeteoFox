/* Warning aviation: real UTC, independent of map cursor. */
(function(){
const units={BA1:'LPST',BA5:'LPMR',BA6:'LPMT',BA8:'LPOV',BA11:'LPBJ',BA4:'LPLA',PS:'LPPS'};
function validity(item){
 const issue=Date.parse(item?.utc), m=String(item?.raw||'').match(/\b\d{6}Z\s+(\d{2})(\d{2})\/(\d{2})(\d{2})\b/);
 if(!m||!Number.isFinite(issue))return null;
 const d=new Date(issue);
 function candidates(day,h){if(day<1||day>31||h>24)return [];return [-1,0,1,2].flatMap(k=>{const x=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+k,day));return x.getUTCDate()===day?[+x+h*3600000]:[];});}
 const start=candidates(+m[1],+m[2]).sort((a,b)=>Math.abs(a-issue)-Math.abs(b-issue))[0];
 const end=candidates(+m[3],+m[4]).filter(x=>x>start).sort((a,b)=>a-b)[0];
 return Number.isFinite(start)&&Number.isFinite(end)&&end-start<=72*3600000?[start,end]:null;
}
function assess(d,id,r,now){
 const reports=[],notices=[];
 const start=Number(r.start),end=Number(r.end);
 if(!(start<end&&now<end))return {reports,notices};
 const obs=[['METAR',d?.metar?.[id]],['SPECI',d?.speci?.[id]]].filter(([,v])=>v?.raw&&Number.isFinite(Date.parse(v.utc))&&Date.parse(v.utc)<=now).sort((a,b)=>Date.parse(b[1].utc)-Date.parse(a[1].utc));
 const latest=obs[0], cadence=['LPBJ','LPLA','LPOV','LPMR','LPAR','LPST','LPMT'].includes(id)?60:30;
 if(latest&&now>=start&&!/\bNIL\b/.test(latest[1].raw)&&Date.parse(latest[1].utc)>=start){
  if(now-Date.parse(latest[1].utc)<(cadence+10)*60000)reports.push(latest);
  else notices.push(latest[0]+' desatualizado');
 }
 const taf=d?.taf?.[id],v=validity(taf);
 if(v&&Date.parse(taf.utc)<=now&&!/\b(?:CNL|NIL)\b/.test(taf.raw)&&v[1]>start&&v[0]<end){
  if(v[1]>now)reports.push([/\bAMD\b/.test(taf.raw)?'TAF AMD':'TAF',taf]);
  else notices.push('TAF fora de validade');
 }
 if(d?.cache_stale&&reports.length)notices.unshift('Boletins desatualizados · última cópia disponível');
 return {reports,notices};
}
function select(d,id,r,now){return assess(d,id,r,now).reports;}
let cache=null, fetched=0,pending=null;
async function load(){if(window.MFAviation)return MFAviation.latest();if(cache&&Date.now()-fetched<30000)return cache;if(!pending)pending=fetch('./data/aviation.json?t='+Date.now(),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json();}).then(d=>{cache=d;fetched=Date.now();return d;}).finally(()=>pending=null);return pending;}
function attach(body,unit,r){
 const id=units[unit];if(!id)return;
 const host=document.createElement('mf-warning-aviation');host.style.display='block';body.append(host);
 let timer=null,expanded=false,lastSignature=null;
 const toggle=document.createElement('button'), panel=document.createElement('div');
 host.style.display='none';
 toggle.type='button';
 toggle.style.cssText='display:block;margin:6px 0 0 auto;padding:2px 4px;border:0;background:transparent;color:#174568;font:600 10px/1.3 system-ui;cursor:pointer;';
 toggle.setAttribute('aria-label','Mostrar ou ocultar boletins aeronáuticos');
 function sync(){toggle.textContent=expanded?'HIDE':'SHOW';toggle.setAttribute('aria-expanded',String(expanded));panel.hidden=!expanded;panel.style.display=expanded?'block':'none';host.dispatchEvent(new Event('mf-popup-resize',{bubbles:true}));}
 toggle.addEventListener('click',e=>{e.stopPropagation();expanded=!expanded;sync();});
 host.setExpanded=value=>{expanded=Boolean(value);sync();};host.append(toggle,panel);sync();
 let lastData=null;
 async function render(){
  if(!host.isConnected)return;
  try{lastData=await load();}catch{if(!lastData)return;}
  if(!host.isConnected)return;
  const {reports,notices}=assess(lastData,id,r,Date.now());
  const signature=JSON.stringify([notices,reports.map(([kind,item])=>[kind,item.raw,item.utc])]);
  if(signature===lastSignature)return;
  lastSignature=signature;
  host.style.display=reports.length||notices.length?'block':'none';
  panel.replaceChildren();
  for(const message of notices){
   const notice=document.createElement('small');
   notice.textContent=message;
   notice.style.cssText='display:block;color:#b45309';
   panel.append(notice);
  }
  for(const [kind,item] of reports){
   const title=document.createElement('strong');
   title.textContent=kind+' · '+id;
   const pre=document.createElement('pre');
   pre.style.cssText='white-space:pre;overflow-x:auto;max-width:100%;font:12px/1.4 monospace;margin:4px 0 8px';
   pre.textContent=kind.startsWith('TAF')?item.raw.replace(/\s+(?=(?:BECMG|PROB[34]0|FM\d{6}|TEMPO)\b)/g,(m,offset,s)=>/PROB[34]0$/.test(s.slice(0,offset))?' ':'\n'):item.raw;
   panel.append(title,pre);
  }
  sync();
 }
 host.startReports=()=>{clearInterval(timer);render();timer=setInterval(render,30000);};
 host.stopReports=()=>{clearInterval(timer);expanded=false;sync();};
 if(host.isConnected)host.startReports();
}
if(!customElements.get('mf-warning-aviation'))customElements.define('mf-warning-aviation',class extends HTMLElement{connectedCallback(){this.startReports?.();}disconnectedCallback(){this.stopReports?.();}});
window.MeteoFoxWarningAviation={attach,select,validity};
})();