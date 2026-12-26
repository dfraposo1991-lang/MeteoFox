import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {reviseColumnV2b} from '../scripts/cloud_profile_v2b_core.mjs';
import {reviseColumnV2c,reviseConvectiveContinuity,matchEvidence,visibilityCell,applyVisibilityCodes} from '../scripts/cloud_profile_v2c_core.mjs';
const read=n=>fs.readFileSync(new URL('../experiments/'+n,import.meta.url),'utf8');
const fixture=JSON.parse(read('cloud-profile-v2c-fixture.json'));
const preview=read('MeteoFox-perfil-nuvens-V2b-V2c.html'),previous=read('MeteoFox-perfil-nuvens-V2a-V2b.html');
const el={add(){},addEventListener(){}};
const context=vm.createContext({console,atob,Option:function(){},document:{querySelector(){return el}},window:{}});
vm.runInContext(preview.match(/<script>([\s\S]*)<\/script>/)[1].replace(/\brender\(\);\s*$/,''),context);
const decode=vm.runInContext('decode',context),rows=vm.runInContext('caseData',context),reading=vm.runInContext('pointCloudReading',context);
const kind=w=>(w>>11)&3,height=w=>((w&2047)-1)*32;
const json=v=>JSON.stringify(v);
function parcel(id,step){
 const p=fixture.points.find(v=>v.id===id),i=fixture.steps.indexOf(step),row=decode(p)[i];
 return {w:Array.from(row.slice(0,13)),t:Array.from(row.slice(13,26),n=>n/10),rh:Array.from(row.slice(26,39)),cover:Array.from(row.slice(41,44),n=>n===-999999?null:n/10),rain:row[45]===-999999?null:row[45]/100,risk:{convection:p.risk[i][0],thunder:p.risk[i][1]},evidence:matchEvidence(fixture.v2c,fixture.v26,fixture.run,step,p.evidence[i])};
}
const old=p=>reviseColumnV2b(p.w,p.t,p.rh,p.cover,p.rain,p.risk);
const next=p=>reviseColumnV2c(p.w,p.t,p.rh,p.cover,p.rain,p.risk,p.evidence);
const deep=parcel('deep',48),thunder=parcel('thunder',48),hot=parcel('hot',48);
const changes=p=>next(p).flatMap((w,i)=>w!==old(p)[i]?[height(w)]:[]);
test('original renderer and entire style are byte-identical',()=>{
 const extract=s=>s.slice(s.indexOf('const pointMeteogramRows='),s.indexOf('const expected='));
 assert.equal(extract(preview),extract(previous));assert.equal(preview.match(/<style>[\s\S]*?<\/style>/)[0],previous.match(/<style>[\s\S]*?<\/style>/)[0]);
});
test('existing seven positions and 56 IFS rows exactly match V2b fixture',()=>{
 const prior=JSON.parse(read('cloud-profile-v2b-fixture.json'));
 assert.equal(fixture.run,prior.run);assert.deepEqual(fixture.steps,prior.steps);
 for(const p of fixture.points){const a=prior.points.find(q=>q.id===p.id);for(const k of ['data','risk','hash','lat','lon'])assert.deepEqual(p[k],a[k]);}
});
test('real deep case gains two internal weak mid-level samples, not new top/base',()=>{
 assert.equal(deep.rain,12.7);assert.equal(deep.evidence.cape,1080);
 assert.deepEqual(changes(deep),[14240,18880]);assert.equal(kind(next(deep)[9]),3);
});
test('real deep thunder case gains five consecutive weak levels',()=>assert.deepEqual(changes(thunder),[4704,9920,13952,18592,24064]));
test('real high-rain case gains two weak intermediate samples',()=>assert.deepEqual(changes(hot),[18944,24384]));
test('missing mismatched or invalid exact-run handoffs fall back',()=>{
 const row=fixture.points.find(p=>p.id==='deep').evidence[5],m=fixture.v2c,v=fixture.v26,run=fixture.run;
 for(const [meta,pair,step,data] of [[null,v,48,row],[{...m,run:'2026-12-26T00:00Z'},v,48,row],[m,{...v,runs:{...v.runs,icon:'2026-12-26T00:00Z'}},48,row],[m,v,57,row],[{...m,grid:'Area B'},v,48,row],[m,v,48,[NaN,1,1,1,1]],[m,v,48,[1,1,1,1]]])
  assert.equal(matchEvidence(meta,pair,run,step,data),null);
 assert.deepEqual(next({...deep,evidence:null}),old(deep));
});
test('CAPE alone, one model, low convective fraction, invalid accumulation or missing rain do not draw',()=>{
 for(const evidence of [{...deep.evidence,cape:499},{...deep.evidence,iconConv:0},{...deep.evidence,gfsConv:0},{...deep.evidence,gfsConv:99},{...deep.evidence,iconTotal:100},{...deep.evidence,gfsTotal:NaN}])
  assert.deepEqual(next({...deep,evidence}),old(deep));
 for(const rain of [.99,0,null,NaN]){const p={...deep,rain};assert.deepEqual(next(p),old(p));}
});
test('cannot bypass V26 high/high thresholds',()=>{
 for(const risk of [null,{convection:69,thunder:90},{convection:99,thunder:64},{convection:101,thunder:99}]){const p={...deep,risk};assert.deepEqual(next(p),old(p));}
});
test('dry level interrupts a long bracket, no invented convective bridge',()=>{
 const rh=thunder.rh.slice();rh[5]=20;const p={...thunder,rh};assert.deepEqual(next(p),old(p));
});
test('no geometry, all-clear or unknown cover cannot create clouds',()=>{
 for(const p of [{...deep,w:deep.w.map(w=>w&2047),rh:deep.rh.map(()=>20)},{...deep,cover:[0,0,0]},{...deep,cover:[null,46.9,98.4]}])assert.deepEqual(next(p),old(p));
});
test('all sample alterations preserve actual IFS heights, types, existing strength, and use only weak type 3',()=>{
 let n=0,altered=0,added=0;
 for(const p of fixture.points)for(const step of fixture.steps){
 const q=parcel(p.id,step),a=old(q),b=next(q);let changed=0;
 for(let i=0;i<13;i++){assert.equal(a[i]&2047,b[i]&2047);if(a[i]!==b[i]){assert.equal(kind(a[i]),0);assert.equal(kind(b[i]),3);assert.equal(b[i]>>13,2);changed++;}}
 assert.ok(changed<=5);altered+=changed>0;added+=changed;n++;
 }
 assert.deepEqual([n,altered,added],[56,3,9]);
});
test('all 56 preview pairs preserve thermodynamics, reading, bases, surface and visibility',()=>{
 for(const p of fixture.points)for(const r of rows(p)){
  for(const k of ['stamp','temperature','ceiling','rain','gust','wind','direction','snow','lcc','mcc','hcc','visibility','lowCloudBase','middleCloudBase'])assert.equal(json(r.old[k]),json(r.new[k]));
  assert.equal(reading(r.old).text,reading(r.new).text);
  assert.equal(json(r.old.profile.map(l=>[l.height,l.temperature,l.humidity])),json(r.new.profile.map(l=>[l.height,l.temperature,l.humidity])));
 }
});
test('visibility class mapping matches producer including +20 and no invented rain proxy',()=>{
 assert.equal(visibilityCell(7).interval,'+20 km');assert.equal(visibilityCell(4).interval,'1–5 km');assert.equal(visibilityCell(4).severity,'moderate');
 for(const code of [0,null,undefined,-1,8,'4',NaN])assert.equal(visibilityCell(code),null);
 const p=fixture.points.find(p=>p.id==='deep');assert.equal(p.visibility[5],0);assert.equal(deep.rain,12.7);
 assert.equal(fixture.points.find(p=>p.id==='hot').visibility[2],4);
 assert.equal(fixture.points.flatMap(p=>p.visibility).filter(c=>visibilityCell(c)).length,29);
});
test('visibility updates only existing cells, severity and widths in both panels',()=>{
 const cells=Array.from({length:8},()=>({textContent:'—',dataset:{},style:{setProperty(k,v){this[k]=v}}}));
 applyVisibilityCodes({querySelectorAll:s=>{assert.equal(s,'.mf-point-visibility-row td');return cells}},[0,1,2,3,4,5,6,7]);
 assert.deepEqual(cells.map(c=>c.textContent),['—','0–100 m','100–500 m','500–1 000 m','1–5 km','5–10 km','10–20 km','+20 km']);
 assert.equal(cells[3].style['--point-visibility-width'],'6.5');assert.equal(cells[2].dataset.severity,'high');assert.equal(cells[4].dataset.severity,'moderate');
});
test('actual renderer pixels change only in the three convective examples',()=>{
 const draw=vm.runInContext('drawPointCloudCut',context);
 function raster(s){
  const width=512,height=450;let rgba;
  const ctx={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:r=>rgba=r.data,beginPath(){},setLineDash(){},moveTo(){},lineTo(){},stroke(){}};
  const canvas={getBoundingClientRect:()=>({width,height,left:0}),getContext:()=>ctx};
  draw(canvas,s,s.map((_,i)=>({getBoundingClientRect:()=>({left:64*i,width:64})})));
  return Buffer.from(rgba);
 }
 for(const p of fixture.points){const r=rows(p);assert.equal(!raster(r.map(x=>x.old)).equals(raster(r.map(x=>x.new))),['deep','thunder','hot'].includes(p.id),p.id);}
});
