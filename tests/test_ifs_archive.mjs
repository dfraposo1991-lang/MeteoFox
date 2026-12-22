import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source = await readFile(new URL('../meteofox_model_sources.js', import.meta.url), 'utf8');
const {loadModels, ifsField} = await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const run = Date.parse('2026-12-21T06:00:00Z');
const steps = Array.from({length:16},(_,i)=>9+3*i);
const manifest = {schema:2, area:'B',resolution:.1,complete_products:true, directory:'2026122106', cycle_utc:new Date(run).toISOString(),steps};
function index(product, cycle=run){return {run_utc:new Date(cycle).toISOString(),frames:steps.map(step=>({step,file:`forecast_B_${product}_${String(step).padStart(3,'0')}.json`,valid_utc:new Date(cycle+step*3600000).toISOString()}))};}
const requested=[];
let rootCycle=null; let badArchive=false; let partial=false;
globalThis.fetch=async url=>{
 requested.push(url);
 const response=body=>({ok: true,json:async()=>body});
 const missing={ok:false,status:404};
 if(url.includes('matching-refs')) return response([]);
 if(url==='./produtos_area_b/manifest.json') return response(manifest);
 const m=url.match(/forecast_B_(rain|gust|cloud_rgb)_index\.json$/);
 if(m){
  if(url.startsWith('./produtos_area_b/')){if(badArchive) return response(index(m[1],run-6*3600000)); if(m[1]==='cloud_rgb') return missing; return response(index(m[1]));}
  if(rootCycle){const data=index(m[1],rootCycle);if(partial) data.frames.pop();return response(data);}
  return missing;
 }
 if(url.includes('/forecast_B_rain_009.json?')) return response({run_utc:new Date(run).toISOString(),frame:{step:9,resolution:.1,valid_utc:new Date(run+9*3600000).toISOString(),x:[-10],y:[37],rain:[[4]]}});
 return missing;
};
let models=await loadModels();assert.equal(models.ifs.cycle,'2026-12-21T06Z');assert.equal(models.ifs.regionalSteps.size,16);
let field=ifsField(models.ifs,'precipitation_total','2026-12-21T15Z');assert.equal((await field.rows())[0].value,4); assert(requested.some(url=>url.includes('produtos_area_b/2026122106/forecast_B_rain_009.json')));
assert.equal(ifsField(models.ifs,'cloud_low','2026-12-21T15Z'),null);
rootCycle=run+6*3600000;models=await loadModels();assert.equal(models.ifs.cycle,'2026-12-21T12Z');assert.equal(models.ifs.regionalSteps.size,0);
partial=true;models=await loadModels();assert.equal(models.ifs.cycle,'2026-12-21T06Z');
badArchive=true;rootCycle=null;models=await loadModels();assert.equal(models.ifs.cycle,undefined);
console.log('PASS: archive fallback, validated 16 steps, no mixed cycles, newest complete cycle, bad archive rejected');

// An open map must retry B after publishing A, including a stale previous run.
{
 const html = await readFile(new URL('../mapa.html',import.meta.url),'utf8');
 const block = html.slice(html.indexOf('const localIndexes='),html.indexOf('const ForecastCanvas='));
 let expire, calls=0;
 const frame={resolution:.1,x:[1,2],y:[1,2],rain:[[1,2],[3,4]]};
 const local = Function('fetch','setTimeout','ensureFrame',block+';return localFrame')(
   async ()=>({ok:true,json:async()=>index('rain',++calls===1?run-21600000:run)}),
   (fn,ms)=>{assert.equal(ms,60000);expire=fn;},async()=>frame);
 const a=index('rain');
 assert.deepEqual(await Promise.all(steps.map(step=>local(a,'rain',step))),steps.map(()=>null));
 assert.equal(calls,1);
 expire();
 assert.equal(await local(a,'rain',9),frame);
 assert.equal(await local(a,'rain',54),frame);
 assert.equal(await local(a,'rain',57),null);
 assert.equal(calls,2);
}
