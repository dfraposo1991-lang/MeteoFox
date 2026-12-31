// Shared percentage scales and geographic interpolation for both interactive maps.
// Background rendering uses meteofox_forecast_worker.js; the synchronous renderer remains the fallback.
window.MeteoFoxGrid=(()=>{
const cloudOpacity=.8;
// Continuous RGB dominance, not an inference of vertical cloud overlap.
// Keep the original seven colours as exact anchors at pure/equal mixtures.
const cloudCompositeColors=['','#FFD64E','#FFAEE6','#FF851D','#FFF8DF','#FFBA00','#AD5CFF','#646B73'];
const compositePalette=cloudCompositeColors.map(c=>parseInt(c.slice(1),16));
const compositeR=compositePalette.map(c=>c>>16&255),compositeG=compositePalette.map(c=>c>>8&255),compositeB=compositePalette.map(c=>c&255);
// Small lazy ratio tables, shared for all forecast frames. The 1/256
// ratio quantisation is below the precision of the displayed colours.
const CLOUD_MIX_STEPS=256,CLOUD_MIX_STRIDE=257;
let cloudMixTables;
function getCloudMixTables(){
 if(cloudMixTables)return cloudMixTables;
 const result=[];
 for(const [pure,pair] of [[1,3],[1,5],[2,3],[2,6],[4,5],[4,6]]){
  const table=new Uint32Array(CLOUD_MIX_STRIDE*CLOUD_MIX_STRIDE);
  for(let second=0;second<=CLOUD_MIX_STEPS;second++)for(let third=0;third<=second;third++){
   const a=(CLOUD_MIX_STEPS-second)/CLOUD_MIX_STEPS,b=(second-third)/CLOUD_MIX_STEPS,c=third/CLOUD_MIX_STEPS;
   table[second*CLOUD_MIX_STRIDE+third]=(Math.round(a*compositeR[pure]+b*compositeR[pair]+c*100)<<16)|
      (Math.round(a*compositeG[pure]+b*compositeG[pair]+c*107)<<8)|Math.round(a*compositeB[pure]+b*compositeB[pair]+c*115);
  }
  result.push(table);
 }
 return cloudMixTables=result;
}
function cloudCompositeRgb(l,m,h){
 let top,second,third,index;
 if(l>=m){
  if(m>=h){top=l;second=m;third=h;index=0;}
  else if(l>=h){top=l;second=h;third=m;index=1;}
  else{top=h;second=l;third=m;index=4;}
 }else{
  if(l>=h){top=m;second=l;third=h;index=2;}
  else if(m>=h){top=m;second=h;third=l;index=3;}
  else{top=h;second=m;third=l;index=5;}
 }
 if(top===0)return 0;
 const ratio=CLOUD_MIX_STEPS/top;
 return (cloudMixTables||getCloudMixTables())[index][((second*ratio+.5)|0)*CLOUD_MIX_STRIDE+((third*ratio+.5)|0)];
}

const names={lcc:'cloud_low',mcc:'cloud_medium',hcc:'cloud_high',tcc:'cloud_total'};
const CLOUD_LIMITS=[0,20,40,60,80,100];
const CLOUD_COLORS=["#f5f8fa","#cbdae6","#9eb9ce","#7896b3","#507395","#31516f"];
function scale(limits,colors,units){
 return {limits,colors,units,labels:limits.map(n=>String(n).replace(".",","))};
}
const cloudScales={
 lcc:scale(CLOUD_LIMITS,["#fff5ce","#fff5ce","#ffeaa0","#FFD64E","#d5a91c","#967000"],"%"),
 mcc:scale(CLOUD_LIMITS,["#fff0fa","#fff0fa","#ffd5f0","#FFAEE6","#d87bbd","#a4478a"],"%"),
 hcc:scale(CLOUD_LIMITS,["#FFF8DF","#FFF8DF","#eee7d0","#d3cbb6","#b2aa95","#8d8572"],"%"),
 tcc:scale(CLOUD_LIMITS,CLOUD_COLORS,"%")
};
const byProduct=Object.fromEntries(Object.entries(names).map(([key,id])=>[id,cloudScales[key]]));
function gridAxis(positions, project, size, edgeCells){
 const coordinates=positions.map(project);
 const spacing=Math.min(...positions.slice(1).map((value,index)=>Math.abs(value-positions[index])));
 const direction=Math.sign(coordinates.at(-1)-coordinates[0]);
 const first=coordinates[0]*direction,last=coordinates.at(-1)*direction;
 const before=Math.abs(project(positions[0]-spacing*edgeCells)-coordinates[0]);
 const after=Math.abs(project(positions.at(-1)+spacing*edgeCells)-coordinates.at(-1));
 return Array.from({length:size},(_,pixel)=>{
  const center=(pixel+.5)*direction;
  if(center<first-before||center>last+after)return null;
  if(center<=first)return [0,0,0];
  if(center>=last)return [positions.length-1,positions.length-1,0];
  const upper=coordinates.findIndex(position=>position*direction>=center);
  const lower=upper-1;
  if(Math.abs(positions[upper]-positions[lower])>spacing+1e-6)return null;
  return [lower,upper,(pixel+.5-coordinates[lower])/(coordinates[upper]-coordinates[lower])];
 });
}

function regularSampler(rows,values,{x,y,width,height},edgeCells,fast=false){
 const longitudes=[...new Set(rows.map(row=>row.longitude).filter(Number.isFinite))].sort((a,b)=>a-b);
 const latitudes=[...new Set(rows.map(row=>row.latitude).filter(Number.isFinite))].sort((a,b)=>a-b);
 if(longitudes.length<2||latitudes.length<2)return ()=>NaN;
 const columns=new Map(longitudes.map((lon,i)=>[lon,i]));
 const lines=new Map(latitudes.map((lat,i)=>[lat,i]));
 const stride=longitudes.length;
 const grid=new Float64Array(stride*latitudes.length).fill(NaN);
 rows.forEach((row,i)=>{
  grid[lines.get(row.latitude)*stride+columns.get(row.longitude)]=values[i];
 });
 const across=gridAxis(longitudes,x,width,edgeCells);
 const down=gridAxis(latitudes,y,height,edgeCells);
 const mix=(a,b,fraction)=>fraction===0?a:fraction===1?b:a+(b-a)*fraction;
 if(fast){
  const cache=new Map();
  const row=source=>{
   if(cache.has(source))return cache.get(source);
   const out=new Float64Array(width),base=source*stride;
   for(let col=0;col<width;col++){
    const h=across[col];
    out[col]=h?mix(grid[base+h[0]],grid[base+h[1]],h[2]):NaN;
   }
   cache.set(source,out);while(cache.size>2)cache.delete(cache.keys().next().value);
   return out;
  };
  let previous=-1,top,bottom,v,valid;
  return (col,line)=>{
   if(line!==previous){
    previous=line;const h=down[line];valid=!!h;if(valid){top=row(h[0]);bottom=row(h[1]);v=h[2];}
   }
   return valid?mix(top[col],bottom[col],v):NaN;
  };
 }
 return (col,line)=>{
  const horizontal=across[col],vertical=down[line];
  if(!horizontal||!vertical)return NaN;
  const [west,east,tx]=horizontal,[south,north,ty]=vertical;
  return mix(
   mix(grid[south*stride+west],grid[south*stride+east],tx),
   mix(grid[north*stride+west],grid[north*stride+east],tx),ty
  );
 };
}

let iconGrid=null;
function nearestTree(points,depth=0){
 if(!points.length)return null;
 const axis=depth%2;
 points.sort((a,b)=>a[axis]-b[axis]);
 const middle=Math.floor(points.length/2);
 return {point:points[middle],axis,left:nearestTree(points.slice(0,middle),depth+1),right:nearestTree(points.slice(middle+1),depth+1)};
}

const ICON_NEIGHBORS=5;
function nearestPoints(node,x,y,indices,distances){
 if(!node)return;
 const [px,py,index]=node.point;
 const dx=x-px,dy=y-py,score=dx*dx+dy*dy;
 for(let i=0;i<ICON_NEIGHBORS;i++){
  if(score>=distances[i])continue;
  for(let j=ICON_NEIGHBORS-1;j>i;j--){
   distances[j]=distances[j-1];
   indices[j]=indices[j-1];
  }
  distances[i]=score;
  indices[i]=index;
  break;
 }
 const delta=node.axis===0?dx:dy;
 nearestPoints(delta<0?node.left:node.right,x,y,indices,distances);
 if(delta*delta<distances[ICON_NEIGHBORS-1]){
  nearestPoints(delta<0?node.right:node.left,x,y,indices,distances);
 }
}
// Point-only ICON sampling uses the identical fifth-neighbour radius and
// Float32-rounded weights of the raster, but does not calculate all pixels.
// Isolate its small geometry cache from the raster cache: a point in Area B
// must not evict the full Area A rendering geometry on every timeframe.
const iconPointGrids=[];
function iconPointSampler(rows,values,{x,y,width,height}){
 const projection=[width,height,x(-49),x(30),y(17),y(65)];
 const equal=grid=>grid.projection.every((v,i)=>Object.is(v,projection[i]))&&
  grid.coords.length===rows.length*2&&rows.every((row,i)=>Object.is(row.latitude,grid.coords[2*i])&&Object.is(row.longitude,grid.coords[2*i+1]));
 let geometry=iconPointGrids.find(equal);
 if(!geometry){
  const points=rows.map((row,index)=>[x(row.longitude),y(row.latitude),index])
   .filter(([px,py])=>Number.isFinite(px)&&Number.isFinite(py));
  if(points.length<ICON_NEIGHBORS)return ()=>NaN;
  const coords=new Float64Array(rows.length*2);
  for(let i=0;i<rows.length;i++){coords[2*i]=rows[i].latitude;coords[2*i+1]=rows[i].longitude;}
  geometry={projection,coords,tree:nearestTree(points)};
  iconPointGrids.push(geometry);while(iconPointGrids.length>2)iconPointGrids.shift();
 }
 const indices=new Uint32Array(ICON_NEIGHBORS),distances=new Float64Array(ICON_NEIGHBORS);
 return (col,line)=>{
  distances.fill(Infinity);
  nearestPoints(geometry.tree,col+.5,line+.5,indices,distances);
  const radius=distances[ICON_NEIGHBORS-1];
  let sum=0,total=0;
  for(let j=0;j<ICON_NEIGHBORS-1;j++){
   const weight=Math.fround(distances[0]===0?Number(j===0):1/distances[j]-1/radius);
   if(weight<=0)continue;
   sum+=weight*values[indices[j]];total+=weight;
  }
  return total?sum/total:NaN;
 };
}
function iconSampler(rows,values,{x,y,width,height},fast=false){
 // The dense worker reuses the exact validated rows object. For other
 // callers compare every coordinate without allocating a long decimal string.
 const projection=[width,height,x(-49),x(30),y(17),y(65)];
 const equalProjection=iconGrid?.projection.length===projection.length&&projection.every((v,i)=>Object.is(v,iconGrid.projection[i]));
 const sameRows=equalProjection&&iconGrid.rows===rows&&Object.isFrozen(rows);
 let same=!!sameRows;
 if(!same&&equalProjection&&iconGrid.coords.length===rows.length*2){
  same=true;
  for(let i=0;i<rows.length;i++)if(!Object.is(rows[i].latitude,iconGrid.coords[2*i])||!Object.is(rows[i].longitude,iconGrid.coords[2*i+1])){same=false;break;}
 }
 const count=ICON_NEIGHBORS-1;
 if(!same){
  const points=rows.map((row,index)=>[x(row.longitude),y(row.latitude),index])
   .filter(([px,py])=>Number.isFinite(px)&&Number.isFinite(py));
  if(points.length<ICON_NEIGHBORS)return ()=>NaN;
  const tree=nearestTree(points);
  const indices=new Uint32Array(width*height*count);
  const weights=new Float32Array(indices.length);
  const nearby=new Uint32Array(ICON_NEIGHBORS);
  const distances=new Float64Array(ICON_NEIGHBORS);
  for(let iy=0;iy<height;iy++)for(let ix=0;ix<width;ix++){
   distances.fill(Infinity);
   nearestPoints(tree,ix+.5,iy+.5,nearby,distances);
   const offset=(iy*width+ix)*count;
   // The fifth point defines the radius. A point enters or leaves with zero weight.
   const radius=distances[count];
   for(let j=0;j<count;j++){
    indices[offset+j]=nearby[j];
    weights[offset+j]=distances[0]===0?Number(j===0):1/distances[j]-1/radius;
   }
  }
  const coords=new Float64Array(rows.length*2);
  for(let i=0;i<rows.length;i++){coords[2*i]=rows[i].latitude;coords[2*i+1]=rows[i].longitude;}
  iconGrid={projection,coords,rows,indices,weights};
 }
 const {indices,weights}=iconGrid;
 const sample=(col,line)=>{
  const offset=(line*width+col)*count;
  let sum=0,total=0;
  for(let j=offset;j<offset+count;j++){
   const weight=weights[j];
   if(weight<=0)continue;
   sum+=weight*values[indices[j]];
   total+=weight;
  }
  return total?sum/total:NaN;
 };
 if(fast){
  // The fifth-neighbour radius, four original Float32 weights and order of
  // summation do not change between forecast validities.
  if(!iconGrid.totals){
   const totals=new Float64Array(width*height);
   for(let p=0,k=0;p<totals.length;p++,k+=count){
    let total=0;
    for(let i=0;i<count;i++){const w=weights[k+i];if(w<=0)continue;total+=w;}
    totals[p]=total;
   }
   iconGrid.totals=totals;
  }
  const totals=iconGrid.totals;
  sample.bulk=out=>{
   for(let p=0,k=0;p<out.length;p++,k+=4){
    let sum=0,w=weights[k];if(!(w<=0))sum+=w*values[indices[k]];
    w=weights[k+1];if(!(w<=0))sum+=w*values[indices[k+1]];
    w=weights[k+2];if(!(w<=0))sum+=w*values[indices[k+2]];
    w=weights[k+3];if(!(w<=0))sum+=w*values[indices[k+3]];
    out[p]=totals[p]?sum/totals[p]:NaN;
   }
  };
 }
 return sample;
}

// Resample the scalar field before applying the same discrete scale as GFS.
// Reuse the point-query neighbour table instead of allocating four times as many weights.
let iconRainScratch=null;
function iconRainSampler(rows,values,{x,y,width,height},nx,fast=false){
 const ny=Math.round(height*nx/width);
 const native=iconSampler(rows,values,{width:nx,height:ny,x:v=>x(v)*nx/width,y:v=>y(v)*ny/height},fast);
 let field;
 if(fast&&native.bulk){
  // Reuse two worker-local Float64 buffers, exact same two 1-2-1 passes
  // and unchanged edge handling. No approximation or changed resolution.
  if(iconRainScratch?.field.length!==nx*ny)iconRainScratch={field:new Float64Array(nx*ny),scratch:new Float64Array(nx*ny)};
  field=iconRainScratch.field;const scratch=iconRainScratch.scratch;
  native.bulk(field);
  for(let j=0;j<ny;j++){
   const k=j*nx;scratch[k]=field[k];
   for(let i=1;i<nx-1;i++){const q=k+i;scratch[q]=(field[q-1]+2*field[q]+field[q+1])/4;}
   scratch[k+nx-1]=field[k+nx-1];
  }
  field.set(scratch.subarray(0,nx),0);
  for(let j=1;j<ny-1;j++)for(let i=0;i<nx;i++){const k=j*nx+i;field[k]=(scratch[k-nx]+2*scratch[k]+scratch[k+nx])/4;}
  field.set(scratch.subarray((ny-1)*nx), (ny-1)*nx);
 }else{
  field=new Float64Array(nx*ny);
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)field[j*nx+i]=native(i,j);
  // Suppress alternating dots from the triangular mesh at colour thresholds.
  // Symmetric 1-2-1 passes on the display buffer only, leaving point values intact.
  for(const stride of [1,nx]){
   const original=field.slice();
   for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    if(stride===1?(i===0||i===nx-1):(j===0||j===ny-1))continue;
    const k=j*nx+i;
    field[k]=(original[k-stride]+2*original[k]+original[k+stride])/4
   }
  }
 }
 const axis=(size,count)=>Array.from({length:size},(_,i)=>{
  const p=Math.max(0,Math.min(count-1,(i+.5)*count/size-.5));
  const lo=Math.floor(p);
  return [lo,Math.min(count-1,lo+1),p-lo]
 });
 const xs=axis(width,nx),ys=axis(height,ny);
 const mix=(a,b,t)=>a+(b-a)*t;
 if(fast){
  // Same Float64 bilinear formula, reusing two source rows at the display
  // resolution. A source row does not depend on the target latitude.
  const cache=new Map();
  const row=source=>{
   if(cache.has(source))return cache.get(source);
   const out=new Float64Array(width),offset=source*nx;
   for(let col=0;col<width;col++){
    const [left,right,u]=xs[col];out[col]=mix(field[offset+left],field[offset+right],u);
   }
   cache.set(source,out);while(cache.size>2)cache.delete(cache.keys().next().value);
   return out;
  };
  let previous=-1,topValues,bottomValues,v;
  return (col,line)=>{
   if(line!==previous){const pair=ys[line];topValues=row(pair[0]);bottomValues=row(pair[1]);v=pair[2];previous=line;}
   return mix(topValues[col],bottomValues[col],v);
  };
 }
 return (col,line)=>{
  const [left,right,u]=xs[col],[top,bottom,v]=ys[line];
  return mix(mix(field[top*nx+left],field[top*nx+right],u),
             mix(field[bottom*nx+left],field[bottom*nx+right],u),v)
 }
}

