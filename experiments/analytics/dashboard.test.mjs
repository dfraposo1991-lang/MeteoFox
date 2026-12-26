import assert from 'node:assert/strict';
import {handle,queries,allowed,getData,render} from './dashboard.mjs';
const request=(q='')=>new Request('https://dashboard.example.test/'+q);
const env={ENABLE_DASHBOARD:'true',ACCESS_AUD:'verified-audience',OWNER_EMAIL:'owner@example.test',
 ANALYTICS_ACCOUNT_ID:'ab'.repeat(16),ANALYTICS_DATABASE_ID:'12345678-1234-1234-1234-123456789abc',ANALYTICS_D1_READ_TOKEN:'dummy-read-token'};
const auth={access:{aud:'verified-audience',async getIdentity(){return {email:'OWNER@example.test'}}}};
let calls=[];
const fixtures=[[{today:4,week:20,month:60,retained:100}],[{country:'PT',sessions:14},{country:'OTHER',sessions:6}],[{feature:'map',sessions:18}],[{platform:'browser',sessions:14}],[{day:'2026-12-26',sessions:4}],[{platform:'pwa',active_sessions:2}],[{mutations:300}]];
const transport=async(url,params)=>{calls.push({url,params});return new Response(JSON.stringify({success:true,result:fixtures.map(results=>({success:true,results}))}),{status:200});};
const spoof=new Request('https://dashboard.example.test/',{headers:{'Cf-Access-Jwt-Assertion':'fake','Cf-Access-Authenticated-User-Email':'owner@example.test'}});
for(const [req,e,ctx,status] of [[request(),env,{},403],[spoof,env,{},403],[request(),{...env,ENABLE_DASHBOARD:'false'},auth,403],[request(),env,{access:{...auth.access,aud:'wrong'}},403],[request(),env,{access:{...auth.access,getIdentity:async()=>({email:'other@example.test'})}},403],[request(),env,{access:{...auth.access,getIdentity:async()=>{throw Error()}}},403],[request('?period=2'),env,auth,400],[request('?period=7&raw=1'),env,auth,400],[request('?period=7&period=30'),env,auth,400],[new Request('https://dashboard.example.test/',{method:'POST'}),env,auth,404],[new Request('https://dashboard.example.test/raw'),env,auth,404]]){
 assert.equal((await handle(req,e,ctx,transport)).status,status);
}
assert.equal(calls.length,0);
const valid=await handle(request('?period=7'),env,auth,transport);
assert.equal(valid.status,200);assert.equal(calls.length,1);
assert.ok(calls[0].url.startsWith('https://api.cloudflare.com/client/v4/accounts/'));
assert.equal(calls[0].params.headers.Authorization,'Bearer dummy-read-token');
assert.ok(JSON.parse(calls[0].params.body).sql.includes("date('now','-6 day')"));
assert.ok(!JSON.parse(calls[0].params.body).sql.includes('digest'));
assert.equal(valid.headers.get('cache-control'),'private, no-store');
assert.ok(valid.headers.get('content-security-policy').includes("script-src 'none'"));
const html=await valid.text();
for(const label of ['MeteoFox · Estatísticas privadas','Portugal','Mapa interativo','Ativas (últimos 5 min)','Outros (amostras pequenas)','6 000'])assert.ok(html.includes(label));
for(const privateData of ['dummy-read-token','owner@example.test','verified-audience',env.ANALYTICS_ACCOUNT_ID,env.ANALYTICS_DATABASE_ID])assert.ok(!html.includes(privateData));
const realtime=await handle(request('?live=1&period=30'),env,auth,transport);assert.equal(realtime.status,200);
assert.ok(realtime.headers.get('content-security-policy').includes("script-src 'nonce-"));assert.ok((await realtime.text()).includes('document.hidden'));
assert.equal((await handle(request(),env,auth,async()=>new Response('error',{status:500}))).status,503);
assert.throws(()=>queries("7'; DROP TABLE daily_sessions"));
const injected=render([fixtures[0],[],[],[],[{day:'<script>evil</script>',sessions:1}],[],[]],'7');
assert.ok(!injected.includes('<script>evil</script>'));
console.log('Analytics dashboard tests passed: disabled/default-deny, Access audience+owner identity, no spoofed headers, aggregate-only read, whitelisted queries, no credentials leaked, no-store+CSP');
