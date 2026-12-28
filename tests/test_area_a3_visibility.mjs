import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(process.argv[2]||'mapa.html','utf8'),cards=readFileSync('meteofox_product_maps.js','utf8');
const run='2026-12-28T12:00:00Z';
const frames=Array.from({length:29},(_,i)=>{const step=9+i*3;return{step,file:'VIS_'+String(step).padStart(3,'0')+'.png',valid_utc:new Date(Date.parse(run)+step*3600000).toISOString(),sha256:'a'.repeat(64)}});
let fixture;
const loadCode=html.slice(html.indexOf('async function load(product){'),html.indexOf('let renderedFrame=null,renderedLocal=null;'));
const load=new Function('fetch','rasterProducts',loadCode+'\nreturn load;')(async()=>({ok:true,json:async()=>structuredClone(fixture)}),{visibility_ecmwf:'visibility_ecmwf_europe'});
const drawCode=cards.slice(cards.indexOf(' async function drawVisibility('),cards.indexOf(' // Match the projected plot'));
const draw=new Function('productsRoot','cached','checkCycle','Image','merc','west','east','south','north','width','height',drawCode+'\nreturn drawVisibility;')(()=>'/fixture/',async()=>fixture,(_idx,_run,step)=>frames.find(f=>f.step===step),class{width=2178;height=1904;async decode(){}},lat=>Math.asinh(Math.tan(lat*Math.PI/180)),-10,-6,36.9,42.2,400,530);
for(const [v,bounds] of [[2,[[25,-40],[50,0]]],[7,[[22.5,-49],[50.5,19]]],[8,[[22.5,-49],[65,25]]],[9,[[17,-49],[65,30]]]]){
 fixture={product:'medium-visibility',projection:'EPSG:3857',run_utc:run,directory:'202612281200-v'+v,bounds,frames};
 assert.deepEqual((await load('visibility_ecmwf')).bounds,bounds);
 let args;await draw({drawImage(...a){args=a}},run,9);
 assert(args.slice(1).every(Number.isFinite)&&args[3]>0&&args[4]>0);
}
fixture={...fixture,bounds:[[22.5,-49],[65,25]]};
await assert.rejects(load('visibility_ecmwf'));await assert.rejects(draw({drawImage(){}},run,9));
console.log('PASS: V2/V7/V8/V9 visibility manifests, maps and Area B crops; reject relabelled A2');
