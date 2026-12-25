
async function persistPriorityBatch(env,now,b) {
 const db=env.DB;
 const records=b.records||[];
 const latest=new Map();
 for(const r of records){
  const k=r.station+":"+r.kind;
  latest.set(k,Math.max(latest.get(k)??0,r.issued_ms));
 }
 const priority=records.filter(r=>r.issued_ms===latest.get(r.station+":"+r.kind));
 const history=records.filter(r=>r.issued_ms!==latest.get(r.station+":"+r.kind));
 async function store(rows){
  if(!rows.length)return;
  const payload=JSON.stringify(rows);
  const results=await db.batch([
   db.prepare("INSERT INTO aviation_reports(station,kind,issued_ms,raw,nil,correction,amendment,first_seen_ms) SELECT json_extract(value,'$.station'),json_extract(value,'$.kind'),json_extract(value,'$.issued_ms'),json_extract(value,'$.raw'),json_extract(value,'$.nil'),json_extract(value,'$.correction'),json_extract(value,'$.amendment'),? FROM json_each(?) WHERE 1 ON CONFLICT(station,kind,issued_ms,raw) DO NOTHING").bind(now,payload),
   db.prepare("INSERT INTO aviation_report_sources(report_id,source,first_seen_ms,last_seen_ms) SELECT r.id,?,?,? FROM json_each(?) j JOIN aviation_reports r ON r.station=json_extract(j.value,'$.station') AND r.kind=json_extract(j.value,'$.kind') AND r.issued_ms=json_extract(j.value,'$.issued_ms') AND r.raw=json_extract(j.value,'$.raw') WHERE 1 ON CONFLICT(report_id,source) DO UPDATE SET first_seen_ms=MIN(first_seen_ms,excluded.first_seen_ms),last_seen_ms=MAX(last_seen_ms,excluded.last_seen_ms) WHERE excluded.last_seen_ms>=last_seen_ms+3600000 OR excluded.first_seen_ms<first_seen_ms").bind(b.source,now,now,payload)
  ]);
  for(const result of results){b.d1_rows_written=(b.d1_rows_written||0)+(result.meta?.rows_written||0);b.d1_rows_read=(b.d1_rows_read||0)+(result.meta?.rows_read||0);}
 }
 await store(priority);
 b.priority_available_utc=new Date().toISOString();
 b.priority_count=priority.length;
 for(let i=0;i<history.length;i+=40)await store(history.slice(i,i+40));
 const check=await db.prepare("INSERT INTO aviation_source_checks(source,product,checked_ms,success,http_status,elapsed_ms,report_count,error) VALUES(?,?,?,?,?,?,?,?)").bind(b.source,b.product,now,+Boolean(b.ok),b.status??null,b.elapsed_ms??null,records.length,b.error??null).run();
 b.d1_rows_written=(b.d1_rows_written||0)+(check.meta?.rows_written||0);
 b.d1_rows_read=(b.d1_rows_read||0)+(check.meta?.rows_read||0);
}

function tafValidity(r,now) {
 if(!r)return null;
 const m=r.raw.match(/\b\d{6}Z\s+(\d{2})(\d{2})\/(\d{2})(\d{2})\b/);
 if(!m)return {status:r.nil?"nil":"unknown",start_utc:null,end_utc:null};
 const issue=new Date(r.issued_ms);
 function candidates(day,hour) {
  if(day<1||day>31||hour>24)return [];
  return [-1,0,1,2].flatMap(o=>{
   const d=new Date(Date.UTC(issue.getUTCFullYear(),issue.getUTCMonth()+o,day));
   return d.getUTCDate()===day?[+d+hour*3600000]:[];
  });
 }
 const start=candidates(+m[1],+m[2]).sort((a,b)=>Math.abs(a-r.issued_ms)-Math.abs(b-r.issued_ms))[0];
 const end=candidates(+m[3],+m[4]).filter(t=>t>start).sort((a,b)=>a-b)[0];
 if(!Number.isFinite(start)||!Number.isFinite(end)||end-start>30*3600000)return {status:"unknown",start_utc:null,end_utc:null};
 return {status:r.nil?"nil":/\bCNL\b/.test(r.raw)?"cancelled":now<start?"future":now>=end?"expired":"valid",start_utc:new Date(start).toISOString(),end_utc:new Date(end).toISOString()};
}
function validityDiagnostic(){
 const make=(raw,issued)=>({raw,issued_ms:Date.parse(issued)});
 const a=make("TAF LPOV 021701Z 0218/0318 07005KT","2026-12-02T17:01:00Z");
 const b=make("TAF LPPT 312300Z 0100/0124 07005KT","2026-12-31T23:00:00Z");
 const tests={future:tafValidity(a,Date.parse("2026-12-02T17:30:00Z")).status==="future",valid:tafValidity(a,Date.parse("2026-12-02T21:00:00Z")).status==="valid",expired:tafValidity(a,Date.parse("2026-12-03T18:00:00Z")).status==="expired",month_rollover:tafValidity(b,Date.parse("2027-01-01T12:00:00Z")).end_utc==="2027-01-02T00:00:00.000Z",nil:tafValidity({...a,nil:true},Date.now()).status==="nil",cancelled:tafValidity({...a,raw:a.raw+" CNL"},Date.now()).status==="cancelled"};
 const now=Date.parse("2026-12-02T22:19:00Z");
 const old={...a,station:"LPOV",kind:"TAF",nil:false};
 const cnl={...old,raw:"TAF AMD LPOV 022148Z 0222/0318 CNL",issued_ms:Date.parse("2026-12-02T21:48:00Z"),amendment:true};
 const newer={...old,raw:"TAF LPOV 022210Z 0222/0318 CAVOK",issued_ms:Date.parse("2026-12-02T22:10:00Z")};
 tests.cancellation_supersedes_old=selectReport([old,cnl],"LPOV","TAF",now)===cnl;
 tests.cancellation_wins_same_issue=selectReport([{...old,issued_ms:cnl.issued_ms},cnl],"LPOV","TAF",now)===cnl;
 tests.newer_forecast_restores=selectReport([old,cnl,newer],"LPOV","TAF",now)===newer;
 tests.cancelled_period=tafValidity(cnl,now).status==="cancelled"&&tafValidity(cnl,now).start_utc==="2026-12-02T22:00:00.000Z";
 return Response.json({phase:"taf-validity-test",revision:2,tests,ok:Object.values(tests).every(Boolean)},{headers:{"Cache-Control":"no-store"}});
}


