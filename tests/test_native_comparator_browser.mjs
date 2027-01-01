import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {fixtureFetch} from './test_native_comparator.mjs';
import summary from './summary_ifs_fixture.cjs';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
const chart=await readFile('node_modules/chart.js/dist/chart.umd.js');
const leaflet=await readFile('node_modules/leaflet/dist/leaflet.js');
const start=Date.parse('2026-12-29T10:00:00Z');
for(const mobile of [false,true]){
 const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,locale:'pt-PT',timezoneId:'Europe/Lisbon'});await page.clock.setFixedTime(start);
 await page.addInitScript(()=>{localStorage.setItem('meteofox.language','pt');localStorage.setItem('mf-map-tour-completed','1');});
 let om=[];let errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.route('**/*',async r=>{const url=r.request().url();if(/forecast_[AB]_(temperature|snow|cloud_profile)_/.test(url)){const v=summary.summaryFixture(url,start,{temp:18});return r.fulfill(v?{json:v}:{status:404})}if(/\/forecast_[AB]_.*\.json|\/produtos_area_b\/manifest\.json|matching-refs|\/current\/entry\.json|\/current\/[^/]+\.csv|\/status\.json|hourly\.json\.gz|icon-rain-3h\.bin\.gz/.test(url)){
  const res=await fixtureFetch(url);return r.fulfill({status:res.status,body:Buffer.from(await res.arrayBuffer()),headers:{'access-control-allow-origin':'*','content-type':res.headers.get('content-type')||'application/octet-stream'}})
 }
 if(url.includes('chart.umd.min.js'))return r.fulfill({body:chart,contentType:'text/javascript'});
 if(url.endsWith('/leaflet.js'))return r.fulfill({body:leaflet,contentType:'text/javascript'});
 if(url.includes('open-meteo.com')){om.push(url);return r.abort()}
 if(url.startsWith('http://127.0.0.1:8765/'))return r.continue();return r.abort();
 });
 await page.goto('http://127.0.0.1:8765/index.html',{waitUntil:'domcontentloaded'});await page.locator('#place').selectOption('Lisboa');await page.waitForFunction(()=>document.querySelector('#temp')?.textContent?.includes('18'));await page.waitForTimeout(100);
 const count=om.length;await page.locator('[data-tab="models"]').click();
 await page.waitForFunction(()=>document.querySelector('#modelStatus')?.hidden&&document.querySelector('#modelStatus')?.textContent===''&&Chart.getChart('modelRain')?.data.datasets.length===4,null,{timeout:30000});
 assert.equal(om.length,count,'charts must not fetch Open-Meteo');
 assert(!(await page.locator('#modelStatus').isVisible()),'no redundant status below title');assert.equal(await page.locator('#modelCoverage').count(),0,'no redundant area note');assert.equal(await page.getByText('As curvas são alinhadas', {exact:false}).count(),0,'no redundant UTC note');
 const state=await page.evaluate(()=>Object.fromEntries(['modelRain','modelWind','modelGust','modelCloud'].map(id=>[id,Chart.getChart(id).data.datasets.map(d=>({label:d.label,values:d.data}))])));
 assert.equal(state.modelRain.length,4);assert.equal(state.modelWind.length,4);assert.equal(state.modelCloud.length,4);assert.equal(state.modelGust.length,3);assert(!state.modelGust.some(x=>x.label.includes('AIFS')));assert.equal(state.modelRain.find(d=>d.label.includes('IFS')&&!d.label.includes('AIFS')).values[0],4);
 assert.equal(await page.locator('#foxVerifiedButton').count(),0);assert.equal(count,0,'Summary must not use Open-Meteo');assert(await page.locator('#openSkewVerified').isVisible());
 const windId=await page.evaluate(()=>Chart.getChart('modelWind').id);
 await page.locator('#modelRainHours').selectOption('3');await page.waitForFunction(()=>Chart.getChart('modelRain')?.data.labels.length===17,null,{timeout:30000});
 const rain3=await page.evaluate(()=>Chart.getChart('modelRain').data.datasets.map(d=>({label:d.label,values:d.data})));
 assert(await page.locator('#modelRainStatus').isVisible(),'individual rain cycle reference preserved');assert.equal(rain3.length,3);assert(!rain3.some(d=>d.label.includes('AIFS')));assert.equal(rain3.find(d=>d.label.includes('IFS')).values[0],2);assert.equal(await page.evaluate(()=>Chart.getChart('modelWind').id),windId,'unchanged other graphs');assert.equal(om.length,count);
 await page.locator('#modelRainHours').selectOption('6');await page.waitForFunction(()=>Chart.getChart('modelRain')?.data.datasets.length===4);assert.equal(await page.evaluate(()=>Chart.getChart('modelWind').id),windId);

 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);assert(!overflow,'no horizontal page overflow');
 await mkdir('capturas',{recursive:true});await page.screenshot({path:`capturas/comparador-${mobile?'android':'desktop'}.png`,fullPage:true});
 console.log('Native comparator browser',mobile?'Android':'desktop',state.modelRain.length,state.modelGust.length,'3/6 h, no Open-Meteo chart requests, buttons preserved');
 // The comparator can use GPS directly, without opening Summary or sending
 // the GPS point to Open-Meteo. New session navigation starts on the models tab.
 await page.context().grantPermissions(['geolocation']);await page.context().setGeolocation({latitude:38.75,longitude:-9,accuracy:10});
 const directCount=om.length;await page.goto('http://127.0.0.1:8765/index.html?tab=models',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('#mfMyLocation')?.getAttribute('aria-pressed')==='true'&&Math.abs(current[0]-38.75)<.15&&Math.abs(current[1]+9)<.15&&document.querySelector('#modelStatus')?.hidden&&document.querySelector('#modelStatus')?.textContent===''&&Chart.getChart('modelRain')?.data.datasets.length===4,null,{timeout:30000});
 assert.equal(om.length,directCount,'direct GPS comparison never calls Open-Meteo');
 await page.locator('#place').selectOption('Lisboa');await page.waitForFunction(()=>document.querySelector('#mfMyLocation')?.getAttribute('aria-pressed')==='false'&&Math.abs(current[0]-38.7813)<1e-6&&Math.abs(current[1]+9.1359)<1e-6);
 assert.equal(om.length,directCount,'manual choice in comparator never calls Open-Meteo');
 await page.locator('#mfMyLocation').click();await page.waitForFunction(()=>document.querySelector('#mfMyLocation')?.getAttribute('aria-pressed')==='true'&&Math.abs(current[0]-38.75)<.15&&Math.abs(current[1]+9)<.15);
 assert.equal(om.length,directCount,'return to GPS uses native source only');
 console.log('Direct comparator GPS, manual selection and return to GPS',mobile?'Android':'desktop','OK');await page.close();
}
await browser.close();
