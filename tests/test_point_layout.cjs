const assert=require('node:assert/strict'),fs=require('fs');
const s=fs.readFileSync('mapa.html','utf8'),start=s.indexOf('function mfForecastBoxLayout('),end=s.indexOf('function installForecastBoxPosition',start);
const layout=eval('('+s.slice(start,end).trim()+')');let tested=0;
for(const [W,H] of [[1440,840],[393,852],[852,393],[320,640]])for(const [w,h] of [[185,130],[250,180]])for(const [x,y] of [[1,1],[W-1,1],[W-1,H-1],[1,H-1],[W/2,1],[W/2,H-1],[W/2,H/2]]){
 const q=layout({x,y},{x:W,y:H},{x:w,y:h},8,22,{top:60,bottom:55});
 const l=x+q.dx,t=y+q.dy;assert(l>=7.99&&l+w<=W-7.99&&t>=7.99&&t+h<=H-7.99,JSON.stringify({W,H,w,h,x,y,q,l,t}));
 const tx=x+q.len*Math.cos(q.angle*Math.PI/180),ty=y+q.len*Math.sin(q.angle*Math.PI/180);
 assert(tx>=l-.001&&tx<=l+w+.001&&ty>=t-.001&&ty<=t+h+.001);
 assert(Math.min(Math.abs(tx-l),Math.abs(tx-l-w),Math.abs(ty-t),Math.abs(ty-t-h))<.001);
 tested++;
}
console.log('Point box layouts:',tested,'all inside viewport, leader exact');
let moved=0;
for(const [W,H] of [[1440,840],[393,852],[852,393],[320,640]])for(const [startX,startY] of [[.12,.5],[.85,.5],[.5,.1],[.5,.9]])for(const [endX,endY] of [[0,.5],[1,.5],[.5,0],[.5,1]]){
 let p={x:startX*W,y:startY*H},q=layout(p,{x:W,y:H},{x:185,y:130},8,22,{top:60,bottom:55});
 const side=q.side;let old={x:p.x+q.dx,y:p.y+q.dy};
 for(let i=1;i<=100;i++){
   const next={x:(startX+(endX-startX)*i/100)*W,y:(startY+(endY-startY)*i/100)*H};
   q=layout(next,{x:W,y:H},{x:185,y:130},8,22,{top:60,bottom:55},side);
   const a={x:next.x+q.dx,y:next.y+q.dy};
   assert.equal(q.side,side);assert(a.x>=7.99&&a.x+185<=W-7.99&&a.y>=7.99&&a.y+130<=H-7.99);
   assert(Math.hypot(a.x-old.x,a.y-old.y)<=Math.hypot(next.x-p.x,next.y-p.y)+.001);
   old=a;p=next;moved++;
 }
}
console.log('Continuous locked-side drag samples:',moved,'no jumps or clipped boxes');

// Point-only ICON sampler must match the raster sample bit-for-bit.
const vm=require("node:vm");
const context={window:{}};vm.createContext(context);vm.runInContext(fs.readFileSync('meteofox_grid.js','utf8'),context);
const grid=context.window.MeteoFoxGrid;
const rows=Array.from({length:2200},(_,i)=>({latitude:36.8+Math.floor(i/55)*.14+Math.sin(i)*.008,longitude:-10+(i%55)*.075+Math.cos(i)*.008}));
const geo={width:240,height:320,x:x=>(x+10)*60,y:y=>(42.5-y)*56};
const values=rows.map((_,i)=>Math.sin(i)*30+40);
const compare=(rows,values,geo)=>{
 const before=performance.now();const wide=grid.iconSampler(rows,values,geo);const a=performance.now()-before;
 const next=performance.now();const point=grid.iconPointSampler(rows,values,geo);const b=performance.now()-next;
 let checked=0;
 for(let row=0;row<geo.height;row+=3)for(let col=0;col<geo.width;col+=3){
  assert.ok(Object.is(wide(col,row),point(col,row)),[col,row,wide(col,row),point(col,row)].join(' '));checked++;
 }
 return {checked,fullSetup:a,pointSetup:b};
};
console.log(compare(rows,values,geo));
console.log(compare(rows.map(r=>({...r})),values.map(v=>v+3),geo));
console.log(compare(rows,values,{...geo,width:82,height:100}));
console.log(compare(rows,values.map((v,i)=>i%17===0?NaN:v),geo));
// Exact cell centers and ties.
const tieRows=[{latitude:1,longitude:1},{latitude:1,longitude:0},{latitude:0,longitude:0},{latitude:0,longitude:1},{latitude:2,longitude:2},{latitude:1,longitude:2}];
console.log(compare(tieRows,[1,2,3,4,5,6],{width:3,height:3,x:x=>x+.5,y:y=>y+.5}));