function cleanBulletin(raw) {
 return String(raw||"").replace(/View\s*Decoded/gi,"").replace(/(?:&(?:amp;)*nbsp;|&#0*160;|&#x0*a0;)/gi," ").replace(/\s+/g," ").trim().replace(/\s*=\s*$/,"");
}
async function repairBulletins(env) {
 const db=env.DB;
 const rows=(await db.prepare("SELECT * FROM aviation_reports WHERE instr(raw,'&')>0").all()).results;
 let repaired=0;
 for(const r of rows) {
  const clean=cleanBulletin(r.raw);
  if(clean===r.raw)continue;
  await db.batch([
   db.prepare("INSERT INTO aviation_reports(station,kind,issued_ms,raw,nil,correction,amendment,first_seen_ms) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(station,kind,issued_ms,raw) DO UPDATE SET first_seen_ms=MIN(first_seen_ms,excluded.first_seen_ms)").bind(r.station,r.kind,r.issued_ms,clean,r.nil,r.correction,r.amendment,r.first_seen_ms),
   db.prepare("INSERT INTO aviation_report_sources(report_id,source,first_seen_ms,last_seen_ms) SELECT t.id,s.source,s.first_seen_ms,s.last_seen_ms FROM aviation_report_sources s JOIN aviation_reports t ON t.station=? AND t.kind=? AND t.issued_ms=? AND t.raw=? WHERE s.report_id=? ON CONFLICT(report_id,source) DO UPDATE SET first_seen_ms=MIN(first_seen_ms,excluded.first_seen_ms),last_seen_ms=MAX(last_seen_ms,excluded.last_seen_ms)").bind(r.station,r.kind,r.issued_ms,clean,r.id),
   db.prepare("DELETE FROM aviation_reports WHERE id=?").bind(r.id)
  ]);
  repaired++;
 }
 return repaired;
}
async function repairEndpoint(request,env) {
 const headers={"Cache-Control":"no-store"};
 if(!env.COLLECTION_TEST_SECRET||request.headers.get("Authorization")!=="Bearer "+env.COLLECTION_TEST_SECRET)return Response.json({ok:false,error:"Unauthorized"},{status:401,headers});
 try {
  const repaired=await repairBulletins(env);
  return Response.json({ok:true,phase:"normalization-repair",repaired,collection_enabled:false,utc:new Date().toISOString()},{headers});
 }catch(e){return Response.json({ok:false,error:String(e.message||e).slice(0,160)},{status:503,headers});}
}


// Private cache pilot: collection and existing API remain unchanged.
function aviationReadAuthorized(request,env){
 const auth=request.headers.get("Authorization");
 return Boolean((env.COLLECTION_TEST_SECRET&&auth==="Bearer "+env.COLLECTION_TEST_SECRET)||(env.AVIATION_READ_SECRET&&auth==="Bearer "+env.AVIATION_READ_SECRET));
}

async function cachedLatestPilot(request,env,url) {
 const started=Date.now(), metrics={cache:0,db:0,refresh:0};
 const timed=async(k,fn)=>{const t=Date.now();try{return await fn();}finally{metrics[k]+=Date.now()-t;}};
 const headers={"Cache-Control":"no-store"};
 const timing=()=>({"Server-Timing":`worker;dur=${Date.now()-started}, cache;dur=${metrics.cache}, db;dur=${metrics.db}, refresh;dur=${metrics.refresh}`,"X-MeteoFox-Worker-Ms":String(Date.now()-started)});
 if(!aviationReadAuthorized(request,env))
  return Response.json({ok:false,error:"Unauthorized"},{status:401,headers});
 if(url.search)return Response.json({ok:false,error:"Pilot returns all stations; no query parameters accepted"},{status:400,headers});
 const key=new Request(url.origin+"/__internal/aviation-latest-pilot-v4");
 const valid=d=>d?.ok===true&&d.revision===2&&Array.isArray(d.stations)&&d.stations.length===AIRPORTS.length&&new Set(d.stations.map(s=>s.station)).size===AIRPORTS.length&&AIRPORTS.every(s=>d.stations.some(x=>x.station===s));
 const age=d=>Date.now()-Date.parse(d.utc);
 const fresh=d=>valid(d)&&age(d)>=0&&age(d)<15000;
 const usable=d=>valid(d)&&age(d)>=0&&age(d)<300000;
 const respond=(d,state)=>Response.json({...d,cache_stale:!fresh(d)},{headers:{...headers,...timing(),"X-MeteoFox-Cache":state,"X-MeteoFox-Snapshot-Age-Ms":String(age(d))}});
 const fail=()=>Response.json({ok:false,error:"Snapshot temporarily unavailable"},{status:503,headers:{...headers,...timing(),"Retry-After":"5"}});
 const save=async d=>{const ttl=Math.floor((15000-age(d))/1000);if(ttl<1)return;try{await timed("cache",()=>caches.default.put(key,Response.json(d,{headers:{"Cache-Control":"public,max-age="+ttl}})));}catch(e){console.warn("Aviation cache write failed");}};
 let stale=null,locked=false;
 const owner=crypto.randomUUID();
 try {
  try{const hit=await timed("cache",()=>caches.default.match(key));if(hit){const d=await hit.json();if(fresh(d))return respond(d,"HIT");}}catch(e){console.warn("Aviation cache read failed");}
  const read=async()=>{const row=await timed("db",()=>env.DB.prepare("SELECT body,expires_ms FROM aviation_snapshot_pilot WHERE id=1").first());return {data:row?.body?JSON.parse(row.body):null,expires:row?.expires_ms||0};};
  let initial;
  try{initial=await read();}catch(e){
   if(!String(e.message||e).includes("no such table"))throw e;
   await timed("db",()=>env.DB.prepare("CREATE TABLE IF NOT EXISTS aviation_snapshot_pilot(id INTEGER PRIMARY KEY CHECK(id=1),body TEXT,owner TEXT,expires_ms INTEGER NOT NULL DEFAULT 0)").run());
   initial=await read();
  }
  stale=initial.data;
  if(initial.expires>Date.now()&&usable(stale)&&!fresh(stale))return respond(stale,"STALE");
  if(fresh(stale)){await save(stale);return respond(stale,"SHARED");}
  const now=Date.now();
  const lock=await timed("db",()=>env.DB.prepare("INSERT INTO aviation_snapshot_pilot(id,owner,expires_ms) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET owner=excluded.owner,expires_ms=excluded.expires_ms WHERE aviation_snapshot_pilot.expires_ms<=?").bind(owner,now+30000,now).run());
  locked=lock.meta?.changes===1;
  if(!locked){
   if(usable(stale))return respond(stale,"STALE");
   for(let i=0;i<5;i++){await new Promise(resolve=>setTimeout(resolve,200*(i+1)));const {data:d}=await read();if(fresh(d)){await save(d);return respond(d,"SHARED");}if(usable(d))return respond(d,"STALE");}
   return fail();
  }
  stale=(await read()).data;
  if(fresh(stale)){await save(stale);return respond(stale,"SHARED");}
  const response=await timed("refresh",()=>aviationRead(request,env,new URL("/api/aviation/latest",url.origin)));
  if(!response.ok)return usable(stale)?respond(stale,"STALE"):fail();
  const d=await response.json();
  if(!usable(d))return usable(stale)?respond(stale,"STALE"):fail();
  const written=await timed("db",()=>env.DB.prepare("UPDATE aviation_snapshot_pilot SET body=?,owner=NULL,expires_ms=0 WHERE id=1 AND owner=?").bind(JSON.stringify(d),owner).run());
  if(written.meta?.changes!==1)return usable(stale)?respond(stale,"STALE"):fail();
  locked=false;
  await save(d);
  return respond(d,"MISS");
 }catch(e){console.warn("Aviation snapshot pilot failed",String(e.message||e).slice(0,160));return usable(stale)?respond(stale,"STALE"):fail();}
 finally{if(locked){try{await timed("db",()=>env.DB.prepare("UPDATE aviation_snapshot_pilot SET owner=NULL,expires_ms=0 WHERE id=1 AND owner=?").bind(owner).run());}catch(e){console.warn("Aviation snapshot lease release failed");}}}
}

async function publicAviationSnapshot(request, env, url, ctx) {
 const headers={"Access-Control-Allow-Origin":"*","Cache-Control":"no-store"};
 const unavailable=()=>Response.json({ok:false,error:"Snapshot unavailable"},{status:503,headers});
 if(request.method!=="GET")return new Response("Method not allowed",{status:405,headers:{...headers,Allow:"GET"}});
 if(url.search)return new Response("Query parameters not supported",{status:400,headers});
 const key=new Request(url.origin+"/__internal/public-aviation-snapshot-v3");
 try {
  const cached=await caches.default.match(key);
  if(cached)return cached;
 }catch{console.warn("Public aviation cache read failed");}
 try {
  const row=await env.DB.prepare("SELECT body FROM aviation_snapshot_pilot WHERE id=1").first();
  const data=JSON.parse(row?.body??"null");
  const age=Date.now()-Date.parse(data?.utc);
  const stations=data?.stations;
  if(data?.ok!==true||data.revision!==2||!Number.isFinite(age)||age<0||age>=600000||
     !Array.isArray(stations)||stations.length!==AIRPORTS.length||
     !AIRPORTS.every(id=>stations.some(station=>station?.station===id)))return unavailable();
  const reports=stations.map(({station,metar,metar_last_valid,speci,taf,recent_observations})=>({
   station,...Object.fromEntries(Object.entries({metar,metar_last_valid,speci,taf}).map(([kind,report])=>[
    kind,report?{raw:report.raw,issued_utc:report.issued_utc,nil:report.nil,validity:report.validity}:null
   ])),
   // Additive field; old cached snapshots are still valid and require no extra DB read.
   recent_observations:Array.isArray(recent_observations)?recent_observations
    .filter(r=>["METAR","SPECI"].includes(r?.kind)&&typeof r.raw==="string"&&r.raw.trim()&&
     Number.isFinite(Date.parse(r.issued_utc))&&!r.nil&&!/\bNIL\s*=?$/i.test(r.raw.trim()))
    .slice(0,3).map(({kind,raw,issued_utc})=>({kind,raw,issued_utc,nil:false})):[],
  }));
  const ttl=Math.floor(Math.min(60,(600000-age)/1000));
  const response=Response.json({ok:true,revision:2,utc:data.utc,stations:reports},{
   headers:{...headers,"Cache-Control":ttl>0?"public, max-age="+ttl:"no-store"}
  });
  if(ttl>0)ctx.waitUntil(caches.default.put(key,response.clone()).catch(()=>console.warn("Public aviation cache write failed")));
  return response;
 }catch{
  return unavailable();
 }
}

async function aviationRead(request,env,url) {
 const headers={"Cache-Control":"no-store"};
 const reply=(data,status=200)=>Response.json(data,{status,headers});
 if(!env.COLLECTION_TEST_SECRET&&!env.AVIATION_READ_SECRET)return reply({ok:false,error:"Not configured"},503);
 if(!aviationReadAuthorized(request,env))return reply({ok:false,error:"Unauthorized"},401);
 const now=Date.now(),cutoff=now-86400000;
 const station=(url.searchParams.get("station")||"").trim().toUpperCase();
 if(station&&!AIRPORTS.includes(station))return reply({ok:false,error:"Unknown station"},400);
 if(url.pathname==="/api/aviation/history"&&!station)return reply({ok:false,error:"Station required"},400);
 try {
  const history=url.pathname==="/api/aviation/history";
  const reportFields=history?"r.*, (SELECT json_group_array(json_object('source',s.source,'first_seen_ms',s.first_seen_ms,'last_seen_ms',s.last_seen_ms)) FROM aviation_report_sources s WHERE s.report_id=r.id) AS provenance":"r.*";
  const query="SELECT "+reportFields+" FROM aviation_reports r WHERE r.issued_ms BETWEEN ? AND ?"+(station?" AND r.station=?":"")+" ORDER BY r.issued_ms DESC,r.id DESC";
  const result=await env.DB.prepare(query).bind(...(station?[cutoff,now,station]:[cutoff,now])).all();
  const records=result.results;
  const provenance=new Map();
  if(history)for(const report of records)provenance.set(report.id,JSON.parse(report.provenance||"[]"));
  const iso=n=>n==null?null:new Date(n).toISOString();
  const format=r=>r?{station:r.station,kind:r.kind,raw:r.raw,issued_utc:iso(r.issued_ms),first_seen_utc:iso(r.first_seen_ms),nil:!!r.nil,correction:!!r.correction,amendment:!!r.amendment,...(r.kind==="TAF"?{validity:tafValidity(r,now)}:{}),sources:(provenance.get(r.id)||[]).map(s=>({source:s.source,first_seen_utc:iso(s.first_seen_ms),last_seen_utc:iso(s.last_seen_ms)}))}:null;
  const checks=await env.DB.prepare("WITH groups AS (SELECT source,product,MAX(CASE WHEN success=1 THEN checked_ms END) AS last_success_ms FROM aviation_source_checks GROUP BY source,product) SELECT c.*,g.last_success_ms FROM groups g JOIN aviation_source_checks c ON c.id=(SELECT x.id FROM aviation_source_checks x WHERE x.source=g.source AND x.product=g.product ORDER BY x.checked_ms DESC,x.id DESC LIMIT 1) ORDER BY g.source,g.product").all();
  const source_checks=checks.results.map(c=>({source:c.source,product:c.product,last_check_utc:iso(c.checked_ms),last_success_utc:iso(c.last_success_ms),success:!!c.success,http_status:c.http_status,elapsed_ms:c.elapsed_ms,report_count:c.report_count,error:c.error}));
  const base={ok:true,revision:history?1:2,utc:iso(now),window_hours:24,source_checks};
  if(history)return reply({...base,station,count:records.length,reports:records.map(format)});
  const stations=(station?[station]:AIRPORTS).map(station=>{
   const displayedMetar=selectReport(records,station,"METAR",now),metar=selectReport(records,station,"METAR",now,true),speci=selectReport(records,station,"SPECI",now),taf=selectReport(records,station,"TAF",now);
   const observation=speci&&(!displayedMetar||speci.issued_ms>displayedMetar.issued_ms)?speci:displayedMetar;
   const metar_last_valid=metar?.nil&&displayedMetar&&!displayedMetar.nil?displayedMetar:null;
   return {station,metar,metar_last_valid,speci,taf,observation,recent_observations:recentValidObservations(records,station,now)};
  });
  const selectedIds=[...new Set(stations.flatMap(({metar,speci,taf})=>[metar?.id,speci?.id,taf?.id]).filter(id=>id!=null))];
  if(selectedIds.length){
   const selectedSources=await env.DB.prepare("SELECT report_id,source,first_seen_ms,last_seen_ms FROM aviation_report_sources WHERE report_id IN (SELECT value FROM json_each(?)) ORDER BY report_id,source").bind(JSON.stringify(selectedIds)).all();
   for(const source of selectedSources.results){
    if(!provenance.has(source.report_id))provenance.set(source.report_id,[]);
    provenance.get(source.report_id).push(source);
   }
  }
  return reply({...base,stations:stations.map(({station,metar,metar_last_valid,speci,taf,observation,recent_observations})=>({station,metar:format(metar),metar_last_valid:format(metar_last_valid),speci:format(speci),taf:format(taf),observation:format(observation),recent_observations}))});
 }catch(e){return reply({ok:false,error:String(e.message||e).slice(0,160)},503);}
}


async function controlledCollection(request,env) {
 const headers={"Cache-Control":"no-store"};
 if(!env.COLLECTION_TEST_SECRET)return Response.json({ok:false,error:"Manual collection not configured"},{status:503,headers});
 if(request.headers.get("Authorization")!=="Bearer "+env.COLLECTION_TEST_SECRET)return Response.json({ok:false,error:"Unauthorized"},{status:401,headers});
 return runCollection(env);
}

async function usageEndpoint(request,env){
 const headers={"Cache-Control":"no-store"};
 if(!env.COLLECTION_TEST_SECRET||request.headers.get("Authorization")!=="Bearer "+env.COLLECTION_TEST_SECRET)return Response.json({ok:false,error:"Unauthorized"},{status:401,headers});
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS aviation_daily_usage(day TEXT PRIMARY KEY,cycles INTEGER NOT NULL,rows_read INTEGER NOT NULL,rows_written INTEGER NOT NULL)").run();
 const day=new Date().toISOString().slice(0,10);
 const usage=await env.DB.prepare("SELECT * FROM aviation_daily_usage WHERE day=?").bind(day).first();
 return Response.json({ok:true,day,usage:usage||{day,cycles:0,rows_read:0,rows_written:0},scope:"successful collection storage and cleanup only; excludes API reads, schema, locks and counter overhead",collection_enabled:env.AVIATION_AUTO_ENABLED==="true"},{headers});
}
async function runCollection(env) {
 const headers={"Cache-Control":"no-store"};
 const owner=crypto.randomUUID();
 let locked=false;
 try {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS aviation_collection_lock (id INTEGER PRIMARY KEY CHECK(id=1),owner TEXT NOT NULL,expires_ms INTEGER NOT NULL)").run();
  const nowLock=Date.now();
  const acquired=await env.DB.prepare("INSERT INTO aviation_collection_lock(id,owner,expires_ms) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET owner=excluded.owner,expires_ms=excluded.expires_ms WHERE aviation_collection_lock.expires_ms<=?").bind(owner,nowLock+240000,nowLock).run();
  locked=acquired.meta?.changes===1;
  if(!locked)return Response.json({ok:false,skipped:true,reason:"Collection already running"},{status:409,headers});
  await env.DB.batch(SCHEMA.map(sql=>env.DB.prepare(sql)));
  const {now,batches}=await collectBatches(async(b,seen)=>{
   const start=Date.now();
   await persistPriorityBatch(env,seen,b);
   b.persisted_ms=Date.now()-start;
   b.available_utc=new Date().toISOString();
  });
  const cleanup=await env.DB.batch([env.DB.prepare("DELETE FROM aviation_reports WHERE issued_ms<?").bind(now-86400000),env.DB.prepare("DELETE FROM aviation_source_checks WHERE checked_ms<?").bind(now-86400000)]);
  const usage={rows_read:batches.reduce((n,b)=>n+(b.d1_rows_read||0),0)+cleanup.reduce((n,r)=>n+(r.meta?.rows_read||0),0),rows_written:batches.reduce((n,b)=>n+(b.d1_rows_written||0),0)+cleanup.reduce((n,r)=>n+(r.meta?.rows_written||0),0)};
  const day=new Date(now).toISOString().slice(0,10);
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS aviation_daily_usage(day TEXT PRIMARY KEY,cycles INTEGER NOT NULL,rows_read INTEGER NOT NULL,rows_written INTEGER NOT NULL)").run();
  await env.DB.prepare("INSERT INTO aviation_daily_usage VALUES(?,1,?,?) ON CONFLICT(day) DO UPDATE SET cycles=cycles+1,rows_read=rows_read+excluded.rows_read,rows_written=rows_written+excluded.rows_written").bind(day,usage.rows_read,usage.rows_written).run();
  const status=await (await operationalStatus(env)).json();
  return Response.json({...status,phase:"controlled-collection",ok:batches.filter(b=>!b.diagnostic_only).every(b=>b.ok),database_written:true,usage,checks:batches.map(({records,...b})=>({...b,stored_candidates:b.diagnostic_only?0:records.length}))},{headers});
 }catch(e){return Response.json({phase:"controlled-collection",ok:false,error:String(e.message||e).slice(0,200),database_written:"possibly partial"},{status:503,headers});}
 finally {if(locked)try{await env.DB.prepare("DELETE FROM aviation_collection_lock WHERE id=1 AND owner=?").bind(owner).run();}catch(e){console.error("Lock release failed",String(e));}}
}


async function persistBatches(env,now,batches) {
 const db=env.DB;
 await db.batch(SCHEMA.map(sql=>db.prepare(sql)));
 for(const b of batches) {
  const records=b.records||[];
  for(let i=0;i<records.length;i+=40) {
   const statements=[];
   for(const r of records.slice(i,i+40)) {
    statements.push(db.prepare("INSERT INTO aviation_reports(station,kind,issued_ms,raw,nil,correction,amendment,first_seen_ms) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(station,kind,issued_ms,raw) DO NOTHING").bind(r.station,r.kind,r.issued_ms,r.raw,+r.nil,+r.correction,+r.amendment,now));
    statements.push(db.prepare("INSERT INTO aviation_report_sources(report_id,source,first_seen_ms,last_seen_ms) SELECT id,?,?,? FROM aviation_reports WHERE station=? AND kind=? AND issued_ms=? AND raw=? ON CONFLICT(report_id,source) DO UPDATE SET last_seen_ms=MAX(last_seen_ms,excluded.last_seen_ms)").bind(b.source,now,now,r.station,r.kind,r.issued_ms,r.raw));
   }
   await db.batch(statements);
  }
  await db.prepare("INSERT INTO aviation_source_checks(source,product,checked_ms,success,http_status,elapsed_ms,report_count,error) VALUES(?,?,?,?,?,?,?,?)").bind(b.source,b.product,now,+Boolean(b.ok),b.status??null,b.elapsed_ms??null,records.length,b.error??null).run();
 }
 await db.batch([db.prepare("DELETE FROM aviation_reports WHERE issued_ms<?").bind(now-86400000),db.prepare("DELETE FROM aviation_source_checks WHERE checked_ms<?").bind(now-86400000)]);
}
async function operationalStatus(env) {
 const now=Date.now();
 try {
  const [counts,checks]=await Promise.all([
   env.DB.prepare("SELECT kind,COUNT(*) AS count FROM aviation_reports WHERE issued_ms>=? GROUP BY kind").bind(now-86400000).all(),
   env.DB.prepare("SELECT source,product,MAX(checked_ms) AS last_check_ms,MAX(CASE WHEN success=1 THEN checked_ms END) AS last_success_ms FROM aviation_source_checks GROUP BY source,product").all()
  ]);
  return Response.json({phase:"operational-readiness",revision:1,collection_enabled:false,storage_counts:counts.results,source_checks:checks.results,utc:new Date(now).toISOString()},{headers:{"Cache-Control":"no-store"}});
 }catch(e){return Response.json({phase:"operational-readiness",ok:false,error:String(e.message||e).slice(0,160)},{status:503,headers:{"Cache-Control":"no-store"}});}
}


async function persistenceDiagnostic(env) {
 const db=env.DB, run=crypto.randomUUID(), now=Date.now(), hour=3600000;
 const headers={"Cache-Control":"no-store"};
 try {
  await db.batch([
   db.prepare("CREATE TABLE IF NOT EXISTS aviation_test_reports (run TEXT NOT NULL, station TEXT NOT NULL, kind TEXT NOT NULL, issued_ms INTEGER NOT NULL, raw TEXT NOT NULL, first_seen_ms INTEGER NOT NULL, PRIMARY KEY(run,station,kind,issued_ms,raw))"),
   db.prepare("CREATE TABLE IF NOT EXISTS aviation_test_sources (run TEXT NOT NULL, station TEXT NOT NULL, kind TEXT NOT NULL, issued_ms INTEGER NOT NULL, raw TEXT NOT NULL, source TEXT NOT NULL, first_seen_ms INTEGER NOT NULL,last_seen_ms INTEGER NOT NULL, PRIMARY KEY(run,station,kind,issued_ms,raw,source), FOREIGN KEY(run,station,kind,issued_ms,raw) REFERENCES aviation_test_reports(run,station,kind,issued_ms,raw) ON DELETE CASCADE)"),
   db.prepare("CREATE TABLE IF NOT EXISTS aviation_test_checks (run TEXT NOT NULL, source TEXT NOT NULL, checked_ms INTEGER NOT NULL, success INTEGER NOT NULL, PRIMARY KEY(run,source,checked_ms))")
  ]);
  const raw="SYNTHETIC TEST ONLY", station="TEST", kind="METAR", issued=now-hour;
  const report=(time,seen)=>db.prepare("INSERT INTO aviation_test_reports VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING").bind(run,station,kind,time,raw,seen);
  const source=(time,name,seen)=>db.prepare("INSERT INTO aviation_test_sources VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(run,station,kind,issued_ms,raw,source) DO UPDATE SET last_seen_ms=MAX(last_seen_ms,excluded.last_seen_ms)").bind(run,station,kind,time,raw,name,seen,seen);
  await db.batch([report(issued,now-1000),source(issued,"NOAA",now-1000),report(issued,now),source(issued,"NOAA",now),source(issued,"IPMA",now),source(issued,"OGIMET",now),report(now-25*hour,now),source(now-25*hour,"NOAA",now),db.prepare("INSERT INTO aviation_test_checks VALUES (?,?,?,?)").bind(run,"NOAA",now-1000,1),db.prepare("INSERT INTO aviation_test_checks VALUES (?,?,?,?)").bind(run,"NOAA",now,0)]);
  const reports=await db.prepare("SELECT * FROM aviation_test_reports WHERE run=? AND issued_ms=?").bind(run,issued).all();
  const sources=await db.prepare("SELECT * FROM aviation_test_sources WHERE run=? AND issued_ms=?").bind(run,issued).all();
  const last=await db.prepare("SELECT MAX(checked_ms) AS stamp FROM aviation_test_checks WHERE run=? AND success=1").bind(run).first();
  await db.prepare("DELETE FROM aviation_test_reports WHERE run=? AND issued_ms<?").bind(run,now-24*hour).run();
  const old=await db.prepare("SELECT COUNT(*) AS n FROM aviation_test_sources WHERE run=? AND issued_ms<?").bind(run,now-24*hour).first();
  const remaining=await db.prepare("SELECT COUNT(*) AS n FROM aviation_test_reports WHERE run=?").bind(run).first();
  const noaa=sources.results.find(s=>s.source==="NOAA");
  const tests={persistent_deduplication:reports.results.length===1,three_source_provenance:sources.results.length===3,first_seen_preserved:reports.results[0]?.first_seen_ms===now-1000&&noaa?.first_seen_ms===now-1000,last_seen_updated:noaa?.last_seen_ms===now,last_success_preserved_on_failure:last?.stamp===now-1000,expiry_24h:remaining?.n===1,expired_source_cascade:old?.n===0};
  return Response.json({phase:"persistence-test",revision:1,tests,ok:Object.values(tests).every(Boolean),operational_reports_written:false,collection_enabled:false,utc:new Date().toISOString()},{headers});
 }catch(e){return Response.json({phase:"persistence-test",ok:false,error:String(e.message||e).slice(0,200),collection_enabled:false},{status:503,headers});}
 finally {try{await db.batch(["aviation_test_sources","aviation_test_reports","aviation_test_checks"].map(t=>db.prepare("DELETE FROM "+t+" WHERE run=?").bind(run)));}catch(e){console.error("Synthetic test cleanup failed",run);}}
}


function normalizeReport(raw, fallback, source, now, reject=()=>{}, metadata={}) {
 const clean=cleanBulletin(raw);
 const nilMatch=clean.match(/^METAR ([A-Z]{4}) NIL$/i);
 if(source==="OGIMET"&&nilMatch&&AIRPORTS.includes(nilMatch[1])&&metadata.csv_station===nilMatch[1]&&Array.isArray(metadata.csv_time_fields)&&metadata.csv_time_fields.length===5){
  const [y,mo,day,h,m]=metadata.csv_time_fields;
  const issued_ms=Date.UTC(y,mo-1,day,h,m),d=new Date(issued_ms);
  if(![y,mo,day,h,m].every(Number.isInteger)||d.getUTCFullYear()!==y||d.getUTCMonth()!==mo-1||d.getUTCDate()!==day||d.getUTCHours()!==h||d.getUTCMinutes()!==m){reject("invalid_csv_time");return null;}
  if(issued_ms>now||issued_ms<now-86400000){reject("outside_24h_or_future");return null;}
  if(MILITARY.has(nilMatch[1])&&m!==0){reject("military_off_hour_metar");return null;}
  return {station:nilMatch[1],kind:"METAR",issued_ms,raw:clean,nil:true,correction:false,amendment:false,source,csv_time_used:true};
 }
 const d=inspect(clean,fallback);if(!d||/View Decoded/i.test(clean)){reject(!d?(!AIRPORTS.some(s=>clean.toUpperCase().split(/\s+/).includes(s))?"station_not_configured":"missing_issue"):"html_residue");return null;}
 const day=+d.issue.slice(0,2),h=+d.issue.slice(2,4),m=+d.issue.slice(4,6),date=new Date(now);
 if(h>23||m>59){reject("invalid_issue_time");return null;}
 const issued_ms=Math.max(...[-1,0,1].map(o=>new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+o,day,h,m))).filter(x=>x.getUTCDate()===day&&+x<=now).map(Number));
 if(!Number.isFinite(issued_ms)||issued_ms<now-86400000){reject("outside_24h_or_future");return null;}
 const kind=d.kind==="taf"?"TAF":d.speci?"SPECI":"METAR";
 if(kind==="METAR"&&MILITARY.has(d.station)&&m!==0){reject("military_off_hour_metar");return null;}
 return {station:d.station,kind,issued_ms,raw:clean,nil:d.nil,correction:d.cor,amendment:d.amd,source};
}
async function collectBatches(onBatch=null) {
 const now=Date.now(),ids=AIRPORTS.join(",");
 const fmt=d=>d.toISOString().slice(0,16).replace(/\D/g,"");
 const noaa=k=>"https://aviationweather.gov/api/data/"+k+"?"+new URLSearchParams({ids,format:"json",...(k==="metar"?{hours:"6"}:{})});
 async function fetchBatch(source,product,address,options,parse) {
  const start=Date.now();
  try {
   const res=await fetch(address,{...options,signal:AbortSignal.timeout(20000)});
   if(!res.ok||res.status===204)return {source,product,status:res.status,ok:false,records:[],elapsed_ms:Date.now()-start};
   const input=await parse(await res.text());
   const rejection_reasons={};
   const missing_issue_samples=[];
   const temporal_rejection_samples=[];
   const records=input.map(x=>normalizeReport(x.raw,x.kind,source,now,reason=>{rejection_reasons[reason]=(rejection_reasons[reason]||0)+1;if(reason==="outside_24h_or_future"&&temporal_rejection_samples.length<20){const d=inspect(cleanBulletin(x.raw),x.kind);temporal_rejection_samples.push({station:d?.station||null,issue:d?.issue||null,kind:d?.kind||null,raw:source==="IPMA"?String(x.raw||"").slice(0,500):null,collection_utc:new Date(now).toISOString()});}if(reason==="missing_issue"&&source==="OGIMET"&&missing_issue_samples.length<20)missing_issue_samples.push({raw:String(x.raw||"").slice(0,500),csv_station:x.csv_station||null,csv_time_fields:x.csv_time_fields||null});},x)).filter(Boolean);
   return {source,product,status:res.status,ok:records.length>0,received:input.length,accepted:records.length,rejected:input.length-records.length,rejection_reasons,missing_issue_samples,temporal_rejection_samples,csv_nil_recovered:records.filter(r=>r.csv_time_used).length,decoded_label_count:input.filter(x=>/View\s*Decoded/i.test(String(x.raw))).length,elapsed_ms:Date.now()-start,records};
  }catch(e){return {source,product,ok:false,error:String(e.message||e).slice(0,160),records:[]};}
 }
 async function collect(...args) {
  const b=await fetchBatch(...args);
  if(onBatch)await onBatch(b,Date.now());
  return b;
 }
 const batches=await Promise.all([
 collect("NOAA","METAR",noaa("metar"),{},b=>JSON.parse(b).map(x=>({raw:x.rawOb,kind:"metar"}))),
 collect("NOAA","TAF",noaa("taf"),{},b=>JSON.parse(b).map(x=>({raw:x.rawTAF,kind:"taf"}))),
 collect("OGIMET","mixed","https://www.ogimet.com/cgi-bin/getmetar?"+new URLSearchParams({icao:"LP",begin:fmt(new Date(now-21600000)),end:fmt(new Date(now)),header:"yes"}),{},b=>b.split(/\r?\n/).flatMap(l=>{const m=l.match(/^\s*"?([A-Z]{4})"?\s*,\s*(\d{4})\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})\s*,(.*)$/i);return m?[{raw:m[7].replace(/^"|"$/g,""),kind:"metar",csv_station:m[1],csv_time_fields:m.slice(2,7).map(Number)}]:[];})),

 collect("OGIMET","TAF","https://www.ogimet.com/ultimos_tafs2.php?lang=en&estado=Port&fmt=txt&iord=yes&Send=Send",{},body=>{
 const records=[];
 for(const m of body.matchAll(/^\s*(\d{12})[ \t]+(TAF\b[^=]*=)/gmi)){
  const raw=m[2],d=inspect(cleanBulletin(raw),"taf");
  if(d&&d.issue.slice(0,6)===m[1].slice(6))records.push({raw,kind:"taf"});
 }
 return records;
 }),
 collect("IPMA","mixed","https://brief-ng.ipma.pt/pages/query/opmet_query.php?hash_link=%23showColourMetars",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"text/html"},body:new URLSearchParams({icaos:AIRPORTS.join(" ").toLowerCase(),type:"",colour:"true",_page_hash:"showColourMetars"}).toString(),redirect:"manual"},async html=>{ 
    const records = [];
    for (const kind of ["metar","taf"]) {
     let current = null;
     const flush = () => { if(current) records.push({kind,text:current.parts.join("").replace(/\s+/g," ").trim()}); current=null; };
     const rewriter = new HTMLRewriter().on(".js-"+kind,{
      element(e){flush();current={parts:[]};e.onEndTag(()=>flush());},
      text(t){if(current)current.parts.push(t.text);}
     }).on(".js-"+kind+" a", {element(e){e.remove();}}).on(".js-"+kind+" br", {element(){if(current)current.parts.push(" ");}}).on(".js-"+kind+" div", {element(e){if(current)current.parts.push(" ");e.onEndTag(()=>{if(current)current.parts.push(" ");});}});
     await rewriter.transform(new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8"}})).text();
     flush();
    }

 return records.map(r=>({raw:r.text,kind:r.kind}));})
 ]);
 return {now,batches};
}
async function previewCollection(url) {
 const key=new Request(url.origin+"/test/collection-preview-cache-v2");
 const cached=await caches.default.match(key);if(cached)return cached;
 const {now,batches}=await collectBatches();
 const unique=new Map();
 for(const r of batches.flatMap(b=>b.records)){const k=JSON.stringify([r.station,r.kind,r.issued_ms,r.raw]);if(!unique.has(k))unique.set(k,{...r,sources:[]});const v=unique.get(k);if(!v.sources.includes(r.source))v.sources.push(r.source);}
 const records=[...unique.values()];
 const selected=AIRPORTS.map(station=>({station,...Object.fromEntries(["METAR","SPECI","TAF"].map(kind=>{const r=selectReport(records,station,kind,now);return [kind,r?{utc:new Date(r.issued_ms).toISOString(),nil:r.nil,cor:r.correction,amd:r.amendment,sources:r.sources}:null];}))}));
 const result={phase:"collection-preview",revision:2,utc:new Date(now).toISOString(),collection_enabled:false,database_written:false,unique_reports:records.length,duplicates:batches.reduce((n,b)=>n+b.records.length,0)-records.length,checks:batches.map(({records,missing_issue_samples,temporal_rejection_samples,...b})=>({...b,kinds:Object.fromEntries(["METAR","SPECI","TAF"].map(k=>[k,records.filter(r=>r.kind===k).length]))})),selected};
 const response=Response.json(result,{headers:{"Cache-Control":"no-store"}});
 const cacheResponse=Response.json(result,{headers:{"Cache-Control":"public,max-age=300"}});
 await caches.default.put(key,cacheResponse);return response;
}