// Gust V1: interpolate the existing palette at its original knot breakpoints.
// This changes only paint, not the meteorological interpolation or threshold mask.
function gustRgb(value,limits,palette,index=limits.findLastIndex(limit=>value>=limit)){
 if(!Number.isFinite(value)||index<0)return undefined;
 const rgb=palette[index];
 if(index>=palette.length-1)return rgb;
 const next=palette[index+1],t=Math.max(0,Math.min(1,(value-limits[index])/(limits[index+1]-limits[index])));
 if(t===0)return rgb;if(t===1)return next;
 const mix=shift=>Math.round(((rgb>>shift)&255)*(1-t)+((next>>shift)&255)*t);
 return (mix(16)<<16)|(mix(8)<<8)|mix(0);
}
// Rain V1b: the original RGB anchors are kept, with a continuous colour
// curve. For 0.1–0.2 mm use the first original colour; below 0.1 hide.
function rainRgb(value,limits,palette,index=limits.findLastIndex(limit=>value>=limit)){
 if(!Number.isFinite(value)||value<.1-1e-10)return undefined;
 return gustRgb(value,limits,palette,Math.max(0,index));
}
// Author-approved opacity anchors, in mm of the displayed accumulation.
// Shape-preserving cubic Hermite derivatives match the validated PCHIP preview.
// Divide by .8 so the independent model/product layer opacity remains the
// maximum; charts pass .8, interactive layers pass 1 and compose via slider.
const RAIN_ALPHA_X=[.1,.2,.3,.35,.4,.5];
const RAIN_ALPHA_Y=[.005,.15,.25,.4,.6,.8];
const RAIN_ALPHA_D=[1.675,1.183673469387755,1.5882352941176476,3.4285714285714275,2.769230769230769,.6666666666666725];
function rainOpacityFactor(value){
 if(!Number.isFinite(value)||value<.1-1e-10)return 0;
 if(value>=.5)return 1;
 value=Math.max(.1,value); // eliminate round-off at the 0.1 mm boundary
 let i=0;while(value>=RAIN_ALPHA_X[i+1])i++;
 const h=RAIN_ALPHA_X[i+1]-RAIN_ALPHA_X[i],t=(value-RAIN_ALPHA_X[i])/h,t2=t*t,t3=t2*t;
 const y=(2*t3-3*t2+1)*RAIN_ALPHA_Y[i]+(t3-2*t2+t)*h*RAIN_ALPHA_D[i]+(-2*t3+3*t2)*RAIN_ALPHA_Y[i+1]+(t3-t2)*h*RAIN_ALPHA_D[i+1];
 return Math.max(0,Math.min(1,y/.8));
}
// Compose only a gust pixel over the existing chart background. Interactive
// layers pass 1 and use the existing independent 80% layer-opacity slider.
function paintGustPixel(data,k,rgb,opacity=1){
 if(rgb===undefined)return;
 const a=Math.max(0,Math.min(1,opacity)),da=data[k+3]/255,out=a+da*(1-a);
 if(!out)return;
 const dest=da*(1-a),channel=shift=>(rgb>>shift)&255;
 data[k]=Math.round((channel(16)*a+data[k]*dest)/out);
 data[k+1]=Math.round((channel(8)*a+data[k+1]*dest)/out);
 data[k+2]=Math.round((channel(0)*a+data[k+2]*dest)/out);
 data[k+3]=Math.round(out*255);
}
// The overlay uses a subset of EXISTING class thresholds for legibility.
const GUST_CONTOUR_LEVELS=[22,25,30,36,40,45,50,60,70,80,90,100];
// Compute isolines from the same scalar raster already assembled by the IFS
// compositor. Marching squares joins crossings on common cell edges; never
// fills a polygon or joins across missing data. 3px sampling at 2400px raster
// resolution keeps the render cost bounded without resmoothing the grid.
function gustContourPaths(field,width,height,limits,stride=3){
 const levels=GUST_CONTOUR_LEVELS.filter(q=>limits.includes(q));
 const paths=new Map(levels.map(q=>[q,[]]));
 if(width<2||height<2)return paths;
 const axis=n=>{const a=[];for(let i=0;i<n;i+=stride)a.push(i);if(a.at(-1)!==n-1)a.push(n-1);return a};
 const xs=axis(width),ys=axis(height),nx=xs.length;
 const segments=new Map(levels.map(q=>[q,[]]));
 for(let j=0;j<ys.length-1;j++)for(let i=0;i<nx-1;i++){
  const x0=xs[i],x1=xs[i+1],y0=ys[j],y1=ys[j+1];
  const v=[field[y0*width+x0],field[y0*width+x1],field[y1*width+x1],field[y1*width+x0]];
  if(!v.every(Number.isFinite))continue;
  const min=Math.min(...v),max=Math.max(...v);if(min===max)continue;
  const corners=[[x0+.5,y0+.5],[x1+.5,y0+.5],[x1+.5,y1+.5],[x0+.5,y1+.5]];
  const ids=[2*(j*nx+i),2*(j*nx+i+1)+1,2*((j+1)*nx+i),2*(j*nx+i)+1];
  for(const q of levels){
   if(q<=min||q>max)continue;
   const edges=[];
   for(let e=0;e<4;e++){
    const n=(e+1)%4;if((v[e]>=q)===(v[n]>=q))continue;
    const t=(q-v[e])/(v[n]-v[e]);
    edges.push({id:ids[e],x:corners[e][0]+t*(corners[n][0]-corners[e][0]),y:corners[e][1]+t*(corners[n][1]-corners[e][1])});
   }
   if(edges.length===2)segments.get(q).push(edges);
   else if(edges.length===4){
    const center=v.reduce((a,b)=>a+b,0)/4;
    const pairs=(v[0]>=q)===(center>=q)?[[0,1],[2,3]]:[[0,3],[1,2]];
    for(const [a,b] of pairs)segments.get(q).push([edges[a],edges[b]]);
   }
  }
 }
 for(const q of levels){
  const segs=segments.get(q),byEdge=new Map();
  segs.forEach((s,i)=>s.forEach(p=>{if(!byEdge.has(p.id))byEdge.set(p.id,[]);byEdge.get(p.id).push(i)}));
  const used=new Uint8Array(segs.length);
  function extend(end,line){
   while(true){const next=byEdge.get(end.id)?.find(i=>!used[i]);if(next===undefined)break;
    used[next]=1;const s=segs[next];end=s[0].id===end.id?s[1]:s[0];
    line.push(end);
   }
  }
  for(let i=0;i<segs.length;i++){if(used[i])continue;used[i]=1;const [a,b]=segs[i],before=[a],after=[b];extend(a,before);extend(b,after);paths.get(q).push(before.reverse().concat(after));}
 }
 return paths;
}
function drawGustContours(ctx,field,width,height,limits,colors){
 const paths=gustContourPaths(field,width,height,limits),occupied=[];
 const scale=Math.max(.6,width/2400),font=23*scale;
 ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
 const labelLevels=new Set([25,30,40,50,60,70,80,90,100]);
 for(const [q,lines] of paths){
  const color=colors[limits.indexOf(q)];ctx.beginPath();
  for(const line of lines){ctx.moveTo(line[0].x,line[0].y);for(const p of line.slice(1))ctx.lineTo(p.x,p.y);}
  ctx.strokeStyle='#25323b';ctx.lineWidth=3.7*scale;ctx.stroke();
  ctx.strokeStyle=color;ctx.lineWidth=1.8*scale;ctx.stroke();
  if(!labelLevels.has(q))continue;
  ctx.font=`600 ${font}px sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';
  for(const line of lines){
   let distance=0,lastLabel=-Infinity;
   for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],length=Math.hypot(b.x-a.x,b.y-a.y);distance+=length;
    if(distance<95*scale||distance-lastLabel<360*scale)continue;
    const x=b.x,y=b.y,margin=35*scale;if(x<margin||x>width-margin||y<margin||y>height-margin)continue;
    if(occupied.some(p=>Math.hypot(x-p.x,y-p.y)<100*scale))continue;
    let angle=Math.atan2(b.y-a.y,b.x-a.x);if(angle>Math.PI/2)angle-=Math.PI;if(angle<-Math.PI/2)angle+=Math.PI;
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.strokeStyle='#25323b';ctx.lineWidth=4*scale;ctx.strokeText(String(q),0,0);ctx.fillStyle=color;ctx.fillText(String(q),0,0);ctx.restore();
    occupied.push({x,y});lastLabel=distance;
   }
  }
 }
 ctx.restore();return paths;
}

// Only cache bins whose endpoints produce identical packed RGBA.
let cachedRainBins;
function regionalRainBins(limits,palette){
 const signature=JSON.stringify([limits,palette]);if(cachedRainBins?.signature===signature)return cachedRainBins;
 const scale=8192,last=limits.at(-1),count=Math.ceil(last*scale),table=new Uint32Array(count);
 const bytes=new Uint8ClampedArray(4),packed=new Uint32Array(bytes.buffer);
 const rgba=v=>{
  let lo=-1,hi=limits.length;while(hi-lo>1){const mid=(lo+hi)>>1;if(v>=limits[mid])lo=mid;else hi=mid;}
  const rgb=rainRgb(v,limits,palette,lo);
  if(rgb===undefined)return 0;
  bytes[0]=rgb>>16&255;bytes[1]=rgb>>8&255;bytes[2]=rgb&255;bytes[3]=Math.round(255*rainOpacityFactor(v));return packed[0];
 };
 const skip=new Set([...RAIN_ALPHA_X,...limits].map(v=>Math.floor(v*scale)));
 let lower=0;
 for(let i=Math.ceil(.1*scale);i<count;i++){
  const upper=rgba((i+1)/scale);
  if(lower===upper&&!skip.has(i))table[i]=upper;
  lower=upper;
 }
 return cachedRainBins={signature,scale,table,last,lastPacked:rgba(last)};
}
function drawField(ctx,rows,model,geometry,colors,values,mapView,opacity=1,fast=false){
 const {width,height}=geometry;
 const isCloud=colors.units==="%";
 // Coarse CSVs are cut at Area B. Hold the last row/column for up to one grid interval at the cut.
 const edgeCells=mapView&&(model==="aifs_single"||model==="gfs")?1:.5;
 const sample=model!=="icon_global"?regularSampler(rows,values,geometry,edgeCells,fast):
  geometry.iconRainWidth?iconRainSampler(rows,values,geometry,geometry.iconRainWidth,fast):iconSampler(rows,values,geometry);
 const pixels=ctx.getImageData(0,0,width,height);
 const palette=colors.colors.map(color=>parseInt(color.slice(1),16));
 const bins=fast&&colors.continuousRain&&opacity===1?regionalRainBins(colors.limits,palette):null;
 const out=bins?new Uint32Array(pixels.data.buffer,pixels.data.byteOffset,pixels.data.byteLength/4):null;
 for(let line=0;line<height;line++)for(let col=0;col<width;col++){
  const value=sample(col,line);
  if(!Number.isFinite(value))continue;
  if(isCloud&&value<=0)continue;
  const bounded=isCloud?Math.min(100,Math.max(0,value)):value;
  if(colors.continuousRain&&bounded<.1-1e-10)continue;
  const pixel=(line*width+col)*4;
  if(bins&&pixels.data[pixel+3]===0){
   const rgba=bounded>=bins.last?bins.lastPacked:bins.table[Math.floor(bounded*bins.scale)];
   if(rgba){out[pixel>>2]=rgba;continue;}
  }
  let index;
  if(fast){let lo=-1,hi=colors.limits.length;while(hi-lo>1){const mid=(lo+hi)>>1;if(bounded>=colors.limits[mid])lo=mid;else hi=mid;}index=lo;}
  else index=colors.limits.findLastIndex(limit=>bounded>=limit);
  let rgb=colors.continuousRain?rainRgb(bounded,colors.limits,palette,index):colors.continuousGust?gustRgb(bounded,colors.limits,palette,index):palette[index];
  if(isCloud&&index>=0&&index<palette.length-1){
   const next=palette[index+1];
   const t=(bounded-colors.limits[index])/(colors.limits[index+1]-colors.limits[index]);
   const mix=(shift)=>Math.round(((rgb>>shift)&255)*(1-t)+((next>>shift)&255)*t);
   rgb=(mix(16)<<16)|(mix(8)<<8)|mix(0);
  }
  if(rgb===undefined)continue;
  if(colors.continuousRain||colors.continuousGust){
   const alpha=colors.continuousRain?opacity*rainOpacityFactor(value):opacity;
   if(fast&&pixels.data[pixel+3]===0){
    // Source-over an initially transparent render buffer has its original RGB
    // and rounded source alpha, exactly as paintGustPixel.
    const a=Math.max(0,Math.min(1,alpha));if(a){
     pixels.data[pixel]=rgb>>16&255;pixels.data[pixel+1]=rgb>>8&255;pixels.data[pixel+2]=rgb&255;pixels.data[pixel+3]=Math.round(a*255);
    }
   }else paintGustPixel(pixels.data,pixel,rgb,alpha);
   continue;
  }
  pixels.data[pixel]=rgb>>16;
  pixels.data[pixel+1]=(rgb>>8)&255;
  pixels.data[pixel+2]=rgb&255;
  // Fade only the lowest cloud class, using interpolated coverage, not blurred imagery.
  const fraction=Math.max(0,Math.min(1,value/20));
  pixels.data[pixel+3]=isCloud?Math.round(opacity*Math.round(255*fraction*fraction*(3-2*fraction))):255;
 }
 ctx.putImageData(pixels,0,0);
}
// Render-only interpolation for integer C8 scores. A floor of exactly 20/25
// otherwise draws contours along grid edges (and roundoff can puncture a flat
// plateau). Use the centre of each integer bin, a bounded monotone cubic
// reconstruction on a 2x sub-grid, then the usual raster interpolation.
// This does not mutate the source grid or the scientific thresholds; callers
// retain the original bilinear result for every elevated (>=45) raster pixel.
function convectionContourRows(values,xx,yy){
 const n=2,h=values.length,w=values[0].length,W=(w-1)*n+1,H=(h-1)*n+1;
 const horizontal=new Float32Array(h*W),fine=new Float32Array(H*W);
 const slope=(a,b)=>a*b>0?2*a*b/(a+b):0;
 function cubic(a,b,c,d,t){
  if(!Number.isFinite(b)||!Number.isFinite(c))return NaN;
  if(b===c)return b;
  const delta=c-b,m0=Number.isFinite(a)?slope(b-a,delta):0,m1=Number.isFinite(d)?slope(delta,d-c):0;
  const v=b+t*(m0+t*(3*delta-2*m0-m1+t*(m0+m1-2*delta)));
  return Math.max(Math.min(b,c),Math.min(Math.max(b,c),v));
 }
 for(let j=0;j<h;j++){
  const row=values[j],at=i=>Number.isFinite(row[i])?row[i]+.5:NaN;
  for(let i=0;i<w-1;i++){
   const a=at(i-1),b=at(i),c=at(i+1),d=at(i+2),base=j*W+i*n;
   horizontal[base]=b;for(let k=1;k<n;k++)horizontal[base+k]=cubic(a,b,c,d,k/n);
  }
  horizontal[j*W+W-1]=at(w-1);
 }
 for(let j=0;j<h-1;j++)for(let i=0;i<W;i++){
  const a=j?horizontal[(j-1)*W+i]:NaN,b=horizontal[j*W+i],c=horizontal[(j+1)*W+i],d=j+2<h?horizontal[(j+2)*W+i]:NaN,base=j*n*W+i;
  fine[base]=b;for(let k=1;k<n;k++)fine[base+k*W]=cubic(a,b,c,d,k/n);
 }
 fine.set(horizontal.subarray((h-1)*W), (H-1)*W);
 function lookup(axis,size){const index=new Int32Array(axis.indices.length),weight=new Float64Array(index.length);for(let i=0;i<index.length;i++){const f=(axis.indices[i]+axis.weights[i])*n;index[i]=Math.min(size-2,Math.floor(f));weight[i]=f-index[i];}return {index,weight};}
 const X=lookup(xx,W),Y=lookup(yy,H),cache=new Map();
 function row(j){if(cache.has(j))return cache.get(j);const out=new Float64Array(X.index.length),offset=j*W;for(let i=0;i<out.length;i++){const a=fine[offset+X.index[i]],b=fine[offset+X.index[i]+1];out[i]=a+(b-a)*X.weight[i];}cache.set(j,out);while(cache.size>2)cache.delete(cache.keys().next().value);return out;}
 return q=>[row(Y.index[q]),row(Y.index[q]+1),Y.weight[q]];
}
return {convectionContourRows,names,cloudOpacity,cloudCompositeColors,cloudCompositeRgb,scale,cloudScale:key=>cloudScales[key]||byProduct[key],
        regularSampler,iconSampler,iconPointSampler,drawField,gustRgb,paintGustPixel,gustContourPaths,drawGustContours,rainRgb,rainOpacityFactor};
})();
