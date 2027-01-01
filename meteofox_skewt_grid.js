/* MeteoFox: regional profiles from the existing IFS LABS collection, per immutable cycle. */
(function(root){
'use strict';
const STEPS=Array.from({length:16},(_,i)=>9+3*i), LEVELS=[1000,925,850,700,600,500,400,300,250,200];
const REGIONS={A:{bounds:[-49,30,17,65],resolution:.25,nx:317,ny:193},B:{bounds:[-10,-6,36.9,42.2],resolution:.1,nx:41,ny:54}};
const hex=/^[a-f0-9]{64}$/, ref=/^[a-f0-9]{40}$/;
const equal=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((v,i)=>v===b[i]);
const fail=()=>{throw Error('Perfil regional indisponível ou incompatível com o RUN')};
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
function locate(lat,lon){
 if(!Number.isFinite(lat)||!Number.isFinite(lon))return null;
 for(const region of ['B','A']){
  const {bounds:[w,e,s,n],resolution:r,nx,ny}=REGIONS[region];
  if(lon<w||lon>e||lat<s||lat>n)continue;
  const x=Math.min(nx-1,Math.floor((lon-w)/r+.50000001)),y=Math.min(ny-1,Math.floor((lat-s)/r+.50000001));
  const x0=Math.floor(x/20)*20,y0=Math.floor(y/20)*20;
  return {region,x,y,x0,y0,w:Math.min(20,nx-x0),h:Math.min(20,ny-y0),lat:s+y*r,lon:w+x*r,resolution:r,tile:region+'-'+String(y0/20).padStart(2,'0')+'-'+String(x0/20).padStart(2,'0')+'.bin.gz'};
 }
 return null;
}
function validateManifest(m,p){
 if(m.schema!==1||m.run_utc!==p.run_utc||m.source_resolution!==.1||m.scale!==.1||m.missing!==-32768||m.tile_size!==20||!equal(m.steps,STEPS)||!equal(m.levels,LEVELS)||!equal(m.fields,['t','r','u','v'])||!equal(m.units,['degC','%','m/s','m/s']))fail();
 for(const [k,r] of Object.entries(REGIONS)){
  const actual=m.regions?.[k];if(!actual||!equal(actual.bounds,r.bounds)||actual.nx!==r.nx||actual.ny!==r.ny||actual.resolution!==r.resolution)fail();
 }
 if(!STEPS.every(s=>typeof m.terrain_mask_steps?.[s]==='boolean'))fail();
}
async function checkedFetch(url,hash,size,fetcher){
 const r=await fetcher(url,{cache:'force-cache',credentials:'omit',referrerPolicy:'no-referrer'});if(!r.ok)fail();
 const b=await r.arrayBuffer();
 if(b.byteLength>1500000||(size&&b.byteLength!==size)||await sha(b)!==hash)fail();
 return b;
}
function createLoader(data,fetcher=fetch){
 const p=data.regional_soundings;
 let manifestPromise;const tilePromises=new Map();
 function manifest(){
  if(!p||p.schema!==1||p.run_utc!==data.run_utc||!ref.test(p.ref)||!hex.test(p.manifest_sha256))fail();
  if(!manifestPromise){
   manifestPromise=checkedFetch('https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/'+p.ref+'/manifest.json',p.manifest_sha256,null,fetcher)
    .then(b=>{const m=JSON.parse(new TextDecoder().decode(b));validateManifest(m,p);return m;});
   manifestPromise.catch(()=>{manifestPromise=null});
  }
  return manifestPromise;
 }
 return async function profile(lat,lon){
  const pt=locate(lat,lon);if(!pt)throw Error('Localização fora da Área A');
  const m=await manifest(),entry=m.tiles?.[pt.tile];
  if(!entry||!hex.test(entry.sha256)||!Number.isInteger(entry.bytes)||entry.bytes<20)fail();
  if(!tilePromises.has(pt.tile)){
   const promise=checkedFetch('https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/'+p.ref+'/'+pt.tile,entry.sha256,entry.bytes,fetcher)
    .then(async b=>{
     const raw=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
     const view=new DataView(raw),magic=new TextDecoder().decode(raw.slice(0,4));
     if(raw.byteLength!==20+16*10*pt.w*pt.h*8||magic!=='SK'+pt.region+'1'||view.getUint32(4,true)!==Date.parse(p.run_utc)/1000||![pt.x0,pt.y0,pt.w,pt.h,16,10].every((v,i)=>view.getUint16(8+i*2,true)===v))fail();
     return view;
    });
   tilePromises.set(pt.tile,promise);promise.catch(()=>tilePromises.delete(pt.tile));
   if(tilePromises.size>6)tilePromises.delete(tilePromises.keys().next().value);
  }
  const b=await tilePromises.get(pt.tile);
  const local=(pt.y-pt.y0)*pt.w+pt.x-pt.x0;
  return {point:pt,run:p.run_utc,steps:STEPS.map((step,i)=>{
   const layers=[];
   for(let j=0;j<LEVELS.length;j++){
    const offset=20+((i*10+j)*pt.h*pt.w+local)*8;
    const values=Array.from({length:4},(_,k)=>b.getInt16(offset+k*2,true));if(values.includes(-32768))continue;
    const [t,r,u,v]=values.map(x=>x/10);
    const gamma=Math.log(Math.max(.01,Math.min(100,r))/100)+17.625*t/(243.04+t);
    const td=243.04*gamma/(17.625-gamma);
    layers.push({hpa:LEVELS[j],temp_c:t,dewpoint_c:Math.round(td*100)/100,rh_percent:r,wind_kt:Math.round(Math.hypot(u,v)*1.9438444924406*10)/10,wind_dir_deg:Math.round((Math.atan2(-u,-v)*180/Math.PI+360)%360)});
   }
   return {step_h:step,valid_utc:new Date(Date.parse(p.run_utc)+step*3600000).toISOString().replace('.000Z','Z'),layers,mask:m.terrain_mask_steps[step]};
  })};
 };
}
const api={locate,createLoader,validateManifest,REGIONS};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.MeteoFoxSkewGrid=api;
})(typeof globalThis!=='undefined'?globalThis:this);
