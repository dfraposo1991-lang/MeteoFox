import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
// Synthetic inputs only. Exercise the exact operational map code.
const source=fs.readFileSync(new URL('../mapa.html',import.meta.url),'utf8');
const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b));
const ctx=vm.createContext({atob,MeteoFoxCeiling:{runLabel:()=>'GFS · RUN'}});
vm.runInContext(part('// BEGIN MF_CLOUD_PROFILE_V2C','async function convectionPair()'),ctx);
vm.runInContext(part('const middleCloudLabel=','function createCloudBaseDetails('),ctx);
const mf=vm.runInContext('mfCloudProfileV2c',ctx),read=vm.runInContext('pointCloudReading',ctx);
const run=Date.parse('2000-01-01T06:00:00Z'),stamp=run+15*3600000,k=12345,common={k,run,stamp};
const heights=[0,320,2560,4800,9600,14080,18560,24000,30080,35008,40000,46080,54016];
const t=[23,21,17,13,5,-4,-14,-25,-39,-48,-58,-65,-68],rh=[75,80,96,92,80,93,84,85,80,74,60,10,10];
const words=heights.map((h,i)=>(h/32+1)|([2,3,5].includes(i)?(1<<11)|(3<<13):0));
const sample={stamp,lcc:40,mcc:80,hcc:90,cloudV2Profile:{...common,words,t,rh},cloudV2Cover:{...common,values:[40,80,90],nativeDisplay:true},temperature:12.8,rain:5,direction:157};
const result=(s=sample)=>mf.update(s,null,run);
const plain=x=>JSON.parse(JSON.stringify(x));
const revise=fields=>({...sample,cloudV2Profile:{...sample.cloudV2Profile,...fields}});
test('native dry to humid supported level produces a bounded low base, never a ceiling',()=>{
 const s=result();assert.deepEqual(plain(s.cloudBaseV3c.low),{lower:320,upper:2560,cover:40});
 assert.equal(read(s).text,'BN300–2600');
 assert.equal(s.temperature,12.8);assert.equal(s.rain,5);assert.equal(s.direction,157);
 assert.deepEqual(plain(s.profile.map(l=>l.height)),heights);
});
test('GFS ceiling includes zero, clear remains distinct; IFS bases never become ceiling',()=>{
 const s={...result(),lowCloudBase:450,middleCloudBase:[7000,8000]};
 for(const [input,expected] of [
  [{...s,gfsCeiling:{feet:704,run}},'T704'],[{...s,gfsCeiling:{feet:0,run}},'T0'],[{...s,gfsCeiling:{clear:true,run}},'ST'],[{...s,ceiling:100},'BN7000–8000'],
  [{...s,ceiling:null,middleCloudBase:null},'BN450'],
  [{...s,ceiling:null,middleCloudBase:null,lowCloudBase:null},'BN300–2600'],
 ])for(const english of [false,true])assert.equal(read(input,english).text,expected);
});
test('middle cloud base does not become an inferred ceiling',()=>{
 const s={...result(),lcc:0,lowCloudBase:null,cloudBaseV3c:{middle:{lower:9600,upper:14080,cover:80}}};assert.equal(read(s).text,'NM80%');
});
test('different grid, displayed coverage, run, cell or validity do not qualify',()=>{
 assert.equal(result({...sample,lcc:30}).cloudBaseV3c,null);
 assert.equal(result({...sample,cloudV2Cover:{...sample.cloudV2Cover,nativeDisplay:false}}).cloudBaseV3c,null);
 for(const fields of [{k:k+1},{run:run-21600000},{stamp:stamp+10800000}])
  assert.equal(result({...sample,cloudV2Cover:{...sample.cloudV2Cover,...fields}}).cloudBaseV3c,undefined);
});
test('missing samples, dry values, existing surface cloud or ice flag only do not create a low base',()=>{
 for(const s of [revise({rh:rh.map(()=>70)}),revise({rh:rh.map(()=>null)}),
  revise({words:words.map((w,i)=>i===1?0:w)}),revise({words:words.map((w,i)=>i===0?w|(1<<11):w)}),
  revise({words:words.map((w,i)=>i===2?(w&2047)|(2<<11):w)})])
  assert.equal(result(s).cloudBaseV3c?.low,undefined);
});
test('coverage and experimental wording available in existing details; close on Escape and scroll',()=>{
 const mk=()=>({hidden:false,children:[],style:{},listeners:{},offsetWidth:260,offsetHeight:90,setAttribute(k,v){this[k]=v},append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},addEventListener(k,f){this.listeners[k]=f},getBoundingClientRect(){return {left:180,top:200}}});
 const dom=vm.createContext({document:{createElement:mk},window:{innerWidth:320}});
 vm.runInContext(part('const middleCloudLabel=','async function openForecastPointMeteogram('),dom);
 const scroll=mk(),cell=mk(),s=result();
 vm.runInContext('createCloudBaseDetails',dom)(scroll).bind(cell,read(s),s);
 const note=scroll.children[0],button=cell.children[0];
 assert.equal(note.hidden,true);assert.ok(button.title.includes('cobertura 40%'));
 button.listeners.click();assert.equal(note.hidden,false);assert.ok(note.children.some(x=>x.textContent.includes('experimental')));assert.ok(parseFloat(note.style.left)+note.offsetWidth<=312);
 button.listeners.keydown({key:'Escape',preventDefault(){},stopPropagation(){}});assert.equal(note.hidden,true);
 button.listeners.click();scroll.listeners.scroll();assert.equal(note.hidden,true);
});
