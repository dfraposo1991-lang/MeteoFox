import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import fixture from './summary_ifs_fixture.cjs';
const {summaryFixture}=fixture;
const now=Date.parse('2027-01-01T13:15:00Z'),run=Date.parse('2027-01-01T06:00:00Z');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
const origin='http://127.0.0.1:8765';
const chart=await readFile('node_modules/chart.js/dist/chart.umd.js'),leaflet=await readFile('node_modules/leaflet/dist/leaflet.js');
async function setup({mobile=false,wrongProfile=false,outside=false}={}){
 const ctx=await browser.newContext({...mobile?devices['Pixel 7']:{viewport:{width:1440,height:900}},locale:'pt-PT',timezoneId:'Europe/Lisbon',geolocation:outside?{latitude:0,longitude:0}:{latitude:38.78,longitude:-9.14},permissions:['geolocation']});
 const page=await ctx.newPage();await page.clock.setFixedTime(now);await page.addInitScript(()=>{localStorage.setItem('meteofox.language','pt');localStorage.setItem('mf-map-tour-completed','1');});
 const calls=[],errors=[],om=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.route('**/*',async r=>{const url=r.request().url();if(url.includes('open-meteo.com')){om.push(url);return r.abort()}
  const data=summaryFixture(url,run+3600000,{wrongProfile,temp:(lat,lon)=>lat<34?24:lon>-.6&&lon<0?22:17.4});
  if(data){calls.push(url);return r.fulfill({json:data})}
  if(url.includes('chart.umd.min.js'))return r.fulfill({body:chart,contentType:'text/javascript'});
  if(url.endsWith('/leaflet.js'))return r.fulfill({body:leaflet,contentType:'text/javascript'});
  if(url.includes('aviation_valencia.json'))return r.fulfill({json:{metar:{LEVC:{raw:'METAR LEVC 011300Z 28012G20KT 9999 FEW030 18/10 Q1018',utc:'2027-01-01T13:00:00Z'}},speci:{},taf:{}},headers:{'access-control-allow-origin':'*'}});
  if(url.startsWith(origin+'/'))return r.continue();return r.abort();
 });
 await page.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});return {ctx,page,calls,errors,om};
}
try{
 for(const mobile of [false,true]){
  const {ctx,page,calls,errors,om}=await setup({mobile});
  await page.waitForFunction(()=>document.querySelector('#temp').textContent==='17.4 °C'&&document.querySelector('#humidity').textContent==='80 %');
  assert.equal(await page.locator('#forecastValidity').textContent(),'Previsão IFS · 01/01, 15:00 UTC');
  assert(await page.evaluate(()=>{const h=document.getElementById('hours'),v=document.getElementById('forecastValidity');return h.closest('.card')===v.closest('.card')&&Boolean(h.compareDocumentPosition(v)&Node.DOCUMENT_POSITION_FOLLOWING)&&v.getBoundingClientRect().top>=h.getBoundingClientRect().bottom-1}),'IFS validity below the 12-hour cards');
  assert.equal(await page.locator('#rain').textContent(),'1.3 mm');assert(await page.locator('#feels').textContent().then(x=>x.startsWith('Sensação ')));
  assert.equal(await page.locator('#hours .hour').count(),4);assert((await page.locator('#hours').textContent()).includes('mm/3h'));assert(!(await page.locator('#hours').textContent()).includes('%'));
  // Complete midnight attribution: 00Z temperature belongs to that day; 00Z rain ends the previous day.
  const d=await page.evaluate(()=>{const start=Date.parse('2027-01-02T00:00:00Z'),rows=Array.from({length:9},(_,i)=>({valid_utc:new Date(start+i*3*3600000).toISOString(),temp_c:i===8?90:i,rain_3h_mm:i===0?100:1,icon:'☀️'}));return [completeDayRows(rows,'2027-01-02'),completeDayRows(rows.filter((_,i)=>i!==3),'2027-01-02')]});
  assert.deepEqual([d[0].partial,d[0].maximum,d[0].minimum,d[0].rain],[false,7,0,8]);assert.equal(d[1].partial,true);assert.equal(d[1].rain,7);
  assert.equal(await page.locator('#daily .day[data-valid-day="2027-01-01"]').getAttribute('data-partial'),'true');
  assert.equal(await page.locator('#daily .day').filter({hasText:/Parcial/i}).count(),0,'partial-day status remains internal, without visible label');
  assert.equal(await page.locator('#daily .day[data-valid-day="2027-01-01"] small').count(),2,'daily card preserves minimum and precipitation only');
  await page.locator('#place').selectOption('Madeira');await page.waitForFunction(()=>document.querySelector('#temp').textContent==='24.0 °C'&&document.querySelector('#islandData1')?.textContent.includes('mm/3h'));
  const before=calls.length;await page.locator('[data-island="1"]').click();await page.waitForFunction(()=>document.querySelector('#islandData1')?.textContent.includes('mm/3h'));
  // Wait for latest progressive batch and ensure only one request per weather file within selection.
  const selectedCalls=calls.slice(before);const first=selectedCalls.filter(u=>/forecast_A_(rain|gust|temperature|cloud_rgb|snow)_009\.json/.test(u));assert.equal(first.length,5,'island cards share one set of initial grids');
  assert.equal(calls.filter(u=>/forecast_A_cloud_profile_009\.json/.test(u)).length,1,'aligned surface humidity cached across localities');
  await page.locator('#place').selectOption('Valência');await page.waitForFunction(()=>document.querySelector('#wind').title.startsWith('METAR LEVC'));
  assert.equal(await page.locator('#wind').textContent(),'12 kt');assert.equal(await page.locator('#gust').textContent(),'Rajada 20 kt');
  assert.equal(await page.locator('#foxVerifiedButton').count(),0);assert.equal(await page.locator('#openSkewVerified').count(),1);assert.equal(await page.locator('#mfSummaryAnnual').count(),1);
  assert.equal(om.length,0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);console.log('Native summary',mobile?'Android':'desktop','OK; 0 third-party weather calls; islands share first grids; RH cached; exact UTC and METAR');
  await ctx.close();
 }
 const bad=await setup({wrongProfile:true});await bad.page.waitForFunction(()=>document.querySelector('#temp').textContent==='17.4 °C');await bad.page.waitForTimeout(500);assert.equal(await bad.page.locator('#humidity').textContent(),'—');assert.equal(bad.om.length,0);await bad.ctx.close();
 const out=await setup({outside:true});await out.page.waitForFunction(()=>document.querySelector('#forecastError').textContent.includes('Fora da Área A'));assert.equal(out.calls.length,0);assert.equal(out.om.length,0);await out.ctx.close();
 console.log('PASS: wrong-run RH rejected; outside-A no forecast or external query');
}finally{await browser.close()}
