import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
// Exercise the exact V3a renderer embedded in the current production map.
// Synthetic profiles only; no meteorological retrievals or saved forecasts.
const source=fs.readFileSync(new URL('../mapa.html',import.meta.url),'utf8');
const start=source.indexOf('const drawPointCloudFreezing=(()=>{'),end=source.indexOf('function drawPointCloudCut(',start);
assert.ok(start>=0&&end>start);
const code=source.slice(start,end).replace('return drawPointCloudFreezing;','return {levels:pointCloudFreezingLevels,tracks:pointCloudFreezingTracks,draw:drawPointCloudFreezing};');
const {levels,tracks,draw}=new Function(code+'\nreturn drawPointCloudFreezing;')();
const p=(...temps)=>temps.map((temperature,i)=>({height:i*2000,temperature}));
const s=(i,profile)=>({stamp:i*10800000,profile});
const heights=a=>levels(a).map(v=>v.height);
const kind=a=>levels(a).map(v=>v.kind);
test('single ordinary root matches original interpolation',()=>{
 assert.deepEqual(heights(p(12,4,-4,-12)),[3000]);assert.deepEqual(kind(p(12,4,-4,-12)),['down']);
 assert.deepEqual(heights(p(-6,-3,-9)),[]);assert.deepEqual(heights(p(6,3,9)),[]);
});
test('inversion: cold surface, warm layer, cold upper atmosphere',()=>{
 assert.deepEqual(heights(p(-1,7,9,4,-5)).map(Math.round),[250,6889]);assert.deepEqual(kind(p(-1,7,9,4,-5)),['up','down']);
});
test('three crossings, exact zeros and plateau boundaries with no duplicates',()=>{
 assert.deepEqual(heights(p(1,-1,1,-1)),[1000,3000,5000]);
 assert.deepEqual(kind(p(1,-1,1,-1)),['down','up','down']);
 assert.deepEqual(heights(p(2,0,-2)),[2000]);assert.deepEqual(kind(p(2,0,-2)),['down']);
 assert.deepEqual(heights(p(2,0,2)),[2000]);assert.deepEqual(kind(p(2,0,2)),['touch-warm']);
 assert.deepEqual(heights(p(2,0,0,0,-2)),[2000,6000]);assert.deepEqual(kind(p(2,0,0,0,-2)),['plateau-low','plateau-high']);
 assert.deepEqual(heights(p(0,3,-3)),[0,3000]);
});
test('no extrapolation or interpolation across missing levels',()=>{
 assert.deepEqual(heights(p(2,null,-2,-3)),[]);assert.deepEqual(heights(p(2,undefined,-2,3)),[4800]);
 assert.deepEqual(heights([{height:10,temperature:2},{height:0,temperature:-2}]),[]);
 assert.deepEqual(heights([{height:0,temperature:0}]),[]);
});
test('three stable branches form three noncrossing continuous tracks',()=>{
 const t=tracks([s(0,p(2,-2,2,-2)),s(1,p(3,-1,1,-3)),s(2,p(1,-3,3,-1))]);
 assert.equal(t.length,3);assert.ok(t.every(a=>a.length===3));
 for(let i=0;i<3;i++)assert.ok(t[0][i].height<t[1][i].height&&t[1][i].height<t[2][i].height);
});
test('when an inversion emerges, the high real branch remains continuous',()=>{
 const t=tracks([s(0,p(4,4,4,-4)),s(1,p(-1,5,4,-4)),s(2,p(-3,4,2,-4)),s(3,p(1,2,4,-4))]);
 assert.equal(t.length,2);assert.deepEqual(t[0].map(x=>x.column),[0,1,2,3]);assert.deepEqual(t[1].map(x=>x.column),[1,2]);
 assert.ok(t[0].every(a=>a.kind==='down'));assert.ok(t[1].every(a=>a.kind==='up'));
});
test('missing timestamps, opposite orientations and out-of-plot roots do not connect',()=>{
 assert.deepEqual(tracks([s(0,p(1,-1)),s(2,p(1,-1))]).map(a=>a.length),[1,1]);
 assert.deepEqual(tracks([s(0,p(1,-1)),s(1,p(-1,1))]).map(a=>a.length),[1,1]);
 assert.deepEqual(tracks([s(0,[{height:44000,temperature:1},{height:50000,temperature:-1}])]),[]);
 assert.deepEqual(tracks([s(0,p(1,-1)),s(1,null),s(2,p(1,-1))]).map(a=>a.length),[1,1]);
});
test('stroke remains the existing red, dashed, thin line and is hard clipped',()=>{
 let style,clip,paths=[],path,dash,restored=false;
 const ctx={save(){},restore(){restored=true},beginPath(){},rect(...r){clip=r},clip(){},setLineDash(v){dash=v},moveTo(x,y){paths.push(path=[[x,y]])},lineTo(x,y){path.push([x,y])},stroke(){style=[this.strokeStyle,this.lineWidth]}};
 draw(ctx,[s(0,p(0,1,-1)),s(1,p(-1,1,-1)),s(2,p(1,-1))],[30,90,150],220);
 assert.deepEqual(style,['#b64141b3',1]);assert.deepEqual(dash,[4,4]);assert.deepEqual(clip,[30,0,120,220]);assert.ok(restored);
 assert.ok(paths.every(path=>path.every(([x,y])=>x>=30&&x<=150&&y>=0&&y<220)));
 assert.ok(paths.every(path=>path.length>=2));
});
