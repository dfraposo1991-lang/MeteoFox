import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {reviseColumn} from '../scripts/cloud_profile_v2_core.mjs';
import {reviseConvectiveColumn,reviseColumnV2b,alignV26,compareV2bFrames} from '../scripts/cloud_profile_v2b_core.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const preview=fs.readFileSync(path.join(root,'experiments/MeteoFox-perfil-nuvens-V2a-V2b.html'),'utf8');
const previous=fs.readFileSync(path.join(root,'experiments/MeteoFox-perfil-nuvens-AB.html'),'utf8');
const fixture=JSON.parse(fs.readFileSync(path.join(root,'experiments/cloud-profile-v2b-fixture.json')));
const el={add(){},addEventListener(){}};
const context=vm.createContext({console,atob,Option:function(){},document:{querySelector(){return el}},window:{}});
const code=preview.match(/<script>([\s\S]*)<\/script>/)[1].replace(/\brender\(\);\s*$/,'');
vm.runInContext(code,context);
const getRows=vm.runInContext('caseData',context),decode=vm.runInContext('decode',context),reading=vm.runInContext('pointCloudReading',context);
const kind=w=>(w>>11)&3, strength=w=>w>>13, height=w=>((w&2047)-1)*32;
const json=v=>JSON.stringify(v);
function parcel(id,step){
 const p=fixture.points.find(v=>v.id===id),i=fixture.steps.indexOf(step),row=decode(p)[i];
 return {w:Array.from(row.slice(0,13)),t:Array.from(row.slice(13,26),n=>n/10),rh:Array.from(row.slice(26,39)),cover:Array.from(row.slice(41,44),n=>n===-999999?null:n/10),rain:row[45]===-999999?null:row[45]/100,risk:{convection:p.risk[i][0],thunder:p.risk[i][1]}};
}
const deep=parcel('deep',48),base=reviseColumn(deep.w,deep.t,deep.rh,deep.cover);
const apply=(p=deep)=>reviseColumnV2b(p.w,p.t,p.rh,p.cover,p.rain,p.risk);
test('existing renderer and CSS are byte-identical to NB-corrected V2a preview',()=>{
 const extract=s=>s.slice(s.indexOf('const pointMeteogramRows='),s.indexOf('const expected='));
 assert.equal(extract(preview),extract(previous));assert.equal(preview.match(/<style>[\s\S]*?<\/style>/)[0],previous.match(/<style>[\s\S]*?<\/style>/)[0]);
});
test('real deep convection: one bracketing-supported weak signal at 35040 ft',()=>{
 const out=apply(),i=deep.w.findIndex(x=>height(x)===35040);
 assert.equal(i,9);assert.equal(kind(base[i]),0);assert.equal(kind(out[i]),3);assert.equal(strength(out[i]),1);
 assert.equal(height(out[i]),35040);assert.equal(deep.t[i],-48);assert.equal(deep.rh[i],60);
 assert.deepEqual(deep.risk,{convection:91,thunder:77});assert.equal(deep.rain,12.7);
 assert.deepEqual(out.filter((w,i)=>w!==base[i]),[out[i]]);
});
test('matched strong convection but weak thunder cannot add gap indication',()=>{
 const out=apply({...deep,risk:{convection:91,thunder:64}});
 assert.equal(kind(out[9]),0);
});
test('low convection, absent or invalid probability-like indices fall back to V2a',()=>{
 for(const risk of [null,{convection:64,thunder:99},{convection:101,thunder:99},{convection:99,thunder:NaN},{convection:'91',thunder:77}])
  assert.deepEqual(apply({...deep,risk}),base);
});
test('no, tiny, or invalid IFS precipitation cannot enable V2b',()=>{
 for(const rain of [0,.19,null,undefined,NaN])assert.deepEqual(apply({...deep,rain}),base);
});
test('all-clear and missing layer cover cannot enable V2b',()=>{
 for(const cover of [[0,0,0],[null,46.9,98.4]]){
  assert.deepEqual(apply({...deep,cover}),reviseColumn(deep.w,deep.t,deep.rh,cover));
 }
});
test('no supported deep structure cannot draw clouds on demand',()=>{
 const w=deep.w.map(x=>x&2047),t=deep.t,rh=deep.rh.map(()=>30),cover=deep.cover;
 assert.deepEqual(reviseColumnV2b(w,t,rh,cover,12.7,deep.risk),reviseColumn(w,t,rh,cover));
});
test('a dry interstitial level cannot acquire a cloud indication',()=>{
 const rh=deep.rh.slice();rh[9]=20;const out=apply({...deep,rh});
 assert.equal(kind(out[9]),0);
});
test('high potential does not increase strength above original or modify classified type',()=>{
 for(const p of fixture.points)for(const step of fixture.steps){
  const q=parcel(p.id,step),a=reviseColumn(q.w,q.t,q.rh,q.cover),b=apply(q);
  for(let i=0;i<13;i++){
   assert.equal(b[i]&2047,q.w[i]&2047);
   if(kind(a[i])){assert.equal(kind(b[i]),kind(a[i]));assert.ok(strength(b[i])>=strength(a[i]));assert.ok(strength(b[i])-strength(a[i])<=1);if(b[i]!==a[i])assert.ok(strength(b[i])<=strength(q.w[i]));}
   else if(kind(b[i])){assert.equal(kind(b[i]),3);assert.equal(strength(b[i]),1);assert.ok(q.risk.thunder>=65);}
  }
 }
});
test('all 56 sample pairs have exact same surface, bases, heights, temperature, RH and NB row',()=>{
 let n=0;
 for(const p of fixture.points)for(const r of getRows(p)){
  for(const k of ['stamp','temperature','ceiling','rain','gust','wind','direction','snow','lcc','mcc','hcc','visibility','lowCloudBase','middleCloudBase'])assert.equal(json(r.old[k]),json(r.new[k]));
  assert.equal(reading(r.old).text,reading(r.new).text);
  assert.equal(json(r.old.profile.map(l=>[l.height,l.temperature,l.humidity])),json(r.new.profile.map(l=>[l.height,l.temperature,l.humidity])));
  n++;
 }assert.equal(n,56);
});
test('seven real profiles reproduce the extracted comparison counts',()=>{
 const expected={lisboa:[0,0,0],low:[0,0,0],clear:[0,0,0],middle:[0,0,0],deep:[2,1,1],thunder:[1,0,1],hot:[1,0,2]};
 const stats=context.window.previewDiagnostics();
 for(const x of stats)assert.deepEqual([x.changed,x.added,x.restored],expected[x.id]);
});
function makeCohort(){
 const stamp='2026-12-26T06:00:00Z',n=273*113,valid_utc='2026-12-27T15:00:00Z',frame={step:33,valid_utc,resolution:.25,x:Array.from({length:273},(_,i)=>-49+i/4),y:Array.from({length:113},(_,j)=>22.5+j/4)};
 const profile={run_utc:stamp,frame};
 const k=Buffer.alloc(n,70).toString('base64'),t=Buffer.alloc(n,65).toString('base64');
 const pair={version:26,run_utc:stamp,runs:{ifs:stamp,gfs:stamp,icon:stamp},models:['ifs','gfs','icon'],frames:Array.from({length:16},(_,i)=>({step:9+i*3,k_index:k,tcucb:t}))};
 return{profile,pair};
}
test('cohort alignment accepts exact same IFS run / validity / grid',()=>{
 const {profile,pair}=makeCohort(),r=alignV26(pair,profile);assert.equal(r.step,33);assert.equal(r.convection[0],70);assert.equal(r.thunder[0],65);
});
test('wrong cycle, inconsistent timestamps, bad frames, wrong grid, or invalid score rejected',()=>{
 const {profile,pair}=makeCohort();
 assert.equal(alignV26({...pair,runs:{...pair.runs,ifs:'2026-12-26T00:00Z'}},profile),null);
 assert.equal(alignV26(pair,{...profile,frame:{...profile.frame,valid_utc:'2026-12-27T18:00Z'}}),null);
 assert.equal(alignV26({...pair,frames:pair.frames.slice(1)},profile),null);
 assert.equal(alignV26(pair,{...profile,frame:{...profile.frame,x:profile.frame.x.map(x=>x+.25)}}),null);
 const frames=pair.frames.map(f=>({...f,k_index:Buffer.alloc(273*113,101).toString('base64')}));
 assert.equal(alignV26({...pair,frames},profile),null);
});
test('actual canvas cloud renderer produces identical control pixels and differing convective pixels',()=>{
 const draw=vm.runInContext('drawPointCloudCut',context);
 function raster(s){
  const width=512,height=450;let rgba;
  const ctx={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:r=>rgba=r.data,beginPath(){},setLineDash(){},moveTo(){},lineTo(){},stroke(){}};
  const canvas={getBoundingClientRect:()=>({width,height,left:0}),getContext:()=>ctx};
  draw(canvas,s,s.map((_,i)=>({getBoundingClientRect:()=>({left:64*i,width:64})})));
  return Buffer.from(rgba);
 }
 for(const p of fixture.points){let r=getRows(p),a=raster(r.map(x=>x.old)),b=raster(r.map(x=>x.new)),different=!a.equals(b);
  assert.equal(different,['deep','thunder','hot'].includes(p.id),p.id);
 }
});

