// Isolated browser validation: no weather providers or production endpoints.
// Install leaflet@1.9.4 and chart.js@4.4.3 alongside Playwright for offline mode.
import {createRequire} from 'node:module';
import path from 'node:path';
import fs from 'node:fs/promises';
const require=createRequire(import.meta.url);
export const base=process.env.METEOFOX_TEST_BASE?.replace(/\/$/,'')||'http://127.0.0.1:8765';
export const launchOptions={headless:true,args:['--no-sandbox'],...(process.env.METEOFOX_CHROMIUM?{executablePath:process.env.METEOFOX_CHROMIUM}:{})};
export async function isolate(page){
 if(process.env.METEOFOX_OFFLINE!=='1')return;
 const leaflet=path.dirname(require.resolve('leaflet'));
 const chart=path.dirname(require.resolve('chart.js'));
 const target=new URL(base),origin=target.origin;
 const local=target.hostname==='127.0.0.1'||target.hostname==='localhost';
 const simulated=target.protocol==='https:'&&['meteofox.pt','www.meteofox.pt','dfraposo1991-lang.github.io'].includes(target.hostname);
 if(!local&&!simulated)throw Error('Unsupported isolated test origin: '+origin);
 const root=path.resolve('.');
 const prefix=target.pathname.replace(/\/$/,'');
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin===origin){
   if(local)return r.continue();
   // HTTPS origin simulation: intercept every navigation/resource and serve
   // checkout content, never make a DNS or HTTPS request to the actual site.
   if(prefix&&u.pathname!==prefix&&!u.pathname.startsWith(prefix+'/'))return r.fulfill({status:404,body:''});
   const relative=decodeURIComponent(u.pathname.slice(prefix.length)).replace(/^\/+/, '');
   const file=path.resolve(root,relative||'index.html');
   if(!file.startsWith(root+path.sep))return r.fulfill({status:404,body:''});
   try{if((await fs.stat(file)).isFile())return r.fulfill({path:file});}catch{}
   return r.fulfill({status:404,body:''});
  }
  if(u.hostname==='unpkg.com'&&u.pathname.startsWith('/leaflet@1.9.4/dist/')){
   const file=u.pathname.substring('/leaflet@1.9.4/dist/'.length);
   if(['leaflet.js','leaflet.css','images/marker-icon.png','images/marker-icon-2x.png','images/marker-shadow.png','images/layers.png','images/layers-2x.png'].includes(file))return r.fulfill({path:path.join(leaflet,file)});
  }
  if(u.hostname==='cdn.jsdelivr.net'&&u.pathname==='/npm/chart.js@4.4.3/dist/chart.umd.min.js')return r.fulfill({path:path.join(chart,'chart.umd.js')});
  if(u.hostname==='fonts.googleapis.com')return r.fulfill({status:200,contentType:'text/css',body:''});
  if(r.request().resourceType()==='image')return r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNwaPgPAALDAcBv0mA2AAAAAElFTkSuQmCC','base64')});
  // Unknown external data must fail closed, never go to the weather provider.
  return r.fulfill({status:404,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:'{}'});
 });
}
export async function nativeOverviewFixture(page,{temperature=()=>18}={}){
 const run=new Date(Math.floor(Date.now()/21600000)*21600000).toISOString();
 const steps=Array.from({length:30},(_,i)=>6+3*i);
 const meta=(product,step)=>({step,valid_utc:new Date(Date.parse(run)+step*3600000).toISOString(),file:`forecast_A_${product}_${String(step).padStart(3,'0')}.json`});
 // Cover all portal locations, not just the previous València grid.
 const x=[-32,-27.1,-25.7,-16.8,-16.3,-9.2,-8.7,-0.5,0];
 const y=[32,32.7,33.1,37.7,38.78,39.49,41.25,43];
 const grid=fn=>y.map(lat=>x.map(lon=>fn(lat,lon)));
 const uniform=v=>grid(()=>v);
 const values={rain:{rain:uniform(1)},gust:{gust:uniform(20),u:uniform(3),v:uniform(4)},temperature:{temperature:grid(temperature)},cloud_rgb:{lcc:uniform(20),mcc:uniform(30),hcc:uniform(40)},snow:{snow:uniform(0)}};
 await page.route(/\/forecast_A_(rain|gust|temperature|cloud_rgb|snow)_(index|\d{3})\.json(?:\?.*)?$/,r=>{
  const [,p,frame]=new URL(r.request().url()).pathname.match(/forecast_A_(rain|gust|temperature|cloud_rgb|snow)_(index|\d{3})\.json$/);
  return r.fulfill({json:frame==='index'?{run_utc:run,frames:steps.map(s=>meta(p,s))}:{run_utc:run,frame:{...meta(p,Number(frame)),resolution:.25,x,y,...values[p]}}});
 });
}
