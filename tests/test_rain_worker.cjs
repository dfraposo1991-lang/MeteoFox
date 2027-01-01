const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('mapa.html','utf8');
const gridSource=fs.readFileSync('meteofox_grid.js','utf8');
const workerSource=fs.readFileSync('meteofox_rain_worker.js','utf8');
const scale={levels:[0.2,0.5,1,2,2.5,3,4,5,7,10,15,20,50],colors:['#48D0EF','#25B5EA','#168DD3','#19AAAA','#21A54A','#57B913','#9AD90B','#DBF000','#FFE324','#FF9D1C','#EF482C','#C8131C','#710A0C']};
function fakeCanvas(){
 const c={width:0,height:0};
 c.getContext=()=>({
  createImageData:(w,h)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}),
  putImageData:(im,left,top)=>{
   c.pixels??=new Uint8ClampedArray(c.width*c.height*4);
   for(let q=0;q<im.height;q++)c.pixels.set(im.data.subarray(q*im.width*4,(q+1)*im.width*4),((top+q)*c.width+left)*4);
  }
 });return c;
}
const reference=vm.createContext({document:{createElement:fakeCanvas},scales:{rain:scale},rasterCache:new Map(),cacheRaster:(k,r)=>r});
reference.window=reference;
vm.runInContext(gridSource,reference);
// Include the real scale selector used by makeRaster; its rain branch reads the fixture scale.
const scaleSelector=html.match(/const productScale=.*?;\n/);assert.ok(scaleSelector,'Missing production scale selector');
vm.runInContext(scaleSelector[0],reference);
vm.runInContext(html.slice(html.indexOf('function forecastGeometryKey('),html.indexOf('// The Play scheduler still prepares')),reference);
const worker=vm.createContext({});
worker.self=worker;
worker.importScripts=()=>vm.runInContext(gridSource,worker);
vm.runInContext(workerSource,worker);
function field(x,y,fn){return {x,y,rain:y.map((lat,j)=>x.map((lon,i)=>fn(i,j,lat,lon))),step:9,resolution:.25};}
const axis=(start,n,step)=>Array.from({length:n},(_,i)=>start+i*step);
const ax=axis(-49,273,.25),ay=axis(22.5,113,.25),bx=axis(-10,41,.1),by=axis(36.9,54,.1);
const patch=(i,j)=>((Math.sin(i*.08)+Math.cos(j*.12))>1.3?.5+20*Math.abs(Math.sin(i*.041)*Math.cos(j*.06)):.01);
const transition=field(ax,ay,(i,j)=>.1+3*(i+j)/(ax.length+ay.length));
const wet=field(ax,ay,(i,j)=>.1+50*(i+j)/(ax.length+ay.length));
const sparse=field(ax,ay,patch);
const dry=field(bx,by,()=>0);
const missing=field(bx,by,(i,j)=>((i+j)%3===0?null:.1+Math.sin(i*j)*.05));
const wide=field(axis(-49,317,.25),axis(17,193,.25),patch);
const boundary=field(ax,ay,(i,j)=>[.1-1.1e-10,.1-1e-10,.1,.2,.3,.35,.4,.5][(i+j)%8]);
for(const [name,f,b] of [['transition 0.1–3',transition,null],['sparse',sparse,null],['wet',wet,null],['wet+dry B',wet,dry],['sparse+missing B',sparse,missing],['threshold edges',boundary,null],['A3 sparse + B',wide,missing]]){
 const start=performance.now();
 const old=reference.makeRaster({run_utc:name},'rain',f,b,false).canvas.pixels;
 const legacyTime=performance.now()-start,begin=performance.now();
 const next=worker.nativeRainPixels({field:f,local:b,...scale});
 const workerTime=performance.now()-begin;
 assert.equal(Buffer.compare(Buffer.from(old.buffer),Buffer.from(next.buffer)),0,name+' raw RGBA mismatch');
 console.log(JSON.stringify({name,pixels:next.length/4,mismatch:0,legacyMs:Math.round(legacyTime),workerMs:Math.round(workerTime)}));
}

