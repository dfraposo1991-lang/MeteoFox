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

// Sample from the matched 31 Dec 00Z IFS/GFS, tested offline. No weather requests.
test('GFS pressure outline is optional and does not change physical fields or old contour',()=>{
 const g={"words":[2049,0,34879,43140,2333,12690,29207,12977,879,996,1140,1323,1577],"t":[4.1,0,-0.6,-5.5,-16.1,-24.9,-35.8,-49.3,-57,-59.8,-58.9,-61.7,-67.6],"rh":[87,0,94,95,85,80,77,65,32,15,6,5,7],"cover":[76.6,89.1,89.1],"rain":2.81,"pc":27,"pt":4,"gfsBasePa":98860.875,"gfsTopPa":45743.21875,"baseFt":228.29350406235494,"topFt":19053.065087063722,"k":54660};
 const N=317*193, run='2026-12-31T00:00:00Z', ref='2026-12-31T06:00:00Z', t=Date.parse(run), stamp=Date.parse(ref)+9*3600000;
 const bytes=Buffer.alloc(6);bytes.writeUInt16LE(g.k,0);bytes.writeUInt16LE(Math.round(g.gfsBasePa/10),2);bytes.writeUInt16LE(Math.round(g.gfsTopPa/10),4);
 const pc=Buffer.alloc(N,g.pc).toString('base64'),pt=Buffer.alloc(N,g.pt).toString('base64'),mask=Buffer.alloc(Math.ceil(N/8)).toString('base64');
 const base={version:30,bounds:[-49,30,17,65],models:['ifs','gfs','icon'],runs:{ifs:run,gfs:run,icon:ref},run_utc:ref,
  conv_version:'C8',thunder_version:'A+B selective + ICON-EU',icon_eu_run:ref,source_signature:'a'.repeat(64),rain_digest:'b'.repeat(64),cloud_profile_mask_version:1,point_thunder3h_version:1,profile_thunder65_exclusions_version:1,
  frames:Array.from({length:14},(_,i)=>({step:9+i*3,k_index:pc,tcucb:pt,source:'A+B selective',cloud_profile_mask:mask,point_thunder3h:mask,profile_thunder65_exclusions:''}))};
 const enhanced={...base,gfs_convective_bounds_version:1,frames:base.frames.map((f,i)=>({...f,gfs_convective_bounds:i?'':bytes.toString('base64')}))};
 const common={k:g.k,W:317,H:193,run:t,stamp};
 const sample={stamp,profile:[],cloudV2Profile:{...common,words:g.words,t:g.t,rh:g.rh},cloudV2Cover:{...common,values:g.cover},cloudV2Rain:{...common,value:g.rain}};
 const before=mf.update(sample,decode(base),t),after=mf.update(sample,decode(enhanced),t);
 assert.equal(after.gfsConvectiveBands.length,1);
 assert.ok(Math.abs(after.gfsConvectiveBands[0].bottom-g.baseFt)<3);
 assert.ok(Math.abs(after.gfsConvectiveBands[0].top-g.topFt)<3);
 for(const key of ['profile','icingPotential','cloudBaseV3c','convectiveBands'])assert.deepEqual(before[key],after[key]);
 const malformed=structuredClone(enhanced);malformed.frames[0].gfs_convective_bounds='AA==';
 const old=decode(malformed);assert.equal(old.gfsBoundsVersion,0);assert.equal(mf.update(sample,old,t).gfsConvectiveBands.length,0);
 assert.equal(mf.update({...sample,cloudV2Rain:{...sample.cloudV2Rain,stamp:stamp-10800000}},decode(enhanced),t).gfsConvectiveBands.length,0);
});

test('new thunder display crossing 65 never changes existing cloud or icing physics',()=>{
 const W=317,H=193,N=W*H,k=12345,run='2000-01-01T06:00:00Z',ref='2000-01-01T12:00:00Z';
 const t0=Date.parse(run),stamp=Date.parse(ref)+9*3600000,common={k,W,H,run:t0,stamp};
 const sample={...{stamp,profile:[]},cloudV2Profile:{...common,words:w,t,rh},cloudV2Cover:{...common,values:[60,80,90]},cloudV2Rain:{...common,value:5},temperature:12.8,rain:5,direction:157};
 const bits=Buffer.alloc(Math.ceil(N/8));bits[k>>3]=1<<(k&7);
 const empty=Buffer.alloc(Math.ceil(N/8)).toString('base64'),mask=bits.toString('base64');
 const pc=Buffer.alloc(N,80).toString('base64'),low=Buffer.alloc(N,64).toString('base64'),high=Buffer.alloc(N,70).toString('base64');
 const exclude=Buffer.alloc(2);exclude.writeUInt16LE(k);
 const legacy={version:26,bounds:[-49,30,17,65],models:['ifs','gfs','icon'],runs:{ifs:run,gfs:ref,icon:ref},run_utc:ref,cloud_profile_mask_version:1,
 frames:Array.from({length:14},(_,i)=>({step:9+i*3,k_index:pc,tcucb:low,cloud_profile_mask:mask}))};
 const canonical={...legacy,version:30,conv_version:'C8',thunder_version:'A+B selective + ICON-EU',icon_eu_run:ref,
 source_signature:'a'.repeat(64),rain_digest:'b'.repeat(64),point_thunder3h_version:1,profile_thunder65_exclusions_version:1,
 frames:legacy.frames.map(f=>({...f,tcucb:high,source:'A+B selective',point_thunder3h:empty,profile_thunder65_exclusions:exclude.toString('base64')}))};
 const a=mf.update(sample,decode(legacy),t0),b=mf.update(sample,decode(canonical),t0);
 for(const key of ['profile','icingPotential','cloudBaseV3c','convectiveBands'])assert.deepEqual(a[key],b[key]);
 assert.equal(decode(canonical).frames[0].tcucb[Math.floor(k/W)][k%W],70);
 // Counterfactual without the compatibility bit demonstrates actual risk.
 const changed=structuredClone(canonical);changed.frames.forEach(f=>f.profile_thunder65_exclusions='');
 const c=mf.update(sample,decode(changed),t0);assert.notDeepEqual(c.convectiveBands,a.convectiveBands);
});
