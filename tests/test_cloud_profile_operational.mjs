import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
// Exercise the exact code embedded in the operational map, with synthetic data only.
const source=fs.readFileSync(new URL('../mapa.html',import.meta.url),'utf8');
const ctx=vm.createContext({atob});
vm.runInContext(source.slice(source.indexOf('// BEGIN MF_CLOUD_PROFILE_V2C'),source.indexOf('async function convectionPair()')),ctx);
const mf=vm.runInContext('mfCloudProfileV2c',ctx),decode=vm.runInContext('decodePair',ctx);
const run=Date.parse('2000-01-01T06:00:00Z'),ref=new Date(run+21600000).toISOString(),stamp=run+15*3600000;
const heights=[0,320,2560,4800,9600,14080,18560,24000,30080,35008,40000,46080,54016];
const t=[23,21,17,13,5,-4,-14,-25,-39,-48,-58,-65,-68],rh=[85,90,90,90,90,85,84,85,80,74,60,10,10];
const w=heights.map((h,i)=>(h/32+1)|([2,3,4].includes(i)?(1<<11)|(3<<13):[7,8,9,10].includes(i)?(2<<11)|(3<<13):0));
const n=273*113,k=12345,common={k,run,stamp};
const sample={stamp,profile:[],cloudV2Profile:{...common,words:w,t,rh},cloudV2Cover:{...common,values:[60,80,90]},cloudV2Rain:{...common,value:5},temperature:12.8,rain:5,direction:157};
const bits=Buffer.alloc(Math.ceil(n/8));bits[k>>3]=1<<(k&7);
const score=n=>Buffer.alloc(273*113,n).toString('base64');
const synthetic={version:26,run_utc:ref,runs:{ifs:new Date(run).toISOString(),gfs:ref,icon:ref},models:['ifs','gfs','icon'],cloud_profile_mask_version:1,
 frames:Array.from({length:14},(_,i)=>({step:9+i*3,k_index:score(80),tcucb:score(70),cloud_profile_mask:bits.toString('base64')}))};
const noBand=(s,p,r=run)=>assert.equal(mf.update(s,p,r).convectiveBands?.length??0,0);
test('native cell and exact mixed-run validity required; preserve surface rows',()=>{
 const p=decode(synthetic),value=mf.update(sample,p,run);
 assert.equal(value.convectiveBands.length,1);
 assert.equal(value.profile[5].kind,0); // no extra orange V2c drawing
 assert.equal(value.temperature,12.8);assert.equal(value.direction,157);assert.equal(value.rain,5);
 const grid=p.frames[0];assert.equal(mf.areaCell(grid,{lat:grid.y[Math.floor(k/273)],lng:grid.x[k%273]}).k,k);
 assert.equal(mf.areaCell({...grid,resampled:true},{lat:40,lng:-8}),null);
 noBand({...sample,cloudV2Rain:{...sample.cloudV2Rain,stamp:stamp-10800000}},p);
 noBand({...sample,cloudV2Rain:{...sample.cloudV2Rain,k:k+1}},p);
 noBand({...sample,cloudV2Cover:{...sample.cloudV2Cover,k:k+1}},p);
 noBand(sample,p,run+21600000);
 noBand(sample,null);
});
test('optional mask absent, malformed, invalid padding, wrong validity or version cannot create contours',()=>{
 for(const mod of [p=>delete p.cloud_profile_mask_version,p=>p.cloud_profile_mask_version=2,
  p=>p.frames[13].cloud_profile_mask='bad',p=>p.frames[0].valid_utc=new Date(stamp-10800000).toISOString(),
  p=>{const b=Buffer.from(bits);b[b.length-1]=128;p.frames[2].cloud_profile_mask=b.toString('base64');}]){
  const p=structuredClone(synthetic);mod(p);const decoded=decode(p);noBand(sample,decoded);assert.equal(decoded.frames[0].tcucb[0][0],70);
 }
 assert.equal(mf.pointDisplayTemperature(12.8),13);assert.equal(mf.pointDisplayWindDirection(157),160);
});
test('outline is one clipped closed red dashed contour; no additional legend or values',()=>{
 const a=mf.update(sample,decode(synthetic),run),calls=[];
 const c={save(){},restore(){},beginPath(){},rect(...r){calls.push(['clip',...r])},clip(){},setLineDash(v){calls.push(['dash',...v])},moveTo(){},quadraticCurveTo(){},closePath(){calls.push(['closed'])},stroke(){calls.push(['stroke',this.strokeStyle])},fill(){throw Error('No fill')}};
 const canvas={width:240,height:380,getBoundingClientRect:()=>({left:0}),getContext:()=>c};
 const hours=Array.from({length:3},(_,i)=>({getBoundingClientRect:()=>({left:80*i,width:80})}));
 mf.drawConvectiveOutlines(canvas,[{...a,stamp:stamp-10800000},a,{stamp:stamp+10800000}],hours);
 assert.equal(calls.filter(v=>v[0]==='closed').length,1);assert.deepEqual(calls[0],['clip',40,0,160,380]);assert.deepEqual(calls[1],['dash',6,4]);assert.deepEqual(calls.at(-1),['stroke','#b71c1c']);
 assert.ok(source.includes("['rain','Prec. 3h']"));assert.ok(source.includes("['temperature','T. 2m']"));
 const layer=source.slice(source.indexOf('function addPointCloudCut('),source.indexOf('function renderPointMeteogram('));
 assert.ok(!layer.includes('legend'));assert.ok(!layer.includes('convective'));
});
