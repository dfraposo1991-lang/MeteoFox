// Validate complete, already-published forecast timelines, with no collection.
// Additional samples are supplied locally and must match the pinned cycle.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {reviseColumnV2b} from './cloud_profile_v2b_core.mjs';
import {matchEvidence,reviseConvectiveContinuity} from './cloud_profile_v2c_core.mjs';
import {convectiveOutlineBands,convectiveOutlineShapes} from './cloud_profile_v2c_outline.mjs';
const [selectionFile,v26File,evidenceFile,dataDir,out]=process.argv.slice(2);
if(!out)throw Error('Usage: node script timeline-selection.json v26.json evidence.json sample-directory output.json');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const m=read(selectionFile),v=read(v26File),e=read(evidenceFile);
assert.deepEqual(m.steps,v.frames.map(f=>f.step));assert.deepEqual(m.steps,e.valid_steps);
assert.ok(v.models.join(',')==='ifs,gfs,icon'&&v.models.every(k=>Date.parse(v.runs[k])===Date.parse(m.run)));
assert.equal(Date.parse(e.run),Date.parse(m.run));
const kind=w=>(w>>11)&3;
const totals={positions:m.indices.length,samples:0,newSamples:0,eligible:0,directSamples:0,changed:0,added:0,newChanged:0,positivePositions:0,controlChanged:0,newRain10:0,windows:0,windowsWithOutline:0,connectedGroups:0};
const timelines=new Map(m.indices.map(k=>[k,[]]));
for(const f of v.frames){
 const s=f.step,c=Buffer.from(f.k_index,'base64'),t=Buffer.from(f.tcucb,'base64');
 assert.equal(c.length,m.width*m.height);assert.equal(t.length,c.length);
 const old=read(path.join(dataDir,'meteofox-v2c-validation-'+s+'.json')),fresh=read(path.join(dataDir,'meteofox-v2c-timeline-'+s+'.json'));
 assert.equal(old.step,s);assert.equal(fresh.step,s);assert.deepEqual(fresh.indices,m.missing[s]);
 const index=new Map(old.indices.map((k,i)=>[k,[old,i,false]]));
 for(let i=0;i<fresh.indices.length;i++){
  const k=fresh.indices[i];assert.ok(!index.has(k));index.set(k,[fresh,i,true]);
 }
 for(const k of m.indices){
  assert.ok(index.has(k));
  const [d,i,newSample]=index.get(k),[w,ts,rh]=d.profile[i],cover=d.cloud[i],rain=d.rain[i][0];
  const risk={convection:c[k],thunder:t[k]},eligible=c[k]>=70&&t[k]>=65;
  const x=matchEvidence(e,v,m.run,s,e.frames[s][k]);
  if(eligible)assert.ok(x,'Missing exact-run evidence for a high-index sample');
  const b=reviseColumnV2b(w,ts,rh,cover,rain,risk),a=reviseConvectiveContinuity(w,b,ts,rh,cover,rain,risk,x);
  assert.deepEqual(reviseConvectiveContinuity(w,b,ts,rh,cover,rain,risk,null),b);
  assert.ok(a.every((w,j)=>w===b[j]||(w&2047)===(b[j]&2047)&&kind(b[j])===0&&kind(w)===3&&w>>13===2));
  const added=a.filter((w,j)=>w!==b[j]).length,bands=convectiveOutlineBands(b,a);
  assert.ok(added<=5);assert.equal(bands.length>0,added>0);
  assert.ok(!added||eligible&&x);
  totals.samples++;totals.newSamples+=+newSample;totals.eligible+=+eligible;totals.directSamples+=+!!x;
  totals.changed+=+(added>0);totals.added+=added;totals.newChanged+=+(newSample&&added>0);totals.newRain10+=+(newSample&&rain>=10);
  if(!m.positive.includes(k)){totals.controlChanged+=+(added>0);assert.equal(added,0);}
  timelines.get(k).push({stamp:Date.parse(m.run)+s*3600000,step:s,convectiveBands:bands,added,rain,eligible,newSample});
 }
}
// Group overlapping bands at consecutive prazos. Test union geometry and
// ensure no contour crosses a full time column without its own evidence.
const result=[];
for(const [k,samples] of timelines){
 assert.equal(samples.length,m.steps.length);
 const changed=samples.filter(s=>s.added).length;totals.positivePositions+=+(changed>0);
 const separated=samples.filter((s,i)=>s.added&&(i===0||!samples[i-1].added)).length;
 const linked=samples.filter((s,i)=>i>0&&s.convectiveBands.some(b=>samples[i-1].convectiveBands.some(a=>Math.min(a.top,b.top)>Math.max(a.bottom,b.bottom)))).length;
 totals.connectedGroups+=linked;
 const windows=[samples,samples.slice(0,8),samples.slice(8)];
 for(const window of windows)for(const col of [35,64,100,172]){
  const centres=window.map((_,i)=>Math.round(col*(i+.5))),width=col*window.length,height=380;
  const shapes=convectiveOutlineShapes(window,centres,width,height);
  const localBands=window.reduce((n,r)=>n+r.convectiveBands.length,0);
  assert.equal(shapes.length>0,localBands>0);
  assert.ok(shapes.length<=localBands);
  totals.windows++;totals.windowsWithOutline+=+(shapes.length>0);
  for(const s of shapes){
   assert.deepEqual(s.curves.at(-1).end,s.start);
   const p=[s.start,...s.curves.flatMap(c=>[c.control,c.end])];
   assert.ok(p.every(([x,y])=>x>=centres[0]+1.1&&x<=centres.at(-1)-1.1&&y>=1.1&&y<=height-1.1));
   const min=Math.min(...p.map(a=>a[0])),max=Math.max(...p.map(a=>a[0]));
   for(let i=0;i<window.length;i++) if(!window[i].convectiveBands.length)assert.ok(!(min<centres[i]&&max>centres[i]),'Contorno atravessou prazo sem evidência');
  }
 }
 result.push({k,changed,added:samples.reduce((n,r)=>n+r.added,0),separated,linked,steps:samples.map(s=>({step:s.step,added:s.added,newSample:s.newSample,eligible:s.eligible,rain:s.rain}))});
}
assert.equal(totals.samples,m.indices.length*m.steps.length);
assert.equal(totals.newSamples,Object.values(m.missing).reduce((n,a)=>n+a.length,0));
fs.writeFileSync(out,JSON.stringify({run:m.run,totals,result}));
console.log(JSON.stringify(totals,null,2));
