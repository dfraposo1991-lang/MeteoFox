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
test('outlines only appear in the qualified forecast column and remain inside chart',()=>{
 const bands=convectiveOutlineBands(baseline,candidate);
 const shapes=convectiveOutlineShapes([{convectiveBands:[]},{convectiveBands:bands},{convectiveBands:[]}],[40,120,200],240,450,[80,80,80]);
 assert.equal(shapes.length,1);const s=shapes[0];assert.equal(s.x,84);assert.equal(s.width,72);assert.ok(s.y>=0&&s.y+s.height<=450);
 assert.deepEqual(convectiveOutlineShapes([{convectiveBands:[{bottom:0,top:50000}]}],[40],80,450,[80]),[]);
});
test('closed red dashed stroke, no fill, canvas style restored',()=>{
 let rects=[],dash,stroke,restored=false;
 const ctx={save(){},restore(){restored=true},setLineDash(v){dash=v},beginPath(){},roundRect(...v){rects.push(v)},stroke(){stroke={color:this.strokeStyle,width:this.lineWidth}},fill(){throw Error('No fill')}};
 const canvas={width:240,height:450,getBoundingClientRect:()=>({left:0}),getContext:()=>ctx};
 drawConvectiveOutlines(canvas,[{}, {convectiveBands:convectiveOutlineBands(baseline,candidate)},{}],Array.from({length:3},(_,i)=>({getBoundingClientRect:()=>({left:80*i,width:80})})));
 assert.equal(rects.length,1);assert.deepEqual(dash,[6,4]);assert.deepEqual(stroke,{color:'#b71c1c',width:2.2});assert.equal(restored,true);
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
