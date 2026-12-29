/* MeteoFox compact climate data v1. Read-only, lazy and same-origin; climate
   averages are a scenario, not an exact daily weather forecast. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoFoxAnnualData=api})(typeof window==='undefined'?globalThis:window,function(){
'use strict';
const DAY_BYTES=31,POINT_BYTES=4+365*DAY_BYTES,HEADER=7,ONE=Object.freeze([1/3,1/3,1/3]);
const finite=Number.isFinite;
function key(lat,lon){return Math.round(lat*100)+','+Math.round(lon*100)}
function tile(lat,lon){return Math.floor(lat)+'_'+Math.floor(lon)}
function seasonTile(lat,lon){
 const y=Math.round(lat),x=Math.round(lon);
 return Math.max(0,Math.min(9,Math.floor((y-17)/5)))+'_'+Math.max(0,Math.min(15,Math.floor((x+49)/5)))
}
async function unpack(input){
 let bytes=input instanceof Uint8Array?input:new Uint8Array(input);
 if(bytes[0]===31&&bytes[1]===139){
  if(typeof DecompressionStream==='undefined')throw Error('Compressed climate data unsupported');
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  bytes=new Uint8Array(await new Response(stream).arrayBuffer())
 }
 return bytes
}
function parse(bytes){
 if(!(bytes instanceof Uint8Array))bytes=new Uint8Array(bytes);
 if(bytes.length<HEADER||String.fromCharCode(...bytes.slice(0,4))!=='MFAC'||bytes[4]!==1)throw Error('Invalid climate baseline');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=view.getUint16(5,true);
 if(n<1||n>100||bytes.length!==HEADER+n*POINT_BYTES)throw Error('Invalid climate tile size');
 const cells=new Map();
 for(let i=0;i<n;i++){
  const p=HEADER+i*POINT_BYTES,lat=view.getInt16(p,true),lon=view.getInt16(p+2,true),k=lat+','+lon;
  if(lat<1700||lat>6500||lon<-4900||lon>3000||cells.has(k))throw Error('Invalid climate cell');
  cells.set(k,{view,offset:p+4,lat:lat/100,lon:lon/100})
 }
 return cells
}
function inside(poly,lat,lon){
 let hit=false,x=lon*1e4,y=lat*1e4;
 if(!Array.isArray(poly)||poly.length<6)return false;
 for(let i=0,j=poly.length-2;i<poly.length;j=i,i+=2){
  const ax=poly[i],ay=poly[i+1],bx=poly[j],by=poly[j+1],dx=bx-ax,dy=by-ay,eps=1e-6;
  if(x>=Math.min(ax,bx)-eps&&x<=Math.max(ax,bx)+eps&&y>=Math.min(ay,by)-eps&&y<=Math.max(ay,by)+eps&&Math.abs((x-ax)*dy-(y-ay)*dx)<=eps*Math.max(1,Math.abs(dx)+Math.abs(dy)))return true;
  if((ay>y)!==(by>y)&&x<dx*(y-ay)/dy+ax)hit=!hit
 }
 return hit
}
function haversine(lat,lon,point){
 const d=Math.PI/180,dy=(point[0]-lat)*d,dx=(point[1]-lon)*d;
 return 12742*Math.asin(Math.min(1,Math.sqrt(Math.sin(dy/2)**2+Math.cos(lat*d)*Math.cos(point[0]*d)*Math.sin(dx/2)**2)))
}
function resolveReference(index,lat,lon){
 if(index?.schema!==1||!finite(lat)||!finite(lon))return null;
 const matches=(index.islands||[]).filter(s=>inside(s.polygon,lat,lon));
 if(matches.length){
  // If coastline duplications overlap, prefer an actual validated reference
  // on the containing island; a completely unsupported island never falls
  // back to a mainland point or a neighbouring island.
  const refs=matches.flatMap(s=>(s.references||[]).map(r=>({...r,island:s.name,island_id:s.id})));
  if(!refs.length)return null;
  refs.sort((a,b)=>haversine(lat,lon,a.location)-haversine(lat,lon,b.location));
  return {...refs[0],source:'island',distance_km:haversine(lat,lon,refs[0].location)}
 }
 const candidates=(index.mainland||[]).filter(p=>Array.isArray(p)&&p.length===2&&p.every(finite));
 candidates.sort((a,b)=>haversine(lat,lon,a)-haversine(lat,lon,b));
 if(!candidates.length||haversine(lat,lon,candidates[0])>40)return null;
 return {source:'mainland',cell:candidates[0],location:candidates[0],distance_km:haversine(lat,lon,candidates[0])}
}
function probs(season,lat,lon,year,month,field){
 const j=season?.months?.indexOf(String(year)+'-'+String(month).padStart(2,'0'))??-1;
 if(season?.schema!==1||j<0)return ONE;
 const p=season.cells?.[Math.round(lat)+','+Math.round(lon)]?.[field]?.[j];
 if(!Array.isArray(p)||p.length!==3||p.some(x=>!finite(x)||x<0||x>1000))return ONE;
 const total=p.reduce((a,b)=>a+b,0);
 return total>=999&&total<=1001?p.map(x=>x/total):ONE
}
function dayRecord(cell,index,temperature,precipitation){
 const {view,offset}=cell,p=offset+index*DAY_BYTES;
 const tri=(base,read,w,divisor,stride=2)=>w.reduce((sum,v,i)=>sum+v*read(p+base+i*stride),0)/divisor;
 const s16=o=>view.getInt16(o,true),u16=o=>view.getUint16(o,true),u8=o=>view.getUint8(o);
 const tmax=tri(0,s16,temperature,10),tmin=tri(6,s16,temperature,10),precipitation_mm=tri(12,u16,precipitation,100),wet_frequency=tri(18,u8,precipitation,100,1),cloud_fraction=u8(p+21)/100;
 if(tmax<tmin||tmin< -95||tmax>65||wet_frequency>1||cloud_fraction>1)throw Error('Invalid climate values');
 const snowKnown=[0,1,2].every(i=>u8(p+22+i)!==255&&u16(p+25+i*2)!==65535);
 const snow=snowKnown?{snowfall_frequency:tri(22,u8,precipitation,100,1),snowfall_water_mm:tri(25,u16,precipitation,100)}:{};
 if(snowKnown&&(snow.snowfall_frequency>1||snow.snowfall_water_mm>precipitation_mm+.015))throw Error('Invalid snowfall');
 return {tmax,tmin,precipitation_mm,wet_frequency,cloud_fraction,...snow}
}
function icon(row){
 const {wet_frequency:w,cloud_fraction:c,precipitation_mm:r,snowfall_frequency:s}=row;
 if(finite(s)&&s>=.12)return '🌨️';
 // Expected mm is a sample mean, not a forecast of rain on a particular date.
 if(w>=.55)return '🌧️';
 if(w>=.4)return c<.85?'🌦️':'🌧️';
 return c<.25?'☀️':c<.55?'🌤️':c<.85?'⛅':'☁️'
}
function parseTypes(bytes){
 if(!(bytes instanceof Uint8Array))bytes=new Uint8Array(bytes);
 if(bytes.length!==5+365*9||String.fromCharCode(...bytes.slice(0,4))!=='MFPT'||bytes[4]!==1)throw Error('Invalid phase climatology');
 if(bytes.slice(5).some(v=>v>100&&v!==255))throw Error('Invalid precipitation occurrence');
 return bytes
}
function typeDay(bytes,index,weights){
 if(!bytes)return {};
 const p=5+index*9,out={};
 for(const [name,base] of [['rain_frequency',0],['solid_frequency',3],['rain_solid_same_day_frequency',6]]){
  const values=Array.from(bytes.slice(p+base,p+base+3));
  if(values.every(x=>x<=100))out[name]=values.reduce((sum,v,i)=>sum+v*weights[i],0)/100
 }
 return out
}
function parseSnow(bytes){
 if(!(bytes instanceof Uint8Array))bytes=new Uint8Array(bytes);
 if(bytes.length!==5+365*21||String.fromCharCode(...bytes.slice(0,4))!=='MFSP'||bytes[4]!==1)throw Error('Invalid snowfall supplement');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 for(let d=0;d<365;d++){const p=5+d*21;for(let i=0;i<3;i++){
  const sf=view.getUint8(p+i),ns=view.getUint8(p+9+i),both=view.getUint8(p+12+i),sw=view.getUint16(p+3+2*i,true),total=view.getUint16(p+15+2*i,true);
  if(sf>100||ns>100||both>Math.min(sf,ns)||sw>total)throw Error('Invalid same-source snowfall values');
 }}
 return view
}
function parseSnowTile(bytes){
 if(!(bytes instanceof Uint8Array))bytes=new Uint8Array(bytes);
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=view.getUint16(5,true),size=365*21;
 if(String.fromCharCode(...bytes.slice(0,4))!=='MFST'||bytes[4]!==1||n<1||n>100||bytes.length!==7+n*(8+size))throw Error('Invalid snowfall tile');
 const result=new Map();let p=7;
 for(let j=0;j<n;j++){
  const lat=view.getInt16(p,true)/100,lon=view.getInt16(p+2,true)/100,source=[view.getInt16(p+4,true)/100,view.getInt16(p+6,true)/100];p+=8;
  const k=key(lat,lon);if(result.has(k)||Math.abs(lat-source[0])>.050001||Math.abs(lon-source[1])>.050001)throw Error('Invalid snowfall reference');
  const body=new Uint8Array(5+size);body.set([77,70,83,80,1]);body.set(bytes.subarray(p,p+size),5);
  result.set(k,{view:parseSnow(body),source});p+=size
 }
 return result
}
function snowDay(view,index,weights){
 if(!view)return {};
 const p=5+index*21,tri=(base,stride,scale)=>weights.reduce((sum,w,i)=>sum+w*(stride===1?view.getUint8(p+base+i):view.getUint16(p+base+2*i,true)),0)/scale;
 return {snowfall_frequency:tri(0,1,100),snowfall_water_mm:tri(3,2,100),non_snow_frequency:tri(9,1,100),snow_non_snow_same_day_frequency:tri(12,1,100),snow_source_total_mm:tri(15,2,100)}
}
function yearScenario(cell,lat,lon,year,season,types=null,snow=null){
 const result=[],months=[];let index=0;
 for(let month=1;month<=12;month++){
  const nt=new Date(Date.UTC(year,month,0)).getUTCDate();
  const t=probs(season,lat,lon,year,month,'temperature'),r=probs(season,lat,lon,year,month,'precipitation');
  const current=[];
  for(let day=1;day<=nt;day++){
   let row;
   // The baseline has 365 daily keys and only 8 historical leap years.
   // Interpolate Feb 29 from neighboring normals; never shift March 1.
   // Monthly displayed total is the sum of days actually shown in that year.
   if(month===2&&day===29){
    const a={...dayRecord(cell,index-1,t,r),...typeDay(types,index-1,r),...snowDay(snow,index-1,r)},b={...dayRecord(cell,index,t,r),...typeDay(types,index,r),...snowDay(snow,index,r)};row={};
    for(const k of Object.keys(a))if(finite(a[k])&&finite(b[k]))row[k]=(a[k]+b[k])/2
   }else{row={...dayRecord(cell,index,t,r),...typeDay(types,index,r),...snowDay(snow,index,r)};index++}
   row.date=new Date(Date.UTC(year,month-1,day)).toISOString().slice(0,10);
   row.icon=icon(row);current.push(row);result.push(row)
  }
  months.push({month,precipitation_total_mm:current.reduce((sum,d)=>sum+d.precipitation_mm,0),temperature_terciles:t,precipitation_terciles:r})
 }
 if(index!==365||![365,366].includes(result.length))throw Error('Invalid days');
 return {year,days:result,months}
}
return {key,tile,seasonTile,unpack,parse,probs,dayRecord,yearScenario,resolveReference,parseTypes,parseSnow,parseSnowTile}
});
