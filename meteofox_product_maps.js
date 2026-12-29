// Supplementary Area B charts. Coordinates are geographic, displayed in Web Mercator.
const productMaps = (() => {
 const west=-10, east=-6, south=36.9, north=42.2;
 const merc=lat=>Math.log(Math.tan(Math.PI/4+lat*Math.PI/360));
 const width=400, height=Math.round(width*(merc(north)-merc(south))/((east-west)*Math.PI/180));
 const px=lon=>(lon-west)*width/(east-west);
 const py=lat=>(merc(north)-merc(lat))*height/(merc(north)-merc(south));
 // Natural Earth 1:10m coast and international boundary, clipped to Area B.
 const outlines=[[[-7.27,38.618],[-7.293,38.656],[-7.27,38.738],[-7.151,38.819],[-7.105,38.827]],[[-8.191,42.062],[-8.222,42.154]],[[-7.105,38.827],[-7.056,38.855],[-7.066,38.905],[-6.973,39.014],[-7.0,39.085],[-7.065,39.115]],[[-7.065,39.115],[-7.157,39.105],[-7.168,39.171],[-7.258,39.211],[-7.251,39.271],[-7.327,39.341],[-7.314,39.457],[-7.399,39.494],[-7.516,39.594],[-7.557,39.68],[-7.021,39.694],[-7.0,39.803],[-6.928,39.862],[-6.925,39.918],[-6.88,40.009],[-6.956,40.103],[-7.016,40.119],[-7.043,40.181],[-7.016,40.226],[-6.878,40.265],[-6.794,40.356],[-6.857,40.442],[-6.813,40.515],[-6.85,40.582],[-6.814,40.647],[-6.839,40.758],[-6.837,40.84],[-6.816,40.857],[-6.942,41.016],[-6.907,41.056],[-6.804,41.064],[-6.755,41.159],[-6.647,41.268],[-6.496,41.295],[-6.379,41.397],[-6.321,41.411],[-6.28,41.497],[-6.206,41.57],[-6.272,41.628],[-6.366,41.664],[-6.461,41.677],[-6.542,41.659],[-6.577,41.74],[-6.524,41.867],[-6.576,41.883],[-6.572,41.943],[-6.609,41.962],[-6.623,41.941],[-6.728,41.931],[-6.825,41.984],[-6.855,41.943],[-6.992,41.966],[-7.051,41.942],[-7.145,41.987],[-7.2,41.964],[-7.198,41.902],[-7.219,41.879],[-7.392,41.842],[-7.443,41.806],[-7.469,41.853],[-7.516,41.865],[-7.547,41.832],[-7.606,41.826],[-7.623,41.842],[-7.607,41.873],[-7.722,41.899],[-7.897,41.858],[-7.906,41.914],[-7.945,41.867],[-7.994,41.864],[-8.049,41.816],[-8.18,41.811],[-8.177,41.85],[-8.22,41.868],[-8.23,41.905],[-8.095,42.041],[-8.138,42.073],[-8.204,42.07],[-8.222,42.154],[-8.347,42.102],[-8.627,42.051],[-8.671,42.0],[-8.751,41.969]],[[-7.414,37.193],[-7.469,37.476],[-7.529,37.557],[-7.514,37.601],[-7.472,37.637],[-7.444,37.73],[-7.307,37.851],[-7.273,37.977],[-7.16,37.997],[-7.123,38.04],[-7.024,38.023],[-6.948,38.197],[-7.104,38.174],[-7.167,38.272],[-7.359,38.446],[-7.27,38.618]],[[-6.315,36.9],[-6.223,36.902],[-6.195,36.932],[-6.345,36.9]],[[-6.447,36.9],[-6.5,36.96],[-6.893,37.167],[-6.918,37.215],[-6.853,37.295],[-6.931,37.234],[-6.963,37.234],[-6.928,37.172],[-7.101,37.224],[-7.127,37.215],[-7.086,37.206],[-7.414,37.193],[-7.408,37.165],[-7.49,37.179],[-7.82,36.999],[-7.991,37.014],[-7.977,36.987],[-8.035,37.038],[-8.179,37.088],[-8.439,37.083],[-8.58,37.124],[-8.879,37.047],[-8.946,37.008],[-8.998,37.021],[-8.914,37.17],[-8.923,37.2],[-8.881,37.232],[-8.867,37.277],[-8.883,37.31],[-8.816,37.418],[-8.795,37.535],[-8.827,37.601],[-8.799,37.698],[-8.758,37.707],[-8.752,37.731],[-8.809,37.723],[-8.805,37.902],[-8.895,37.953],[-8.816,38.062],[-8.774,38.187],[-8.795,38.359],[-8.878,38.449],[-8.943,38.481],[-8.905,38.486],[-8.799,38.426],[-8.607,38.419],[-8.736,38.452],[-8.753,38.488],[-8.737,38.522],[-8.773,38.565],[-8.813,38.529],[-8.78,38.505],[-8.788,38.481],[-8.906,38.512],[-8.955,38.505],[-8.992,38.459],[-9.049,38.441],[-9.231,38.419],[-9.19,38.473],[-9.184,38.552],[-9.253,38.665],[-9.145,38.681],[-9.108,38.659],[-9.114,38.679],[-9.052,38.694],[-8.943,38.776],[-8.963,38.851],[-8.986,38.849],[-9.012,38.913],[-8.943,39.015],[-8.827,39.049],[-8.765,39.098],[-8.836,39.057],[-8.936,39.041],[-9.1,38.83],[-9.113,38.714],[-9.285,38.699],[-9.322,38.67],[-9.405,38.704],[-9.472,38.702],[-9.492,38.708],[-9.497,38.81],[-9.423,38.931],[-9.437,39.029],[-9.351,39.197],[-9.354,39.316],[-9.409,39.375],[-9.353,39.368],[-9.261,39.418],[-9.218,39.406],[-9.23,39.441],[-9.09,39.579],[-9.072,39.68],[-8.868,40.125],[-8.853,40.139],[-8.785,40.119],[-8.896,40.165],[-8.908,40.201],[-8.865,40.275],[-8.753,40.641],[-8.745,40.619],[-8.71,40.653],[-8.69,40.647],[-8.696,40.674],[-8.662,40.67],[-8.642,40.694],[-8.664,40.724],[-8.573,40.756],[-8.668,40.747],[-8.684,40.783],[-8.646,40.824],[-8.655,40.845],[-8.751,40.653],[-8.655,40.994],[-8.666,41.133],[-8.648,41.153],[-8.686,41.159],[-8.737,41.25],[-8.829,41.648],[-8.827,41.683],[-8.696,41.722],[-8.83,41.695],[-8.88,41.737],[-8.875,41.85],[-8.763,41.932],[-8.751,41.969],[-8.795,41.926],[-8.881,41.893],[-8.895,42.119],[-8.827,42.131],[-8.847,42.161],[-8.8,42.2]],[[-7.956,36.981],[-7.904,36.966],[-7.853,36.987],[-7.86,37.0],[-7.904,36.975],[-7.956,36.981]],[[-9.041,38.868],[-9.061,38.852],[-9.08,38.82],[-9.041,38.849],[-9.041,38.868]]];
 const KNOTS_PER_MS=1.9438444924406;
 const RAIN_LIMITS=[0.2,0.5,1,2,2.5,3,4,5,7,10,15,20,50];
 const RAIN_COLORS=["#48D0EF","#25B5EA","#168DD3","#19AAAA","#21A54A","#57B913","#9AD90B","#DBF000","#FFE324","#FF9D1C","#EF482C","#C8131C","#710A0C"];
 const GUST_LIMITS=[0,5,8,10,12,14,15,16,17,18,19,20,21,22,23,24,25,26,28,30,32,34,36,38,40,45,50,55,60,70,80,90,100];
 const GUST_COLORS=["#ECECEC","#D7E7EE","#B9D4E4","#A4C6DA","#7FB3D7","#4CA3DC","#B5D9B8","#8FD58F","#57D84B","#24C914","#F2EDC6","#EEE7B0","#E7DEA1","#E4D88B","#E9D061","#E9C542","#F0BB1E","#F2D5D5","#E9A1A1","#EE7272","#FF4B4B","#FF2020","#D3B5E1","#C08ED4","#A567B6","#82428F","#C59A46","#B3822C","#996200","#7F5200","#B6B6B6","#9E9E9E","#7C7C7C"];
 const ceilingLimits=[0,200,500,1000,1500,3000,5000];
 const ceilingColors=['#92204F','#D22D38','#E76A2F','#F6B13D','#E9E44A','#39AF69','#D7E7EE'];
 const cache=new Map();
 function cached(key,load){
  if(!cache.has(key))cache.set(key,load().catch(error=>{cache.delete(key);throw error}));
  return cache.get(key);
 }
 async function json(url){
  const response=await fetch(url,{cache:'no-store'});
  if(!response.ok)throw Error('Indisponível');
  return response.json();
 }
 function checkCycle(index,run,step){
  if(Date.parse(index.run_utc)!==Date.parse(run))throw Error('Outro ciclo');
  const valid=Date.parse(run)+step*3600000;
  const frame=index.frames.find(f=>f.step===step && Date.parse(f.valid_utc)===valid);
  if(!frame)throw Error('Prazo indisponível');
  return frame;
 }
 function productsRoot(run){
  const directory=new Date(run).toISOString().slice(0,13).replace(/[-T]/g,'');
  return './produtos_area_b/'+directory+'/';
 }
 async function readGrid(product,run,step){
  const root=productsRoot(run);
  const prefix=`forecast_B_${product}_`;
  const index=await cached(product+'/'+run,()=>json(root+prefix+'index.json'));
  const meta=checkCycle(index,run,step);
  if(meta.file!==prefix+String(step).padStart(3,'0')+'.json')throw Error('Ficheiro inválido');
  const payload=await json(root+meta.file+'?run='+encodeURIComponent(run));
  const f=payload.frame;
  if(Date.parse(payload.run_utc)!==Date.parse(run)||f.step!==step||Date.parse(f.valid_utc)!==Date.parse(meta.valid_utc)||f.resolution!==.1)throw Error('Grelha incompatível');
  return f;
 }
 function drawField(ctx,f,field,limits,colors){
  // Interpolate grid values in Web Mercator before applying the product scale.
  const pixels=ctx.getImageData(0,0,width,height);
  const palette=colors.map(color=>parseInt(color.slice(1),16));
  const dx=f.x[1]-f.x[0],dy=f.y[1]-f.y[0];
  const cols=Array.from({length:width},(_,col)=>{
   const lon=west+(col+.5)*(east-west)/width;
   const pos=Math.max(0,Math.min(f.x.length-1,(lon-f.x[0])/dx));
   const i=Math.min(Math.floor(pos),f.x.length-2);
   return {i,s:pos-i};
  });
  const northY=merc(north),extent=northY-merc(south);
  for(let row=0;row<height;row++){
   const lat=Math.atan(Math.sinh(northY-(row+.5)*extent/height))*180/Math.PI;
   const pos=Math.max(0,Math.min(f.y.length-1,(lat-f.y[0])/dy));
   const j=Math.min(Math.floor(pos),f.y.length-2),t=pos-j;
   const lower=f[field][j],upper=f[field][j+1];
   for(let col=0;col<width;col++){
    const {i,s}=cols[col];
    const values=[lower[i],lower[i+1],upper[i],upper[i+1]];
    const weights=[(1-s)*(1-t),s*(1-t),(1-s)*t,s*t];
    let coverage=0,sum=0;
    for(let n=0;n<4;n++)if(Number.isFinite(values[n])){
     coverage+=weights[n];sum+=weights[n]*values[n];
    }
    if(coverage<.5)continue;
    const value=sum/coverage;
    const index=limits.findLastIndex(limit=>value>=limit);
    const rgb=field==='rain'?window.MeteoFoxGrid.rainRgb(value,limits,palette,index):field==='gust'?window.MeteoFoxGrid.gustRgb(value,limits,palette,index):palette[index];
    if(rgb===undefined)continue;
    const k=4*(row*width+col);
    if(field==='rain'){window.MeteoFoxGrid.paintGustPixel(pixels.data,k,rgb,.8*window.MeteoFoxGrid.rainOpacityFactor(value));continue;}
    if(field==='gust'){window.MeteoFoxGrid.paintGustPixel(pixels.data,k,rgb,.8);continue;}
    pixels.data[k]=rgb>>16;pixels.data[k+1]=(rgb>>8)&255;pixels.data[k+2]=rgb&255;
    pixels.data[k+3]=255;
   }
  }
  ctx.putImageData(pixels,0,0);
 }
 function drawWind(ctx,rows,{x,y,width,height,pixelRatio}){
  const step=48*pixelRatio;
  const cells=new Map();
  for(const {latitude,longitude,u10_ms:u,v10_ms:v} of rows){
   if(![latitude,longitude,u,v].every(Number.isFinite))continue;
   const px=x(longitude),py=y(latitude);
   if(px<0||px>width||py<0||py>height)continue;
   const col=Math.floor(px/step),line=Math.floor(py/step);
   const distance=Math.hypot(px-(col+.5)*step,py-(line+.5)*step);
   const key=line+"/"+col;
   if(!cells.has(key)||distance<cells.get(key).distance)cells.set(key,{px,py,u,v,distance});
  }
  ctx.save();
  ctx.scale(pixelRatio,pixelRatio);
  ctx.lineCap="round";
  ctx.lineJoin="round";
  for(const {px,py,u,v} of cells.values()){
   const speed=Math.hypot(u,v);
   let knots=Math.round(speed*KNOTS_PER_MS/5)*5;
   const x0=px/pixelRatio,y0=py/pixelRatio;
   const lines=new Path2D(),flags=new Path2D();
   if(!knots)lines.arc(x0,y0,2.4,0,Math.PI*2);
   else{
    const dx=-u/speed,dy=v/speed;
    const length=Math.max(15,Math.floor(knots/50)*5+Math.floor(knots%50/10)*3+5);
    const tipX=x0+dx*length,tipY=y0+dy*length;
    lines.moveTo(x0,y0);
    lines.lineTo(tipX,tipY);
    let offset=0;
    while(knots>=50){
     const fx=tipX-dx*offset,fy=tipY-dy*offset;
     flags.moveTo(fx,fy);
     flags.lineTo(fx-dx*5,fy-dy*5);
     flags.lineTo(fx-dx*5-dy*7,fy-dy*5+dx*7);
     flags.closePath();
     knots-=50;
     offset+=5;
    }
    while(knots>=5){
     const full=knots>=10;
     if(!full&&offset===0)offset=3;
     const fx=tipX-dx*offset,fy=tipY-dy*offset,barb=full?7:4;
     lines.moveTo(fx,fy);
     lines.lineTo(fx+dx*2-dy*barb,fy+dy*2+dx*barb);
     knots-=full?10:5;
     offset+=3;
    }
   }
   ctx.strokeStyle="#ffffff";
   ctx.lineWidth=2.7;
   ctx.stroke(lines);
   ctx.stroke(flags);
   ctx.strokeStyle="#172b3d";
   ctx.fillStyle="#172b3d";
   ctx.lineWidth=1.15;
   ctx.stroke(lines);
   ctx.fill(flags);
  }
  ctx.restore();
 }
 async function drawRain(ctx,run,step){
  drawField(ctx,await readGrid('rain',run,step),'rain',RAIN_LIMITS,RAIN_COLORS);
 }
 async function drawGust(ctx,run,step){
  const frame=await readGrid('gust',run,step);
  drawField(ctx,frame,'gust',GUST_LIMITS,GUST_COLORS);
  const wind=frame.y.flatMap((latitude,j)=>frame.x.map((longitude,i)=>({
   latitude,longitude,u10_ms:frame.u[j][i],v10_ms:frame.v[j][i]
  })));
  drawWind(ctx,wind,{x:px,y:py,width,height,pixelRatio:1});
 }
 async function drawCeiling(ctx,run,step){
  const match=await MeteoFoxCeiling.at(Date.parse(run)+step*3600000);
  if(!match)throw Error('Ceiling GFS indisponível neste prazo');
  const {run:source,frame}=match;
  const image=await MeteoFoxCeiling.image(frame.url);
  const [[southBound,westBound],[northBound,eastBound]]=source.bounds;
  const x=lon=>(lon-westBound)*image.width/(eastBound-westBound);
  const y=lat=>(merc(northBound)-merc(lat))*image.height/(merc(northBound)-merc(southBound));
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(image,x(west),y(north),x(east)-x(west),y(south)-y(north),0,0,width,height);
  return source.run;
 }
 async function drawVisibility(ctx,run,step){
  const match=await MeteoFoxVisibility.at(Date.parse(run)+step*3600000);
  if(!match)throw Error('Visibilidade GFS indisponível neste prazo');
  const {run:source,frame}=match;
  const image=await MeteoFoxVisibility.image(frame.url);
  const [[southBound,westBound],[northBound,eastBound]]=source.bounds;
  const x=lon=>(lon-westBound)*image.width/(eastBound-westBound);
  const y=lat=>(merc(northBound)-merc(lat))*image.height/(merc(northBound)-merc(southBound));
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(image,x(west),y(north),x(east)-x(west),y(south)-y(north),0,0,width,height);
  return source.run;
 }
 // Match the projected plot and colour-bar rectangles used by both PNG renderers.
 function frameChart(canvas,map,{units,colors=[],labels=[]},transparent=false){
  canvas.width=1037;canvas.height=1650;
  const ctx=canvas.getContext('2d'), w=canvas.width, h=canvas.height;
  const left=.08*w, top=.045*h, plotW=.8*w, plotH=.915*h;
  if(!transparent){ctx.fillStyle='white';ctx.fillRect(0,0,w,h);}
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(map,left,top,plotW,plotH);
  const ink=transparent?'#fff':'#222';
  ctx.fillStyle=ink;ctx.textAlign='center';
  if(transparent){ctx.shadowColor='#081f31';ctx.shadowBlur=6;}
  ctx.font='20px sans-serif';
  function gridLine(x1,y1,x2,y2){
   ctx.beginPath();ctx.setLineDash([2,4]);ctx.strokeStyle='#7776';
   ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();ctx.setLineDash([]);
  }
  for(let lon=west;lon<=east;lon++){
   const x=left+px(lon)*plotW/width, label=Math.abs(lon).toFixed(1)+'°W';
   gridLine(x,top,x,top+plotH);
   ctx.fillText(label,x,top-12);ctx.fillText(label,x,top+plotH+28);
  }
  ctx.textAlign='right';
  for(let lat=Math.ceil(south);lat<=north;lat++){
   const y=top+py(lat)*plotH/height;
   gridLine(left,y,left+plotW,y);
   ctx.fillText(lat.toFixed(1)+'°N',left-8,y+7);
  }
  ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.strokeRect(left,top,plotW,plotH);
  if(!colors.length)return;
  const x=.912*w,y=.17*h,barW=.026*w,barH=.70*h,band=barH/colors.length;
  ctx.textAlign='center';ctx.font='22px sans-serif';
  ctx.fillText(units,x+barW/2,y-14);
  ctx.font='17px sans-serif';ctx.textAlign='left';
  labels.forEach((label,i)=>{
   const edge=y+barH-i*band;
   if(i<colors.length){
    ctx.fillStyle=colors[i];ctx.fillRect(x,edge-band,barW,band+1);
   }
   ctx.fillStyle=ink;ctx.fillText(label,x+barW+4,edge+5);
  });
  ctx.strokeRect(x,y,barW,barH);
 }
 function mapBuffer(pixelRatio=1,transparent=false){
  const map=document.createElement('canvas');
  map.width=width*pixelRatio;
  map.height=height*pixelRatio;
  if(!transparent){
   const ctx=map.getContext('2d');
   ctx.fillStyle='#fafafa';
   ctx.fillRect(0,0,map.width,map.height);
  }
  return map;
 }
 function drawOutlines(ctx,transparent=false){
  ctx.strokeStyle='#384655';ctx.lineWidth=1.2;ctx.beginPath();
  for(const line of outlines)line.forEach(([lon,lat],i)=>{if(i)ctx.lineTo(px(lon),py(lat));else ctx.moveTo(px(lon),py(lat))});
  if(transparent){
   ctx.strokeStyle='#122b3e';ctx.lineWidth=2.6;ctx.stroke();
   ctx.strokeStyle='#fff';ctx.lineWidth=1.35;
  }
  ctx.stroke();
 }
 async function prepareOne(id,draw,run,step,transparent=false){
  try{
   const external=id==='ecmwfVisibility'?MeteoFoxVisibility:id==='ecmwfCeiling'?MeteoFoxCeiling:null;
   const vis=external?await external.at(Date.parse(run)+step*3600000):null;
   if(external&&!vis)return null;
   return await cached(id+'/'+run+'/'+step+'/'+transparent+(vis?'/'+vis.run.run:''),async()=>{
    const buffer=mapBuffer(1,transparent);
    const ctx=buffer.getContext('2d');
    const sourceRun=await draw(ctx,run,step);
    if(Number.isFinite(sourceRun))buffer.sourceRun=sourceRun;
    drawOutlines(ctx,transparent);
    return buffer;
   });
  }catch{return null}
 }
 const gustLabels=new Set([0,5,10,15,20,25,30,40,50,60,80,100]);
 const products=[
  ['ecmwfRain',drawRain,{units:'mm',colors:RAIN_COLORS,labels:['0,1–0,2',...RAIN_LIMITS.slice(1)]}],
  ['ecmwfGust',drawGust,{units:'kt',colors:GUST_COLORS,labels:GUST_LIMITS.map(n=>gustLabels.has(n)?n:'')}],
  ['ecmwfCeiling',drawCeiling,{units:'ft AGL',colors:ceilingColors,labels:[...ceilingLimits,'∞']}],
  ['ecmwfVisibility',drawVisibility,{units:'m',colors:['#FF0000','#FF8000','#FFFF00','#00FF00','#6666F3','#999999'],labels:[0,100,500,1000,5000,10000,20000]}]
 ];
 return {
  async chart(product,run,step,transparent=false){
   const idForProduct={ceiling:'ecmwfCeiling',visibility:'ecmwfVisibility'}[product];
   const entry=products.find(([id])=>id===idForProduct);
   if(!entry)return null;
   const [id,draw,style]=entry;
   const map=await prepareOne(id,draw,run,step,transparent);
   if(!map)return null;
   const canvas=document.createElement('canvas');
   frameChart(canvas,map,style,transparent);
   return canvas;
  },
  renderGrid(canvas,draw,style,transparent=false){
   const pixelRatio=2;
   const buffer=mapBuffer(pixelRatio,transparent);
   const ctx=buffer.getContext('2d');
   draw(ctx,{x:lon=>px(lon)*pixelRatio,y:lat=>py(lat)*pixelRatio,
    width:buffer.width,height:buffer.height,pixelRatio});
   ctx.save();
   ctx.scale(pixelRatio,pixelRatio);
   drawOutlines(ctx,transparent);
   ctx.restore();
   frameChart(canvas,buffer,style,transparent);
  },
  prepare(run,step){
   return Promise.all(products.map(([id,draw])=>prepareOne(id,draw,run,step)));
  },
  display(charts){
   products.forEach(([id,,style],i)=>{
    const canvas=document.getElementById(id),status=canvas.nextElementSibling;
    if(charts[i]){frameChart(canvas,charts[i],style);if(Number.isFinite(charts[i].sourceRun))canvas.dataset.sourceRun=String(charts[i].sourceRun);}
    else {delete canvas.dataset.sourceRun;status.textContent='A aguardar carta deste run e prazo.';}
    canvas.hidden=!charts[i];
    status.hidden=Boolean(charts[i]);
   });
  }
 };
})();
