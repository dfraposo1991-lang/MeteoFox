// Validation of the same V26 model cohort, aligned by valid UTC. Local input
// only; no downloaded data or generated results are published to the repo.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {reviseColumnV2b} from './cloud_profile_v2b_core.mjs';
import {alignV26Frame,matchEvidence,reviseConvectiveContinuity} from './cloud_profile_v2c_core.mjs';
import {convectiveOutlineBands,convectiveOutlineShapes} from './cloud_profile_v2c_outline.mjs';
const [selectionFile,v26File,evidenceFile,dataDir,out]=process.argv.slice(2);
if(!out)throw Error('Usage: node script selection.json v26.json evidence.json sample-directory output.json');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const m=read(selectionFile),p=read(v26File),e=read(evidenceFile);
const raw=fs.readFileSync(v26File);
p.source_blob=createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex');
assert.equal(p.source_blob,e.v26_blob);
assert.equal(Date.parse(m.reference_run),Date.parse(p.run_utc));
assert.deepEqual(m.steps,e.valid_steps);
assert.deepEqual(m.runs,p.runs);
const kind=w=>(w>>11)&3,height=w=>((w&2047)-1)*32;
const gate=x=>x.cape>=500&&[['gfsTotal','gfsConv'],['iconTotal','iconConv']].every(([a,b])=>x[a]>=1&&x[b]>=1&&x[b]<=x[a]+.11001&&x[b]/x[a]>=.3);
const testEvidence={cape:1000,gfsTotal:5,gfsConv:5,iconTotal:5,iconConv:5};
const results=[],cases=[],sampleByPoint={};
for(const s of m.steps){
 const aligned=alignV26Frame(p,m.run,s);
 assert.ok(aligned);assert.equal(aligned.v26_step,m.frames[s].v26_step);
 const f=p.frames.find(f=>f.step===aligned.v26_step);
 const c=Buffer.from(f.k_index,'base64'),t=Buffer.from(f.tcucb,'base64');
 assert.equal(c.length,m.width*m.height);assert.equal(t.length,c.length);
 assert.ok(c.every(x=>x<=100)&&t.every(x=>x<=100));
 assert.deepEqual([...c.keys()].filter(k=>c[k]>=70&&t[k]>=65),m.frames[s].eligible);
 assert.equal(Object.keys(e.frames[s]).length,m.frames[s].eligible.length);
 const old=read(path.join(dataDir,'meteofox-v2c-validation-'+s+'.json'));
 const timeline=read(path.join(dataDir,'meteofox-v2c-timeline-'+s+'.json'));
 const fresh=read(path.join(dataDir,'meteofox-v2c-mixed12-'+s+'.json'));
 assert.deepEqual(fresh.indices,m.missing[s]);
 const index=new Map();
 for(const d of [old,timeline,fresh]){
  assert.equal(d.step,s);
  for(let i=0;i<d.indices.length;i++){
   const k=d.indices[i];assert.ok(!index.has(k));index.set(k,[d,i,d===fresh]);
  }
 }
 const stats={step:s,v26Step:aligned.v26_step,samples:m.frames[s].indices.length,newSamples:0,eligible:0,controls:0,portugal:0,geometry:0,direct:0,geometryDirect:0,changed:0,added:0,controlsChanged:0,changedPortugal:0,geometryRejected:0,maxAdded:0};
 for(const k of m.frames[s].indices){
  assert.ok(index.has(k),'Missing IFS sample');
  const [d,i,newSample]=index.get(k),[w,ts,rh]=d.profile[i],cover=d.cloud[i],rain=d.rain[i][0];
  const risk={convection:c[k],thunder:t[k]},eligible=c[k]>=70&&t[k]>=65,control=m.frames[s].controls[k],portugal=control?.startsWith('Portugal');
  const b=reviseColumnV2b(w,ts,rh,cover,rain,risk);
  const x=matchEvidence(e,p,m.run,s,e.frames[s][k]);
  const a=reviseConvectiveContinuity(w,b,ts,rh,cover,rain,risk,x);
  const screen=reviseConvectiveContinuity(w,b,ts,rh,cover,rain,risk,testEvidence);
  const possible=screen.some((v,j)=>v!==b[j]),changed=a.some((v,j)=>v!==b[j]),added=a.flatMap((v,j)=>v!==b[j]?[j]:[]);
  if(eligible){
   assert.ok(x,'Missing aligned evidence for an eligible point');
   stats.eligible++;stats.direct+=+gate(x);
   const row=e.frames[s][k];
   assert.equal(matchEvidence(e,p,m.run,s,{...row,valid_utc:new Date(Date.parse(aligned.valid_utc)-3*3600000).toISOString()}),null);
   assert.equal(matchEvidence(e,p,m.run,s,{...row,accum_start_utc:new Date(Date.parse(aligned.accum_start_utc)-3*3600000).toISOString()}),null);
   assert.equal(matchEvidence({...e,runs:{...e.runs,gfs:new Date(Date.parse(m.runs.gfs)-6*3600000).toISOString()}},p,m.run,s,row),null);
   assert.deepEqual(reviseConvectiveContinuity(w,b,ts,rh,cover,rain,risk,null),b);
  }else{
   stats.controls++;assert.equal(x,null);assert.deepEqual(screen,b);
  }
  stats.newSamples+=+newSample;stats.portugal+=+!!portugal;stats.geometry+=+possible;
  stats.geometryDirect+=+(possible&&x&&gate(x));stats.geometryRejected+=+(possible&&(!x||!gate(x)));
  assert.ok(a.every((v,j)=>(v&2047)===(w[j]&2047)));
  assert.ok(a.every((v,j)=>v===b[j]||kind(b[j])===0&&kind(v)===3&&((v>>13)&7)===2));
  assert.ok(added.length<=5);assert.equal(changed,!!(possible&&x&&gate(x)));
  const bands=convectiveOutlineBands(b,a);
  if(changed){
   assert.ok(eligible&&x&&bands.length);
   stats.changed++;stats.added+=added.length;stats.maxAdded=Math.max(stats.maxAdded,added.length);
   stats.controlsChanged+=+!eligible;stats.changedPortugal+=+!!portugal;
  }else assert.equal(bands.length,0);
  const sample={step:s,v26Step:aligned.v26_step,stamp:Date.parse(aligned.valid_utc),k,risk,rain,cover,evidence:x,b,a,w,ts,rh,added:added.map(j=>height(w[j])),bands,control,newSample};
  if(changed)cases.push(sample);
  (sampleByPoint[k]??=[]).push(sample);
 }
 results.push(stats);
}
const totals=Object.fromEntries(Object.keys(results[0]).filter(k=>!['step','v26Step','maxAdded'].includes(k)).map(k=>[k,results.reduce((a,r)=>a+r[k],0)]));
totals.maxAdded=Math.max(...results.map(r=>r.maxAdded));
totals.changedLocations=new Set(cases.map(r=>r.k)).size;
let graphicalChecks=0,withContour=0,links=0;
for(const k of new Set(cases.map(r=>r.k))){
 const timeline=m.steps.map(s=>{
  const r=sampleByPoint[k].find(r=>r.step===s);
  // All eligible cells were sampled; absent cells cannot pass the high gate.
  assert.ok(r||!m.frames[s].eligible.includes(k));
  return {stamp:Date.parse(m.run)+s*3600000,convectiveBands:r?.bands??[]};
 });
 links+=timeline.filter((s,i)=>i>0&&s.convectiveBands.some(b=>timeline[i-1].convectiveBands.some(a=>Math.min(a.top,b.top)>Math.max(a.bottom,b.bottom)))).length;
 for(const window of [timeline,timeline.slice(0,7),timeline.slice(7)])for(const col of [35,64,100,172]){
  const centres=window.map((_,i)=>Math.round(col*(i+.5))),width=col*window.length,height=380;
  const shapes=convectiveOutlineShapes(window,centres,width,height),num=window.reduce((n,r)=>n+r.convectiveBands.length,0);
  assert.equal(shapes.length>0,num>0);assert.ok(shapes.length<=num);
  graphicalChecks++;withContour+=+(shapes.length>0);
  for(const s of shapes){
   assert.deepEqual(s.curves.at(-1).end,s.start);
   const points=[s.start,...s.curves.flatMap(c=>[c.control,c.end])];
   assert.ok(points.every(([x,y])=>x>=centres[0]+1.1&&x<=centres.at(-1)-1.1&&y>=1.1&&y<=height-1.1));
   const min=Math.min(...points.map(a=>a[0])),max=Math.max(...points.map(a=>a[0]));
   for(let i=0;i<window.length;i++)if(!window[i].convectiveBands.length)assert.ok(!(min<centres[i]&&max>centres[i]),'Contorno atravessou prazo sem evidência');
  }
 }
}
Object.assign(totals,{graphicalChecks,withContour,links});
fs.writeFileSync(out,JSON.stringify({run:m.run,referenceRun:p.run_utc,runs:p.runs,sourceCommit:e.source_commit,gridPoints:m.width*m.height,totals,results,cases,sampleByPoint}));
console.log(JSON.stringify({totals,results},null,2));
