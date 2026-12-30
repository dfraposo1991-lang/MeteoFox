// One raster job at a time; the browser owns cadence, exact validity and display.
// Native algorithm mirrors makeRaster in mapa.html, tested against it pixel-for-pixel.
self.window=self;
importScripts('./meteofox_grid.js?v=c8-contour-v2','./meteofox_thetae.js?v=area-a3');
const cloudFields=['lcc','mcc','hcc'];

function cloudCoverageAlpha(low,mid,high){
 return 1-(1-low)*(1-mid)*(1-high);
}
function cloudInsetWeight(axis,count,coordinate){
 const start=axis[0],end=axis.at(-1),weights=new Float64Array(count);
 for(let i=0;i<count;i++)weights[i]=Math.max(0,Math.min(1,Math.min(coordinate(i)-start,end-coordinate(i))/.35));
 return weights;
}
// The horizontal interpolation depends only on the source row and output
// column. Cache its last two rows (not a full raster) and perform the same
// Float64 operations as the original bilinear formula. Missing corners stay NaN.
function horizontalRows(values,xx){
 const cache=new Map();
 return row=>{
  if(cache.has(row))return cache.get(row);
  const a=values?.[row],out=new Float64Array(xx.indices.length);
  for(let p=0;p<out.length;p++){
   const i=xx.indices[p],left=a?.[i],right=a?.[i+1];
   out[p]=Number.isFinite(left)&&Number.isFinite(right)?left+(right-left)*xx.weights[p]:NaN;
  }
  cache.set(row,out);while(cache.size>2)cache.delete(cache.keys().next().value);
  return out;
 };
}
// Single-use RGBA buffers transferred back after a successful visible commit.
function rgbaBuffer(width,height,reuse){
 const size=width*height*4;
 return reuse instanceof ArrayBuffer&&reuse.byteLength===size?new Uint8ClampedArray(reuse).fill(0):new Uint8ClampedArray(size);
}
// Complex products retain their existing bitmap path; recycle only the
// worker-local drawing surface, not an ImageBitmap still held by the page.
let complexSurface=null,softenSurface=null;
function clearedSurface(previous,width,height){
 const c=previous?.width===width&&previous.height===height?previous:new OffscreenCanvas(width,height);
 const ctx=c.getContext('2d');ctx.setTransform(1,0,0,1,0,0);ctx.globalCompositeOperation='source-over';ctx.filter='none';ctx.clearRect(0,0,width,height);
 return c;
}
// Exact same native gust palette. Constant quantisation bins only, and
// compute the original scalar RGB at thresholds or varying bins.
let nativeGustBins;
function gustBins(levels,palette,rgbAt){
 const signature=JSON.stringify([levels,palette]);if(nativeGustBins?.signature===signature)return nativeGustBins;
 const scale=2048,first=Math.floor(levels[0]*scale),last=levels.at(-1),end=Math.ceil(last*scale);
 const table=new Uint32Array(end-first),skip=new Set(levels.map(v=>Math.floor(v*scale)));
 const packedAt=v=>{
  let lo=0,hi=levels.length;while(hi-lo>1){const mid=(lo+hi)>>1;if(levels[mid]<=v)lo=mid;else hi=mid;}
  const rgb=rgbAt(v,lo);
  return (0xff000000|((rgb&255)<<16)|(rgb&0xff00)|(rgb>>16&255))>>>0;
 };
 let low=packedAt(first/scale);
 for(let i=first;i<end;i++){
  const high=packedAt((i+1)/scale);
  if(low===high&&!skip.has(i))table[i-first]=low;
  low=high;
 }
 return nativeGustBins={signature,scale,first,last,lastPacked:packedAt(last),table};
}
function nativeRaster({f,local,mode,outline,z,cloudMask,reuse}){
 const raw=mode!=='cloud_rgb'&&!outline;
 const c=raw?{width:2400,height:1800}:(complexSurface=clearedSurface(complexSurface,2400,1800));
 const ctx=raw?null:c.getContext('2d'),pixels=raw?rgbaBuffer(c.width,c.height,reuse):null;
 // Opaque RGBA in native little-endian buffers; retain the byte path on atypical hosts.
 const packed=pixels&&new Uint8Array(new Uint32Array([0x01000000]).buffer)[3]===1?new Uint32Array(pixels.buffer):null;
 const x=f.x,y=f.y,west=x[0],east=x.at(-1),south=y[0],north=y.at(-1);const merc=v=>Math.log(Math.tan(Math.PI/4+v*Math.PI/360));const sy=merc(south),ny=merc(north);const px=v=>(v-west)/(east-west)*c.width,py=v=>(ny-merc(v))/(ny-sy)*c.height;
const gustContours=mode==='gust'&&outline;
const gustValues=gustContours?new Float32Array(c.width*c.height).fill(NaN):null;
function paint(field){
 const values=field[mode];if(!values)return;
 const x=field.x,y=field.y;
 const left=Math.max(0,Math.round(px(x[0]))),right=Math.min(c.width,Math.round(px(x.at(-1))));
 const top=Math.max(0,Math.round(py(y.at(-1)))),bottom=Math.min(c.height,Math.round(py(y[0])));
 const w=right-left,h=bottom-top;if(w<=0||h<=0)return;
 if(gustValues)for(let q=top;q<bottom;q++)gustValues.fill(NaN,q*c.width+left,q*c.width+right);
 const image=raw||gustContours?null:ctx.createImageData(w,h),data=raw?pixels:image?.data;
 const palette=z.colors.map(hex=>parseInt(hex.slice(1),16)),levels=z.levels,rain=mode==='rain';
 const continuous=mode==='gust'||mode==='thetae'||mode==='snow';
 const red=palette.map(c=>c>>16&255),green=palette.map(c=>c>>8&255),blue=palette.map(c=>c&255);
 const lastLevel=palette.length-1;
 const c8Packed=mode==='k_index'&&f.c8&&packed?palette.map(rgb=>(0xff000000|((rgb&255)<<16)|(rgb&0xff00)|(rgb>>16&255))>>>0):null;
 function rgbAt(v,lo){
  if(lo>=lastLevel)return palette[lastLevel];
  const t=Math.max(0,Math.min(1,(v-levels[lo])/(levels[lo+1]-levels[lo])));
  if(t===0)return palette[lo];if(t===1)return palette[lo+1];
  const h=1-t;
  return (Math.round(red[lo]*h+red[lo+1]*t)<<16)|(Math.round(green[lo]*h+green[lo+1]*t)<<8)|Math.round(blue[lo]*h+blue[lo+1]*t);
 }
 const gustTable=packed&&mode==='gust'?gustBins(levels,palette,rgbAt):null;
 function axisLookup(axis,count,coordinate){
   const indices=new Int32Array(count),weights=new Float64Array(count);
   for(let p=0;p<count;p++){
     const v=coordinate(p);let lo=0,hi=axis.length-1;
     while(hi-lo>1){const mid=(lo+hi)>>1;if(axis[mid]<=v)lo=mid;else hi=mid;}
     indices[p]=lo;weights[p]=Math.max(0,Math.min(1,(v-axis[lo])/(axis[lo+1]-axis[lo])));
   }return {indices,weights};
 }
 const pixelLon=p=>west+(left+p+.5)/c.width*(east-west);
 const pixelLat=p=>Math.atan(Math.sinh(ny-(top+p+.5)/c.height*(ny-sy)))*180/Math.PI;
 const xx=axisLookup(x,w,pixelLon),yy=axisLookup(y,h,pixelLat);
 const c8Contour=mode==='k_index'&&f.c8?window.MeteoFoxGrid.convectionContourRows(values,xx,yy):null;
 const cloudLocal=mode==='cloud_rgb'&&local;
 const localX=cloudLocal&&axisLookup(local.x,w,pixelLon),localY=cloudLocal&&axisLookup(local.y,h,pixelLat);
 const localLon=cloudLocal&&cloudInsetWeight(local.x,w,pixelLon),localLat=cloudLocal&&cloudInsetWeight(local.y,h,pixelLat);
 const channels=[0,0,0],cloudMix=window.MeteoFoxGrid.cloudCompositeRgb,isCloud=mode==='cloud_rgb';
 const horizontal=!isCloud&&mode!=='ceiling'?horizontalRows(values,xx):null;
 const cloudHorizontal=isCloud?cloudFields.map((name,n)=>cloudMask[n]?horizontalRows(field[name],xx):null):null;
 const fineHorizontal=cloudLocal?cloudFields.map((name,n)=>cloudMask[n]?horizontalRows(local[name],localX):null):null;
 const cloudValue=(a,b,t)=>Math.max(0,Math.min(1,(a*(1-t)+b*t)/100));
 for(let q=0;q<h;q++){
   const offset=raw?((top+q)*c.width+left)*4:q*w*4;
   if(raw&&field!==f)data.fill(0,offset,offset+w*4);
   const j=yy.indices[q],t=yy.weights[q],row0=values[j],row1=values[j+1];
   const c8Rows=c8Contour?.(q),c8A=c8Rows?.[0],c8B=c8Rows?.[1],c8T=c8Rows?.[2];
   const horizontal0=horizontal?.(j),horizontal1=horizontal?.(j+1);
   const regionalRows=isCloud?cloudHorizontal.map(read=>read?[read(j),read(j+1)]:null):null;
   const fineJ=cloudLocal?localY.indices[q]:0,fineT=cloudLocal?localY.weights[q]:0;
   const fineRows=cloudLocal&&localLat[q]>0?fineHorizontal.map(read=>read?[read(fineJ),read(fineJ+1)]:null):null;
   if(c8Packed&&c8A){
     // Hot path: fixed five C8 classes, no per-pixel generic product checks.
     const dst=offset>>2,u=1-t,cu=1-c8T;
     for(let p=0;p<w;p++){
       const original=horizontal0[p]*u+horizontal1[p]*t;
       if(!Number.isFinite(original)||original<=0)continue;
       if(original>=45){packed[dst+p]=c8Packed[original>=85?4:original>=65?3:2];continue;}
       const smooth=c8A[p]*cu+c8B[p]*c8T;
       const v=Number.isFinite(smooth)?smooth:original;
       if(v>=20)packed[dst+p]=c8Packed[v>=25?1:0];
     }
     continue;
   }
   for(let p=0;p<w;p++){
     if(isCloud){
       const inset=cloudLocal?Math.min(localLon[p],localLat[q]):0;
       const weight=inset*inset*(3-2*inset);
       for(let n=0;n<3;n++){
         if(!cloudMask[n]){channels[n]=0;continue;}
         const a=regionalRows[n];
         const regional=cloudValue(a[0][p],a[1][p],t);
         const b=fineRows?.[n];
         const fine=weight&&b?cloudValue(b[0][p],b[1][p],fineT):NaN;
         channels[n]=Number.isFinite(fine)?regional+weight*(fine-regional):regional;
       }
       const low=channels[0],mid=channels[1],high=channels[2];
       if(!Number.isFinite(low)||!Number.isFinite(mid)||!Number.isFinite(high))continue;
       if(low||mid||high){
         const rgb=cloudMix(low,mid,high),k=(q*w+p)*4;
         data[k]=rgb>>16&255;data[k+1]=rgb>>8&255;data[k+2]=rgb&255;
         data[k+3]=255*cloudCoverageAlpha(low,mid,high);
       }
       continue;
     }
     let v;
     if(mode==='ceiling'){
       // Interpolate the cloud-presence mask separately from valid LCL heights.
       const i=xx.indices[p],s=xx.weights[p],a=row0[i],b=row0[i+1],d=row1[i],e=row1[i+1];
       let coverage=0,sum=0,weight;
       if(Number.isFinite(a)){weight=(1-s)*(1-t);coverage+=weight;sum+=weight*a;}
       if(Number.isFinite(b)){weight=s*(1-t);coverage+=weight;sum+=weight*b;}
       if(Number.isFinite(d)){weight=(1-s)*t;coverage+=weight;sum+=weight*d;}
       if(Number.isFinite(e)){weight=s*t;coverage+=weight;sum+=weight*e;}
       if(coverage<.5)continue;
       v=sum/coverage;
     }else{
       const a=horizontal0[p],b=horizontal1[p];
       if(!Number.isFinite(a)||!Number.isFinite(b))continue;
       v=a*(1-t)+b*t;
     }
     if(gustValues){gustValues[(top+q)*c.width+left+p]=v;continue;}
     if(c8A&&v>0&&v<45){const smooth=c8A[p]*(1-c8T)+c8B[p]*c8T;if(Number.isFinite(smooth))v=smooth>=45?44.999:smooth;}
     if(rain?v<.1-1e-10:mode!=='thetae'&&v<levels[0])continue;
     if(gustTable){
      const color=v>=gustTable.last?gustTable.lastPacked:gustTable.table[Math.floor(v*gustTable.scale)-gustTable.first];
      if(color){packed[(offset>>2)+p]=color;continue;}
     }
     let lo=0,hi=levels.length;while(hi-lo>1){const mid=(lo+hi)>>1;if(levels[mid]<=v)lo=mid;else hi=mid;}
     const rgb=rain?window.MeteoFoxGrid.rainRgb(v,levels,palette,lo):continuous?rgbAt(v,lo):palette[Math.min(lo,lastLevel)],k=offset+p*4;
     if(packed&&!rain)packed[k>>2]=0xff000000|((rgb&255)<<16)|(rgb&0xff00)|(rgb>>16&255);
     else{data[k]=rgb>>16&255;data[k+1]=rgb>>8&255;data[k+2]=rgb&255;data[k+3]=rain?Math.round(255*window.MeteoFoxGrid.rainOpacityFactor(v)):255;}
   }
 }
 // putImageData replaces the local rectangle, including transparent rain pixels.
 if(image)ctx.putImageData(image,left,top);
}
paint(f);
if(mode==='cloud_rgb'){
 const softened=softenSurface=clearedSurface(softenSurface,c.width,c.height);
 const edgeContext=softened.getContext('2d');
 if('filter' in edgeContext){
   edgeContext.filter='blur(6px)';
   edgeContext.drawImage(c,0,0);
   ctx.clearRect(0,0,c.width,c.height);
   ctx.drawImage(softened,0,0);
 }
}else if(local&&local[mode])paint(local);
if(gustValues){window.MeteoFoxGrid.drawGustContours(ctx,gustValues,c.width,c.height,z.levels,z.colors);}
else if(outline){const im=ctx.getImageData(0,0,c.width,c.height),a=im.data,copy=new Uint8ClampedArray(a),w=c.width,h=c.height;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=(y*w+x)*4;if(!copy[k+3])continue;let edge=false;for(const [dx,dy] of [[-2,0],[2,0],[0,-2],[0,2]]){const xx=x+dx,yy=y+dy;if(xx<0||xx>=w||yy<0||yy>=h)continue;const j=(yy*w+xx)*4;if(copy[j+3]!==copy[k+3]||copy[j]!==copy[k]||copy[j+1]!==copy[k+1]||copy[j+2]!==copy[k+2]){edge=true;break;}}if(!edge)a[k+3]=0;}ctx.putImageData(im,0,0);}

 return {...(raw?{pixels:pixels.buffer,width:c.width,height:c.height}:{bitmap:c.transferToImageBitmap()}),bounds:[[south,west],[north,east]],...(mode==='thetae'?{thetaContours:window.MeteoFoxThetae.contours(f)}:{})};
}
// One mesh retained per worker. Every coordinate is compared, not a
// sampled hash; changing order, grid, cycle or coverage cannot reuse wrong cells.
let denseIconMesh=null;
function denseIconRows(coords,values){
 if(!(coords instanceof Float64Array)||!(values instanceof Float64Array)||coords.length!==2*values.length||!coords.length)throw Error('ICON mesh');
 if(denseIconMesh?.coords.length===coords.length){
  let same=true;
  for(let i=0;i<coords.length;i++)if(!Object.is(coords[i],denseIconMesh.coords[i])){same=false;break;}
  if(same)return denseIconMesh.rows;
 }
 const rows=Array.from({length:values.length},(_,i)=>({latitude:coords[i*2],longitude:coords[2*i+1]}));
 Object.freeze(rows);denseIconMesh={coords,rows};
 return rows;
}
function regionalRaster({rows,values,model,bounds,width,height,colors,iconRainWidth,reuse,iconCoordinates}){
 if(iconCoordinates){
  if(model!=='icon_global'||!iconRainWidth)throw Error('ICON mesh context');
  rows=denseIconRows(iconCoordinates,values);
 }
 const [[south,west],[north,east]]=bounds;
 const merc=lat=>Math.asinh(Math.tan(lat*Math.PI/180));
 const x=lon=>(lon-west)*width/(east-west),y=lat=>(merc(north)-merc(lat))*height/(merc(north)-merc(south));
 // drawField only reads/writes an image buffer for a regional raster. It is
 // initially transparent, so no OffscreenCanvas upload/readback or PNG is needed.
 const pixels=rgbaBuffer(width,height,reuse);
 const ctx={getImageData:()=>({data:pixels}),putImageData:()=>{}};
 MeteoFoxGrid.drawField(ctx,rows,model,{width,height,x,y,iconRainWidth},colors,values,true,1,true);
 return {pixels:pixels.buffer,width,height,bounds};
}
self.onmessage=({data:{id,kind,args,reuse}})=>{
 try{
  const result=kind==='native'?nativeRaster({...args,reuse}):kind==='regional'?regionalRaster({...args,reuse}):null;
  if(!result)throw Error('Unsupported render task');
  self.postMessage({id,...result},[result.bitmap||result.pixels]);
 }catch{self.postMessage({id,error:true});}
};
