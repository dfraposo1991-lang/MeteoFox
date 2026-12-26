// Offline validation of aligned, already-retained fields. Inputs are supplied
// locally, not downloaded or committed; the counterfactual is only a geometry
// screen, never a meteorological estimate.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {reviseColumnV2b} from './cloud_profile_v2b_core.mjs';
import {matchEvidence,reviseConvectiveContinuity} from './cloud_profile_v2c_core.mjs';
import {convectiveOutlineBands,convectiveOutlineShapes} from './cloud_profile_v2c_outline.mjs';
const [selectionFile,v26File,evidenceFile,dataDir,out]=process.argv.slice(2);
if(!out)throw Error('Usage: node script selection.json v26.json evidence.json sample-directory output.json');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const m=read(selectionFile),p=read(v26File),e=read(evidenceFile);
assert.deepEqual(m.steps,p.frames.map(f=>f.step));
assert.deepEqual(e.valid_steps,m.steps);
const kind=w=>(w>>11)&3,height=w=>((w&2047)-1)*32;
const gate=x=>x.cape>=500&&[['gfsTotal','gfsConv'],['iconTotal','iconConv']].every(([a,b])=>x[a]>=1&&x[b]>=1&&x[b]<=x[a]+.11001&&x[b]/x[a]>=.3);
const testEvidence={cape:1000,gfsTotal:5,gfsConv:5,iconTotal:5,iconConv:5};
const results=[],cases=[],sampleByPoint={};
for(const f of p.frames){
 const s=f.step,c=Buffer.from(f.k_index,'base64'),t=Buffer.from(f.tcucb,'base64');
 assert.equal(c.length,m.width*m.height);assert.equal(t.length,c.length);
 const d=read(path.join(dataDir,'meteofox-v2c-validation-'+s+'.json'));
 assert.deepEqual(d.indices,m.frames[s].indices);
 assert.deepEqual([...c.keys()].filter(k=>c[k]>=70&&t[k]>=65),m.frames[s].eligible);
 assert.equal(Object.keys(e.frames[s]).length,m.frames[s].eligible.length);
 const stats={step:s,samples:d.indices.length,eligible:0,controls:0,portugal:0,geometry:0,direct:0,geometryDirect:0,changed:0,added:0,controlsChanged:0,changedPortugal:0,geometryRejected:0,maxAdded:0};
 for(let i=0;i<d.indices.length;i++){
  const k=d.indices[i],risk={convection:c[k],thunder:t[k]},[w,ts,rh]=d.profile[i],cover=d.cloud[i],rain=d.rain[i][0];
  const eligible=c[k]>=70&&t[k]>=65,control=m.frames[s].controls[k],portugal=control?.startsWith('Portugal');
  const b=reviseColumnV2b(w,ts,rh,cover,rain,risk);
  const x=matchEvidence(e,p,m.run,s,e.frames[s][k]);
  const a=reviseConvectiveContinuity(w,b,ts,rh,cover,rain,risk,x);
  const screen=reviseConvectiveContinuity(w,b,ts,rh,cover,rain,risk,testEvidence);
  const possible=screen.some((v,j)=>v!==b[j]);
  const changed=a.some((v,j)=>v!==b[j]);
  const added=a.flatMap((v,j)=>v!==b[j]?[j]:[]);
  if(eligible){
   assert.ok(x,'Missing aligned evidence for an eligible point');
   stats.eligible++;stats.direct+=+gate(x);
   assert.deepEqual(reviseConvectiveContinuity(w,b,ts,rh,cover,rain,risk,null),b);
   const stale={...e,run:new Date(Date.parse(m.run)-21600000).toISOString()};
   assert.equal(matchEvidence(stale,p,m.run,s,e.frames[s][k]),null);
   const mixed={...p,runs:{...p.runs,gfs:new Date(Date.parse(m.run)+21600000).toISOString()}};
   assert.equal(matchEvidence(e,mixed,m.run,s,e.frames[s][k]),null);
  }else{
   stats.controls++;assert.equal(x,null);assert.deepEqual(screen,b);
  }
  stats.portugal+=+!!portugal;stats.geometry+=+possible;
  stats.geometryDirect+=+(possible&&x&&gate(x));stats.geometryRejected+=+(possible&&(!x||!gate(x)));
  assert.ok(a.every((v,j)=>(v&2047)===(w[j]&2047)));
  assert.ok(a.every((v,j)=>v===b[j]||kind(b[j])===0&&kind(v)===3&&((v>>13)&7)===2));
  assert.ok(added.length<=5);
  assert.equal(changed,!!(possible&&x&&gate(x)));
  const bands=convectiveOutlineBands(b,a);
  if(changed){
   assert.ok(eligible&&x&&bands.length);
   const shapes=convectiveOutlineShapes([{}, {convectiveBands:bands}, {}],[40,120,200],240,380);
   assert.equal(shapes.length,bands.length);
   stats.changed++;stats.added+=added.length;stats.maxAdded=Math.max(stats.maxAdded,added.length);
   stats.controlsChanged+=+!eligible;stats.changedPortugal+=+!!portugal;
  }else assert.equal(bands.length,0);
  const sample={step:s,k,risk,rain,cover,evidence:x,b,a,w,ts,rh,added:added.map(j=>height(w[j])),bands,control};
  if(changed)cases.push(sample);
  (sampleByPoint[k]??=[]).push(sample);
 }
 results.push(stats);
}
const totals=Object.fromEntries(Object.keys(results[0]).filter(k=>!['step','maxAdded'].includes(k)).map(k=>[k,results.reduce((a,r)=>a+r[k],0)]));
totals.maxAdded=Math.max(...results.map(r=>r.maxAdded));
fs.writeFileSync(out,JSON.stringify({run:m.run,sourceCommit:e.source_commit,gridPoints:m.width*m.height,totals,results,cases,sampleByPoint}));
console.log(JSON.stringify({totals,results},null,2));
