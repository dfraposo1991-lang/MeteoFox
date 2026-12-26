import assert from 'node:assert/strict';
import worker from '../cloudflare/locale/worker.mjs';
function req(country,options={}){
  const origin=options.origin??'https://meteofox.pt';
  const request=new Request('https://locale.example.workers.dev'+(options.path??'/locale'),{method:options.method??'GET',headers:{Origin:origin}});
  Object.defineProperty(request,'cf',{value:country===undefined?undefined:{country}});
  return worker.fetch(request);
}
for (const [country,want] of [['PT','pt'],['ES','en'],['BR','en'],['GB','en'],['XX',null],['T1',null],['A1',null],[undefined,null],['xxx',null]]) {
  const x=req(country);
  assert.equal(x.status,200);
  assert.deepEqual(await x.json(),{language:want});
  assert.equal(x.headers.get('Access-Control-Allow-Origin'),'https://meteofox.pt');
  assert.equal(x.headers.get('Cache-Control'),'private, no-store');
  assert.equal(x.headers.get('Set-Cookie'),null);
}
assert.equal(req('PT',{origin:'https://evil.example'}).status,403);
assert.equal(req('PT',{origin:'https://evil.example'}).headers.get('Access-Control-Allow-Origin'),null);
assert.equal(req('PT',{path:'/other'}).status,404);
assert.equal(req('PT',{method:'POST'}).status,405);
console.log('PASS isolated optional locale endpoint; no deployed infrastructure.');
