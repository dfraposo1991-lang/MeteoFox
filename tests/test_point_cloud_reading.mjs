import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const src=fs.readFileSync(path.join(root,'experiments/MeteoFox-perfil-nuvens-AB.html'),'utf8');
const map=fs.readFileSync(process.env.MF_MAP_UNDER_TEST||path.join(root,'mapa.html'),'utf8');
const extract=source=>source.match(/function pointCloudReading\([^]*?\n\}/)?.[0];
assert.ok(extract(map));
assert.equal(extract(map),extract(src),'Production candidate and both comparison panels must share the same reading rule');
let code=src.match(/<script>([\s\S]*)<\/script>/)[1].replace(/\brender\(\);\s*$/,'');
const el={add(){},addEventListener(){}};
const context=vm.createContext({console,atob,Option:function(){},document:{querySelector(){return el}},window:{}});
vm.runInContext(code,context);
const reading=vm.runInContext('pointCloudReading',context);
const data=vm.runInContext('fixture.points.map(p=>({id:p.id,rows:caseData(p)}))',context);
const cloud=(s={},english=false)=>reading({ceiling:null,middleCloudBase:null,lowCloudBase:null,lcc:0,mcc:0,hcc:0,...s},english);
test('low cloud coverage without ceiling/base',()=>assert.equal(cloud({lcc:7.8}).text,'NB8%'));
test('trace positive low coverage is not rounded to zero',()=>assert.equal(cloud({lcc:.1}).text,'NB1%'));
test('coverage at 100%',()=>assert.equal(cloud({lcc:100}).text,'NB100%'));
test('low coverage with other layers, lowest known layer takes precedence',()=>assert.equal(cloud({lcc:10.9,mcc:45,hcc:4.7}).text,'NB11%'));
test('low ceiling remains highest priority',()=>assert.equal(cloud({lcc:90,ceiling:704,lowCloudBase:600,middleCloudBase:[7000,8000]}).text,'T704'));
test('middle ceiling retains existing priority',()=>assert.equal(cloud({lcc:45,middleCloudBase:[9888,10400],lowCloudBase:450}).text,'T9800–10400'));
test('low base retained',()=>assert.equal(cloud({lcc:40,lowCloudBase:640,mcc:20}).text,'BN640'));
test('middle coverage retained when low absent',()=>assert.equal(cloud({mcc:45}).text,'NM45%'));
test('high coverage retained when both low/middle zero',()=>assert.equal(cloud({hcc:4.7}).text,'NA5%'));
test('all zero remains NCD',()=>assert.equal(cloud().text,'NCD'));
test('unknown, invalid, and out-of-range low coverage cannot become NB or NCD',()=>{
 for(const lcc of [null,undefined,NaN,-1,101,Infinity,'10'])assert.equal(cloud({lcc}).text,'—');
});
test('Portuguese and English low coverage descriptions',()=>{
 assert.equal(cloud({lcc:10.9}).description,'Cobertura de nuvens baixas');
 assert.equal(cloud({lcc:10.9},true).description,'Low cloud cover');
});
test('real screenshot example: both V1 and V2a match the exact expected readings',()=>{
 const rows=data.find(p=>p.id==='clear').rows.slice(8);
 const expected=['NCD','NCD','NCD','NB8%','NB11%','NB11%','NB20%','NB17%'];
 for(let i=0;i<rows.length;i++){
  assert.equal(reading(rows[i].old).text,expected[i]);
  assert.equal(reading(rows[i].new).text,expected[i]);
 }
});
test('all 96 sample-pairs retain identical textual and numerical surface values, heights and thermodynamics',()=>{
 let count=0;
 for(const {rows} of data)for(const {old:a,new:b} of rows){
   assert.equal(reading(a).text,reading(b).text);
   for(const k of ['stamp','temperature','ceiling','rain','gust','wind','direction','snow','lcc','mcc','hcc','visibility','lowCloudBase','middleCloudBase'])assert.equal(JSON.stringify(a[k]),JSON.stringify(b[k]));
   assert.equal(JSON.stringify(a.profile.map(l=>[l.height,l.temperature,l.humidity])),JSON.stringify(b.profile.map(l=>[l.height,l.temperature,l.humidity])));
   count++;
 }
 assert.equal(count,96);
});