// The forecast box has a neutral visibility label in both locales, while
// preserving data and validity from the official GFS source.
const visibilityStart=s.indexOf('function forecastVisibilityRow(');
const visibilityEnd=s.indexOf('function forecastCeilingRow(',visibilityStart);
const visibility=vm.runInNewContext('('+s.slice(visibilityStart,visibilityEnd).trim()+')',{
 forecastPointVisibility:()=>({run:0,metres:13000,code:'x'}),
 pointVisibilityLabels:{x:'10 km+'},MeteoFoxVisibility:{runLabel:()=> 'GFS · RUN 2026-12-31 06Z'}
});
for(const english of [false,true]){
 const row=visibility(null,english);
 assert.equal(row[0],english?'Visibility':'Visibilidade');
 assert.equal(row[1],'10 km+');assert.equal(row[3],'RUN 2026-12-31 06Z · 13000 m');
}

// Default rainfall selection must preserve explicit manual choices.
{
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('mapa.html','utf8');
const range=html.slice(html.indexOf('async function select('),html.indexOf('let keyboardOwner='));
const f=Object.fromEntries(['rain','snow','tcucb','gust','thetae'].map((p,i)=>[p,{run_utc:'2026-12-31T00:00:00Z',frames:Array.from({length:p==='rain'?29:p==='tcucb'?14:16},(_,i)=>({step:i*3+9}))}]));
const ctx={window:{wxHandle:()=>false,wxNativeStamp:()=>null},scales:f,selectionSequence:0,drawSequence:0,selectedProducts:new Map(),multiLayers:new Map(),incompatibleForecasts:{},stackOrder:['thetae','rain','snow','tcucb','gust'],stop:()=>{},productNames:{rain:'Rain',snow:'Snow',tcucb:'Thunder'},sat:null,grid:null,mode:'',time:{},valid:{},warningsOn:false,forecastOpacityFocus:null,gustFrame:null,gustLocal:null,
 syncForecastChecks:()=>{},forecastStatus:()=>{},removeMulti:()=>{},syncForecastOpacity:()=>{},refreshForecastLegend:()=>{},activeForecastViewport:()=>{},updateAnimatedWind:()=>{},syncUnified:()=>{},draw:()=>{},forecastPoint:null,pointObservationActive:()=>false,frameStamp:(d,x)=>Date.parse(d.run_utc)+x.step*3600000,el:()=>({querySelector:()=>null}),load:async p=>f[p]};
vm.createContext(ctx);vm.runInContext(range,ctx);const keys=()=>[...ctx.selectedProducts.keys()];
(async()=>{
 await ctx.select('rain',null,true);
 assert.deepEqual(keys(),['snow','tcucb','rain']);assert.equal(ctx.mode,'rain');assert.equal(ctx.time.max,28);
 await ctx.select('snow');assert.deepEqual(keys(),['tcucb','rain']);assert.equal(ctx.mode,'rain');
 await ctx.select('tcucb');assert.deepEqual(keys(),['rain']);assert.equal(ctx.time.max,28);
 await ctx.select('rain');assert.deepEqual(keys(),[]);
 await ctx.select('rain');assert.deepEqual(keys(),['rain'],'restore must respect choice');
 await ctx.select('snow');assert.deepEqual(keys(),['snow','rain']);assert.equal(ctx.time.max,28);
 ctx.selectedProducts.clear();ctx.load=async p=>p==='snow'?Promise.reject(Error('missing')):f[p];
 await ctx.select('rain',null,true);assert.deepEqual(keys(),['tcucb','rain']);assert.equal(ctx.time.max,28);
 ctx.selectedProducts.clear();ctx.load=async p=>p==='rain'?Promise.reject(Error('missing')):f[p];
 await ctx.select('rain',null,true);assert.deepEqual(keys(),[]);
 ctx.selectedProducts.clear();ctx.window.wxHandle=()=>true;await ctx.select('rain',null,true);assert.deepEqual(keys(),[]);
 console.log('Default precipitation companions, manual toggle, restoration, missing data and regional delegation passed');
})().catch(err=>{console.error(err);process.exit(1)});

}
