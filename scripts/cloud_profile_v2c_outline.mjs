// Display-only V2c annotation. Do not reuse the existing orange cloud type.
// Derive the outline from the new inferred samples, not from CAPE alone.
const MASK=2047,valid=w=>(w&MASK)>0,height=w=>((w&MASK)-1)*32,kind=w=>(w>>11)&3;
export function convectiveOutlineBands(baseline,candidate){
 if(!Array.isArray(baseline)||!Array.isArray(candidate)||baseline.length!==candidate.length||
    candidate.some((w,i)=>(w&MASK)!==(baseline[i]&MASK)))return [];
 const levels=baseline.map((w,i)=>({height:height(w),valid:valid(w),added:kind(w)===0&&kind(candidate[i])===3}))
     .filter(l=>l.valid)
     // Surface and a clipped below-ground pressure level can share 0 ft.
     // Neither can be an inferred cloud sample; retain one surface reference.
     .filter((l,i,a)=>!(i>0&&l.height===0&&!l.added&&a[i-1].height===0&&!a[i-1].added));
 if(levels.some((l,i)=>i>0&&l.height<=levels[i-1].height))return [];
 const bands=[];
 for(let i=1;i<levels.length-1;i++){
  if(!levels[i].added)continue;
  const start=i;
  while(i+1<levels.length-1&&levels[i+1].added)i++;
  const bottom=Math.max(0,(levels[start-1].height+levels[start].height)/2);
  const top=Math.min(45000,(levels[i].height+levels[i+1].height)/2);
  if(top>bottom)bands.push({bottom,top});
 }
 return bands;
}
// Display envelope only, never a diagnosis of a cloud base/top or duration.
// Use the exact horizontal domain drawn by drawPointCloudCut (first through
// last forecast centre), not the full table/canvas extent.
const PAD=2,THREE_HOURS=3*3600000;
const midpoint=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
function consecutive(a,b){
 return Number.isFinite(a.stamp)&&Number.isFinite(b.stamp)&&b.stamp>a.stamp&&b.stamp-a.stamp<=THREE_HOURS;
}
// Trace the exterior of the union of adjacent bands, excluding internal
// edges. Compressed coordinates keep this independent of canvas resolution.
// At a diagonal-only contact turn right, preserving distinct components.
function unionContours(rects){
 const xs=[...new Set(rects.flatMap(r=>[r.x1,r.x2]))].sort((a,b)=>a-b);
 const ys=[...new Set(rects.flatMap(r=>[r.y1,r.y2]))].sort((a,b)=>a-b);
 const nx=xs.length-1,ny=ys.length-1;
 const cells=Array.from({length:ny},()=>new Uint8Array(nx));
 for(const r of rects){
  for(let y=ys.indexOf(r.y1);y<ys.indexOf(r.y2);y++)
   for(let x=xs.indexOf(r.x1);x<xs.indexOf(r.x2);x++)cells[y][x]=1;
 }
 const edges=[],starts=new Map(),key=(x,y)=>x+','+y;
 const occupied=(x,y)=>y>=0&&y<ny&&x>=0&&x<nx&&cells[y][x];
 function edge(x,y,X,Y,dir){
  const e={x,y,X,Y,dir,used:false};edges.push(e);
  const k=key(x,y);if(!starts.has(k))starts.set(k,[]);starts.get(k).push(e);
 }
 for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)if(occupied(x,y)){
  if(!occupied(x,y-1))edge(x,y,x+1,y,0);
  if(!occupied(x+1,y))edge(x+1,y,x+1,y+1,1);
  if(!occupied(x,y+1))edge(x+1,y+1,x,y+1,2);
  if(!occupied(x-1,y))edge(x,y+1,x,y,3);
 }
 const loops=[];
 for(const start of edges)if(!start.used){
  const nodes=[];let e=start,closed=false;
  while(e&&!e.used){
   e.used=true;nodes.push([e.x,e.y]);
   if(e.X===start.x&&e.Y===start.y){closed=true;break;}
   const next=starts.get(key(e.X,e.Y))??[];
   e=[1,0,3,2].map(turn=>next.find(n=>!n.used&&n.dir===(e.dir+turn)%4)).find(Boolean);
  }
  if(!closed)continue;
  const corners=nodes.filter((v,i)=>{
   const a=nodes[(i+nodes.length-1)%nodes.length],b=nodes[(i+1)%nodes.length];
   return !((a[0]===v[0]&&v[0]===b[0])||(a[1]===v[1]&&v[1]===b[1]));
  });
  // Interior holes also have closed boundaries. Never fill them.
  if(corners.length>=4)loops.push(corners.map(([x,y])=>[xs[x],ys[y]]));
 }
 return loops;
}
export function convectiveOutlineShapes(samples,centres,width,height){
 if(!(width>4&&height>4)||samples.length<2||samples.length!==centres.length||
    centres.some((x,i)=>!Number.isFinite(x)||(i>0&&x<=centres[i-1])))return [];
 const left=Math.max(PAD,Math.ceil(centres[0])+PAD);
 const right=Math.min(width-PAD,Math.floor(centres.at(-1))-PAD);
 if(right<=left)return [];
 const rects=[];
 for(let i=0;i<samples.length;i++){
  const prev=i>0?centres[i-1]:centres[i],next=i+1<samples.length?centres[i+1]:centres[i];
  const gapL=i>0&&!consecutive(samples[i-1],samples[i])?Math.min(3,(centres[i]-prev)*.1):0;
  const gapR=i+1<samples.length&&!consecutive(samples[i],samples[i+1])?Math.min(3,(next-centres[i])*.1):0;
  const x1=Math.max(left,(prev+centres[i])/2+gapL),x2=Math.min(right,(centres[i]+next)/2-gapR);
  if(x2<=x1)continue;
  for(const band of samples[i].convectiveBands??[]){
   if(!Number.isFinite(band.bottom)||!Number.isFinite(band.top)||band.bottom<0||band.top>45000||band.top<=band.bottom)continue;
   const y1=Math.max(PAD,(1-band.top/45000)*(height-1)),y2=Math.min(height-PAD,(1-band.bottom/45000)*(height-1));
   if(y2>y1)rects.push({x1,x2,y1,y2});
  }
 }
 if(!rects.length)return [];
 // Round the whole connected silhouette, not individual forecast boxes.
 // Midpoints and quadratic control points stay inside the plotted domain;
 // every convex/concave turn is smooth and every contour is closed.
 return unionContours(rects).map(points=>{
  const start=midpoint(points.at(-1),points[0]);
  return {start,curves:points.map((control,i)=>({control,end:midpoint(control,points[(i+1)%points.length])}))};
 });
}
export function drawConvectiveOutlines(canvas,samples,hours){
 if(!samples.some(s=>s.convectiveBands?.length))return;
 const box=canvas.getBoundingClientRect();
 const centres=hours.map(h=>{const r=h.getBoundingClientRect();return Math.round(r.left+r.width/2-box.left);});
 const shapes=convectiveOutlineShapes(samples,centres,canvas.width,canvas.height);
 if(!shapes.length)return;
 const ctx=canvas.getContext('2d');if(!ctx)return;
 const left=Math.max(0,Math.ceil(centres[0])),right=Math.min(canvas.width,Math.floor(centres.at(-1)));
 ctx.save();
 // Hard safety clip includes the complete stroke and matches the base renderer.
 ctx.beginPath();ctx.rect(left,0,right-left,canvas.height);ctx.clip();
 ctx.strokeStyle='#b71c1c';ctx.lineWidth=2.2;ctx.lineJoin='round';ctx.lineCap='round';ctx.setLineDash([6,4]);
 for(const shape of shapes){
  ctx.beginPath();ctx.moveTo(...shape.start);
  for(const {control,end} of shape.curves)ctx.quadraticCurveTo(...control,...end);
  ctx.closePath();ctx.stroke();
 }
 ctx.restore();
}
export function withConvectiveOutline(baseRenderer){
 return function(canvas,samples,hours){
  // The actual cloud colours are always those of V2b. Only the diagnostic
  // annotation changes. Keep the candidate profile for numerical validation.
  const display=samples.map(s=>Object.hasOwn(s,'baselineProfile')?{...s,profile:s.baselineProfile}:s);
  baseRenderer(canvas,display,hours);
  drawConvectiveOutlines(canvas,samples,hours);
 };
}
