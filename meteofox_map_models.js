(()=>{
const map=appMap, by=id=>document.getElementById(id),bar=by('mfModelBar'),btn=by('tracado');
const models={f:'IFS',a:'AIFS',g:'GFS',i:'ICON'};
const ids={a:'aifs_single',g:'gfs',i:'icon_global'};
const names={lcc:'cloud_low',mcc:'cloud_medium',hcc:'cloud_high',tcc:'cloud_total'};
const areaA=[[22.5,-49],[50.5,19]],areaB=[[36.9,-10],[42.2,-6]];
const notice=by('wxUnavailable');
let m='f',product='',chart=false,layer,lines=[],serial=0,selection=0,series=[],charts,requested='';
const wx=window.wxTime={
 times:[],index:0,run:0,
 get active(){return this.times.length>0},
 get chart(){return chart},
 get chartRun(){return chart&&lines.length?Date.parse(charts.cycle_utc):null},
 set(index){if(this.times[index]){this.index=index;paint();window.wxSync()}},
 match(t){if(chart&&charts&&nativeTime!==t){nativeTime=t;if(t===null)resetLayer();else paint(t)}}
};
let nativeTime=null;
const pane=map.createPane('synopticIFS');pane.style.cssText='z-index:675;pointer-events:none';
map.createPane('modelCloud').style.cssText='z-index:525;pointer-events:none';
const canvas=L.DomUtil.create('canvas','leaflet-zoom-hide',pane);
canvas.style.cssText='position:absolute;pointer-events:none';
function render(){
 canvas.hidden=!chart||!lines.length;if(canvas.hidden)return;
 const size=map.getSize(),dpr=Math.min(devicePixelRatio||1,2);
 L.DomUtil.setPosition(canvas,map.containerPointToLayerPoint([0,0]));
 canvas.width=size.x*dpr;canvas.height=size.y*dpr;
 canvas.style.width=size.x+'px';canvas.style.height=size.y+'px';
 const c=canvas.getContext('2d');c.scale(dpr,dpr);c.lineJoin='round';c.lineCap='round';
 const project=([x,y])=>map.latLngToContainerPoint([y,x]);
 function text(s,x,y,col,n){c.font='bold '+n+'px system-ui';c.textAlign='center';c.strokeStyle='#fff';c.lineWidth=3;c.strokeText(s,x,y);c.fillStyle=col;c.fillText(s,x,y)}
 const nw=project([-49,50.5]),se=project([19,22.5]);
 c.beginPath();c.rect(nw.x,nw.y,se.x-nw.x,se.y-nw.y);c.clip();
 const colors={cold:'#005de1',warm:'#e12b31',occluded:'#9926bd',stationary:'#087467',instability_line:'#000',isobar:'#2d4356'};
 const notes=[];
 for(const [k,a,p,code,side] of lines){
  if(k==='pressure_center'||k==='triple_point'){notes.push([k,project(a),p,code]);continue}
  const iso=k==='isobar',li=k==='instability_line',color=colors[k];
  if(!color)continue;
  const pts=a.map(project),ds=[0];
  c.beginPath();c.moveTo(pts[0].x,pts[0].y);
  for(let i=1;i<pts.length;i++){const q=pts[i];c.lineTo(q.x,q.y);ds.push(ds[i-1]+q.distanceTo(pts[i-1]))}
  const len=ds.at(-1);c.setLineDash(li?[9,5,2,5]:k==='stationary'?[7,4]:[]);
  c.strokeStyle=iso?'#ffffffe0':'#ffffffea';c.lineWidth=iso?2.3:4.7;c.stroke();
  c.strokeStyle=color;c.lineWidth=iso?.9:2.6;c.stroke();c.setLineDash([]);
  if(k==='stationary'||li||len<14)continue;
  let i=1;const spacing=iso?275:k==='occluded'?28:48;
  const count=Math.max(1,Math.floor(len/spacing));
  for(let j=0;j<count;j++){
   const target=(j+.5)*len/count;
   while(i<ds.length-1&&ds[i]<target)i++;
   const b=pts[i-1],e=pts[i],t=(target-ds[i-1])/(ds[i]-ds[i-1]||1),x=b.x+t*(e.x-b.x),y=b.y+t*(e.y-b.y);
   if(x<0||y<0||x>size.x||y>size.y)continue;
   if(iso){if(len>150)text(p,x,y,color,10);continue}
   c.save();c.translate(x,y);c.rotate(Math.atan2(e.y-b.y,e.x-b.x));if(side==='right')c.scale(1,-1);
   c.beginPath();if(k==='warm'||(k==='occluded'&&j%2))c.arc(0,0,6,Math.PI,2*Math.PI);
   else{c.moveTo(-6,0);c.lineTo(0,-8);c.lineTo(6,0)}
   c.closePath();c.strokeStyle='white';c.lineWidth=.9;c.stroke();c.fillStyle=color;c.fill();c.restore();
  }
 }
 for(const [k,{x,y},p,code] of notes){
  if(k==='triple_point'){c.beginPath();c.arc(x,y,4.5,0,Math.PI*2);c.fillStyle='#ffcb48';c.fill();c.strokeStyle='#15334b';c.lineWidth=1.5;c.stroke();text('PT',x+13,y-8,'#143750',11)}
  else{const col=code==='B'?'#ad1535':'#084e98';text(code,x,y-2,col,16);text(p,x,y+11,col,12)}
 }
}
map.on('moveend zoomend resize',render);
const combinedWind='gust',mapView=true;
function valueOf(row,product){if(product==="wind_speed_10m_derived")return Number(row.wind_speed_10m_ms??row.value);return Number(row.value)}
const KNOTS_PER_MS=1.9438444924406;
const RAIN_LIMITS=[0.2,0.5,1,2,3,4,5,7,10,15,20,50];
const RAIN_COLORS=["#48D0EF","#17BCCC","#19AA80","#21A54A","#57B913","#9AD90B","#DBF000","#FFE324","#FF9D1C","#EF482C","#C8131C","#710A0C"];
const GUST_LIMITS=[0,5,8,10,12,14,15,16,17,18,19,20,21,22,23,24,25,26,28,30,32,34,36,38,40,45,50,55,60,70,80,90,100];
const GUST_COLORS=["#ECECEC","#D7E7EE","#B9D4E4","#A4C6DA","#7FB3D7","#4CA3DC","#B5D9B8","#8FD58F","#57D84B","#24C914","#F2EDC6","#EEE7B0","#E7DEA1","#E4D88B","#E9D061","#E9C542","#F0BB1E","#F2D5D5","#E9A1A1","#EE7272","#FF4B4B","#FF2020","#D3B5E1","#C08ED4","#A567B6","#82428F","#C59A46","#B3822C","#996200","#7F5200","#B6B6B6","#9E9E9E","#7C7C7C"];
const CLOUD_LIMITS=[0,20,40,60,80,100];
const CLOUD_COLORS=["#f5f8fa","#cbdae6","#9eb9ce","#7896b3","#507395","#31516f"];
function scale(limits,colors,units){
 return {limits,colors,units,labels:limits.map(n=>String(n).replace(".",","))};
}
const rainScale=scale(RAIN_LIMITS,RAIN_COLORS,"mm");
const gustScale=scale(GUST_LIMITS,GUST_COLORS,"kt");
const gustLabels=new Set([0,5,10,15,20,25,30,40,50,60,80,100]);
gustScale.labels=GUST_LIMITS.map(value=>gustLabels.has(value)?String(value):"");
const cloudScale=scale(CLOUD_LIMITS,CLOUD_COLORS,"%");
function productScale(product){
 return product==="precipitation_total"?rainScale:product===combinedWind?gustScale:cloudScale;
}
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

function drawField(ctx,rows,product,model,geometry){
 const {width,height}=geometry;
 const colors=productScale(product);
 const factor=product===combinedWind?KNOTS_PER_MS:1;
 const values=rows.map(row=>valueOf(row,product)*factor);
 // Coarse CSVs are cut at Area B. Hold the last row/column for up to one grid interval at the cut.
 const edgeCells=mapView&&(model==="aifs_single"||model==="gfs")?1:.5;
 const sample=model==="icon_global"?iconSampler(rows,values,geometry):regularSampler(rows,values,geometry,edgeCells);
 const pixels=ctx.getImageData(0,0,width,height);
 const palette=colors.colors.map(color=>parseInt(color.slice(1),16));
 for(let line=0;line<height;line++)for(let col=0;col<width;col++){
  const value=sample(col,line);
  if(!Number.isFinite(value))continue;
  const rgb=palette[colors.limits.findLastIndex(limit=>value>=limit)];
  if(rgb===undefined)continue;
  const pixel=(line*width+col)*4;
  pixels.data[pixel]=rgb>>16;
  pixels.data[pixel+1]=(rgb>>8)&255;
  pixels.data[pixel+2]=rgb&255;
  pixels.data[pixel+3]=255;
 }
 ctx.putImageData(pixels,0,0);
}
const cache=new Map();
function read(file){
 if(!cache.has(file)){
  const request=fetch(file,{cache:'no-cache'}).then(r=>{
   if(!r.ok)throw Error(file);
   return r.json()
  }).catch(e=>{cache.delete(file);throw e});
  cache.set(file,request);
  if(cache.size>24)cache.delete(cache.keys().next().value)
 }
 return cache.get(file)
}
const stamp=s=>Date.parse(s.replace(/T(\d\d)Z$/,'T$1:00Z'));
function unavailable(key){
 const label=key==='chart'?'Traçado':window.wxNames[key]||document.querySelector('[data-cloud="'+key+'"]')?.parentElement.textContent||key;
 notice.textContent='Indisponível · '+label+' · '+models[m];notice.hidden=false;
 if(key==='chart'){btn.title=notice.textContent;btn.textContent='Indisponível'}
}
window.wxFail=unavailable;
function resetLayer(){
 ++serial;
 if(layer){map.removeLayer(layer);layer=null}
 lines=[];render()
}
function gridImage(frame,rows,key,model){
 const zone=frame?areaA:areaB;
 const [[south,west],[north,east]]=zone;
 const merc=lat=>Math.asinh(Math.tan(lat*Math.PI/180));
 const image=document.createElement('canvas'),width=image.width=frame?680:240;
 const height=image.height=Math.round(width*(merc(north)-merc(south))*180/Math.PI/(east-west));
 const x=lon=>(lon-west)*width/(east-west),y=lat=>(merc(north)-merc(lat))*height/(merc(north)-merc(south));
 const ctx=image.getContext('2d');
 if(frame){
  const values=frame[key];
  if(!values)throw Error(key);
  for(let j=0;j<frame.y.length;j++){
   const start=Math.max(0,Math.round(y(frame.y[j]+.125))),end=Math.min(height,Math.round(y(frame.y[j]-.125)));
   for(let i=0;i<frame.x.length;i++){
    const value=values[j][i];if(value==null)continue;
    ctx.fillStyle=CLOUD_COLORS[CLOUD_LIMITS.findLastIndex(v=>value>=v)];
    const left=Math.round(x(frame.x[i]-.125));
    ctx.fillRect(left,start,Math.round(x(frame.x[i]+.125))-left,end-start)
   }
  }
 }else{
  if(!rows.some(r=>Number.isFinite(r.value)))throw Error(key);
  drawField(ctx,rows,key==='rain'?'precipitation_total':key,ids[model],{width,height,x,y})
 }
 return L.imageOverlay(image.toDataURL(),zone,{pane:'modelCloud',opacity:.8,interactive:false,attribution:model==='g'?'NOAA GFS':model==='i'?'DWD ICON':'ECMWF · CC BY 4.0'})
}
async function paint(time=wx.times[wx.index]){
 resetLayer();const token=serial;
 notice.hidden=true;btn.textContent='Traçado';
 const step=series[wx.index];
 if(chart){
  const lead=(time-Date.parse(charts.cycle_utc))/3600000;
  if(charts.steps.includes(lead)){
   try{
    const geo=await read('./data/fronts/natl_t'+String(lead).padStart(3,'0')+'.geojson?run='+encodeURIComponent(charts.cycle_utc));
    if(token!==serial)return;
    const meta=geo.properties;
    if(meta.area!=='A'||meta.version!==8||Date.parse(meta.valid_utc)!==time||meta.cycle_utc!==charts.cycle_utc)throw Error('chart');
    lines=geo.features.map(f=>{const p=f.properties;return [p.front_type||p.kind,f.geometry.coordinates,p.pressure_hpa,p.code,p.side]});
    render()
   }catch(e){if(token===serial)unavailable('chart')}
  }else unavailable('chart')
 }
 if(!product||token!==serial||!step)return;
 try{
  let image;
  if(m==='f'){
   const data=await read('./'+step.file+'?run='+wx.run);
   if(token!==serial)return;
   if(Date.parse(data.run_utc)!==wx.run||Date.parse(data.frame.valid_utc)!==time)throw Error(product);
   image=gridImage(data.frame,null,product,m)
  }else{
   const {csvRows}=await import('./meteofox_model_sources.js');
   const rows=await csvRows(step.url);
   if(token!==serial)return;
   image=gridImage(null,rows,product,m)
  }
  layer=image.addTo(map)
 }catch(e){if(token===serial)unavailable(product)}
}
let sources;
function regional(step,key,model){
 const hours=model==='a'?6:3;
 const field=step.fields[key==='rain'?(hours===6?'precipitation_total':'precipitation_3h'):key==='gust'?(model==='i'?'wind_max10':'wind_gust'):names[key]];
 if(field?.status!=='success'||!field.url)return false;
 if(key==='rain'){
  const t=field.temporal;
  if(t?.step_type!=='accum'||t.end_step!==step.lead_hours||t.end_step-t.start_step!==hours||t.start_step<0)return false
 }
 return {url:field.url,time:stamp(step.valid_time)}
}
async function choose(){
 const token=++selection,old=wx.times[wx.index];
 window.wxStop();resetLayer();wx.times=[];series=[];nativeTime=null;notice.hidden=true;
 btn.disabled=m!=='f';btn.textContent='Traçado';btn.setAttribute('aria-pressed',String(chart));
 btn.title=btn.disabled?'Disponível apenas no IFS':'Traçado IFS';
 by('animateWind').disabled=m!=='f';
 by('rainHours').textContent=m==='a'?'6 h':'3 h';
 by('wxCloudModel').textContent='Nebulosidade · '+models[m];
 for(const b of by('modelSet').children)b.setAttribute('aria-pressed',String(m===b.dataset.m));
 for(const b of document.querySelectorAll('[data-cloud]'))b.checked=b.dataset.cloud===product;
 if(m!=='f'){
  by('fcRain').checked=product==='rain';by('fcGust').checked=product==='gust';by('fcTheta').checked=product==='thetae';
  for(const b of document.querySelectorAll('[data-fc-product]'))b.checked=b.dataset.fcProduct===product
 }
 window.wxSync();
 try{
  if(chart){
   charts=await read('./data/fronts/index.json');
   if(token!==selection)return;
   if(charts.area!=='A'||!charts.steps.length||Date.parse(charts.cycle_utc)+84*3600000<Date.now())throw Error('chart')
  }
  if(m==='f'&&product){
   const index=await read('./forecast_A_cloud_rgb_index.json');
   if(token!==selection)return;
   wx.run=Date.parse(index.run_utc);
   series=index.frames.map(f=>({...f,time:Date.parse(f.valid_utc)}))
  }else if(chart){
   wx.run=Date.parse(charts.cycle_utc);
   series=charts.steps.map(h=>({time:wx.run+h*3600000}))
  }else if(product){
   const api=await import('./meteofox_model_sources.js');
   sources??=api.loadModels();
   const entry=(await sources)[ids[m]];
   if(token!==selection)return;
   wx.run=stamp(entry.cycle);
   series=Object.values(entry.steps).map(step=>regional(step,product,m)).filter(Boolean).sort((a,b)=>a.time-b.time)
  }else return;
  if(!series.length)throw Error(product);
  wx.times=series.map(f=>f.time);
  wx.index=old?wx.times.reduce((best,t,i)=>Math.abs(t-old)<Math.abs(wx.times[best]-old)?i:best,0):0;
  if(!window.wxCurrent())paint();
  window.wxSync()
 }catch(e){if(token===selection)unavailable(product||'chart')}
}
window.wxHandle=k=>{
 if(m==='f'){
  requested=window.wxCurrent()===k?'':k;
  product='';choose();return false
 }
 product=product===k?'':k;choose();return true
};
btn.onclick=()=>{chart=!chart;choose()};
for(const b of by('modelSet').children)b.onclick=()=>{
 if(m===b.dataset.m)return;
 product=product||window.wxCurrent()||requested;
 window.wxReset();requested='';m=b.dataset.m;chart=false;
 if(m==='f'&&window.wxNames[product]){window.wxNative(product);return}
 choose()
};
for(const b of document.querySelectorAll('[data-cloud]'))b.onchange=()=>{
 product=b.checked?b.dataset.cloud:'';
 requested='';window.wxReset();choose()
};
L.DomEvent.disableClickPropagation(bar);L.DomEvent.disableScrollPropagation(bar);
choose()
})();
