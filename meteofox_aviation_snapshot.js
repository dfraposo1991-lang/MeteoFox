(() => {
 const endpoint='https://meteofox-aviationtion.dfraposo1991.workers.dev/api/aviation/public-snapshot';
 const stations='LPFR LPPT LPAR LPST LPCS LPMT LPBJ LPPR LPOV LPMR LPLA LPMA LPPS LPPD LPHR LPFL LPPI LPSJ LPGR LPCR LPAZ'.split(' ');
 const noRoutineTaf=new Set(['LPPI','LPSJ','LPGR','LPCR']);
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
  const missingMetar=stations.filter(id=>!valid(reports.get(id)?.metar));
  const missingTaf=stations.filter(id=>{
   const station=reports.get(id);
   return !noRoutineTaf.has(id)&&!station?.metar?.nil&&!valid(station?.taf);
  });
  const data={metar:{},speci:{},taf:{},metar_nil:{},snapshot_utc:snapshot.utc};
  for(const id of stations){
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
  if(missingMetar.length||missingTaf.length){
   try{
    const backup=await fetch('https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/main/data/aviation.json?t='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(4500)});
    if(!backup.ok)throw Error('GitHub HTTP '+backup.status);
    const fallback=await backup.json();
    const copy=(kind,id)=>{
     const report=fallback?.[kind]?.[id];
     if(valid({raw:report?.raw,issued_utc:report?.utc}))data[kind][id]=report;
    };
    for(const id of missingMetar){
     copy('metar',id);
     copy('metar_nil',id);
     if(!data.speci[id])copy('speci',id);
    }
    for(const id of missingTaf)copy('taf',id);
   }catch(error){console.warn('Dados complementares de aviação indisponíveis',error);}
  }
  return data;
 };
})();
