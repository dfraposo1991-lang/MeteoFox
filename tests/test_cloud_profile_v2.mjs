import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PRESSURE_LEVELS,inferSurfacePressure,reviseColumn,decode64,compareFrames} from '../scripts/cloud_profile_v2_core.mjs';
const word=(h,k=0,s=0)=>(Math.round(h/32)+1)|(k<<11)|(s<<13);
const kind=w=>(w>>11)&3;
const strength=w=>w>>13;
function column({sp=1013,temperature=15,humidity=65,kinds={},missing=[]}={}){
  const words=[word(0,...(kinds[0]||[]))],t=[temperature],rh=[humidity];
  let h=0,prev=sp,pt=temperature;
  for(let i=1;i<13;i++){
    const p=PRESSURE_LEVELS[i],temp=temperature-i*5;
    t.push(temp);rh.push(humidity);
    if(p>sp){words.push(0);continue;}
    h+=(287.05/9.80665)*(273.15+(pt+temp)/2)*Math.log(prev/p)/.3048;
    words.push(missing.includes(i)?0:word(h,...(kinds[i]||[])));
    prev=p;pt=temp;
  }
  return {words,t,rh};
}
test('clear support: remove existing near-saturation classifications but preserve height and inputs',()=>{
  const col=column({humidity:95,kinds:{0:[1,6],1:[1,7],5:[2,4]}});
  const old=col.words.slice(),out=reviseColumn(col.words,col.t,col.rh,[0,0,0]);
  assert.ok(out.every(w=>!kind(w)));assert.deepEqual(col.words,old);
  assert.deepEqual(out.map(w=>w&2047),old.map(w=>w&2047));
});
test('coverage magnitude modifies confidence, not thermodynamic kind',()=>{
  const col=column({kinds:{1:[1,7]}});
  const low=reviseColumn(col.words,col.t,col.rh,[1,50,50]);
  const full=reviseColumn(col.words,col.t,col.rh,[100,50,50]);
  assert.equal(kind(low[1]),1);assert.equal(kind(full[1]),1);
  assert.ok(strength(low[1])<strength(full[1]));
});
test('unknown coverage does not mean clear',()=>{
  const col=column({kinds:{1:[1,7]}});
  assert.equal(reviseColumn(col.words,col.t,col.rh,[null,0,0])[1],col.words[1]);
});
test('overcast with credible moisture may add only one weak proxy in that layer',()=>{
  const col=column({humidity:85});
  const out=reviseColumn(col.words,col.t,col.rh,[100,0,0]);
  assert.equal(out.filter(w=>kind(w)===3).length,1);assert.equal(kind(out[0]),0);
  assert.ok(out.filter(w=>kind(w)).every(w=>strength(w)<=1));
});
test('overcast with dry samples remains unresolved rather than drawing a cloud',()=>{
  const col=column({humidity:30});
  assert.deepEqual(reviseColumn(col.words,col.t,col.rh,[100,100,100]),col.words);
});
test('mountain terrain, below-ground and missing samples remain unavailable',()=>{
  const col=column({sp:750,humidity:85,missing:[5]});
  assert.ok(Math.abs(inferSurfacePressure(col.words,col.t)-750)<2);
  const out=reviseColumn(col.words,col.t,col.rh,[100,100,100]);
  col.words.forEach((w,i)=>{if(!w)assert.equal(out[i],0);});
});
test('uncertain layer boundary must not be interpreted as clear',()=>{
  const col=column({sp:1062.5,kinds:{3:[1,7]}});
  assert.equal(kind(reviseColumn(col.words,col.t,col.rh,[0,100,0])[3]),1);
});
test('zero cover in a single known layer suppresses that layer, preserves others',()=>{
  const col=column({kinds:{1:[1,6],5:[2,6]}});
  const out=reviseColumn(col.words,col.t,col.rh,[0,100,100]);
  assert.equal(kind(out[1]),0);assert.equal(kind(out[5]),2);
});
test('invalid surface pressure cannot invent overcast coverage',()=>{
  const col=column({humidity:90});col.words[0]=0;
  assert.equal(inferSurfacePressure(col.words,col.t),null);
  assert.deepEqual(reviseColumn(col.words,col.t,col.rh,[100,100,100]),col.words);
});
test('packed fields must be complete',()=>{
  assert.deepEqual([...decode64('AQI=',2)],[1,2]);assert.throws(()=>decode64('AQI=',3));
});
function fixtures(){
  const col=column({humidity:95,kinds:{1:[1,7]}});
  const wordBuf=Buffer.alloc(26),thermo=Buffer.alloc(39);
  col.words.forEach((w,i)=>{wordBuf.writeUInt16LE(w,i*2);thermo.writeInt16LE(Math.round(col.t[i]*10),i*3);thermo[i*3+2]=col.rh[i]});
  const common={valid_utc:'2026-12-26T12:00:00Z',step:12,resolution:.25,x:[-9.25],y:[38.75]};
  return [{run_utc:'2026-12-26T00:00:00Z',frame:{...common,levels:13,profile_format:1,profile:wordBuf.toString('base64'),thermodynamics:thermo.toString('base64')}},
          {run_utc:'2026-12-26T00:00:00Z',frame:{...common,lcc:[[0]],mcc:[[0]],hcc:[[0]]}}];
}
test('frame A/B: same dimensions, exact packed heights and metrics',()=>{
  const [p,c]=fixtures(),original=p.frame.profile;
  const r=compareFrames(p,c);
  assert.equal(r.metrics.clearWithKindV1,1);assert.equal(r.metrics.clearWithKindV2,0);
  assert.equal(r.output.length,26);assert.equal(p.frame.profile,original);
  const b=Buffer.from(r.output),a=Buffer.from(original,'base64');
  for(let i=0;i<26;i+=2)assert.equal(b.readUInt16LE(i)&2047,a.readUInt16LE(i)&2047);
});
test('frame comparison rejects incompatible run, grid and validity',()=>{
  const [p,c]=fixtures();
  assert.throws(()=>compareFrames(p,{...c,run_utc:'2026-12-26T06:00:00Z'}));
  assert.throws(()=>compareFrames(p,{...c,frame:{...c.frame,x:[-9]}}));
  assert.throws(()=>compareFrames(p,{...c,frame:{...c.frame,valid_utc:'2026-12-26T15:00:00Z'}}));
});
