(()=>{"use strict";
if(!["127.0.0.1","localhost"].includes(location.hostname)||location.port!=="8765")return;
const base="https://meteofox-aviationtion.dfraposo1991.workers.dev/api/aviation/";
let key=sessionStorage.getItem("mf.pilot.read")||"",pending=null,last=null,received=0;
function credentials(){if(!key){key=prompt("MeteoFox privado: introduz a chave de leitura")||"";if(key)sessionStorage.setItem("mf.pilot.read",key);}if(!key)throw Error("Chave de leitura necessária");return key;}
async function request(path){const r=await fetch(base+path,{headers:{Authorization:"Bearer "+credentials()},cache:"no-store",signal:AbortSignal.timeout(12000)});if(r.status===401){key="";sessionStorage.removeItem("mf.pilot.read");}if(!r.ok)throw Error("Cloudflare HTTP "+r.status);const d=await r.json();if(!d.ok)throw Error("Resposta inválida");return d;}
const item=r=>r?{...r,utc:r.issued_utc,type:r.kind.toLowerCase()}:null;
function adapt(d){if(!Array.isArray(d.stations)||d.stations.length!==21||new Set(d.stations.map(s=>s.station)).size!==21)throw Error("Cobertura incompleta");const out={metar:{},speci:{},taf:{},metar_source:"Cloudflare",speci_source:"Cloudflare",taf_source:"Cloudflare",checked_utc:d.utc,cloudflare:true,cache_stale:!!d.cache_stale,source_checks:d.source_checks||[]};for(const s of d.stations)for(const k of ["metar","speci","taf"])if(s[k])out[k][s.station]=item(s[k]);for(const k of ["metar","taf"]){const checks=out.source_checks.filter(c=>String(c.product).toLowerCase().includes(k));out[k+"_checked_utc"]=checks.map(c=>c.last_success_utc).filter(Boolean).sort().pop();out[k+"_attempt_utc"]=checks.map(c=>c.last_check_utc).filter(Boolean).sort().pop();}return out;}
async function privateLatest(){if(last&&Date.now()-received<29000)return last;if(!pending)pending=request("snapshot").then(d=>{last=adapt(d);received=Date.now();return last;}).catch(e=>{if(!last)throw e;return {...last,connection_failed:true,connection_error:String(e.message||e),connection_failed_utc:new Date().toISOString()};}).finally(()=>pending=null);return pending;}
async function history(id){const d=await request("history?station="+encodeURIComponent(id));return d.reports.map(item);}
function summary(d){if(d?.trialStatus)return d.trialStatus;const hm=x=>x?new Date(x).toISOString().slice(11,16)+" UTC":"sem registo";return "Cloudflare · snapshot "+hm(d.checked_utc)+" · METAR "+hm(d.metar_checked_utc)+" · TAF "+hm(d.taf_checked_utc)+(d.connection_failed?" · falha de comunicação — últimos dados recebidos":"")+(d.cache_stale?" · cache anterior":"")+(d.source_checks.some(c=>!c.success)?" · falha numa fonte":"");}
const stationsList=["LPFR","LPPT","LPAR","LPST","LPCS","LPMT","LPBJ","LPPR","LPOV","LPMR","LPLA","LPMA","LPPS","LPPD","LPHR","LPFL","LPPI","LPSJ","LPGR","LPCR","LPAZ"];
const aviationTrial=new URLSearchParams(location.search).get("aviation-test");
const trialEnabled=["fresh","stale","unavailable","incomplete","cycle","outage","public","warning-stale"].includes(aviationTrial);
const publicAviationUrl=base+"public-snapshot";
const githubAviationUrl="https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/main/data/aviation.json";
let trialPoll=0,trialAt=-Infinity,trialPending;
function simulatedAviationSnapshot(mode){
 const now=Date.now(),utc=new Date(now).toISOString();
 if(mode==='unavailable'||mode==='outage')return new Response(null,{status:503});
 const stamp=new Date(Math.floor(now/1800000)*1800000);
 const issue=d=>d.toISOString().slice(8,16).replace(/[^0-9]/g,'')+'Z';
 const validityHour=d=>d.toISOString().slice(8,13).replace('T','');
 const validity=validityHour(stamp)+'/'+validityHour(new Date(stamp.getTime()+24*3600000));
 const hourly=new Set(['LPLA','LPBJ','LPOV','LPMR','LPAR','LPST','LPMT']);
 const make=(id,kind,date,body)=>({station:id,kind,raw:kind+' '+id+' '+issue(date)+' '+body,issued_utc:date.toISOString()});
 const stations=stationsList.map(id=>{
  const reportTime=mode==='warning-stale'?now-80*60000:now;
  const cadence=(hourly.has(id)?60:30)*60000;
  const observation=new Date(Math.floor(reportTime/cadence)*cadence);
  return {station:id,metar:make(id,'METAR',observation,'05004KT CAVOK 09/07 Q1031 NOSIG'),
   speci:null,taf:make(id,'TAF',stamp,validity+' 04005KT 9999 FEW015')};
 });
 if(mode==='incomplete')stations.pop();
 return Response.json({ok:true,revision:1,utc:mode==='stale'?new Date(now-16*60000).toISOString():utc,stations});
}
async function loadAviationSnapshot(mode){
 const real=mode==='public';
 const response=real
  ? await fetch(publicAviationUrl,{signal:AbortSignal.timeout(8000)})
  : simulatedAviationSnapshot(mode);
 if(!response.ok)throw Error('HTTP '+response.status);
 const snapshot=await response.json(),age=Date.now()-Date.parse(snapshot.utc);
 if(!snapshot.ok||snapshot.revision!==1||!Number.isFinite(age)||age<0||age>15*60000)throw Error('snapshot desatualizado');
 const expected=new Set(stationsList);
 if(!Array.isArray(snapshot.stations)||snapshot.stations.length!==expected.size)throw Error('cobertura incompleta');
 const source=real?'Cloudflare':'Simulação Cloudflare';
 const data={metar:{},speci:{},taf:{},metar_source:source,taf_source:source,
  trialStatus:real?'Cloudflare · snapshot '+snapshot.utc.slice(11,16)+' UTC':'Cloudflare simulado · boletins de teste'};
 for(const station of snapshot.stations){
  if(!expected.delete(station?.station))throw Error('cobertura incompleta');
  for(const kind of ['metar','speci','taf']){
   const item=station[kind];
   if(item===null)continue;
   if(item?.station!==station.station||item.kind!==kind.toUpperCase()||typeof item.raw!=='string'||!item.raw.trim()||!Number.isFinite(Date.parse(item.issued_utc)))throw Error('boletim incompleto');
   data[kind][station.station]={...item,type:kind,utc:item.issued_utc};
  }
 }
 if(!Object.keys(data.metar).length||!Object.keys(data.taf).length)throw Error('boletins incompletos');
 return data;
}

async function trialRead(){
 const modes=aviationTrial==="cycle"?["fresh","stale","unavailable","incomplete"]
  :aviationTrial==="outage"?["fresh","outage","fresh"]:null;
 const mode=modes?modes[trialPoll++%modes.length]:aviationTrial;
 try{return await loadAviationSnapshot(mode);}
 catch(error){
  if(mode==="outage")throw Error("Cloudflare e GitHub indisponíveis (teste)");
  const response=await fetch(githubAviationUrl+"?t="+Date.now(),{cache:"no-store",signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error("GitHub HTTP "+response.status);
  const data=await response.json();
  if(!data.metar||!data.taf)throw Error("Dados de aviação incompletos");
  return {...data,trialStatus:"GitHub · alternativa ao Cloudflare"+(mode==="public"?"":" simulado")+" ("+error.message+")"};
 }
}
function latest(){
 if(!trialEnabled)return privateLatest();
 // Map markers and warning popups share one result per refresh.
 if(!trialPending||Date.now()-trialAt>=29000){
  trialAt=Date.now();
  trialPending=trialRead();
 }
 return trialPending;
}
window.MFAviation={latest,history,summary,stations:stationsList,trialEnabled};
})();