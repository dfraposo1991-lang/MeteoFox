// One raster job at a time; the browser owns cadence, exact validity and display.
// Native algorithm mirrors makeRaster in mapa.html, tested against it pixel-for-pixel.
self.window=self;
importScripts('./meteofox_grid.js?v=render-worker-v2','./meteofox_thetae.js?v=theta-v2');
const cloudFields=['lcc','mcc','hcc'];
const cloudColors=['','#FFD64E','#FFAEE6','#FF851D','#FFF8DF','#FFBA00','#AD5CFF','#646B73'];
const cloudRgb=cloudColors.map(color=>parseInt(color.slice(1),16));
function cloudCategory(low,mid,high){
 const category=(low>=.1?1:0)+(mid>=.1?2:0)+(high>=.1?4:0);
 if(category)return category;
 if(low===0&&mid===0&&high===0)return 0;
 return low>=mid&&low>=high?1:mid>=high?2:4;
}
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
function nativeRaster({f,local,mode,outline,z,cloudMask}){
 const c=new OffscreenCanvas(2400,1800);const ctx=c.getContext('2d'), x=f.x,y=f.y, west=x[0],east=x.at(-1),south=y[0],north=y.at(-1);const merc=v=>Math.log(Math.tan(Math.PI/4+v*Math.PI/360));const sy=merc(south),ny=merc(north);const px=v=>(v-west)/(east-west)*c.width,py=v=>(ny-merc(v))/(ny-sy)*c.height;
const gustContours=mode==='gust'&&outline;
const gustValues=gustContours?new Float32Array(c.width*c.height).fill(NaN):null;
function paint(field){
 const values=field[mode];if(!values)return;
 const x=field.x,y=field.y;
 const left=Math.max(0,Math.round(px(x[0]))),right=Math.min(c.width,Math.round(px(x.at(-1))));
 const top=Math.max(0,Math.round(py(y.at(-1)))),bottom=Math.min(c.height,Math.round(py(y[0])));
 const w=right-left,h=bottom-top;if(w<=0||h<=0)return;
 if(gustValues)for(let q=top;q<bottom;q++)gustValues.fill(NaN,q*c.width+left,q*c.width+right);
 const image=ctx.createImageData(w,h),data=image.data;
 const palette=z.colors.map(hex=>parseInt(hex.slice(1),16)),levels=z.levels,rain=mode==='rain';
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
 const cloudLocal=mode==='cloud_rgb'&&local;
 const localX=cloudLocal&&axisLookup(local.x,w,pixelLon),localY=cloudLocal&&axisLookup(local.y,h,pixelLat);
 const localLon=cloudLocal&&cloudInsetWeight(local.x,w,pixelLon),localLat=cloudLocal&&cloudInsetWeight(local.y,h,pixelLat);
 const channels=[0,0,0],isCloud=mode==='cloud_rgb';
 const horizontal=!isCloud&&mode!=='ceiling'?horizontalRows(values,xx):null;
 const cloudHorizontal=isCloud?cloudFields.map((name,n)=>cloudMask[n]?horizontalRows(field[name],xx):null):null;
 const fineHorizontal=cloudLocal?cloudFields.map((name,n)=>cloudMask[n]?horizontalRows(local[name],localX):null):null;
 const cloudValue=(a,b,t)=>Math.max(0,Math.min(1,(a*(1-t)+b*t)/100));
 for(let q=0;q<h;q++){
   const j=yy.indices[q],t=yy.weights[q],row0=values[j],row1=values[j+1];
   const horizontal0=horizontal?.(j),horizontal1=horizontal?.(j+1);
   const regionalRows=isCloud?cloudHorizontal.map(read=>read?[read(j),read(j+1)]:null):null;
   const fineJ=cloudLocal?localY.indices[q]:0,fineT=cloudLocal?localY.weights[q]:0;
   const fineRows=cloudLocal&&localLat[q]>0?fineHorizontal.map(read=>read?[read(fineJ),read(fineJ+1)]:null):null;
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
       if(!channels.every(Number.isFinite))continue;
       const [low,mid,high]=channels,category=cloudCategory(low,mid,high);
       if(category){
         const rgb=cloudRgb[category],k=(q*w+p)*4;
         data[k]=rgb>>16&255;data[k+1]=rgb>>8&255;data[k+2]=rgb&255;
         data[k+3]=255*cloudCoverageAlpha(low,mid,high);
       }
       continue;
     }
     let v;
     if(mode==='ceiling'){
       // Interpolate the cloud-presence mask separately from valid LCL heights.
       const i=xx.indices[p],s=xx.weights[p],a=row0[i],b=row0[i+1],d=row1[i],e=row1[i+1];
       const samples=[a,b,d,e],weights=[(1-s)*(1-t),s*(1-t),(1-s)*t,s*t];
       let coverage=0,sum=0;
       for(let k=0;k<4;k++)if(Number.isFinite(samples[k])){coverage+=weights[k];sum+=weights[k]*samples[k];}
       if(coverage<.5)continue;
       v=sum/coverage;
     }else{
       const a=horizontal0[p],b=horizontal1[p];
       if(!Number.isFinite(a)||!Number.isFinite(b))continue;
       v=a*(1-t)+b*t;
     }
     if(gustValues){gustValues[(top+q)*c.width+left+p]=v;continue;}
     if(rain?v<.1-1e-10:mode!=='thetae'&&v<levels[0])continue;
     let lo=0,hi=levels.length;while(hi-lo>1){const mid=(lo+hi)>>1;if(levels[mid]<=v)lo=mid;else hi=mid;}
     const rgb=rain?window.MeteoFoxGrid.rainRgb(v,levels,palette,lo):(mode==='gust'||mode==='thetae'||mode==='snow')?window.MeteoFoxGrid.gustRgb(v,levels,palette,lo):palette[Math.min(lo,palette.length-1)],k=(q*w+p)*4;
     data[k]=rgb>>16&255;data[k+1]=rgb>>8&255;data[k+2]=rgb&255;data[k+3]=rain?Math.round(255*window.MeteoFoxGrid.rainOpacityFactor(v)):255;
   }
 }
 // putImageData replaces the local rectangle, including transparent rain pixels.
 ctx.putImageData(image,left,top);
}
paint(f);
if(mode==='cloud_rgb'){
 const softened=new OffscreenCanvas(c.width,c.height);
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

 return {bitmap:c.transferToImageBitmap(),bounds:[[south,west],[north,east]],...(mode==='thetae'?{thetaContours:window.MeteoFoxThetae.contours(f)}:{})};
}
function regionalRaster({rows,values,model,bounds,width,height,colors,iconRainWidth}){
 const [[south,west],[north,east]]=bounds;
 const merc=lat=>Math.asinh(Math.tan(lat*Math.PI/180));
 const x=lon=>(lon-west)*width/(east-west),y=lat=>(merc(north)-merc(lat))*height/(merc(north)-merc(south));
 const c=new OffscreenCanvas(width,height);
 MeteoFoxGrid.drawField(c.getContext('2d'),rows,model,{width,height,x,y,iconRainWidth},colors,values,true);
 return {bitmap:c.transferToImageBitmap(),bounds};
}
self.onmessage=({data:{id,kind,args}})=>{
 try{
  const result=kind==='native'?nativeRaster(args):kind==='regional'?regionalRaster(args):null;
  if(!result)throw Error('Unsupported render task');
  self.postMessage({id,...result},[result.bitmap]);
 }catch{self.postMessage({id,error:true});}
};