const SCHEMA = [
 "CREATE TABLE IF NOT EXISTS aviation_reports (id INTEGER PRIMARY KEY, station TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('METAR','SPECI','TAF')), issued_ms INTEGER NOT NULL, raw TEXT NOT NULL, nil INTEGER NOT NULL CHECK(nil IN (0,1)), correction INTEGER NOT NULL DEFAULT 0, amendment INTEGER NOT NULL DEFAULT 0, first_seen_ms INTEGER NOT NULL, UNIQUE(station,kind,issued_ms,raw))",
 "CREATE INDEX IF NOT EXISTS aviation_reports_lookup ON aviation_reports(station,kind,issued_ms DESC)",
 "CREATE INDEX IF NOT EXISTS aviation_reports_expiry ON aviation_reports(issued_ms)",
 "CREATE TABLE IF NOT EXISTS aviation_report_sources (report_id INTEGER NOT NULL REFERENCES aviation_reports(id) ON DELETE CASCADE, source TEXT NOT NULL, first_seen_ms INTEGER NOT NULL, last_seen_ms INTEGER NOT NULL, PRIMARY KEY(report_id,source))",
 "CREATE TABLE IF NOT EXISTS aviation_source_checks (id INTEGER PRIMARY KEY, source TEXT NOT NULL, product TEXT NOT NULL, checked_ms INTEGER NOT NULL, success INTEGER NOT NULL, http_status INTEGER, elapsed_ms INTEGER, report_count INTEGER, error TEXT)",
 "CREATE INDEX IF NOT EXISTS aviation_checks_lookup ON aviation_source_checks(source,product,checked_ms DESC)",
 "CREATE INDEX IF NOT EXISTS aviation_checks_expiry ON aviation_source_checks(checked_ms)"
];
const MILITARY = new Set(["LPLA","LPBJ","LPOV","LPMR","LPAR","LPST","LPMT"]);
// Read-only projection of the very same 24-hour rows used by the current
// snapshot. A NIL is a report of absence, not an actual observation.
function recentValidObservations(records,station,now) {
 const eligible=records.filter(r=>r.station===station&&["METAR","SPECI"].includes(r.kind)&&
  Number.isFinite(r.issued_ms)&&r.issued_ms<=now&&r.issued_ms>=now-86400000&&
  typeof r.raw==="string"&&r.raw.trim()&&!r.nil&&!/\bNIL\s*=?$/i.test(r.raw.trim())&&
  !(r.kind==="METAR"&&MILITARY.has(station)&&new Date(r.issued_ms).getUTCMinutes()!==0));
 eligible.sort((a,b)=>b.issued_ms-a.issued_ms||
  Number(a.kind==="SPECI")-Number(b.kind==="SPECI")||
  Number(Boolean(b.correction))-Number(Boolean(a.correction))||(b.id||0)-(a.id||0));
 const seen=new Set(),recent=[];
 for(const r of eligible){
  const key=r.kind+":"+r.issued_ms;
  if(seen.has(key))continue;
  seen.add(key);
  recent.push({kind:r.kind,raw:r.raw,issued_utc:new Date(r.issued_ms).toISOString(),nil:false});
  if(recent.length===3)break;
 }
 return recent;
}
function selectReport(records,station,kind,now,includePendingNil=false) {
 const eligible=records.filter(r=>r.station===station&&r.kind===kind&&r.issued_ms<=now&&r.issued_ms>=now-86400000&&!(kind==="METAR"&&MILITARY.has(station)&&new Date(r.issued_ms).getUTCMinutes()!==0));
 const rank=(a,b)=>b.issued_ms-a.issued_ms||(kind==="TAF"?Number(/\bCNL\b/.test(b.raw||""))-Number(/\bCNL\b/.test(a.raw||"")):0)||Number(a.nil)-Number(b.nil)||Number(Boolean(b.correction))-Number(Boolean(a.correction))||Number(Boolean(b.amendment))-Number(Boolean(a.amendment));
 const byTime=new Map();
 for(const r of eligible.sort(rank))if(!byTime.has(r.issued_ms))byTime.set(r.issued_ms,r);
 const ordered=[...byTime.values()];
 const latest=ordered[0];if(!latest)return null;
 if(kind!=="METAR"||!latest.nil||includePendingNil)return latest;
 const taf=selectReport(records,station,"TAF",now);
 if(taf&&/\bAMD\b/.test(taf.raw||"")&&/\bCNL\b/.test(taf.raw||"")&&latest.issued_ms>taf.issued_ms){
  const period=tafValidity(taf,now);
  if(period?.end_utc&&latest.issued_ms<Date.parse(period.end_utc))return latest;
 }
 const cadence=(MILITARY.has(station)?60:30)*60000;
 const previous=ordered[1];
 if(previous?.nil&&latest.issued_ms-previous.issued_ms===cadence)return latest;
 return ordered.find(r=>!r.nil)||null;
}
async function storageDiagnostic(env) {
 try {
  await env.DB.batch(SCHEMA.map(sql=>env.DB.prepare(sql)));
  const tables=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('aviation_reports','aviation_report_sources','aviation_source_checks') ORDER BY name").all();
  const now=Date.UTC(2026,11,2,20,0),h=3600000;
  const make=(offset,nil,extra={})=>({station:"LPOV",kind:"METAR",issued_ms:now+offset*h,nil,...extra});
  const valid=make(-3,false),n1=make(-2,true),n2=make(-1,true),n3=make(0,true);
  const cancel={station:"LPOV",kind:"TAF",issued_ms:now-1800000,raw:"TAF AMD LPOV 021930Z 0220/0318 CNL",amendment:true,nil:false};
  const renewed={...cancel,issued_ms:now-600000,raw:"TAF LPOV 021950Z 0220/0318 CAVOK",amendment:false};
  const tests={
   nil_immediate_after_cnl:selectReport([valid,n3,cancel],"LPOV","METAR",now)===n3,
   cnl_alone_preserves_metar:selectReport([valid,cancel],"LPOV","METAR",now)===valid,
   new_taf_restores_nil_wait:selectReport([valid,n3,cancel,renewed],"LPOV","METAR",now)===valid,
   valid_metar_after_cnl:selectReport([valid,n3,cancel,make(0,false)],"LPOV","METAR",now)?.nil===false,
   nil_before_cnl_waits:selectReport([valid,n2,cancel],"LPOV","METAR",now)===valid,
   preserve_valid_after_one_nil:selectReport([valid,n1],"LPOV","METAR",now)===valid,
   nil_after_two_consecutive_reports:selectReport([valid,n1,n2],"LPOV","METAR",now)===n2,
   nil_after_three_consecutive_reports:selectReport([valid,n1,n2,n3],"LPOV","METAR",now)===n3,
   valid_over_same_time_nil:selectReport([n3,make(0,false)],"LPOV","METAR",now)?.nil===false,
   military_half_hour_ignored:selectReport([valid,make(-0.5,false)],"LPOV","METAR",now)===valid,
   gap_not_counted_as_continuous:selectReport([valid,n1,n3],"LPOV","METAR",now)===valid,
   correction_preferred:selectReport([make(0,false),make(0,false,{correction:true})],"LPOV","METAR",now)?.correction===true,
   old_history_excluded:selectReport([make(-25,false)],"LPOV","METAR",now)===null
  };
  return Response.json({phase:"storage-test",schema_version:1,diagnostic_revision:2,tables:tables.results.map(r=>r.name),tests,ok:tables.results.length===3&&Object.values(tests).every(Boolean),collection_enabled:false,utc:new Date().toISOString()},{headers:{"Cache-Control":"no-store"}});
 }catch(e){return Response.json({phase:"storage-test",ok:false,error:String(e.message||e).slice(0,200),collection_enabled:false},{status:503,headers:{"Cache-Control":"no-store"}});}
}


