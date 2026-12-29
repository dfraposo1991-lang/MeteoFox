import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const root=new URL('../',import.meta.url),read=n=>readFileSync(new URL(n,root),'utf8');
const sandbox={window:{}};vm.createContext(sandbox);vm.runInContext(read('meteofox_grid.js'),sandbox);
const grid=sandbox.window.MeteoFoxGrid;
const limits=[0.2,0.5,1,2,2.5,3,4,5,7,10,15,20,50];
const colors=['#48D0EF','#25B5EA','#168DD3','#19AAAA','#21A54A','#57B913','#9AD90B','#DBF000','#FFE324','#FF9D1C','#EF482C','#C8131C','#710A0C'];
const palette=colors.map(c=>parseInt(c.slice(1),16));
const anchors=[[.1,.005],[.2,.15],[.3,.25],[.35,.4],[.4,.6],[.5,.8],[50,.8]];
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);
for(const [v,a] of anchors)close(.8*grid.rainOpacityFactor(v),a);
for(const v of [-1,0,.0999,NaN,Infinity]){assert.equal(grid.rainOpacityFactor(v),0);assert.equal(grid.rainRgb(v,limits,palette),undefined);}
assert.equal(grid.rainRgb(.1,limits,palette),palette[0]);assert.equal(grid.rainRgb(.1999,limits,palette),palette[0]);
for(let i=0;i<limits.length;i++)assert.equal(grid.rainRgb(limits[i],limits,palette),palette[i]);
// Signed-off preview: blue dominates below 2 mm, G=B at the turquoise
// boundary, green dominates after it. Original colours precisely from 3 mm.
const oldLimits=[.2,.5,1,2,3,4,5,7,10,15,20,50];
const oldPalette=[0x48D0EF,0x17BCCC,0x19AA80,0x21A54A,0x57B913,0x9AD90B,0xDBF000,0xFFE324,0xFF9D1C,0xEF482C,0xC8131C,0x710A0C];
for(let i=100;i<2000;i++){
 const c=grid.rainRgb(i/1000,limits,palette);assert.ok((c&255)>=((c>>8)&255),'blue <2 mm: '+i);
}
assert.equal(grid.rainRgb(2,limits,palette),0x19AAAA);
for(let i=2001;i<3000;i++){
 const c=grid.rainRgb(i/1000,limits,palette);assert.ok(((c>>8)&255)>=(c&255),'green >2 mm: '+i);
}
for(let i=3000;i<=60000;i++)assert.equal(grid.rainRgb(i/1000,limits,palette),grid.rainRgb(i/1000,oldLimits,oldPalette),'unchanged >=3 mm');
for(const t of limits)assert.equal(grid.rainRgb(t-1e-8,limits,palette),grid.rainRgb(t+1e-8,limits,palette),'continuous at '+t);

assert.equal(grid.rainRgb(12.5,limits,palette),0xf77324,'V1 gradient also above 10 mm');
assert.equal(grid.rainRgb(99,limits,palette),palette.at(-1));
let prev=0;for(let i=0;i<=10000;i++){const a=grid.rainOpacityFactor(i/10000);assert.ok(a+1e-12>=prev&&a>=0&&a<=1);prev=a;}
// Validate the interpolated points against the PCHIP preview (not only the anchors).
for(const [v,a] of [[0.125, 0.04566246811224487], [0.25, 0.19494297719087636], [0.325, 0.313497899159664], [0.375, 0.5041208791208791], [0.45, 0.7262820512820511]])close(.8*grid.rainOpacityFactor(v),a);
const rows=[];for(let j=0;j<3;j++)for(let i=0;i<3;i++)rows.push({latitude:j,longitude:i});
const geometry={width:6,height:6,x:v=>v*3,y:v=>6-v*3};
const style={...grid.scale(limits,colors,'mm'),continuousRain:true};
function fake(background=[0,0,0,0]){const data=new Uint8ClampedArray(6*6*4);for(let i=0;i<data.length;i+=4)data.set(background,i);return {data,ctx:{getImageData(){return {data}},putImageData(im){assert.equal(im.data,data)}}};}
for(const model of ['ifs','aifs_single','gfs','icon_global'])for(const [value,expected] of [[.05,0],[.10001,Math.round(255*grid.rainOpacityFactor(.10001))],[.2,48],[.3,80],[.35,128],[.4,191],[.5,255],[1,255],[1.99,255],[2,255],[2.5,255],[3,255],[12.5,255]]){
 const canvas=fake();grid.drawField(canvas.ctx,rows,model,geometry,style,rows.map(()=>value),true,1);
 const px=[...canvas.data.slice(56,60)];assert.ok(Math.abs(px[3]-expected)<=1,`${model} ${value}: ${px} expected alpha ${expected}`);
 if(px[3])assert.equal((px[0]<<16)|(px[1]<<8)|px[2],grid.rainRgb(value,limits,palette),model+' colour');
 const chart=fake();grid.drawField(chart.ctx,rows,model,geometry,style,rows.map(()=>value),true,.8);
 assert.ok(Math.abs(chart.data[59]-Math.round(expected*.8))<=1,model+' product chart opacity');
}
// Existing background is composed instead of replaced, and missing values do not paint.
const b=fake([250,250,250,255]);grid.drawField(b.ctx,rows,'ifs',geometry,style,rows.map(()=>.2),true,.8);assert.ok(b.data[56]<250&&b.data[56]>200&&b.data[59]===255);
const n=fake();grid.drawField(n.ctx,rows,'ifs',geometry,style,rows.map(()=>NaN),true,1);assert.equal(n.data.some(Boolean),false);
// All real paths opted in, leaving other product paths and the Dot layer-opacity manager unchanged.
const map=read('mapa.html'),regional=read('meteofox_map_models.js'),lab=read('modelos-lab.js'),legacy=read('meteofox_product_maps.js');
// Match the actual production palette in all presentation paths; not just a
// separate fixture passed to a generic renderer.
for(const [name,source] of [['mapa',map],['regional',regional],['lab',lab],['legacy',legacy]]){
 const match=name==='mapa'?source.match(/rain:\{levels:(\[[^\]]+\]),colors:(\[[^\]]+\])/):source.match(/const RAIN_LIMITS=(\[[^\]]+\]);\s*const RAIN_COLORS=(\[[^\]]+\])/);
 assert.ok(match,name+' missing rain scale');
 assert.deepEqual(JSON.parse(match[1]),limits,name+' limits');
 assert.deepEqual(JSON.parse(match[2]),colors,name+' palette');
}

for(const s of [regional,lab])assert.ok(s.includes('rainScale.continuousRain=true'));
assert.ok(map.includes('rain?Math.round(255*window.MeteoFoxGrid.rainOpacityFactor(v)):255'));assert.ok(map.includes("rain?window.MeteoFoxGrid.rainRgb"));
assert.ok(legacy.includes('paintGustPixel(pixels.data,k,rgb,.8*window.MeteoFoxGrid.rainOpacityFactor(value))'));
assert.ok(map.includes('l.setOpacity(forecastOpacityValue(p))')&&regional.includes('modelOpacity(model,key)'));
assert.ok(lab.includes('product==="precipitation_total") ? .8 : 1'));
console.log('PASS rain V1b: full continuous palette; exact approved opacity anchors; monotone PCHIP; original colour at 0.1–0.2; 4 model samplers and both chart paths; no data changes; independent model opacity.');
