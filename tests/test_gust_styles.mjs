import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const root=new URL('../',import.meta.url);
const read=name=>readFileSync(new URL(name,root),'utf8');
const sandbox={window:{}};vm.createContext(sandbox);vm.runInContext(read('meteofox_grid.js'),sandbox);
const grid=sandbox.window.MeteoFoxGrid;
const limits=[22,23,24,25,26,28,30,32,34,36,38,40,45,50,55,60,70,80,90,100];
const colors=['#E4D88B','#E9D061','#E9C542','#F0BB1E','#F2D5D5','#E9A1A1','#EE7272','#FF4B4B','#FF2020','#D3B5E1','#C08ED4','#A567B6','#82428F','#C59A46','#B3822C','#996200','#7F5200','#B6B6B6','#9E9E9E','#7C7C7C'];
const palette=colors.map(x=>parseInt(x.slice(1),16));
assert.equal(grid.gustRgb(21.999,limits,palette),undefined);assert.equal(grid.gustRgb(NaN,limits,palette),undefined);assert.equal(grid.gustRgb(150,limits,palette),palette.at(-1));
for(let i=0;i<limits.length;i++)assert.equal(grid.gustRgb(limits[i],limits,palette),palette[i]);
assert.equal(grid.gustRgb(31,limits,palette),0xf75f5f); // 30 and 32 kt midpoint, rounded RGB
const rgba=rgb=>[rgb>>16,(rgb>>8)&255,rgb&255];
function fake(width,height,background=[0,0,0,0]){
 const pixels=new Uint8ClampedArray(width*height*4);for(let i=0;i<pixels.length;i+=4)pixels.set(background,i);
 const calls=[];
 const ctx={getImageData(){return {data:pixels}},putImageData(image){assert.equal(image.data,pixels)},save(){},restore(){},beginPath(){},moveTo(x,y){calls.push(['move',x,y])},lineTo(x,y){calls.push(['line',x,y])},stroke(){calls.push(['stroke',this.strokeStyle])},translate(x,y){calls.push(['translate',x,y])},rotate(){},strokeText(){},fillText(t){calls.push(['text',t,this.fillStyle])},fill(){throw Error('Gust contour must not fill')},fillRect(){throw Error('Gust contour must not fill')}};
 return {ctx,pixels,calls};
}
const rows=[];for(let j=0;j<3;j++)for(let i=0;i<3;i++)rows.push({latitude:j,longitude:i});
const geometry={width:6,height:6,x:v=>v*3,y:v=>6-v*3};
const gust={...grid.scale(limits,colors,'kt'),continuousGust:true};
for(const model of ['ifs','aifs_single','gfs','icon_global']){
 for(const opacity of [1,.8]){
  const {ctx,pixels}=fake(6,6);
  grid.drawField(ctx,rows,model,geometry,gust,rows.map(()=>31),true,opacity);
  const valid=[];for(let i=0;i<pixels.length;i+=4)if(pixels[i+3])valid.push([...pixels.slice(i,i+4)]);
  assert.ok(valid.length,model);for(const pixel of valid)assert.deepEqual(pixel,[...rgba(grid.gustRgb(31,limits,palette)),Math.round(opacity*255)],model);
 }
 const {ctx,pixels}=fake(6,6);
 grid.drawField(ctx,rows,model,geometry,gust,rows.map(()=>21),true);
 assert.equal(pixels.some(Boolean),false,model+' below 22 kt remains clear');
}
const p=new Uint8ClampedArray([250,250,250,255]);grid.paintGustPixel(p,0,palette[0],.8);assert.deepEqual([...p],[232,223,161,255]);
// Products retains the low-gust scale (no 22 kt truncation) with unchanged reference colours.
const productSource=read('modelos-lab.js');const chartSource=read('meteofox_product_maps.js');
const getArray=(source,name)=>JSON.parse(source.match(new RegExp('const '+name+'=(\\[[^;]+\\]);'))[1]);
const productLimits=getArray(productSource,'GUST_LIMITS'),productColors=getArray(productSource,'GUST_COLORS');
assert.equal(productLimits[0],0);assert.deepEqual(productLimits.slice(-limits.length),limits);assert.deepEqual(productColors.slice(-colors.length),colors);
assert.deepEqual(getArray(chartSource,'GUST_LIMITS'),productLimits);assert.deepEqual(getArray(chartSource,'GUST_COLORS'),productColors);
const chartColors={...grid.scale(productLimits,productColors,'kt'),continuousGust:true};
const chart=fake(6,6,[250,250,250,255]);grid.drawField(chart.ctx,rows,'ifs',geometry,chartColors,rows.map(()=>11),true,.8);assert.notDeepEqual([...chart.pixels.slice(4*14,4*15)],[250,250,250,255]);
// Non-gust colour classes and alpha remain as before; no interpolation of rain.
const rain=fake(6,6);grid.drawField(rain.ctx,rows,'ifs',geometry,grid.scale([0.2,0.5,1,2],['#48D0EF','#17BCCC','#19AA80','#21A54A'],'mm'),rows.map(()=>1.5),true,.8);assert.deepEqual([...rain.pixels.slice(4*14,4*15)],[25,170,128,255]);
const cloud=fake(6,6);grid.drawField(cloud.ctx,rows,'ifs',geometry,grid.cloudScale('tcc'),rows.map(()=>10),true,.8);assert.equal(cloud.pixels[4*14+3],102);
// True scalar contours: one continuous line per intersected level, no fill, no
// connections across an invalid row, nothing for uniform or below-threshold fields.
const w=120,h=90;const scalar=Float32Array.from({length:w*h},(_,i)=>20+40*(i%w)/(w-1));
let paths=grid.gustContourPaths(scalar,w,h,limits,2);
for(const q of [22,25,30,36,40,45,50,60]){
 if(q===60)continue;const line=paths.get(q);assert.equal(line.length,1,`joined ${q} kt`);assert.ok(line[0].length>20);
 for(const point of line[0])assert.ok(point.x>=0&&point.x<=w&&point.y>=0&&point.y<=h);
}
const missing=scalar.slice();missing.fill(NaN,w*42,w*48);paths=grid.gustContourPaths(missing,w,h,limits,2);assert.equal(paths.get(30).length,2,'no joining across missing values');
assert.equal([...grid.gustContourPaths(new Float32Array(w*h).fill(33),w,h,limits).values()].flat().length,0);
const draw=fake(w,h);grid.drawGustContours(draw.ctx,scalar,w,h,limits,colors);assert.ok(draw.calls.some(c=>c[0]==='stroke'&&c[1]==='#F0BB1E'));assert.equal(draw.pixels.some(Boolean),false);
// Both interactive paths opt in; all existing wind-barb code remains present.
const map=read('mapa.html'),regional=read('meteofox_map_models.js');
assert.ok(map.includes('DEFAULT_FORECAST_OPACITY=.8'));assert.ok(map.includes('l.setOpacity(forecastOpacityValue(p))'));assert.ok(map.includes('drawGustContours(ctx,gustValues'));assert.ok(map.includes("p==='gust'?selectedProducts.size>1"));assert.ok(map.includes('refreshBarbs();'));
assert.ok(regional.includes('gustScale.continuousGust=true'));assert.ok(regional.includes('refreshRegionalBarbs()'));assert.ok(regional.includes('modelOpacity(model,key)'));
assert.ok(productSource.includes('gustScale.continuousGust=true'));assert.ok(productSource.includes('if(wind||combined)drawWind('));assert.ok(chartSource.includes('paintGustPixel(pixels.data,k,rgb,.8)'));
console.log('PASS gust V1: exact thresholds and original palettes; 4 model samplers; product/interactive opacity; no-fill joined contours; missing data; rain/cloud regression; barbs and renderer wiring.');