test('full frame adapter uses matching V26 and same-grid rain, with safe fallback',()=>{
 const {profile,pair}=makeCohort(),f=profile.frame,n=273*113,i=604;
 const wp=Buffer.alloc(26*n),tp=Buffer.alloc(39*n);
 for(let l=0;l<13;l++){const k=l*n+i;wp.writeUInt16LE(deep.w[l],2*k);tp.writeInt16LE(Math.round(deep.t[l]*10),3*k);tp[3*k+2]=deep.rh[l];}
 const rows=()=>Array.from({length:113},()=>Array(273).fill(0));
 const lcc=rows(),mcc=rows(),hcc=rows(),rain=rows();
 [lcc[2][58],mcc[2][58],hcc[2][58]]=deep.cover;rain[2][58]=deep.rain;
 const p={...profile,frame:{...f,profile_format:1,levels:13,profile:wp.toString('base64'),thermodynamics:tp.toString('base64')}};
 const c={...profile,frame:{...f,lcc,mcc,hcc}},r={...profile,frame:{...f,rain}};
 const k=Buffer.alloc(n);k[i]=91;const t=Buffer.alloc(n);t[i]=77;
 const risk={...pair,frames:pair.frames.map(x=>({...x,k_index:k.toString('base64'),tcucb:t.toString('base64')}))};
 const got=compareV2bFrames(p,c,r,risk);
 assert.equal(got.metrics.changedCells,1);assert.equal(got.metrics.addedSamples,1);
 assert.equal(got.metrics.changedWithoutRisk,0);assert.equal(got.metrics.clearWithKind,0);
 const expected=apply();
 for(let l=0;l<13;l++)assert.equal(Buffer.from(got.output).readUInt16LE(2*(l*n+i)),expected[l]);
 const fallback=compareV2bFrames(p,c,{...r,run_utc:'2026-12-26T00:00Z'},risk);
 assert.equal(fallback.metrics.changedCells,0);
 assert.equal(fallback.metrics.rainMatched,false);
});
test('mixed V26 cycles use valid UTC rather than lead number',()=>{
 const {profile,pair}=makeCohort();
 const p={...profile,run_utc:'2026-12-26T00:00Z',frame:{...profile.frame,step:39}};
 const v={...pair,runs:{...pair.runs,ifs:p.run_utc},frames:pair.frames.slice(0,14)};
 assert.equal(alignV26(v,p).step,33);
 assert.equal(alignV26(pair,p),null);
});
