// Synthetic fixture only. Never run against production collector or a weather account.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
const [url,mode,confirmation]=process.argv.slice(2);
if(!['disabled','synthetic'].includes(mode)||confirmation!=='--fixture-only')throw Error('Usage: node smoke_collector.mjs https://meteofox-analytics-fixture.<isolated-account>.workers.dev/events disabled|synthetic --fixture-only');
const target=new URL(url);
if(target.protocol!=='https:'||!/^meteofox-analytics-fixture\.[a-z0-9][a-z0-9-]{0,62}\.workers\.dev$/.test(target.hostname)||target.port||target.username||target.password||target.pathname!=='/events'||target.search||target.hash)throw Error('Fixture-only host required');
const token=randomBytes(16).toString('hex');
const e={v:1,kind:'feature',platform:'browser',session:token,feature:'map'};
async function send(body,options={}){
 const method=options.method||'POST';
 const r=await fetch(target.href,{method,headers:{Origin:'https://meteofox.pt','Content-Type':'text/plain;charset=UTF-8','User-Agent':'MeteoFoxFixture/1.0 (+https://meteofox.pt)',...options.headers},
  ...(method==='POST'?{body:JSON.stringify(body)}:{}),redirect:'manual',signal:AbortSignal.timeout(6000)});
 return r.status;
}
if(mode==='disabled'){
 assert.equal(await send({}, {method:'GET'}),404);assert.equal(await send({}),404);console.log('PASS fixture disabled: no ingestion.');process.exit(0);
}
assert.equal(await send(e,{headers:{Origin:'https://example.invalid'}}),403);
assert.equal(await send(e,{method:'GET'}),405);
assert.equal(await send({...e,icao:'synthetic-invalid'}),400);
assert.equal(await send(e,{headers:{'Content-Type':'application/json'}}),415);
assert.equal(await send({...e,session:randomBytes(16).toString('hex')},{headers:{DNT:'1'}}),204);
assert.equal(await send([e,e,{...e,feature:'radar'}]),204);
assert.equal(await send(e),204);
assert.equal(await send({...e,kind:'presence',feature:undefined}),204);
console.log('PASS fixture synthetic: reject invalid origin/schema/content type, no DNT collection, accepted/duplicate/heartbeat. Check private D1 fixture aggregates: one browser session and one map + one radar feature, 3 mutations (if run quickly within 4 minutes). No token printed.');
