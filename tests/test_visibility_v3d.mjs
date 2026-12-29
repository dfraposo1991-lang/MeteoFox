import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
// Synthetic inputs, exercise the V3d code embedded in the operational mapa.html.
const next=fs.readFileSync(new URL('../mapa.html',import.meta.url),'utf8');
const part=(s,a,b)=>{assert.ok(s.includes(a)&&s.includes(b));return s.slice(s.indexOf(a),s.indexOf(b));};
const ctx=vm.createContext({atob});
vm.runInContext(part(next,'// BEGIN MF_VISIBILITY_V3D','// END MF_VISIBILITY_V3D'),ctx);
const {classify,evidence,diagnostic}=vm.runInContext('mfVisibilityV3d',ctx);
const dry={rh:98,t:4,rain:0,wind:4,ceiling:50,lowCover:80};
const run=Date.parse('2000-01-01T06:00:00Z'),stamp=run+15*3600000,k=12345,meta={run,stamp,k};
const heights=[0,320,2560,4800,9600,14080,18560,24000,30080,35008,40000,46080,54016];
const t=[4,3,1,-1,-5,-12,-20,-28,-35,-42,-48,-55,-60],rh=[98,95,90,90,85,80,74,60,55,50,45,40,30];
const words=heights.map(h=>(h/32+1));
const s={stamp,cloudV2Profile:{...meta,words,t,rh},cloudV2Rain:{...meta,value:0},cloudV2Cover:{...meta,values:[80,20,5]}};
const sample={...s,fogV3dWind:{...meta,value:4},gfsCeiling:{feet:50,run:run+21600000,clear:false}};
test('fog-compatible restricted classes and mist-compatible 1–5 km; no hard wind exclusion',()=>{
 for(const c of [1,2,3])assert.equal(classify(c,{...dry,wind:22}),'fog-compatible');
 assert.equal(classify(4,dry),'mist-compatible');
 assert.equal(classify(2,{...dry,rh:94}),'undetermined');
});
test('rain contribution takes priority without asserting a cause or instantaneous intensity',()=>{
 assert.equal(classify(2,{...dry,rain:5}),'precipitation-significant');
 assert.equal(classify(4,{...dry,rain:.9}),'mixed-evidence');
 assert.equal(classify(4,{...dry,rain:.9,rh:85}),'precipitation-possible');
 assert.equal(classify(2,{...dry,rain:.2}),'fog-compatible');
 assert.match(diagnostic(2,{...dry,rain:12}).lines[0],/nas 3 h; pode contribuir/);
});
test('good visibility, invalid classes and invalid input remain unchanged',()=>{
 for(const c of [5,6,7,8,-1,'2',NaN])assert.equal(classify(c,dry),null);
 for(const e of [null,{...dry,rh:null},{...dry,rain:-1},{...dry,t:NaN}])assert.equal(classify(2,e),null);
});
test('missing visibility only shows corroborated potential, never a new value',()=>{
 for(const c of [0,null,undefined])assert.equal(classify(c,dry),'potential-no-visibility');
 for(const e of [{...dry,rh:96},{...dry,rain:.3},{...dry,wind:6},{...dry,wind:null},{...dry,lowCover:0,ceiling:null}])assert.equal(classify(null,e),null);
 assert.match(diagnostic(null,dry).lines[0],/visibilidade indisponível/);
});
test('exact native cell, run, stamp and valid surface values required',()=>{
 assert.ok(evidence(sample,run,k));
 assert.equal(evidence(sample,run,k+1),null);
 assert.equal(evidence(sample,run-21600000,k),null);
 assert.equal(evidence({...sample,stamp:stamp+10800000},run,k),null);
 for(const r of [{...sample.cloudV2Rain,k:k+1},{...sample.cloudV2Rain,run:run-21600000},{...sample.cloudV2Rain,stamp:stamp+10800000},{...sample.cloudV2Rain,value:null}])assert.equal(evidence({...sample,cloudV2Rain:r},run,k),null);
 const p=sample.cloudV2Profile;
 for(const v of [{...p,words:[0,...p.words.slice(1)]},{...p,rh:[null,...p.rh.slice(1)]},{...p,t:[NaN,...p.t.slice(1)]},{...p,words:p.words.slice(1)}])assert.equal(evidence({...sample,cloudV2Profile:v},run,k),null);
});
test('mismatched optional data ignored',()=>{
 const e=evidence({...sample,fogV3dWind:{...meta,k:k+1,value:3},gfsCeiling:{clear:true,run:run-21600000},cloudV2Cover:{...sample.cloudV2Cover,stamp:stamp+10800000}},run,k);
 assert.ok(e);assert.equal(e.wind,undefined);assert.equal(e.ceiling,undefined);assert.equal(e.lowCover,undefined);
});
function mk(){
 return {hidden:false,children:[],textContent:'—',dataset:{},style:{setProperty(k,v){this[k]=v}},listeners:{},offsetWidth:260,offsetHeight:90,
 setAttribute(k,v){this[k]=v},append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},addEventListener(k,f){this.listeners[k]=f},
 getBoundingClientRect(){return {left:180,top:200}}};
}
function runtime(src,codes,request){
 const c=vm.createContext({atob,document:{createElement:mk},window:{innerWidth:320},pointDialogRequest:request,readPointVisibilityCodes:async()=>codes.map(code=>code?{code,metres:1500,run}:null),MeteoFoxVisibility:{runLabel:()=>"GFS · RUN"}});
 vm.runInContext(part(src,'// BEGIN MF_CLOUD_PROFILE_V2C','async function convectionPair()'),c);
 vm.runInContext(part(src,src.includes('// BEGIN MF_VISIBILITY_V3D')?'// BEGIN MF_VISIBILITY_V3D':'const pointVisibilityLabels=','async function readPointVisibilityCodes('),c);
 vm.runInContext(part(src,src.includes('function createVisibilityV3dDetails(')?'function createVisibilityV3dDetails(':'async function fillPointMeteogramVisibility(','function readPointCloudProfile('),c);
 return vm.runInContext('fillPointMeteogramVisibility',c);
}
test('operational fill preserves established cell content, severity and widths; new detail opens only on interaction',async()=>{
 const codes=[1,2,3,4,5,6,7,0,null],point={lng:-9.25,lat:38.75};
 const kk=Math.round((point.lat-22.5)*4)*273+Math.round((point.lng+49)*4);
 const samples=codes.map((_,i)=>{const stamp=run+(9+3*i)*3600000,meta={run,stamp,k:kk};return {stamp,cloudV2Profile:{...s.cloudV2Profile,...meta,rh:[98,...s.cloudV2Profile.rh.slice(1)],t:[4,...s.cloudV2Profile.t.slice(1)]},cloudV2Rain:{...meta,value:0},fogV3dWind:{...meta,value:4},gfsCeiling:{feet:50,run:run+21600000,clear:false}};});
 const chart=()=>{const c=mk();c.cells=codes.map(mk);c.querySelectorAll=()=>c.cells;return c;};
 const b=chart();
 await runtime(next,codes,1)(b,samples,point,run,1);
 const expected=[['0–100 m','high',undefined],['100–500 m','high','5.5'],['500–1 000 m','high','6.5'],['1–5 km','moderate',undefined],['5–10 km',undefined,undefined],['10–20 km',undefined,undefined],['+20 km',undefined,undefined],['—',undefined,undefined],['—',undefined,undefined]];
 const display=c=>c.cells.map(x=>[x.textContent,x.dataset.severity,x.style['--point-visibility-width']]);
 assert.deepEqual(display(b),expected);assert.equal(b.children.length,1);
 const note=b.children[0];assert.equal(note.hidden,true);assert.match(b.cells[1].title,/compatíveis com nevoeiro/);assert.match(b.cells[3].title,/compatíveis com neblina/);assert.match(b.cells[7].title,/visibilidade indisponível/);
 for(const i of [4,5,6])assert.equal(b.cells[i].listeners.click,undefined);
 b.cells[1].listeners.click();assert.equal(note.hidden,false);assert.ok(parseFloat(note.style.left)+note.offsetWidth<=312);
 const event=key=>({key,preventDefault(){},stopPropagation(){}});
 b.cells[1].listeners.keydown(event('Escape'));assert.equal(note.hidden,true);
 b.cells[3].listeners.keydown(event('Enter'));assert.equal(note.hidden,false);
 b.listeners.scroll();assert.equal(note.hidden,true);
 b.cells[7].listeners.click();assert.equal(note.hidden,false);b.cells[7].listeners.blur();assert.equal(note.hidden,true);
 const stale=chart();await runtime(next,codes,2)(stale,samples,point,run,1);assert.equal(stale.children.length,0);assert.ok(stale.cells.every(c=>c.textContent==='—'));
 const outside=chart();await runtime(next,codes,1)(outside,samples,{lat:55,lng:2},run,1);assert.deepEqual(display(outside),expected);assert.equal(outside.children.length,0);
});
