/* Theta-E V2 — only the existing IFS scalar grid, synoptic lines and 10 m wind.
   No scheduling, model collection, wind animation or shared product styling. */
window.MeteoFoxThetae=(()=>{
 const levels=Object.freeze([260,270,280,290,300,310,320,330,340,350,360]);
 const finite=Number.isFinite;
 // March the native 0.5° cells, not pixels. Join only on a shared grid edge;
 // missing cells break the path. Longitudes/latitudes stay in geographic units.
 function contours({x,y,thetae:grid}){
  if(!Array.isArray(x)||!Array.isArray(y)||x.length<2||y.length<2||
     !Array.isArray(grid)||grid.length!==y.length||!grid.every(r=>Array.isArray(r)&&r.length===x.length))return [];
  const nx=x.length,ny=y.length,segments=new Map();
  for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){
   const v=[grid[j][i],grid[j][i+1],grid[j+1][i+1],grid[j+1][i]];
   if(!v.every(finite))continue;
   const min=Math.min(...v),max=Math.max(...v);if(min===max)continue;
   const a=[[x[i],y[j]],[x[i+1],y[j]],[x[i+1],y[j+1]],[x[i],y[j+1]]];
   const ids=[2*(j*nx+i),2*(j*nx+i+1)+1,2*((j+1)*nx+i),2*(j*nx+i)+1];
   // All multiples of 10 K actually crossed, including exceptional values
   // outside the displayed palette. Exact equal vertices are consistently high.
   for(let q=(Math.floor(min/10)+1)*10;q<=max;q+=10){
    const hits=[];
    for(let k=0;k<4;k++){
     const n=(k+1)%4;if((v[k]>=q)===(v[n]>=q))continue;
     const t=(q-v[k])/(v[n]-v[k]);
     hits.push({id:ids[k],p:[a[k][0]+t*(a[n][0]-a[k][0]),a[k][1]+t*(a[n][1]-a[k][1])]});
    }
    const add=(a,b)=>{if(!segments.has(q))segments.set(q,[]);segments.get(q).push([hits[a],hits[b]])};
    if(hits.length===2)add(0,1);
    else if(hits.length===4){
     const center=v.reduce((s,n)=>s+n,0)/4;
     if((v[0]>=q)===(center>=q)){add(0,1);add(2,3)}else{add(0,3);add(1,2)}
    }
   }
  }
  const lines=[];
  for(const [value,segs] of [...segments].sort((a,b)=>a[0]-b[0])){
   const adjacency=new Map(),used=new Uint8Array(segs.length);
   segs.forEach((s,i)=>s.forEach(p=>{if(!adjacency.has(p.id))adjacency.set(p.id,[]);adjacency.get(p.id).push(i)}));
   function extend(end,out){
    while(true){const next=adjacency.get(end.id)?.find(i=>!used[i]);if(next===undefined)break;
     used[next]=1;const a=segs[next];end=a[0].id===end.id?a[1]:a[0];out.push(end.p)}
   }
   for(let i=0;i<segs.length;i++){
    if(used[i])continue;used[i]=1;const [a,b]=segs[i],before=[a.p],after=[b.p];
    extend(a,before);extend(b,after);lines.push({value,points:before.reverse().concat(after)});
   }
  }
  return lines;
 }
 function isobarLead(index,run,stamp){
  const cycle=Date.parse(index?.cycle_utc),lead=(stamp-run)/3600000;
  return index?.area==='A'&&finite(run)&&finite(stamp)&&cycle===run&&
   Number.isInteger(lead)&&lead>=0&&Array.isArray(index.steps)&&index.steps.includes(lead)?lead:null;
 }
 function isobars(geo,run,stamp){
  const m=geo?.properties,lead=(stamp-run)/3600000;
  if(geo?.type!=='FeatureCollection'||m?.area!=='A'||m.version!==8||
     Date.parse(m.cycle_utc)!==run||Date.parse(m.valid_utc)!==stamp||m.step_hours!==lead||
     !Array.isArray(geo.features))return null;
  const bounds=m.bounds||[-49,19,22.5,50.5];
  if(![[-49,19,22.5,50.5],[-49,25,22.5,65],[-49,30,17,65]].some(b=>JSON.stringify(b)===JSON.stringify(bounds)))return null;
  const lines=[];
  for(const f of geo.features){
   const p=f?.properties;if(p?.kind!=='isobar'||!finite(p.pressure_hpa))continue;
   const g=f.geometry;
   const paths=g?.type==='LineString'?[g.coordinates]:g?.type==='MultiLineString'?g.coordinates:[];
   for(const points of paths){
    if(!Array.isArray(points)||points.length<2||!points.every(q=>Array.isArray(q)&&q.length>=2&&
       finite(q[0])&&finite(q[1])&&q[0]>=bounds[0]&&q[0]<=bounds[1]&&q[1]>=bounds[2]&&q[1]<=bounds[3]))continue;
    lines.push({value:p.pressure_hpa,points});
   }
  }
  return lines;
 }
 // Only sample real grid vertices. Prioritise the fine area, at a constant
 // screen density; no interpolation outside either data extent.
 function barbSamples(map,field,local,spacing=57){
  const accepted=[],occupied=new Map(),bounds=map.getBounds().pad(.08);
  const inside=(lat,lon)=>local&&lat>=local.y[0]&&lat<=local.y.at(-1)&&lon>=local.x[0]&&lon<=local.x.at(-1);
  for(const data of [local,field].filter(d=>d?.x?.length>1&&d?.y?.length>1&&d.u&&d.v)){
   const {x,y,u,v}=data;
   const first=map.latLngToContainerPoint([y[0],x[0]]),next=map.latLngToContainerPoint([y[0],x[1]]);
   const stride=Math.max(1,Math.ceil(spacing/Math.max(1,Math.abs(next.x-first.x))));
   for(let j=0;j<y.length;j+=stride){
    if(y[j]<bounds.getSouth()||y[j]>bounds.getNorth())continue;
    for(let i=0;i<x.length;i+=stride){
     if(x[i]<bounds.getWest()||x[i]>bounds.getEast()||data===field&&inside(y[j],x[i]))continue;
     const a=u[j]?.[i],b=v[j]?.[i];if(!finite(a)||!finite(b))continue;
     const point=map.latLngToContainerPoint([y[j],x[i]]),ix=Math.floor(point.x/spacing),iy=Math.floor(point.y/spacing);
     let close=false;
     for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      const other=occupied.get((ix+dx)+','+(iy+dy));if(other&&Math.hypot(point.x-other.x,point.y-other.y)<spacing*.8)close=true;
     }
     if(close||occupied.has(ix+','+iy))continue;
     occupied.set(ix+','+iy,point);
     accepted.push({point,latitude:y[j],longitude:x[i],knots:Math.round(Math.hypot(a,b)*1.9438444924406/5)*5,angle:Math.atan2(-a,-b)});
    }
   }
  }
  return accepted;
 }
 function drawBarb(c,{point,knots,angle}){
  c.save();c.translate(point.x,point.y);c.rotate(angle);
  c.beginPath();let k=knots;const flags=[];
  if(k===0)c.arc(0,0,3,0,Math.PI*2);
  else{
   c.moveTo(0,0);c.lineTo(0,-25);let p=-25;
   while(k>=50){c.moveTo(0,p);c.lineTo(10,p+4);c.lineTo(0,p+8);c.closePath();flags.push(p);p+=8;k-=50;}
   while(k>=10){c.moveTo(0,p);c.lineTo(10,p-4);p+=4;k-=10;}
   if(k===5){if(p===-25)p+=4;c.moveTo(0,p);c.lineTo(5,p-2);}
  }
  c.lineCap='round';c.lineJoin='round';c.strokeStyle='#ffffffe0';c.lineWidth=2.8;c.stroke();
  c.strokeStyle='#172b3d';c.lineWidth=1.35;c.stroke();
  for(const p of flags){c.beginPath();c.moveTo(0,p);c.lineTo(10,p+4);c.lineTo(0,p+8);c.closePath();c.fillStyle='#172b3d';c.fill()}
  c.restore();
 }
 function createOverlay(map,{anchor,transform,chartActive}){
  const pane=map.getPane('thetaeSynoptic')||map.createPane('thetaeSynoptic');
  pane.style.cssText='z-index:621;pointer-events:none';
  const canvas=document.createElement('canvas');canvas.className='leaflet-zoom-animated mf-thetae-synoptic';
  canvas.style.cssText='position:absolute;pointer-events:none';canvas.setAttribute('aria-hidden','true');canvas.hidden=true;pane.append(canvas);
  let frame=null;
  function paint(){
   if(!frame){canvas.hidden=true;return}
   canvas.hidden=false;
   const size=map.getSize(),dpr=Math.min(devicePixelRatio||1,2);
   if(!size.x||!size.y)return;
   anchor(map,canvas);canvas.width=size.x*dpr;canvas.height=size.y*dpr;
   canvas.style.width=size.x+'px';canvas.style.height=size.y+'px';
   const c=canvas.getContext('2d');c.scale(dpr,dpr);c.lineCap='round';c.lineJoin='round';
   const labels=[],occupied=[];
   const toScreen=([lon,lat])=>map.latLngToContainerPoint([lat,lon]);
   const visible=(p,margin=18)=>p.x>margin&&p.x<size.x-margin&&p.y>margin&&p.y<size.y-margin;
   function drawLines(lines,pressure){
    for(const line of lines){
     const pts=line.points.map(toScreen);if(pts.length<2)continue;
     c.beginPath();c.moveTo(pts[0].x,pts[0].y);
     for(const p of pts.slice(1))c.lineTo(p.x,p.y);
     c.strokeStyle=pressure?'#ffffffd9':'#24354a88';c.lineWidth=pressure?2.2:1.75;c.stroke();
     c.strokeStyle=pressure?'#24354a':'#f8fafc';c.lineWidth=pressure?1:.8;c.stroke();
     let length=0,last=-Infinity;
     for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i],d=Math.hypot(b.x-a.x,b.y-a.y);length+=d;
      if(length<40||length-last<190||!visible(b,32))continue;
      if(occupied.some(p=>Math.hypot(b.x-p.x,b.y-p.y)<72))continue;
      occupied.push(b);last=length;
      labels.push({p:b,text:pressure?String(line.value):line.value+' K',pressure});
     }
    }
   }
   // The original Traçado already paints its own isobars, if selected.
   const showPressure=!chartActive();
   drawLines(showPressure?frame.isobars||[]:[],true);
   drawLines(frame.contours,false);
   const barbs=frame.suppressWind?[]:barbSamples(map,frame.wind?.field,frame.wind?.local);
   for(const b of barbs)drawBarb(c,b);
   c.font='600 10px system-ui';c.textAlign='center';c.textBaseline='middle';
   for(const label of labels){c.strokeStyle=label.pressure?'#ffffffef':'#24354a';c.lineWidth=3;c.strokeText(label.text,label.p.x,label.p.y);
    c.fillStyle=label.pressure?'#24354a':'#ffffff';c.fillText(label.text,label.p.x,label.p.y)}
   canvas.dataset.valid=new Date(frame.stamp).toISOString();
   canvas.dataset.thetaContours=String(frame.contours.length);
   canvas.dataset.isobars=String(showPressure?(frame.isobars?.length||0):0);
   canvas.dataset.barbs=String(barbs.length);
  }
  function zoom(e){if(frame)transform(map,canvas,e.type==='zoomanim'?e:null)}
  map.on('zoom zoomanim',zoom);map.on('moveend resize',paint);
  return {set(next,opacity){frame=next;canvas.style.opacity=String(opacity);paint()},
   clear(){frame=null;canvas.hidden=true;delete canvas.dataset.valid;delete canvas.dataset.isobars;delete canvas.dataset.barbs;delete canvas.dataset.thetaContours},
   setOpacity(v){canvas.style.opacity=String(v)},refresh:paint};
 }
 return {levels,contours,isobarLead,isobars,barbSamples,createOverlay};
})();
