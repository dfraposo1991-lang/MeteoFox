/* One independently published NOAA GFS native ceiling source. */
const MeteoFoxCeiling=(()=>{
 'use strict';
 const ROOT='https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/meteofox-gfs-hourly/ceiling/';
 const BOUNDS=[[17,-49],[65,30]], steps=Array.from({length:41},(_,i)=>i*3);
 let pending=null, checked=0, previous=null;
 function validate(payload){
  if(payload?.schema!==1||!Array.isArray(payload.runs)||!payload.runs.length||payload.runs.length>4)throw Error('Manifesto CEIL GFS inválido');
  let last=Infinity;
  return payload.runs.map(r=>{
   const time=Date.parse(r.run_utc),directory=new Date(time).toISOString().slice(0,13).replace(/[-T]/g,'')+'-gfs2';
   if(!(time<last)||time%21600000||r.directory!==directory||r.product!=='gfs-ceiling'||r.diagnostic_version!==2||r.rendering!=='bilinear-classes-v1'||JSON.stringify(r.size)!=='[2400,1800]'||r.source!=='NOAA GFS'||r.parameter!=='HGT:cloud ceiling'||r.unit!=='ft AGL'||r.clear_code!==16777214||r.missing_code!==16777215||r.resolution!==.25||r.projection!=='EPSG:3857'||JSON.stringify(r.bounds)!==JSON.stringify(BOUNDS)||r.frames?.length!==steps.length||r.point_tiles?.version!==1||r.point_tiles?.width!==317||r.point_tiles?.height!==193||r.point_tiles?.tile_size!==64)throw Error('Série CEIL GFS inválida');
   last=time;
   const frames=r.frames.map((f,i)=>{const step=steps[i];if(f.step!==step||Date.parse(f.valid_utc)!==time+step*3600000||f.file!==`CEIL_${String(step).padStart(3,'0')}.png`||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error('Prazo CEIL GFS inválido');return {...f,url:ROOT+directory+'/'+f.file+'?v='+f.sha256};});
   const hashes=r.point_tiles.hashes||{};
   for(let j=0;j<4;j++)for(let i=0;i<5;i++)if(!/^[a-f0-9]{64}$/.test(hashes[`${i}_${j}.png`]))throw Error('Grelha pontual CEIL GFS inválida');
   return {...r,frames,run:time,byTime:new Map(frames.map((f,i)=>[Date.parse(f.valid_utc),i]))};
  });
 }
 async function catalog(){
  if(previous&&Date.now()-checked<60000)return previous;
  if(!pending)pending=fetch(ROOT+'manifest.json?cycle='+Math.floor(Date.now()/60000),{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('CEIL GFS indisponível');return r.json();}).then(validate).then(runs=>{if(!previous||runs[0].run>=previous[0].run)previous=runs;checked=Date.now();return previous;}).catch(e=>{if(previous)return previous;throw e;}).finally(()=>pending=null);
  return pending;
 }
 async function latest(){return (await catalog())[0];}
 // All consumers resolve exact valid time against the same newest available RUN.
 // No substitutions from a neighbouring hour and never attribute this to IFS.
 async function at(stamp){
  if(!Number.isFinite(stamp))return null;
  const run=(await catalog()).find(r=>r.byTime.has(stamp));
  return run?{run,frame:run.frames[run.byTime.get(stamp)],index:run.byTime.get(stamp)}:null;
 }
 function tile(run,{lat,lng}){
  const [[south,west],[north,east]]=run.bounds;
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||lat<south||lat>north||lng<west||lng>east)return null;
  const {width,height,tile_size:size,hashes}=run.point_tiles;
  const x=Math.min(width-1,Math.floor((lng-west)*4+.5)),y=Math.min(height-1,Math.floor((north-lat)*4+.5));
  const tileX=Math.floor(x/size),tileY=Math.floor(y/size),w=Math.min(size,width-tileX*size),h=Math.min(size,height-tileY*size);
  const name=`${tileX}_${tileY}.png`;
  return {url:ROOT+run.directory+'/points/'+name+'?v='+hashes[name],x:x%size,y:y%size,width:w,height:h,rows:h*run.frames.length};
 }
 const images=new Map();
 function image(url){
  if(!images.has(url)){
   const p=new Promise((resolve,reject)=>{const img=new Image();img.crossOrigin='anonymous';img.onload=()=>resolve(img);img.onerror=reject;img.src=url;});
   images.set(url,p);p.catch(()=>images.delete(url));if(images.size>12)images.delete(images.keys().next().value);
  }
  return images.get(url);
 }
 async function point(point,stamps){
  const runs=await catalog();
  const groups=new Map();
  stamps.forEach((stamp,i)=>{const run=runs.find(r=>r.byTime.has(stamp));if(run){if(!groups.has(run))groups.set(run,[]);groups.get(run).push({stamp,i});}});
  const out=stamps.map(()=>null);
  await Promise.all([...groups].map(async([run,items])=>{
   const t=tile(run,point);if(!t)return;
   try{
    const img=await image(t.url);if(img.naturalWidth!==t.width||img.naturalHeight!==t.rows)return;
    const canvas=document.createElement('canvas');canvas.width=1;canvas.height=t.rows;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return;
    ctx.drawImage(img,t.x,0,1,t.rows,0,0,1,t.rows);
    const pixels=ctx.getImageData(0,0,1,t.rows).data;
    for(const {stamp,i} of items){const k=(run.byTime.get(stamp)*t.height+t.y)*4;if(pixels[k+3]!==255)continue;const value=pixels[k]*65536+pixels[k+1]*256+pixels[k+2];out[i]=reading(value,run.run);}
   }catch{}
  }));
  return out;
 }
 function reading(v,run){return v===16777215?null:v===16777214?{clear:true,feet:null,run}:{clear:false,feet:v,run};}
 const runLabel=run=>'GFS · RUN '+new Date(run).toISOString().slice(0,13).replace('T',' ')+'Z';
 return {catalog,latest,at,point,tile,image,reading,runLabel,validate};
})();
if(typeof module!=='undefined')module.exports=MeteoFoxCeiling;
