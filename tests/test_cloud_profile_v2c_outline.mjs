import test from 'node:test';
import assert from 'node:assert/strict';
import {convectiveOutlineBands,convectiveOutlineShapes,drawConvectiveOutlines,withConvectiveOutline} from '../scripts/cloud_profile_v2c_outline.mjs';
const pack=(h,k=0)=>(h/32+1)|(k<<11);
const baseline=[pack(0,1),pack(3200,1),pack(8000),pack(12800),pack(19200,2),pack(25600,2)];
const candidate=baseline.map((v,i)=>[2,3].includes(i)?v|(3<<11):v);
test('vertical outline bounds come from midpoint between existing levels',()=>{
 assert.deepEqual(convectiveOutlineBands(baseline,candidate),[{bottom:5600,top:16000}]);
 assert.deepEqual(convectiveOutlineBands(candidate,candidate),[]);
 assert.deepEqual(convectiveOutlineBands(baseline,baseline.map((v,i)=>i===2?v+1:v)),[]);
});
test('existing orange does not count as new convective inference',()=>{
 const old=baseline.map((v,i)=>i===2?v|(3<<11):v);
 assert.deepEqual(convectiveOutlineBands(old,candidate),[{bottom:10400,top:16000}]);
});
const stamp=i=>i*3*3600000;
const sample=(i,bands=[])=>({stamp:stamp(i),convectiveBands:bands});
const bounds=shape=>[shape.start,...shape.curves.flatMap(c=>[c.control,c.end])];
function assertBounded(shapes,left,right,height){
 for(const shape of shapes){
  assert.deepEqual(shape.curves.at(-1).end,shape.start);
  assert.ok(shape.curves.length>=4);
  assert.ok(bounds(shape).every(([x,y])=>x>=left+1.1&&x<=right-1.1&&y>=1.1&&y<=height-1.1));
 }
}
test('first and last contours never extend outside the drawn time domain',()=>{
 const bands=convectiveOutlineBands(baseline,candidate);
 const shapes=convectiveOutlineShapes([sample(0,bands),sample(1),sample(2,bands)],[40,120,200],240,450);
 assert.equal(shapes.length,2);
 assertBounded(shapes,40,200,450);
 assert.equal(Math.min(...bounds(shapes[0]).map(p=>p[0])),42);
 assert.equal(Math.max(...bounds(shapes[1]).map(p=>p[0])),198);
 assert.deepEqual(convectiveOutlineShapes([sample(0,bands)],[40],80,450),[]);
 assert.deepEqual(convectiveOutlineShapes([sample(0,[{bottom:0,top:50000}]),sample(1)],[40,120],160,450),[]);
});
test('overlapping adjacent bands form one organic closed outline',()=>{
 const bands=[[10000,27000],[10500,21000],[16000,27000]].map(([bottom,top])=>[{bottom,top}]);
 const shapes=convectiveOutlineShapes(bands.map((b,i)=>sample(i,b)).concat(sample(3)),[40,120,200,280],320,380);
 assert.equal(shapes.length,1);assertBounded(shapes,40,280,380);
 assert.ok(shapes[0].curves.length>4);
 assert.ok(Math.max(...bounds(shapes[0]).map(p=>p[0]))<280);
});
test('no bridging unsupported timestamps, vertical gaps or missing columns',()=>{
 const b=[{bottom:12000,top:20000}],a=[{bottom:25000,top:35000}];
 for(const samples of [[sample(0,b),sample(1,a),sample(2)],
   [sample(0,b),sample(2,b),sample(3)],
   [sample(0,b),sample(1),sample(2,b)]]){
  const shapes=convectiveOutlineShapes(samples,[40,120,200],240,380);
  assert.equal(shapes.length,2);assertBounded(shapes,40,200,380);
 }
});
test('several separate bands remain separate without a false bridge',()=>{
 const b=[{bottom:12000,top:20000},{bottom:25000,top:35000}];
 const shapes=convectiveOutlineShapes([sample(0,b),sample(1,b),sample(2)],[40,120,200],240,380);
 assert.equal(shapes.length,2);assertBounded(shapes,40,200,380);
});
test('closed curved red dashed stroke, hard chart clip, no fill, style restored',()=>{
 let dash,stroke,restored=false,clip,curves=0,closed=0;
 const ctx={save(){},restore(){restored=true},setLineDash(v){dash=v},beginPath(){},rect(...r){clip=r},clip(){},moveTo(){},quadraticCurveTo(){curves++},closePath(){closed++},stroke(){stroke={color:this.strokeStyle,width:this.lineWidth}},fill(){throw Error('No fill')}};
 const canvas={width:240,height:450,getBoundingClientRect:()=>({left:0}),getContext:()=>ctx};
 drawConvectiveOutlines(canvas,[sample(0),sample(1,convectiveOutlineBands(baseline,candidate)),sample(2)],Array.from({length:3},(_,i)=>({getBoundingClientRect:()=>({left:80*i,width:80})})));
 assert.equal(curves,4);assert.equal(closed,1);assert.deepEqual(clip,[40,0,160,450]);assert.deepEqual(dash,[6,4]);assert.deepEqual(stroke,{color:'#b71c1c',width:2.2});assert.equal(restored,true);
});
test('existing cloud renderer receives baseline not added orange, even when outline is invalid',()=>{
 const base=[{height:3200,kind:1},{height:8000,kind:0}],next=[{height:3200,kind:1},{height:8000,kind:3}];
 let rendered;const decorate=withConvectiveOutline((canvas,rows)=>{rendered=rows});
 decorate({},[{profile:next,baselineProfile:base,convectiveBands:[]}],[]);
 assert.deepEqual(rendered[0].profile,base);assert.equal(next[1].kind,3);
});
test('duplicate 0 ft surface references do not hide an otherwise valid outline',()=>{
 const b=[baseline[0],pack(0),...baseline.slice(1)];
 const a=[candidate[0],pack(0),...candidate.slice(1)];
 assert.deepEqual(convectiveOutlineBands(b,a),[{bottom:5600,top:16000}]);
 const bad=[...b];bad[3]=pack(3200);
 const badA=[...a];badA[3]=pack(3200,3);
 assert.deepEqual(convectiveOutlineBands(bad,badA),[]);
});
