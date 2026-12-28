const fs=require('node:fs'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const before=process.argv[2]||'/tmp/mf-area-integrate/dense-before';
const grid=file=>{const w={};new Function('window',fs.readFileSync(file,'utf8'))(w);return w.MeteoFoxGrid;};
function worker(dir){const g=grid(dir+'/meteofox_grid.js'),self={MeteoFoxGrid:g};return new Function('self','window','MeteoFoxGrid','importScripts',fs.readFileSync(dir+'/meteofox_forecast_worker.js','utf8')+'\nreturn regionalRaster;')(self,self,g,()=>{})}
const original=worker(before),packed=worker('.');
const limits=[.2,.5,1,2,3,4,5,7,10,15,20,50],colors=['#48D0EF','#17BCCC','#19AA80','#21A54A','#57B913','#9AD90B','#DBF000','#FFE324','#FF9D1C','#EF482C','#C8131C','#710A0C'];
const palette={limits,colors,units:'mm',continuousRain:true},merc=lat=>Math.asinh(Math.tan(lat*Math.PI/180));
let n=0;
for(const [south,north,east] of [[22.5,50.5,19],[22.5,65,25],[17,65,30]]){
 const bounds=[[south,-49],[north,east]],width=2040,height=Math.round(width*(merc(north)-merc(south))*180/Math.PI/(east+49));
 const rows=[];
 for(let latitude=south-.5,j=0;latitude<=north+.5;latitude+=.118,j++){
  const delta=.118/Math.cos(latitude*Math.PI/180);
  for(let longitude=-49.5+(j%2)*delta*.5;longitude<=east+.5;longitude+=delta)rows.push({latitude,longitude});
 }
 const args={model:'icon_global',bounds,width,height,colors:palette,iconRainWidth:1020};
 let aBuf,bBuf;
 for(let f=0;f<3;f++){
  // Also alter mesh ordering at the third frame to disallow stale weights.
  if(f===2)[rows[1000],rows[1001]]=[rows[1001],rows[1000]];
  const values=rows.map(({latitude,longitude},i)=>f===1&&i%199===0?NaN:Math.max(0,40*Math.sin(longitude*.27+f*.3)**2+15*Math.cos(latitude*.43)-10));
  const coords=Float64Array.from(rows.flatMap(r=>[r.latitude,r.longitude]));
  const t=performance.now();aBuf=original({...args,rows,values,reuse:aBuf}).pixels;const prev=performance.now()-t;
  const t2=performance.now();bBuf=packed({...args,iconCoordinates:coords,values:Float64Array.from(values),reuse:bBuf}).pixels;const after=performance.now()-t2;
  assert.ok(Buffer.from(aBuf).equals(Buffer.from(bBuf)),'dense RGBA differs');
  n+=width*height;console.log('dense',rows.length,f,width*height,'exact',Math.round(prev),Math.round(after),'ms');
 }
}
console.log('Total equal pixels',n);
