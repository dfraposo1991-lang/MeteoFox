import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {reviseConvectiveContinuity,alignV26Frame,matchEvidence,visibilityCell,applyVisibilityCodes} from '../scripts/cloud_profile_v2c_core.mjs';
// Synthetic unit exercises—not meteorological observations or a published fixture.
const heights=[0,320,2560,4800,9600,14080,18560,24000,30080,35008,40000,46080,54016];
const t=[23,21,17,13,5,-4,-14,-25,-39,-48,-58,-65,-68],rh=[85,90,90,90,90,85,84,85,80,74,60,10,10];
const w=heights.map((h,i)=>(h/32+1)|([2,3,4].includes(i)?(1<<11)|(3<<13):[7,8,9,10].includes(i)?(2<<11)|(3<<13):0));
const c=[60,80,90],risk={convection:80,thunder:70},e={cape:1000,gfsTotal:10,gfsConv:4,iconTotal:8,iconConv:4};
const apply=(opts={})=>reviseConvectiveContinuity(w,w,t,opts.rh??rh,opts.cover??c,opts.rain??5,opts.risk??risk,'evidence' in opts?opts.evidence:e);
test('synthetic moist bracket adds only weak kind 3 within existing anchor heights',()=>{
 const a=apply();assert.notDeepEqual(a,w);
 assert.deepEqual(a.flatMap((v,i)=>v!==w[i]?[i]:[]),[5,6]);
 for(let i=0;i<w.length;i++){assert.equal(a[i]&2047,w[i]&2047);if(a[i]!==w[i]){assert.equal((a[i]>>11)&3,3);assert.equal(a[i]>>13,2);}}
});
test('synthetic dry gap, low potential, missing evidence or rain cannot add a signal',()=>{
 const dry=rh.slice();dry[5]=20;
 for(const p of [{rh:dry},{risk:{convection:69,thunder:80}},{evidence:null},{evidence:{...e,iconConv:0}},{evidence:{...e,cape:499}},{cover:[0,0,0]},{rain:0}])assert.deepEqual(apply(p),w);
});
test('legacy array handoffs require unanimous cycle and correct grid',()=>{
 const run='2000-01-01T06:00:00Z',m={run,grid:'Area A 0.25 degrees',valid_steps:[12]},p={version:26,run_utc:run,models:['ifs','gfs','icon'],runs:{ifs:run,gfs:run,icon:run}},row=[1000,10,4,8,4];
 assert.deepEqual(matchEvidence(m,p,run,12,row),e);
 assert.equal(matchEvidence(m,{...p,runs:{...p.runs,icon:'2000-01-01T00:00:00Z'}},run,12,row),null);
 assert.equal(matchEvidence(m,p,run,15,row),null);
 assert.equal(matchEvidence({...m,grid:'Area B'},p,run,12,row),null);
});
const six='2000-01-01T06:00:00Z',twelve='2000-01-01T12:00:00Z';
const mixed={version:26,run_utc:twelve,models:['ifs','gfs','icon'],
 runs:{ifs:six,gfs:twelve,icon:twelve},source_blob:'synthetic-v26',
 frames:Array.from({length:14},(_,i)=>({step:9+3*i}))};