const AIRPORTS = "LPFR LPPT LPAR LPST LPCS LPMT LPBJ LPPR LPOV LPMR LPLA LPMA LPPS LPPD LPHR LPFL LPPI LPSJ LPGR LPCR LPAZ".split(" ");
function inspect(raw, fallbackKind) {
 const t=String(raw||"").trim().toUpperCase().split(/\s+/);
 const station=t.find(x=>AIRPORTS.includes(x));
 const issue=t.find(x=>/^\d{6}Z$/.test(x));
 if(!station||!issue)return null;
 const kind=t.includes("TAF")?"taf":t.includes("METAR")||t.includes("SPECI")?"metar":fallbackKind;
 return {station,issue,kind,speci:t.includes("SPECI"),amd:t.includes("AMD"),cor:t.includes("COR"),nil:t.some(x=>/^NIL=?$/.test(x))};
}
async function probe(source,kind,url,parse) {
 const start=Date.now();
 try {
  const response=await fetch(url,{signal:AbortSignal.timeout(20000),redirect:"follow"});
  const body=await response.text();
  const records=response.ok&&response.status!==204?parse(body):[];
  const valid=records.filter(Boolean);
  const latest={};
  for(const d of valid) {
   const now=new Date();
   const day=Number(d.issue.slice(0,2)),h=Number(d.issue.slice(2,4)),m=Number(d.issue.slice(4,6));
   const candidates=[-1,0,1].map(offset=>new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+offset,day,h,m))).filter(x=>x.getUTCDate()===day&&x.getTime()<=now.getTime()+600000);
   const stamp=Math.max(...candidates.map(x=>x.getTime()));
   if(!Number.isFinite(stamp)||h>23||m>59)continue;
   const key=d.station+":"+d.kind;
   if(!latest[key]||stamp>latest[key].stamp||(stamp===latest[key].stamp&&latest[key].nil&&!d.nil))latest[key]={...d,stamp};
  }
  return {source,kind,status:response.status,elapsed_ms:Date.now()-start,parsed:valid.length,latest:Object.values(latest),missing:AIRPORTS.filter(s=>!Object.values(latest).some(d=>d.station===s)),ok:response.ok&&valid.length>0};
 } catch(e){return {source,kind,ok:false,elapsed_ms:Date.now()-start,error:String(e.message||e).slice(0,160)};}
}
async function sourcesDiagnostic(url) {
 const key=new Request(url.origin+"/test/sources?revision=1");
 const cached=await caches.default.match(key);if(cached)return cached;
 const ids=AIRPORTS.join(",");
 const fmt=d=>d.toISOString().slice(0,16).replace(/\D/g,"");
 const now=new Date(),begin=new Date(now.getTime()-6*3600000);
 const og="https://www.ogimet.com/cgi-bin/getmetar?"+new URLSearchParams({icao:"LP",begin:fmt(begin),end:fmt(now),header:"yes"});
 const noaa=(kind)=>"https://aviationweather.gov/api/data/"+kind+"?"+new URLSearchParams({ids,format:"json",...(kind==="metar"?{hours:"6"}:{})});
 const result=await Promise.all([
  probe("NOAA","metar",noaa("metar"),body=>JSON.parse(body).map(x=>inspect(x.rawOb,"metar"))),
  probe("NOAA","taf",noaa("taf"),body=>JSON.parse(body).map(x=>inspect(x.rawTAF,"taf"))),
  probe("OGIMET","mixed",og,body=>body.split(/\r?\n/).map(line=>{const m=line.match(/^\s*"?([A-Z]{4})"?\s*,(?:\s*\d+\s*,){5}(.*)$/i);return m?inspect(m[2].replace(/^"|"$/g,""),"metar"):null;}))
 ]);
 const response=Response.json({phase:"source-diagnostic",utc:new Date().toISOString(),collection_enabled:false,results:result},{headers:{"Cache-Control":"public,max-age=300"}});
 await caches.default.put(key,response.clone());return response;
}

