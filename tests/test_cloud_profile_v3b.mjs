import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
// Synthetic cases only: exercise the exact operational map code.
const source=fs.readFileSync(new URL('../mapa.html',import.meta.url),'utf8');
const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b));
const ctx=vm.createContext({atob});
vm.runInContext(part('// BEGIN MF_CLOUD_PROFILE_V2C','async function convectionPair()'),ctx);
const mf=vm.runInContext('mfCloudProfileV2c',ctx),decode=vm.runInContext('decodePair',ctx);
const run=Date.parse('2000-01-01T06:00:00Z'),ref=new Date(run+21600000).toISOString(),stamp=run+15*3600000;
const heights=[0,320,2560,4800,9600,14080,18560,24000,30080,35008,40000,46080,54016];
const t=[23,21,17,13,5,-4,-14,-25,-39,-48,-58,-65,-68],rh=[85,90,90,90,90,85,84,85,80,74,60,10,10];
const words=heights.map((h,i)=>(h/32+1)|([2,3,4].includes(i)?(1<<11)|(3<<13):[7,8,9,10].includes(i)?(2<<11)|(3<<13):0));
const n=273*113,k=12345,common={k,run,stamp};
const sample={stamp,profile:[],cloudV2Profile:{...common,words,t,rh},cloudV2Cover:{...common,values:[60,80,90]},cloudV2Rain:{...common,value:5},temperature:12.8,rain:5,direction:157};
const bits=Buffer.alloc(Math.ceil(n/8));bits[k>>3]=1<<(k&7);
const score=n=>Buffer.alloc(273*113,n).toString('base64');
const synthetic={version:26,run_utc:ref,runs:{ifs:new Date(run).toISOString(),gfs:ref,icon:ref},models:['ifs','gfs','icon'],cloud_profile_mask_version:1,frames:Array.from({length:14},(_,i)=>({step:9+i*3,k_index:score(80),tcucb:score(70),cloud_profile_mask:bits.toString('base64')}))};
const plain=x=>JSON.parse(JSON.stringify(x));
const revise=(s,fields)=>({...s,cloudV2Profile:{...s.cloudV2Profile,...fields}});
const withIcing=revise(sample,{words:words.map((w,i)=>i===5?w|(1<<11)|(4<<13):w),rh:rh.map((r,i)=>i===5?92:r)});
const result=(s,p=null,r=run)=>mf.update(s,p,r);
const icing=(s,p=null,r=run)=>plain(result(s,p,r).icingPotential??[]);

test('IFS-only potential is evaluated on actual cold, humid native water-compatible cloud samples',()=>{
 const s=result(withIcing);assert.deepEqual(plain(s.icingPotential),[{height:14080,mode:'ifs',convectiveColumn:false}]);
 assert.equal(s.temperature,12.8);assert.equal(s.rain,5);assert.equal(s.direction,157);assert.deepEqual(plain(s.profile.map(l=>l.height)),heights);
 assert.equal(mf.icingDetail(s,s.profile[5]),'Potencial de formação de gelo (experimental)');assert.equal(mf.icingDetail(s,s.profile[6]),'');
});
test('cold dry, all-clear, unknown coverage, invalid native levels, saturation over ice alone and warm samples do not imply icing',()=>{
 for(const q of [revise(withIcing,{rh:rh.map(()=>70)}),revise(withIcing,{t:t.map(()=>0)}),revise(withIcing,{t:t.map(()=>-25)}),revise(withIcing,{words:words.map((w,i)=>i===5?w|(2<<11):w),rh:rh.map(()=>95)}),{...withIcing,cloudV2Cover:{...withIcing.cloudV2Cover,values:[0,0,0]}},{...withIcing,cloudV2Cover:{...withIcing.cloudV2Cover,values:[null,80,90]}},revise(withIcing,{words:words.map((w,i)=>i===5?0:w)})])assert.deepEqual(icing(q),[]);
});
test('weak convective evidence remains a separate indication, only with exact valid V2c envelope',()=>{
 const pair=decode(synthetic),s=result(sample,pair);assert.ok(s.convectiveBands.length);assert.equal(s.profile[5].kind,0); // nothing additional painted
 assert.deepEqual(plain(s.icingPotential),[{height:14080,mode:'convective',convectiveColumn:true}]);
 assert.equal(mf.icingDetail(s,s.profile[5]),'Indício convectivo de possível gelo (experimental)');
 assert.deepEqual(icing(sample),[]);assert.deepEqual(icing({...sample,cloudV2Rain:{...sample.cloudV2Rain,stamp:stamp-10800000}},pair),[]);
 const missing=structuredClone(synthetic);delete missing.cloud_profile_mask_version;assert.deepEqual(icing(sample,decode(missing)),[]);
});
test('mismatched cycle, cell, or validity cannot produce an IFS potential',()=>{
 for(const q of [{...withIcing,cloudV2Cover:{...withIcing.cloudV2Cover,k:k+1}},{...withIcing,cloudV2Cover:{...withIcing.cloudV2Cover,run:run-21600000}},{...withIcing,cloudV2Cover:{...withIcing.cloudV2Cover,stamp:stamp+10800000}},{...withIcing,cloudV2Profile:null}])assert.deepEqual(icing(q),[]);
});
test('surface proxy does not produce an aviation icing indication',()=>{const q=revise(sample,{words:words.map((w,i)=>i===0?w|(1<<11):w),t:t.map((v,i)=>i===0?-5:v),rh:rh.map((v,i)=>i===0?99:v)});assert.deepEqual(icing(q),[]);});
test('existing tooltip adds experimental text only on the matching level, including pointer and touch',()=>{
 const s=result(withIcing),values=[s,s,s],listeners={},scrollEvents={};
 function element(){return {hidden:false,textContent:'',children:[],style:{},offsetWidth:290,offsetHeight:81,setAttribute(){},append(...children){this.children.push(...children)}};}
 const dom=vm.createContext({atob,document:{createElement:element},window:{innerWidth:390,innerHeight:750}});
 vm.runInContext(part('// BEGIN MF_CLOUD_PROFILE_V2C','async function convectionPair()'),dom);vm.runInContext(part('function pointCloudParcelAt(','function addPointCloudCut('),dom);
 const bind=vm.runInContext('bindPointCloudParcelTooltip',dom);let tip;
 const canvas={after(el){tip=el},getBoundingClientRect(){return {left:0,top:0,width:336,height:400}},addEventListener(n,f){listeners[n]=f}};
 const hours=values.map((_,i)=>({getBoundingClientRect:()=>({left:112*i,width:112})}));
 bind(canvas,hours,values,{addEventListener(n,f){scrollEvents[n]=f}});
 const event={clientX:168,clientY:(1-14080/45000)*400,pointerType:'mouse'};
 listeners.pointermove(event);assert.equal(tip.hidden,false);assert.ok(tip.children[2].textContent.includes('Potencial de formação de gelo (experimental)'));
 listeners.pointerleave(event);assert.equal(tip.hidden,true);listeners.pointerdown({...event,pointerType:'touch'});assert.equal(tip.hidden,false);assert.ok(tip.children[2].textContent.includes('experimental'));
 listeners.pointermove({...event,clientY:(1-18560/45000)*400});assert.ok(!tip.children[2].textContent.includes('experimental'));
 scrollEvents.scroll();assert.equal(tip.hidden,true);
});