const values=[1000,10,4,8,4];
function handoff(pair,run,step){
 const a=alignV26Frame(pair,run,step);
 return {a,meta:{run,reference_run:pair.run_utc,runs:{...pair.runs},v26_blob:pair.source_blob,
  grid:'Area A 0.25 degrees',valid_steps:[step],alignment:{[step]:a}},
  row:{valid_utc:a.valid_utc,accum_start_utc:a.accum_start_utc,values}};
}
test('mixed cycles use the exact same validity and 3-hour interval as V26',()=>{
 const {a,meta,row}=handoff(mixed,six,15);
 assert.equal(a.v26_step,9);assert.equal(a.valid_utc,'2000-01-01T21:00:00.000Z');
 assert.equal(a.accum_start_utc,'2000-01-01T18:00:00.000Z');
 assert.deepEqual(a.leads,{ifs:15,gfs:9,icon:9});
 assert.deepEqual(a.previous_leads,{ifs:12,gfs:6,icon:6});
 assert.deepEqual(matchEvidence(meta,mixed,six,15,row),e);
 const last=handoff(mixed,six,54);assert.equal(last.a.v26_step,48);
 assert.deepEqual(matchEvidence(last.meta,mixed,six,54,last.row),e);
});
test('mixed cycles also allow IFS to be the newest model',()=>{
 const p={...mixed,runs:{ifs:twelve,gfs:six,icon:twelve}};
 const {a,meta,row}=handoff(p,twelve,9);
 assert.deepEqual(a.leads,{ifs:9,gfs:15,icon:9});
 assert.deepEqual(a.previous_leads,{ifs:6,gfs:12,icon:6});
 assert.deepEqual(matchEvidence(meta,p,twelve,9,row),e);
});
test('no common time, excessive spread, wrong reference or profile run reject',()=>{
 for(const [p,run,step] of [[mixed,six,9],[mixed,six,12],[mixed,six,57],[mixed,twelve,15],[mixed,six,16],
  [{...mixed,runs:{...mixed.runs,icon:'2000-01-01T00:00:00Z'}},six,15],
  [{...mixed,run_utc:six},six,15],[{...mixed,frames:mixed.frames.slice(1)},six,15],
  [{...mixed,runs:{...mixed.runs,gfs:'2000-01-01T11:00:00Z'}},six,15]])
  assert.equal(alignV26Frame(p,run,step),null);
});
test('mixed handoffs reject missing provenance, wrong validity, wrong accumulation or model lead',()=>{
 const {a,meta,row}=handoff(mixed,six,15);
 const wrongTime='2000-01-01T18:00:00Z';
 for(const [m,p,r] of [[{run:six,grid:meta.grid,valid_steps:[15]},mixed,values],
  [meta,mixed,values],[meta,mixed,{...row,valid_utc:wrongTime}],
  [meta,mixed,{...row,accum_start_utc:'2000-01-01T15:00:00Z'}],
  [{...meta,runs:{...meta.runs,icon:six}},mixed,row],
  [{...meta,reference_run:six},mixed,row],[{...meta,v26_blob:'other'},mixed,row],
  [{...meta,alignment:{15:{...a,leads:{...a.leads,gfs:15}}}},mixed,row],
  [{...meta,alignment:{15:{...a,previous_leads:{...a.previous_leads,icon:3}}}},mixed,row],
  [{...meta,alignment:{15:{...a,v26_step:15}}},mixed,row],
  [meta,{...mixed,source_blob:'other'},row]])
  assert.equal(matchEvidence(m,p,six,15,r),null);
});
test('visibility keeps existing labels, classes and missing-data behavior',()=>{
 const cells=Array.from({length:8},()=>({textContent:'—',dataset:{},style:{setProperty(k,v){this[k]=v}}}));
 applyVisibilityCodes({querySelectorAll:s=>{assert.equal(s,'.mf-point-visibility-row td');return cells}},[0,1,2,3,4,5,6,7]);
 assert.deepEqual(cells.map(c=>c.textContent),['—','0–100 m','100–500 m','500–1 000 m','1–5 km','5–10 km','10–20 km','+20 km']);
 assert.equal(cells[4].dataset.severity,'moderate');assert.equal(cells[2].dataset.severity,'high');
 for(const code of [0,null,undefined,-1,8,'4',NaN])assert.equal(visibilityCell(code),null);
});
const fixtureURL=new URL('../experiments/cloud-profile-v2c-fixture.json',import.meta.url),previewURL=new URL('../experiments/MeteoFox-perfil-nuvens-V2b-V2c.html',import.meta.url);
const fixtureAvailable=fs.existsSync(fixtureURL)&&fs.existsSync(previewURL);
test('optional local evaluation: same IFS heights, surfaces, cloud text and actual renderer', {skip:fixtureAvailable?false:'Generate the authorized local fixture and HTML first; no recovered data committed.'},()=>{
 const read=u=>fs.readFileSync(u,'utf8'),f=JSON.parse(read(fixtureURL)),preview=read(previewURL),prior=read(new URL('../experiments/MeteoFox-perfil-nuvens-V2a-V2b.html',import.meta.url));
 const exact=s=>s.slice(s.indexOf('const pointMeteogramRows='),s.indexOf('const expected='));
 const original=exact(preview)
  .replace("['temperature','T. 2m']","['temperature','Temperatura a 2 m (°C)']")
  .replace("['rain','Prec. 3h']","['rain','Precipitação (mm/3 h)']")
  .replace("  const labelCell=addHeading(row,label,'row');\n  if(key==='temperature')labelCell.title='Temperatura a 2 m (°C)';\n  if(key==='rain')labelCell.title='Precipitação (mm/3 h)';","  addHeading(row,label,'row');")
  .replace("    const bearing=pointDisplayWindDirection(value);\n    arrow.style.transform='rotate('+((bearing+180)%360)+'deg)';","    arrow.style.transform='rotate('+((value+180)%360)+'deg)';")
  .replace("    arrow.setAttribute('aria-label','Vento de '+bearing+'°');","    arrow.setAttribute('aria-label','Vento de '+Math.round(value)%360+'°');")
  .replace("cell.textContent=key==='rain'?number.format(value):key==='temperature'?String(pointDisplayTemperature(value)):(key==='gust'?'G':'')+Math.round(value);","cell.textContent=['rain','temperature'].includes(key)?number.format(value):(key==='gust'?'G':'')+Math.round(value);");
 assert.equal(original,exact(prior));assert.equal(preview.match(/<style>[\s\S]*?<\/style>/)[0],prior.match(/<style>[\s\S]*?<\/style>/)[0]);
 const el={add(){},addEventListener(){}},context=vm.createContext({console,atob,Option:function(){},document:{querySelector(){return el}},window:{}});
 vm.runInContext(preview.match(/<script>([\s\S]*)<\/script>/)[1].replace(/\brender\(\);\s*$/,''),context);
 const rows=vm.runInContext('caseData',context),reading=vm.runInContext('pointCloudReading',context);
 for(const p of f.points)for(const r of rows(p)){
  for(const k of ['stamp','temperature','ceiling','rain','gust','wind','direction','snow','lcc','mcc','hcc','visibility','lowCloudBase','middleCloudBase'])assert.equal(JSON.stringify(r.old[k]),JSON.stringify(r.new[k]));
  assert.equal(reading(r.old).text,reading(r.new).text);
  assert.equal(JSON.stringify(r.old.profile.map(l=>[l.height,l.temperature,l.humidity])),JSON.stringify(r.new.profile.map(l=>[l.height,l.temperature,l.humidity])));
 }
});
