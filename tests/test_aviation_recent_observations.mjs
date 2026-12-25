import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const now=Date.parse('2026-12-25T22:25:00Z');
class FixedDate extends Date {static now(){return now;}}
const ctx=vm.createContext({Date:FixedDate,console,URL,Response,Request,Map,Set,JSON,caches:{default:{match:async()=>null,put:async()=>{}}}});
const source=read('cloudflare/aviation/worker.js').replace('export default {','globalThis.worker = {');
vm.runInContext(source+'\nglobalThis.fns={recentValidObservations,selectReport,aviationRead,publicAviationSnapshot,AIRPORTS};',ctx);
const f=ctx.fns;
const make=(kind,time,raw,extra={})=>({station:'LPLA',kind,issued_ms:Date.parse(time),raw,nil:false,correction:false,...extra});
const rows=[
 make('METAR','2026-12-25T20:00:00Z','METAR LPLA 252000Z 36012KT 9999 FEW018 14/10 Q1022',{id:1}),
 make('METAR','2026-12-25T21:00:00Z','METAR LPLA 252100Z 35012KT 9999 SCT018 14/10 Q1022',{id:2}),
 make('METAR','2026-12-25T21:00:00Z','METAR COR LPLA 252100Z 35013KT 9999 SCT018 14/10 Q1022',{id:3,correction:true}),
 make('SPECI','2026-12-25T21:35:00Z','SPECI LPLA 252135Z 35013KT 7000 -RA SCT018 14/10 Q1022',{id:4}),
 make('METAR','2026-12-25T22:00:00Z','METAR LPLA 252200Z 36013KT 9999 FEW020 SCT030 14/10 Q1024',{id:5}),
 make('METAR','2026-12-25T22:00:00Z','METAR LPLA NIL',{id:6,nil:true}),
 make('METAR','2026-12-25T21:30:00Z','METAR LPLA 252130Z 32010KT CAVOK 14/10 Q1023',{id:7}),
 make('TAF','2026-12-25T17:08:00Z','TAF LPLA 251708Z 2518/2618 36015KT CAVOK',{id:8}),
 make('SPECI','2026-12-26T00:00:00Z','SPECI LPLA 260000Z FUTURE',{id:9}),
 make('METAR','2026-12-24T20:00:00Z','METAR LPLA 242000Z OLD',{id:10})
];
const plain=x=>JSON.parse(JSON.stringify(x));
const expected=[rows[4].raw,rows[3].raw,rows[2].raw];

test('latest three observations use real UTC, METAR/SPECI combined, correction over duplicates, no NIL/TAF or military half-hour',()=>{
 const recent=plain(f.recentValidObservations(rows,'LPLA',now));
 assert.deepEqual(recent.map(r=>r.raw),expected);
 assert.equal(f.selectReport(rows,'LPLA','METAR',now).raw,rows[4].raw);
 assert.equal(f.selectReport(rows,'LPLA','SPECI',now).raw,rows[3].raw);
 assert.equal(f.selectReport(rows,'LPLA','TAF',now).raw,rows[7].raw);
});
test('newest SPECI first and no invented observations when fewer than three',()=>{
 const one=make('SPECI','2026-12-25T22:15:00Z','SPECI LPLA 252215Z 36025KT 3000 SHRA BKN020');
 assert.deepEqual(plain(f.recentValidObservations([...rows,one],'LPLA',now)).map(r=>r.raw),[one.raw,rows[4].raw,rows[3].raw]);
 assert.equal(f.recentValidObservations([one],'LPLA',now).length,1);
});
test('same snapshot DB query count, no new collection, revision and existing fields preserved; public response contains only minimal records',async()=>{
 const queries=[];
 const env={AVIATION_READ_SECRET:'TEST-ONLY',DB:{prepare(q){queries.push(q);return {bind(){return this},async all(){
  return {results:q.startsWith('SELECT r.* FROM aviation_reports')?rows:[]};
 }};}}};
 const response=await f.aviationRead({headers:{get:()=> 'Bearer TEST-ONLY'}},env,new URL('https://example.test/api/aviation/latest'));
 assert.equal(response.status,200);
 const snapshot=await response.json();
 assert.equal(snapshot.revision,2);
 assert.equal(queries.length,3); // Existing reports, source checks and selected provenance queries.
 const lpla=snapshot.stations.find(r=>r.station==='LPLA');
 assert.equal(lpla.metar.raw,rows[4].raw);
 assert.equal(lpla.speci.raw,rows[3].raw);
 assert.equal(lpla.taf.raw,rows[7].raw);
 assert.deepEqual(lpla.recent_observations.map(r=>r.raw),expected);
 let reads=0;
 const publicEnv={DB:{prepare(q){assert.match(q,/SELECT body FROM aviation_snapshot_pilot/);reads++;return {first:async()=>({body:JSON.stringify(snapshot)})};}}};
 const result=await f.publicAviationSnapshot({method:'GET'},publicEnv,new URL('https://example.test/api/aviation/public-snapshot'),{waitUntil(){}});
 assert.equal(result.status,200);
 assert.equal(reads,1);
 const data=await result.json(),station=data.stations.find(s=>s.station==='LPLA');
 assert.equal(data.revision,2);assert.equal(data.stations.length,21);
 assert.deepEqual(station.recent_observations.map(r=>r.raw),expected);
 assert.deepEqual(Object.keys(station.recent_observations[0]).sort(),['issued_utc','kind','nil','raw'].sort());
 assert.equal(station.taf.raw,rows[7].raw);
 // Cached snapshots from previous Worker version stay valid.
 for(const s of snapshot.stations)delete s.recent_observations;
 const legacy=await f.publicAviationSnapshot({method:'GET'},publicEnv,new URL('https://example.test/api/aviation/public-snapshot'),{waitUntil(){}});
 assert.equal(legacy.status,200);assert.deepEqual((await legacy.json()).stations.find(s=>s.station==='LPLA').recent_observations,[]);
});
const map=read('mapa.html');
const mapFns=map.slice(map.indexOf('function currentSpeci('),map.indexOf('function obsClasses('))+
 map.slice(map.indexOf('function recentObservationList('),map.indexOf('function reportBlock('));
