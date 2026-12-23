// Shared percentage scales and geographic interpolation for both interactive maps.
window.MeteoFoxGrid=(()=>{
const cloudOpacity=.8;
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

function regularSampler(rows,values,{x,y,width,height},edgeCells){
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
function iconSampler(rows,values,{x,y,width,height}){
 const key=width+"x"+height+"|"+rows.map(({latitude,longitude})=>latitude+"/"+longitude).join("|");
 const count=ICON_NEIGHBORS-1;
 if(iconGrid?.key!==key){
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
  iconGrid={key,indices,weights};
 }
 const {indices,weights}=iconGrid;
 return (col,line)=>{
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
}

// Resample the scalar field before applying the same discrete scale as GFS.
// Reuse the point-query neighbour table instead of allocating four times as many weights.
function iconRainSampler(rows,values,{x,y,width,height},nx){
 const ny=Math.round(height*nx/width);
 const native=iconSampler(rows,values,{width:nx,height:ny,x:v=>x(v)*nx/width,y:v=>y(v)*ny/height});
 const field=new Float64Array(nx*ny);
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
 const axis=(size,count)=>Array.from({length:size},(_,i)=>{
  const p=Math.max(0,Math.min(count-1,(i+.5)*count/size-.5));
  const lo=Math.floor(p);
  return [lo,Math.min(count-1,lo+1),p-lo]
 });
 const xs=axis(width,nx),ys=axis(height,ny);
 const mix=(a,b,t)=>a+(b-a)*t;
 return (col,line)=>{
  const [left,right,u]=xs[col],[top,bottom,v]=ys[line];
  return mix(mix(field[top*nx+left],field[top*nx+right],u),
             mix(field[bottom*nx+left],field[bottom*nx+right],u),v)
 }
}

function drawField(ctx,rows,model,geometry,colors,values,mapView,opacity=1){
 const {width,height}=geometry;
 const isCloud=colors.units==="%";
 // Coarse CSVs are cut at Area B. Hold the last row/column for up to one grid interval at the cut.
 const edgeCells=mapView&&(model==="aifs_single"||model==="gfs")?1:.5;
 const sample=model!=="icon_global"?regularSampler(rows,values,geometry,edgeCells):
  geometry.iconRainWidth?iconRainSampler(rows,values,geometry,geometry.iconRainWidth):iconSampler(rows,values,geometry);
 const pixels=ctx.getImageData(0,0,width,height);
 const palette=colors.colors.map(color=>parseInt(color.slice(1),16));
 for(let line=0;line<height;line++)for(let col=0;col<width;col++){
  const value=sample(col,line);
  if(!Number.isFinite(value))continue;
  if(isCloud&&value<=0)continue;
  const bounded=isCloud?Math.min(100,Math.max(0,value)):value;
  const index=colors.limits.findLastIndex(limit=>bounded>=limit);
  let rgb=palette[index];
  if(isCloud&&index>=0&&index<palette.length-1){
   const next=palette[index+1];
   const t=(bounded-colors.limits[index])/(colors.limits[index+1]-colors.limits[index]);
   const mix=(shift)=>Math.round(((rgb>>shift)&255)*(1-t)+((next>>shift)&255)*t);
   rgb=(mix(16)<<16)|(mix(8)<<8)|mix(0);
  }
  if(rgb===undefined)continue;
  const pixel=(line*width+col)*4;
  pixels.data[pixel]=rgb>>16;
  pixels.data[pixel+1]=(rgb>>8)&255;
  pixels.data[pixel+2]=rgb&255;
  // Fade only the lowest cloud class, using interpolated coverage, not blurred imagery.
  const fraction=Math.max(0,Math.min(1,value/20));
  pixels.data[pixel+3]=isCloud?Math.round(opacity*Math.round(255*fraction*fraction*(3-2*fraction))):255;
 }
 ctx.putImageData(pixels,0,0);
}
return {names,cloudOpacity,scale,cloudScale:key=>cloudScales[key]||byProduct[key],
        regularSampler,iconSampler,drawField};
})();
