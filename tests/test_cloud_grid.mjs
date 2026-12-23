import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const window={};
runInNewContext(read('meteofox_grid.js'),{window});
const grid=window.MeteoFoxGrid;
const geometry={width:3,height:2,x:n=>n+.5,y:n=>n+.5};
const rows=[0,1].flatMap(latitude=>[0,1,2].map(longitude=>({latitude,longitude})));
function pixels(key,opacity){
 const data=new Uint8ClampedArray(24);
 const ctx={getImageData:()=>({data}),putImageData(){}};
 grid.drawField(ctx,rows,'gfs',geometry,grid.cloudScale(key),[0,10,20,50,100,NaN],true,opacity);
 return data;
}
const colors=new Set();
for(const [key,product] of Object.entries(grid.names)){
 assert.equal(grid.cloudScale(key),grid.cloudScale(product));
 const original=pixels(key,1), expected=original.map((v,i)=>i%4===3?Math.round(v*.8):v);
 assert.deepEqual(pixels(product,grid.cloudOpacity),expected);
 assert.deepEqual([...original.filter((_,i)=>i%4===3)],[0,128,255,255,255,0]);
 colors.add(original.slice(16,19).join());
}
assert.equal(colors.size,4);
for(const [file,script] of [['mapa.html','meteofox_map_models.js'],['modelos-lab.html','modelos-lab.js']]){
 const html=read(file);
 assert.ok(html.includes('meteofox_grid.js')&&html.indexOf('meteofox_grid.js')<html.indexOf(script));
 assert.ok(read(script).includes('MeteoFoxGrid.drawField'));
}
console.log('PASS: all four cloud layers share scales, interpolation and effective opacity');
const {ifsField}=await import('data:text/javascript;base64,'+Buffer.from(read('meteofox_model_sources.js')).toString('base64'));
const run=Date.parse('2026-12-22T06:00:00Z');
const ifs={run,cycle:'2026-12-22T06Z',steps:{valid:{lead_hours:9}}};
const frame={step:9,resolution:.25,valid_utc:new Date(run+9*3600000).toISOString(),
 x:[-14,-9,-8],y:[39,40],tcc:[[2,13,70],[1,70,100]]};
let calls=0;
globalThis.fetch=async url=>{
 assert.match(url,/forecast_A_cloud_rgb_009/);
 return {ok:true,json:async()=>({run_utc:new Date(++calls===1?run-21600000:run).toISOString(),frame})};
};
const total=ifsField(ifs,'cloud_total','valid');
await assert.rejects(total.rows(),/ciclo diferente/);
assert.deepEqual((await total.rows()).map(row=>row.value),[13,70,70,100]);
await total.rows();
assert.equal(calls,2);

// Native 3x2 ICON mesh, rendered at twice the resolution. Interpolate mm, not RGB.
const raster={width:6,height:4,x:n=>2*n+1,y:n=>2*n+1,iconRainWidth:3};
const pixelsA=new Uint8ClampedArray(6*4*4);
const ctx={getImageData:()=>({data:pixelsA}),putImageData(){}};
const rain=grid.scale([0.2,1,2],['#010000','#020000','#030000'],'mm');
grid.drawField(ctx,rows,'icon_global',raster,rain,[0,2,2,0,2,2],true);
assert.deepEqual([...pixelsA.filter((_,i)=>i%4===0)],Array(4).fill([0,1,2,2,2,3]).flat());
grid.drawField(ctx,rows,'icon_global',raster,rain,rows.map(()=>1),true);
assert.ok(pixelsA.every((n,i)=>i%4!==0||n===2));
