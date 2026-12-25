import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const base='http://127.0.0.1:8765';
const android='Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36';
const webview='Mozilla/5.0 (Linux; Android 15; Pixel 8 Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/133.0.0.0 Mobile Safari/537.36';
for(const entry of [
 {name:'android-browser',options:{viewport:{width:390,height:844},isMobile:true,hasTouch:true,userAgent:android},visible:true},
 {name:'installed-apk',options:{viewport:{width:390,height:844},isMobile:true,hasTouch:true,userAgent:webview},visible:false},
 {name:'desktop',options:{viewport:{width:1440,height:900}},visible:false}
]){
 const context=await browser.newContext(entry.options);
 await context.addInitScript(()=>localStorage.setItem('mf-map-tour-completed','1'));
 await context.route('**/*',route=>{
  const u=route.request().url();
  // Only serve the local site and the Leaflet library; no weather provider calls.
  if(u.startsWith(base)||u.startsWith('https://unpkg.com/leaflet@1.9.4/dist/'))return route.continue();
  return route.abort();
 });
 const page=await context.newPage();
 await page.goto(base+'/mapa.html',{waitUntil:'domcontentloaded'});
 const toggle=page.locator('#toggleMapControls');
 await toggle.waitFor({state:'visible',timeout:20000});
 assert.equal(await page.locator('#mfAndroidAppDownload').isVisible(),false,'map closed: no extra control');
 if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
 await page.waitForFunction(()=>document.querySelector('#mapControlsPanel')?.hidden===false,{timeout:15000});
 const link=page.locator('#mfAndroidAppDownload');
 assert.equal(await link.isVisible(),entry.visible,entry.name+' expanded map');
 assert.equal(await link.getAttribute('href'),'https://meteofox.pt/app/');
 assert.equal(await page.locator('#mapLegends a[href="https://meteofox.pt/app/"]').count(),0);
 if(entry.visible){
  await link.scrollIntoViewIfNeeded();
  await page.screenshot({path:'qa-download-android-map.png'});
 }
 await page.goto(base+'/index.html',{waitUntil:'domcontentloaded'});
 assert.equal(await page.locator('#mfAndroidAppDownload').isVisible(),entry.visible,entry.name+' portal');
 if(entry.visible)await page.screenshot({path:'qa-download-android-portal.png'});
 await context.close();
 console.log(entry.name,'PASS');
}
await browser.close();