export default {
 async scheduled(controller,env,ctx){
  if(env.AVIATION_AUTO_ENABLED!=="true")return;
  ctx.waitUntil(runCollection(env).then(async response=>{
   console.log("aviation scheduled collection",response.status);
   if(!response.ok&&response.status!==409)throw Error("Scheduled collection failed: "+response.status);
   if(!response.ok)return;
   const secret=env.AVIATION_READ_SECRET||env.COLLECTION_TEST_SECRET;
   if(!secret)return;
   const url=new URL("https://meteofox-aviationtion.dfraposo1991.workers.dev/api/aviation/snapshot");
   const snapshot=await cachedLatestPilot(new Request(url,{headers:{Authorization:"Bearer "+secret}}),env,url);
   if(!snapshot.ok)console.warn("Aviation scheduled snapshot unavailable",snapshot.status);
  }));
 },
 async fetch(request, env, ctx) {
  const url = new URL(request.url);
  if(url.pathname.startsWith("/test/")&&url.pathname!=="/test/cache-latest"){
   if(!env.COLLECTION_TEST_SECRET||request.headers.get("Authorization")!=="Bearer "+env.COLLECTION_TEST_SECRET)
    return Response.json({ok:false,error:"Unauthorized"},{status:401,headers:{"Cache-Control":"no-store"}});
  }
  if (url.pathname === "/api/aviation/public-snapshot") return publicAviationSnapshot(request,env,url,ctx);
    if (url.pathname === "/test/repair" && request.method === "POST") return repairEndpoint(request,env);
  if (url.pathname === "/test/collect" && request.method === "POST") return controlledCollection(request,env);
  if (["/api/aviation/snapshot","/api/aviation/latest","/api/aviation/history"].includes(url.pathname)) {
   const origin=request.headers.get("Origin");
   const allowed=origin==="http://127.0.0.1:8765"||origin==="http://localhost:8765";
   if(origin&&!allowed)return new Response("Origin not allowed",{status:403,headers:{"Vary":"Origin","Cache-Control":"no-store"}});
   const cors={"Vary":"Origin","Cache-Control":"no-store"};
   if(allowed){cors["Access-Control-Allow-Origin"]=origin;cors["Access-Control-Allow-Methods"]="GET, OPTIONS";cors["Access-Control-Allow-Headers"]="Authorization";cors["Access-Control-Expose-Headers"]="X-MeteoFox-Cache, X-MeteoFox-Snapshot-Age-Ms";}
   if(request.method==="OPTIONS")return new Response(null,{status:allowed?204:403,headers:cors});
   if(request.method!=="GET")return new Response("Method not allowed",{status:405,headers:cors});
   const response=await (url.pathname==="/api/aviation/snapshot"?cachedLatestPilot(request,env,url):aviationRead(request,env,url));
   const headers=new Headers(response.headers);
   for(const [key,value] of Object.entries(cors))headers.set(key,value);
   return new Response(response.body,{status:response.status,headers});
  }
  if (request.method !== "GET") return new Response("Method not allowed", {status:405});
  if (url.pathname === "/test/cache-latest") return cachedLatestPilot(request,env,url);

  if (url.pathname === "/test/collection-preview") return previewCollection(url);
  if (url.pathname === "/test/persistence") return persistenceDiagnostic(env);
  if (url.pathname === "/test/usage") return usageEndpoint(request,env);
  if (url.pathname === "/test/operational-status") return operationalStatus(env);
  if (url.pathname === "/test/taf-validity") return validityDiagnostic();
  if (url.pathname === "/test/storage") return storageDiagnostic(env);
  if (url.pathname === "/test/sources") return sourcesDiagnostic(url);
  if (url.pathname === "/test/ipma") {
   const key = new Request(url.origin + "/test/ipma?v=3");
   const cached = await caches.default.match(key);
   if (cached) return cached;
   const start = Date.now();
   try {
    const upstream = await fetch("https://brief-ng.ipma.pt/pages/query/opmet_query.php?hash_link=%23showColourMetars", {
     method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"text/html"},
     body:new URLSearchParams({icaos:"lpfr lppt lpar lpst lpcs lpmt lpbj lppr lpov lpmr lpla lpma lpps lppd lphr lpfl lppi lpsj lpgr lpcr lpaz",type:"",colour:"true",_page_hash:"showColourMetars"}).toString(),
     redirect:"manual", signal:AbortSignal.timeout(15000)
    });
    const html = await upstream.text();
    const count = (name) => [...html.matchAll(/class\s*=\s*["']([^"']*)["']/gi)].filter(m=>m[1].split(/\s+/).includes(name)).length;
    const metar = count("js-metar"), taf = count("js-taf");
    const records = [];
    for (const kind of ["metar","taf"]) {
     let current = null;
     const flush = () => { if(current) records.push({kind,text:current.parts.join("").replace(/\s+/g," ").trim()}); current=null; };
     const rewriter = new HTMLRewriter().on(".js-"+kind,{
      element(e){flush();current={parts:[]};e.onEndTag(()=>flush());},
      text(t){if(current)current.parts.push(t.text);}
     }).on(".js-"+kind+" a", {element(e){e.remove();}}).on(".js-"+kind+" br", {element(){if(current)current.parts.push(" ");}}).on(".js-"+kind+" div", {element(e){if(current)current.parts.push(" ");e.onEndTag(()=>{if(current)current.parts.push(" ");});}});
     await rewriter.transform(new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8"}})).text();
     flush();
    }
    const stations = "LPFR LPPT LPAR LPST LPCS LPMT LPBJ LPPR LPOV LPMR LPLA LPMA LPPS LPPD LPHR LPFL LPPI LPSJ LPGR LPCR LPAZ".split(" ");
    const diagnostics = records.map(({kind,text})=>{
     const tokens=text.toUpperCase().split(/\s+/);
     const station=tokens.find(t=>stations.includes(t))||null;
     const issue=tokens.find(t=>/^\d{6}Z$/.test(t))||null;
     return {kind,station,issue,characters:text.length,terminator:text.endsWith("="),nil:tokens.some(t=>/^NIL=?$/.test(t)),amd:tokens.includes("AMD"),cor:tokens.includes("COR"),speci:tokens.includes("SPECI"),rmk:tokens.includes("RMK")};
    });
    const coverage=Object.fromEntries(["metar","taf"].map(k=>[k,stations.filter(s=>diagnostics.some(d=>d.kind===k&&d.station===s&&d.issue))]));
    const missing=Object.fromEntries(["metar","taf"].map(k=>[k,stations.filter(s=>!coverage[k].includes(s))]));
    const extraction_ok=upstream.ok&&diagnostics.length>0&&diagnostics.every(d=>d.station&&d.issue&&d.terminator);
    const complete_coverage=missing.metar.length===0&&missing.taf.length===0;
    const result = Response.json({source:"IPMA",phase:"isolated-test",utc:new Date().toISOString(),upstream_status:upstream.status,elapsed_ms:Date.now()-start,metar_elements:metar,taf_elements:taf,expected_elements_found:upstream.ok && metar>0 && taf>0,extraction_ok,complete_coverage,missing,coverage,diagnostics,collection_enabled:false},{headers:{"Cache-Control":"public, max-age=300"}});
    await caches.default.put(key,result.clone());
    return result;
   } catch {
    return Response.json({source:"IPMA",phase:"isolated-test",utc:new Date().toISOString(),error:"upstream request failed",collection_enabled:false},{status:502});
   }
  }
  if (url.pathname !== "/" && url.pathname !== "/health") return new Response("Not found",{status:404});
  try {
   const row = await env.DB.prepare("SELECT 1 AS ok").first();
   return Response.json({service:"MeteoFox Aviation",phase:"infrastructure-test",database:row?.ok===1,utc:new Date().toISOString(),collection_enabled:false},{headers:{"Cache-Control":"no-store"}});
  } catch {
   return Response.json({service:"MeteoFox Aviation",database:false,collection_enabled:false},{status:503,headers:{"Cache-Control":"no-store"}});
  }
 }
};
