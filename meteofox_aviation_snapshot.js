(() => {
 const endpoint='https://meteofox-aviationtion.dfraposo1991.workers.dev/api/aviation/public-snapshot';
 const stations='LPFR LPPT LPAR LPST LPCS LPMT LPBJ LPPR LPOV LPMR LPLA LPMA LPPS LPPD LPHR LPFL LPPI LPSJ LPGR LPCR LPAZ'.split(' ');
 const kinds=['metar','speci','taf'];
 const valid=report=>typeof report?.raw==='string'&&report.raw.trim()&&Number.isFinite(Date.parse(report.issued_utc));
 window.fetchMeteoFoxAviationSnapshot=async()=>{
  const response=await fetch(endpoint,{signal:AbortSignal.timeout(4500)});
  if(!response.ok)throw Error('Snapshot HTTP '+response.status);
  const snapshot=await response.json();
  const age=Date.now()-Date.parse(snapshot.utc);
  if(snapshot.ok!==true||snapshot.revision!==2||!Number.isFinite(age)||age < -30000||age>=600000||!Array.isArray(snapshot.stations))throw Error('Snapshot desatualizado ou inválido');
  const reports=new Map(snapshot.stations.map(report=>[report.station,report]));
  if(reports.size!==snapshot.stations.length||!stations.some(id=>valid(reports.get(id)?.metar)))throw Error('Snapshot sem METAR utilizáveis');
  const data={metar:{},speci:{},taf:{},metar_nil:{},recent_observations:{},snapshot_utc:snapshot.utc};
  for(const id of stations){
   const recent=reports.get(id)?.recent_observations;
   // Optional projection. An older Worker or cached snapshot stays compatible.
   if(Array.isArray(recent)){
    data.recent_observations[id]=recent.filter(r=>["METAR","SPECI"].includes(r?.kind)&&valid(r)&&!r.nil&&
     !/\bNIL\s*=?$/i.test(r.raw.trim())&&Date.parse(r.issued_utc)<=Date.parse(snapshot.utc)&&
     Date.parse(r.issued_utc)>=Date.parse(snapshot.utc)-86400000)
     .slice(0,3).map(r=>({kind:r.kind,raw:r.raw,utc:r.issued_utc}));
   }
   for(const kind of kinds){
    const report=reports.get(id)?.[kind];
    if(!valid(report))continue;
    const item={raw:report.raw,utc:report.issued_utc};
    data[kind][id]=item;
    if(kind==='metar'&&report.nil){
     data.metar_nil[id]=item;
     const lastValid=reports.get(id).metar_last_valid;
     if(valid(lastValid)&&!lastValid.nil&&Date.parse(lastValid.issued_utc)<=Date.parse(item.utc)){
      data.metar[id]={raw:lastValid.raw,utc:lastValid.issued_utc};
     }
    }
   }
  }
  return data;
 };
})();
