import {chromium,devices} from 'playwright';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd();
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.mp4':'video/mp4'};
const server=http.createServer(async(req,res)=>{
 try{const p=path.join(root,new URL(req.url,'http://localhost').pathname);if(!p.startsWith(root+'/'))throw Error();const b=await fs.readFile(p);res.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});res.end(b)}catch{res.writeHead(404);res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const now=new Date(),hour=new Date(now);hour.setUTCMinutes(0,0,0);const iso=x=>x.toISOString().slice(0,16),times=Array.from({length:168},(_,i)=>iso(new Date(hour.getTime()+i*3600000))),days=Array.from({length:7},(_,i)=>new Date(now.getTime()+i*86400000).toISOString().slice(0,10));
function forecast(){const c={time:times[0],temperature_2m:17.4,relative_humidity_2m:80,apparent_temperature:16,precipitation:0,wind_speed_10m:5,wind_direction_10m:270,wind_gusts_10m:10,pressure_msl:1020,dew_point_2m:12};
 return {current:c,hourly:{time:times,temperature_2m:times.map(()=>17),precipitation_probability:times.map(()=>0),wind_speed_10m:times.map(()=>5),pressure_msl:times.map(()=>1020),precipitation:times.map(()=>0),relative_humidity_2m:times.map(()=>80),cloud_cover:times.map(()=>20),wind_direction_10m:times.map(()=>270),wind_gusts_10m:times.map(()=>10)},daily:{time:days,temperature_2m_max:days.map(()=>20),temperature_2m_min:days.map(()=>12),precipitation_sum:days.map(()=>0),weather_code:days.map(()=>0)}};}
async function setup({lat,lon,mobile=false,deny=false}={}){
 const ctx=await browser.newContext({...mobile?devices['Pixel 7']:{viewport:{width:1440,height:900}},geolocation:{latitude:lat??38.722,longitude:lon??-9.139},permissions:deny?[]:['geolocation']});
 const page=await ctx.newPage();const calls=[],indices=[],asset=[];
 if(deny)await page.addInitScript(()=>{Object.defineProperty(navigator,'geolocation',{value:{watchPosition:(ok,fail)=>{queueMicrotask(()=>fail({code:1}));return 1},clearWatch(){}}})});
 await page.route('https://api.open-meteo.com/**',r=>{calls.push(new URL(r.request().url()));return r.fulfill({headers:{'access-control-allow-origin':'*'},json:forecast()})});
 await page.route('**/forecast_*_index.json',r=>{indices.push(r.request().url());return r.fulfill({status:404})});
 page.on('request',req=>{if(req.url().includes('meteofox_location_regions.json'))asset.push(req.url())});
 return {ctx,page,calls,indices,asset};
}
async function load(c){await c.page.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});await c.page.waitForFunction(()=>document.querySelector('#temp')?.textContent==='17.4 °C',{timeout:30000});}
try{
 const mobile=await setup({lat:32.65,lon:-16.91,mobile:true});await load(mobile);
 await mobile.page.waitForFunction(()=>document.querySelector('#mfLocationName').textContent.includes('Funchal'));
 assert.equal(mobile.calls.length,1);assert.equal(mobile.calls[0].searchParams.get('latitude'),'32.65');assert.equal(mobile.calls[0].searchParams.get('longitude'),'-16.91');
 assert.ok(mobile.indices.some(u=>u.includes('forecast_A_')));assert.ok(!mobile.indices.some(u=>u.includes('forecast_B_')));assert.equal(mobile.asset.length,1);
 assert.equal(await mobile.page.locator('#mfMyLocation').getAttribute('aria-pressed'),'true');assert.equal(await mobile.page.locator('#place').inputValue(),'');
 const boxes=await mobile.page.evaluate(()=>{let a=document.querySelector('#mfMyLocation').getBoundingClientRect(),b=document.querySelector('#mfOtherPlaces').getBoundingClientRect();return [a.left,a.right,b.left,b.right,innerWidth]});assert.ok(boxes[0]>=0&&boxes[1]<=boxes[2]&&boxes[3]<=boxes[4]+1,boxes.join(','));
 await mobile.page.locator('#place').selectOption('Porto');await mobile.page.waitForFunction(()=>document.querySelector('#temp').textContent==='17.4 °C');
 assert.equal(mobile.calls.length,2);assert.equal(mobile.calls[1].searchParams.get('latitude'),'41.2481');assert.equal(await mobile.page.locator('#mfMyLocation').getAttribute('aria-pressed'),'false');
 await mobile.ctx.setGeolocation({latitude:33.0734,longitude:-16.3499});await mobile.page.waitForFunction(()=>document.querySelector('#mfLocationName').textContent.includes('Porto Santo'));
 assert.equal(mobile.calls.length,2,'manual selection must not be overwritten by GPS');await mobile.ctx.close();
 const desk=await setup({lat:38.722,lon:-9.139});await load(desk);
 await desk.page.waitForFunction(()=>document.querySelector('#mfLocationName').textContent==='Lisboa');assert.equal(desk.calls.length,1);assert.equal(desk.calls[0].searchParams.get('latitude'),'38.72');assert.ok(desk.indices.some(u=>u.includes('forecast_B_')));
 await desk.ctx.setGeolocation({latitude:38.723,longitude:-9.140});await desk.page.waitForTimeout(500);assert.equal(desk.calls.length,1,'GPS jitter must not fetch forecasts');await desk.ctx.close();
 const refused=await setup({deny:true});await load(refused);assert.equal(refused.calls.length,1,'permission denied must trigger one fallback only');assert.equal(refused.calls[0].searchParams.get('latitude'),'38.7813');assert.equal(refused.asset.length,0);assert.equal(await refused.page.locator('#place').inputValue(),'Lisboa');assert.equal(await refused.page.locator('#mfLocationName').innerText(),'Localização não autorizada');await refused.ctx.close();
 const deep=await setup({lat:38.72,lon:-9.14});await deep.page.goto(origin+'/index.html?tab=aerodromes',{waitUntil:'domcontentloaded'});await deep.page.waitForTimeout(800);assert.equal(deep.asset.length,0,'other tab must not ask for region lookup');await deep.ctx.close();
 console.log('PASS: auto GPS first fetch, A/B selection, mobile placement, manual override and declined fallback; no location collection on other tabs');
}finally{await browser.close();await new Promise(r=>server.close(r))}
