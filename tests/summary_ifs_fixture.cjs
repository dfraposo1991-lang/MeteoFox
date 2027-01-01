// Deterministic native IFS grids for browser tests. No meteorological provider.
function summaryFixture(url,now=Date.now(),options={}){
 const pathname=new URL(url,'http://127.0.0.1').pathname;
 const m=pathname.match(/\/forecast_([AB])_(rain|gust|temperature|cloud_rgb|snow|cloud_profile)_(index|\d{3})\.json$/);if(!m)return null;
 const [,region,product,part]=m,run=Math.floor(Number(now)/21600000)*21600000,iso=t=>new Date(t).toISOString();
 if(region==='B'&&['cloud_profile','snow'].includes(product))return null;
 if(part==='index')return {run_utc:iso(run),frames:Array.from({length:region==='B'?16:29},(_,i)=>{const step=9+i*3;return {step,valid_utc:iso(run+step*3600000),file:'forecast_'+region+'_'+product+'_'+String(step).padStart(3,'0')+'.json'}})};
 const step=Number(part);if(options.gap===step&&product==='rain')return null;
 const x=region==='B'?[-10,-9.2,-8.7,-6]:[-49,-27,-25,-17,-16.75,-16.25,-9.25,-8.75,-.5,30],y=region==='B'?[36.9,38.8,41.25,42.2]:[17,32.7,33.0,37.75,38.75,41.25,65];
 const fill=v=>y.map((lat,i)=>x.map((lon,j)=>typeof v==='function'?v(lat,lon,i,j):v));
 let data={rain:{rain:fill(options.rain??1.25)},gust:{gust:fill(20),u:fill(3),v:fill(4)},temperature:{temperature:fill(options.temp??17.4)},cloud_rgb:{lcc:fill(20),mcc:fill(30),hcc:fill(40),tcc:fill(66.4)},snow:{snow:fill(0)}}[product];
 if(product==='cloud_profile'){const n=x.length*y.length,b=Buffer.alloc(n*2),t=Buffer.alloc(n*3);for(let i=0;i<n;i++){b.writeUInt16LE(1,i*2);t.writeInt16LE(174,i*3);t[i*3+2]=80;}data={profile_format:1,levels:1,profile:b.toString('base64'),thermodynamics:t.toString('base64')};}
 return {run_utc:iso(run+(options.wrongProfile&&product==='cloud_profile'?6*3600000:0)),frame:{step,valid_utc:iso(run+step*3600000),resolution:region==='B'?.1:.25,x,y,...data}};
}
module.exports={summaryFixture};