const clientSrc=read('meteofox_aviation_snapshot.js');
async function loadClient(station){
 let calls=0;
 const client=vm.createContext({Date:FixedDate,AbortSignal,URL,console,window:{},fetch:async()=>{
  calls++;return {ok:true,json:async()=>({ok:true,revision:2,utc:new Date(now).toISOString(),stations:[station]})};
 }});
 vm.runInContext(clientSrc+'\n'+mapFns+'\nglobalThis.list=recentObservationList;globalThis.current=currentObservation;',client);
 const data=await client.window.fetchMeteoFoxAviationSnapshot();
 return {data,obs:plain(client.list(data,'LPLA')),current:plain(client.current(data,'LPLA')),calls};
}
const toItem=r=>({raw:r.raw,issued_utc:new Date(r.issued_ms).toISOString(),nil:!!r.nil});
test('map shows published records in correct order with no extra fetch and preserves latest marker',async()=>{
 const {data,obs,current,calls}=await loadClient({station:'LPLA',metar:toItem(rows[4]),speci:toItem(rows[3]),taf:toItem(rows[7]),recent_observations:plain(f.recentValidObservations(rows,'LPLA',now))});
 assert.equal(calls,1);
 assert.deepEqual(obs.map(r=>r.raw),expected);
 assert.equal(current.raw,rows[4].raw);assert.equal(data.taf.LPLA.raw,rows[7].raw);
});
test('older snapshot gracefully shows original observations; NIL remains separate and never counts as a valid report',async()=>{
 const legacy=await loadClient({station:'LPLA',metar:toItem(rows[4]),speci:toItem(rows[3]),taf:toItem(rows[7])});
 assert.deepEqual(legacy.obs.map(r=>r.raw),[rows[4].raw]);
 const pending=await loadClient({station:'LPLA',metar:toItem(rows[5]),metar_last_valid:toItem(rows[2]),speci:toItem(rows[3]),recent_observations:[{...toItem(rows[5]),kind:'METAR'},{...toItem(rows[3]),kind:'SPECI'},{...toItem(rows[2]),kind:'METAR'}]});
 assert.equal(pending.data.metar_nil.LPLA.raw,rows[5].raw);
 assert.deepEqual(pending.obs.map(r=>r.raw),[rows[3].raw,rows[2].raw]);
 assert.equal(pending.current.raw,rows[3].raw);
});
test('existing map rendering and TAF layout preserved',()=>{
 assert.match(map,/const observations=observationBlock\(data,a.id\)/);
 assert.match(map,/reportBlock\(\/\\bAMD\\b\/\.test\(t\?\.raw\|\|''\)\?'TAF AMD':'TAF',t\)/);
 assert.match(map,/obsClasses\(currentObservation\(data,a.id\)\)/);
 // Valencia still uses its existing independent observation source and Russian decoding.
 assert.match(map,/russianReportBlock\('METAR',m\)/);
});

test('one observation box carries three original lines, one heading and unchanged TAF box',()=>{
 const context=vm.createContext({Date:FixedDate,console,
  safe:v=>String(v),aviationDateUTC:v=>String(v),mfMetarAge:()=>'idade',formatOriginalTAF:s=>s});
 const code=map.slice(map.indexOf('function currentSpeci('),map.indexOf('function obsClasses('))+
  map.slice(map.indexOf('function recentObservationList('),map.indexOf('function russianReportBlock('));
 vm.runInContext(code+'\nglobalThis.block=observationBlock;globalThis.report=reportBlock;',context);
 const item=r=>({kind:r.kind,raw:r.raw,utc:new Date(r.issued_ms).toISOString()});
 const data={metar:{LPLA:item(rows[4])},speci:{LPLA:item(rows[3])},recent_observations:{LPLA:expected.map((_,i)=>item([rows[4],rows[3],rows[2]][i]))}};
 const html=context.block(data,'LPLA');
 assert.equal((html.match(/<section/g)||[]).length,1);
 assert.equal((html.match(/<pre>/g)||[]).length,1);
 assert.equal(html.match(/<pre>([\s\S]*?)<\/pre>/)[1],expected.join('\n'));
 assert.equal((html.match(/<p>/g)||[]).length,1);
 const withNil={...data,metar:{LPLA:item(rows[5])}};
 assert.equal(context.block(withNil,'LPLA').match(/<pre>([\s\S]*?)<\/pre>/)[1].split('\n').length,3);
 assert.equal(context.report('TAF',item(rows[7])).match(/<pre>([\s\S]*?)<\/pre>/)[1],rows[7].raw);
});
