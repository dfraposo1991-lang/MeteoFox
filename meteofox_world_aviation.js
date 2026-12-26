/* Worldwide NOAA snapshot, served by GitHub; never a source for Portugal. */
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoFoxWorldAviation=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const URL='https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/main/data/aviation_world.json.gz';
 const TTL=10*60*1000;
 const isPortugal=id=>typeof id==='string'&&/^LP[A-Z]{2}$/.test(id);
 const international=id=>typeof id==='string'&&/^[A-Z]{4}$/.test(id)&&!isPortugal(id);
 const valid=entry=>entry&&typeof entry.raw==='string'&&entry.raw.trim()&&Number.isFinite(Date.parse(entry.utc));
 function sanitize(raw,now=Date.now()){
  const time=Date.parse(raw?.checked_utc);
  if(!Number.isFinite(time)||time>now+5*60*1000||!raw.metar||!raw.speci||!raw.taf)throw Error('Formato de dados internacionais inválido');
  const out={checked_utc:raw.checked_utc,source:'NOAA Aviation Weather Center',metar:{},speci:{},taf:{},positions:{}};
  for(const kind of ['metar','speci','taf']){
   if(typeof raw[kind]!=='object'||Array.isArray(raw[kind]))throw Error('Formato de dados internacionais inválido');
   for(const [id,v] of Object.entries(raw[kind])){
    if(international(id)&&valid(v)&&Date.parse(v.utc)<=now+5*60*1000)out[kind][id]={raw:v.raw,utc:v.utc};
   }
  }
  for(const [id,p] of Object.entries(raw.positions||{})){
   if(international(id)&&Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180&&(out.metar[id]||out.speci[id]||out.taf[id]))out.positions[id]=p;
  }
  if(!Object.keys(out.metar).length||!Object.keys(out.taf).length)throw Error('Dados internacionais incompletos');
  return out;
 }
 function current(d,id){
  if(!international(id))return null;
  const m=d?.metar?.[id],s=d?.speci?.[id];
  return s&&(!m||Date.parse(s.utc)>Date.parse(m.utc))?s:m||null;
 }
 async function decode(response){
  if(!response.ok)throw Error('Dados internacionais indisponíveis (HTTP '+response.status+')');
  if(typeof DecompressionStream!=='function')throw Error('Este navegador não suporta ficheiros gzip');
  const reader=response.body.pipeThrough(new DecompressionStream('gzip')).getReader();
  const dec=new TextDecoder();let size=0,text='';
  try{
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
    if(size>4*1024*1024){await reader.cancel();throw Error('Dados internacionais demasiado grandes');}
    text+=dec.decode(value,{stream:true});
   }
   return JSON.parse(text+dec.decode());
  }finally{reader.releaseLock();}
 }
 function createLoader(fetcher=(...args)=>fetch(...args),clock=()=>Date.now()){
  let data=null,pending=null,lastAttempt=-Infinity;
  function due(){return clock()-lastAttempt>=TTL;}
  async function load(force=false){
   if(pending)return pending;
   if(!force&&!due()){if(data)return data;throw Error('Consulta internacional temporariamente indisponível');}
   lastAttempt=clock();
   pending=(async()=>{
    const r=await fetcher(URL+'?v='+Math.floor(clock()/TTL),{cache:'no-store',signal:AbortSignal.timeout(10000)});
    const next=sanitize(await decode(r),clock());
    if(!data||Date.parse(next.checked_utc)>=Date.parse(data.checked_utc))data=next;
    return data;
   })();
   try{return await pending;}finally{pending=null;}
  }
  return {load,peek:()=>data,due};
 }
 return {isPortugal,international,sanitize,current,createLoader,...createLoader(),TTL};
});
