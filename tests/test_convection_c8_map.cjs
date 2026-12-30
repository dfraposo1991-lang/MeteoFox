/* Test the actual map decoder and C2 raster functions, without live data. */
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const path=require('path'),root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'mapa.html'),'utf8');
const code=fs.readFileSync(path.join(root,'meteofox_forecast_worker.js'),'utf8');
const ini={console,importScripts:()=>{},self:{},window:{MeteoFoxGrid:{}},Uint8Array,Uint32Array,Uint8ClampedArray,Float64Array,Int32Array,Float32Array,ArrayBuffer,atob};
const worker=vm.createContext(ini);vm.runInContext(code,worker);
const start=html.indexOf('function makeRaster(d,mode,f,local,outline){'),end=html.indexOf('// The Play scheduler',start);
const scales={k_index:{levels:[25,45,65,85],colors:['#f5e44d','#f6a13b','#e33e36','#a32dbe']},tcucb:{levels:[25,45,65,85],colors:['#f5e44d','#f6a13b','#e33e36','#a32dbe']}};
const scaleNew={levels:[20,25,45,65,85],colors:['#4ab1aa',...scales.k_index.colors]};
const fakeCtx={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(im){this.last=im;}};
const raster=vm.createContext({...ini,document:{createElement:()=>({getContext:()=>fakeCtx})},productScale:(p,c8)=>p==='k_index'&&c8?scaleNew:scales[p],rasterCache:new Map(),cacheRaster:(k,v)=>v,forecastGeometryKey:()=>'',cloudMask:[]});
vm.runInContext(html.slice(start,end),raster);
const decoderSource=html.slice(html.indexOf('function decodeC8Map('),html.indexOf('async function convectionMapData('));
const decoder=vm.createContext(ini);vm.runInContext(decoderSource,decoder);
const x=[-10,-9.75,-9.5],y=[40,40.25,40.5],k_index=[[0,10,50],[0,20,50],[0,10,50]],weak=[[0,22,50],[0,25,50],[0,23,50]], run='2026-12-30T00:00:00+00:00',runs={ifs:run,gfs:run,icon:run},bounds=[-10,-9.5,40,40.5], models=['ifs','gfs','icon'];
const frame={x,y,step:12,k_index,tcucb:k_index};
const base={frames:[frame],run_utc:run,runs:Object.values(runs).map(Date.parse),cohort:{run_utc:run,runs,bounds,models}};
const payload={version:1,base_version:26,run_utc:run,runs,bounds,models,frames:[{step:12,k_index:Buffer.from(weak.flat()).toString('base64')}]};
decoder.base=base;decoder.payload=payload;
const decoded=vm.runInContext('decodeC8Map(payload,base)',decoder);
assert.deepEqual(JSON.parse(JSON.stringify(decoded.frames[0].k_index)),weak);
assert.equal(base.frames[0].k_index[0][1],10);assert.equal(base.frames[0].tcucb[0][1],10);
for(const invalid of [{...payload,run_utc:'2026-12-30T06:00:00+00:00'},{...payload,frames:[{step:15,k_index:payload.frames[0].k_index}]},{...payload,frames:[{step:12,k_index:Buffer.from([0,44,51,0,25,50,0,23,50]).toString('base64')}]}]){
 decoder.payload=invalid;assert.throws(()=>vm.runInContext('decodeC8Map(payload,base)',decoder));
}
// Worker and no-worker renderer must generate exactly the same interpolated raster.
const f=decoded.frames[0];worker.args={f,mode:'k_index',outline:false,z:scaleNew};
const raw=vm.runInContext('nativeRaster(args).pixels',worker);
raster.args={d:decoded,f};vm.runInContext("makeRaster(args.d,'k_index',args.f,null,false)",raster);
const a=new Uint8ClampedArray(raw);assert(Buffer.from(a).equals(Buffer.from(fakeCtx.last.data)));
const get=(x,y)=>Array.from(a.slice((y*2400+x)*4,(y*2400+x)*4+4));
assert.equal(get(30,900)[3],0);
let weakCount=0,moderateCount=0;
for(let i=0;i<2400;i++){
 const c=get(i,900);
 if(c.join(',')==='74,177,170,255')weakCount++;
 if(c.join(',')==='245,228,77,255')moderateCount++;
}
assert(weakCount>0&&moderateCount>0);
console.log('C8 decoder: exact cohort, rejection of changed elevated values, transparency <20, smooth interpolated boundaries, worker=fallback.');
