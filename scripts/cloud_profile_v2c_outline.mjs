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
// An outlined forecast column denotes evidence in that sample; the mid-level
// boundaries are a visual envelope, not inferred CB base/top or exact duration.
export function convectiveOutlineShapes(samples,centres,width,height,columnWidths){
 if(!(width>4&&height>4)||samples.length!==centres.length||centres.some(x=>!Number.isFinite(x)))return [];
 const shapes=[];
 for(let i=0;i<samples.length;i++){
  const w=columnWidths?.[i];
  if(!Number.isFinite(w)||w<=8)continue;
  const x1=Math.max(2,centres[i]-w/2+4),x2=Math.min(width-2,centres[i]+w/2-4);
  if(x2<=x1)continue;
  for(const band of samples[i].convectiveBands??[]){
   if(!Number.isFinite(band.bottom)||!Number.isFinite(band.top)||band.bottom<0||band.top>45000||band.top<=band.bottom)continue;
   const y1=Math.max(2,(1-band.top/45000)*(height-1)),y2=Math.min(height-2,(1-band.bottom/45000)*(height-1));
   if(y2<=y1)continue;
   shapes.push({x:x1,y:y1,width:x2-x1,height:y2-y1,radius:Math.min(8,(x2-x1)/2,(y2-y1)/2)});
  }
 }
 return shapes;
}
export function drawConvectiveOutlines(canvas,samples,hours){
 if(!samples.some(s=>s.convectiveBands?.length))return;
 const box=canvas.getBoundingClientRect();
 const cells=hours.map(h=>h.getBoundingClientRect());
 const centres=cells.map(r=>Math.round(r.left+r.width/2-box.left));
 const shapes=convectiveOutlineShapes(samples,centres,canvas.width,canvas.height,cells.map(r=>r.width));
 if(!shapes.length)return;
 const ctx=canvas.getContext('2d');if(!ctx)return;
 ctx.save();
 ctx.strokeStyle='#b71c1c';ctx.lineWidth=2.2;ctx.setLineDash([6,4]);
 for(const r of shapes){
  ctx.beginPath();
  if(typeof ctx.roundRect==='function')ctx.roundRect(r.x,r.y,r.width,r.height,r.radius);
  else ctx.rect(r.x,r.y,r.width,r.height);
  ctx.stroke();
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
