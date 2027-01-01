import {chromium,devices} from 'playwright';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import fixture from './summary_ifs_fixture.cjs';
const {summaryFixture}=fixture;
const root=process.cwd();
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.mp4':'video/mp4'};
const server=http.createServer(async(req,res)=>{
 try{const p=path.join(root,new URL(req.url,'http://localhost').pathname);if(!p.startsWith(root+'/'))throw Error();const b=await fs.readFile(p);res.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});res.end(b)}catch{res.writeHead(404);res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
async function setup({lat,lon,mobile=false,deny=false}={}){
 const ctx=await browser.newContext({...mobile?devices['Pixel 7']:{viewport:{width:1440,height:900}},locale:'pt-PT',timezoneId:'Europe/Lisbon',geolocation:{latitude:lat??38.722,longitude:lon??-9.139},permissions:deny?[]:['geolocation']});
 const page=await ctx.newPage();const calls=[],indices=[],asset=[];
 await page.addInitScript(()=>localStorage.setItem('meteofox.language','pt'));
 const chart=await fs.readFile('node_modules/chart.js/dist/chart.umd.js'),leaflet=await fs.readFile('node_modules/leaflet/dist/leaflet.js');
 await page.route('**/chart.umd.min.js',r=>r.fulfill({body:chart,contentType:'text/javascript'}));
 await page.route('**/leaflet.js',r=>r.fulfill({body:leaflet,contentType:'text/javascript'}));
 if(deny)await page.addInitScript(()=>{Object.defineProperty(navigator,'geolocation',{value:{watchPosition:(ok,fail)=>{queueMicrotask(()=>fail({code:1}));return 1},clearWatch(){}}})});
 await page.route('**/forecast_*.json',r=>{const url=r.request().url();if(url.includes('_index.json'))indices.push(url);const body=summaryFixture(url);return body?r.fulfill({json:body}):r.fulfill({status:404})});
 await page.route('https://api.open-meteo.com/**',r=>{calls.push(r.request().url());return r.abort()});
 page.on('request',req=>{if(req.url().includes('meteofox_location_regions.json'))asset.push(req.url())});
 return {ctx,page,calls,indices,asset};
}
async function load(c){await c.page.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});await c.page.waitForFunction(()=>document.querySelector('#temp')?.textContent==='17.4 °C',{timeout:30000});}
try{
 const mobile=await setup({lat:32.65,lon:-16.91,mobile:true});await load(mobile);
 await mobile.page.waitForFunction(()=>document.querySelector('#mfLocationName').textContent.includes('Funchal'));
 assert.equal(mobile.calls.length,0);assert.deepEqual(await mobile.page.evaluate(()=>current),[32.65,-16.91]);
 assert.ok(mobile.indices.some(u=>u.includes('forecast_A_')));assert.ok(!mobile.indices.some(u=>u.includes('forecast_B_')));assert.equal(mobile.asset.length,1);
 assert.equal(await mobile.page.locator('#mfMyLocation').getAttribute('aria-pressed'),'true');assert.equal(await mobile.page.locator('#place').inputValue(),'');
 const boxes=await mobile.page.evaluate(()=>{let a=document.querySelector('#mfMyLocation').getBoundingClientRect(),b=document.querySelector('#mfOtherPlaces').getBoundingClientRect();return [a.left,a.right,b.left,b.right,innerWidth]});assert.ok(boxes[0]>=0&&boxes[1]<=boxes[2]&&boxes[3]<=boxes[4]+1,boxes.join(','));
 await mobile.page.locator('#place').selectOption('Porto');await mobile.page.waitForFunction(()=>document.querySelector('#temp').textContent==='17.4 °C');
 assert.equal(mobile.calls.length,0);assert.deepEqual(await mobile.page.evaluate(()=>current),[41.2481,-8.6814]);assert.equal(await mobile.page.locator('#mfMyLocation').getAttribute('aria-pressed'),'false');
 await mobile.ctx.setGeolocation({latitude:33.0734,longitude:-16.3499});await mobile.page.waitForFunction(()=>document.querySelector('#mfLocationName').textContent.includes('Porto Santo'));
 assert.equal(mobile.calls.length,0);assert.deepEqual(await mobile.page.evaluate(()=>current),[41.2481,-8.6814],'manual selection must not be overwritten by GPS');await mobile.ctx.close();
 const desk=await setup({lat:38.722,lon:-9.139});await load(desk);
 await desk.page.waitForFunction(()=>document.querySelector('#mfLocationName').textContent==='Lisboa');assert.equal(desk.calls.length,0);assert.deepEqual(await desk.page.evaluate(()=>current),[38.72,-9.14]);assert.ok(desk.indices.some(u=>u.includes('forecast_B_')));
 const indexCount=desk.indices.length;await desk.ctx.setGeolocation({latitude:38.723,longitude:-9.140});await desk.page.waitForTimeout(500);assert.equal(desk.indices.length,indexCount,'GPS jitter must not fetch forecasts');await desk.ctx.close();
 const refused=await setup({deny:true});await load(refused);assert.equal(refused.calls.length,0);assert.deepEqual(await refused.page.evaluate(()=>current),[38.7813,-9.1359]);assert.equal(refused.asset.length,0);assert.equal(await refused.page.locator('#place').inputValue(),'Lisboa');assert.equal(await refused.page.locator('#mfLocationName').innerText(),'Localização não autorizada');await refused.ctx.close();
 const deep=await setup({lat:38.72,lon:-9.14});await deep.page.goto(origin+'/index.html?tab=aerodromes',{waitUntil:'domcontentloaded'});await deep.page.waitForTimeout(800);assert.equal(deep.asset.length,0,'other tab must not ask for region lookup');await deep.ctx.close();
 console.log('PASS: auto GPS first fetch, A/B selection, mobile placement, manual override and declined fallback; no location collection on other tabs');
}finally{await browser.close();await new Promise(r=>server.close(r))}
