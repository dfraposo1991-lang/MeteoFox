// IFS rain only: use the same scalar field, projection and palette as mapa.html.
// No fetching, preloading or meteorological processing beyond the requested raster.
self.window=self;
importScripts('./meteofox_grid.js?v=rain-v1b');
function nativeRainPixels({field,local,levels,colors,width=2400,height=1800}){
 const x=field.x,y=field.y,west=x[0],east=x.at(-1),south=y[0],north=y.at(-1);
 const merc=v=>Math.log(Math.tan(Math.PI/4+v*Math.PI/360));
 const sy=merc(south),ny=merc(north);
 const px=v=>(v-west)/(east-west)*width,py=v=>(ny-merc(v))/(ny-sy)*height;
 const palette=colors.map(hex=>parseInt(hex.slice(1),16));
 const {rainRgb,rainOpacityFactor}=MeteoFoxGrid;
 const data=new Uint8ClampedArray(width*height*4);
 function axisLookup(axis,count,coordinate){
  const indices=new Int32Array(count),weights=new Float64Array(count);
  for(let p=0;p<count;p++){
   const v=coordinate(p);let lo=0,hi=axis.length-1;
   while(hi-lo>1){const mid=(lo+hi)>>1;if(axis[mid]<=v)lo=mid;else hi=mid;}
   indices[p]=lo;weights[p]=Math.max(0,Math.min(1,(v-axis[lo])/(axis[lo+1]-axis[lo])));
  }
  return {indices,weights};
 }
 function paint(f,replace){
  if(!f?.rain)return;
  const {x,y,rain:values}=f;
  const left=Math.max(0,Math.round(px(x[0]))),right=Math.min(width,Math.round(px(x.at(-1))));
  const top=Math.max(0,Math.round(py(y.at(-1)))),bottom=Math.min(height,Math.round(py(y[0])));
  const w=right-left,h=bottom-top;if(w<=0||h<=0)return;
  const xx=axisLookup(x,w,p=>west+(left+p+.5)/width*(east-west));
  const yy=axisLookup(y,h,p=>Math.atan(Math.sinh(ny-(top+p+.5)/height*(ny-sy)))*180/Math.PI);
  // One group for each source cell; every interpolated value is bounded by
  // its four corners. A conservative margin avoids skipping the 0.1 edge.
  const groups=[];
  for(let p=0;p<w;){
   const start=p,i=xx.indices[p++];
   while(p<w&&xx.indices[p]===i)p++;
   groups.push({start,end:p,i});
  }
  for(let q=0;q<h;q++){
   const j=yy.indices[q],t=yy.weights[q],row0=values[j],row1=values[j+1];
   const offset=((top+q)*width+left)*4;
   // B replaces A, including transparent dry pixels and missing values.
   if(replace)data.fill(0,offset,offset+w*4);
   for(const {start,end,i} of groups){
    const a=row0[i],b=row0[i+1],d=row1[i],e=row1[i+1];
    if(!Number.isFinite(a)||!Number.isFinite(b)||!Number.isFinite(d)||!Number.isFinite(e))continue;
    if(Math.max(a,b,d,e)<.1-1e-10-1e-12)continue;
    for(let p=start;p<end;p++){
     const s=xx.weights[p],v=(a+(b-a)*s)*(1-t)+(d+(e-d)*s)*t;
     if(v<.1-1e-10)continue;
     let lo=0,hi=levels.length;while(hi-lo>1){const mid=(lo+hi)>>1;if(levels[mid]<=v)lo=mid;else hi=mid;}
     const rgb=rainRgb(v,levels,palette,lo),k=offset+p*4;
     data[k]=rgb>>16&255;data[k+1]=rgb>>8&255;data[k+2]=rgb&255;data[k+3]=Math.round(255*rainOpacityFactor(v));
    }
   }
  }
 }
 paint(field,false);
 if(local?.rain)paint(local,true);
 return data;
}
self.onmessage=({data:{id,field,local,levels,colors}})=>{
 try{
  const pixels=nativeRainPixels({field,local,levels,colors});
  self.postMessage({id,pixels:pixels.buffer},[pixels.buffer]);
 }catch{self.postMessage({id,error:true});}
};
