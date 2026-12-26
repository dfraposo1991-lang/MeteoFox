const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ios='Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const android='Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36';
const webview='Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/133.0.0.0 Mobile Safari/537.36';
const base='https://meteofox.pt';
async function setup(browser, name, ua, standalone=false, timezoneId='Europe/Lisbon',locale='pt-PT') {
 const context=await browser.newContext({timezoneId,locale,viewport:ua?{width:390,height:844}:{width:1280,height:900},...(ua?{userAgent:ua,isMobile:true,hasTouch:true}:{})});
 const page=await context.newPage();
 if(standalone) await page.addInitScript(()=>Object.defineProperty(navigator,'standalone',{configurable:true,value:true}));
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='meteofox.pt'){
   const pathname=u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname;
   const file=path.resolve('.'+decodeURIComponent(pathname));
   if(file.startsWith(process.cwd()+'/')&&fs.existsSync(file)&&fs.statSync(file).isFile()){
    if(file.endsWith('.webmanifest'))return r.fulfill({path:file,contentType:'application/manifest+json'});
    if(r.request().resourceType()!=='image'||/favicon|pwa-512|MeteoFox_icon/i.test(file))return r.fulfill({path:file});
   }
  }
  if(u.pathname.endsWith('/chart.umd.min.js'))return r.fulfill({path:'node_modules/chart.js/dist/chart.umd.js'});
  if(u.pathname.endsWith('/leaflet.js'))return r.fulfill({path:'node_modules/leaflet/dist/leaflet.js'});
  if(u.pathname.endsWith('/leaflet.css'))return r.fulfill({path:'node_modules/leaflet/dist/leaflet.css'});
  return r.fulfill({status:404,body:''});
 });
 return {page,context};
}
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const [name,ua,app] of [['desktop',undefined,false],['android',android,false],['webview',webview,false],['iphone',ios,false],['iphone-installed',ios,true]]){
  const {page,context}=await setup(browser,name,ua,app);
  await page.goto(base+'/index.html?tab=overview',{waitUntil:'domcontentloaded',timeout:45000});
  const apple=page.locator('[data-mf-pwa-install]'),apk=page.locator('#mfAndroidAppDownload');
  assert.equal(await apple.isVisible(),name==='iphone',name+' Apple CTA');
  assert.equal(await apk.isVisible(),name==='android',name+' APK CTA');
  if(name==='iphone'){
   const r=await apple.boundingBox(); assert.ok(r.x>=0&&r.x+r.width<=390.5);
   await page.locator('.visual-hero').screenshot({path:'pwa-iphone-portal.png'});
  }
  const link=await page.locator('link[rel=manifest]').getAttribute('href');
  assert.equal(new URL(link,page.url()).href,base+'/meteofox.webmanifest');
  // Read manifest through intercepted browser request; never depend on live production.
  const manifest=await page.evaluate(async()=>await (await fetch(document.querySelector('link[rel=manifest]').href)).json());
  assert.equal(manifest.display,'standalone');
  assert.equal(new URL(manifest.start_url,base+'/meteofox.webmanifest').href,base+'/mapa.html');
  assert.equal((await page.evaluate(()=>navigator.serviceWorker.getRegistrations())).length,0);
  await page.goto(base+'/mapa.html',{waitUntil:'domcontentloaded',timeout:45000});
  const mapApple=page.locator('[data-mf-pwa-install]');
  assert.equal(await mapApple.evaluate(el=>!el.hidden),name==='iphone');
  if(name==='iphone'){
   await page.locator('#toggleMapControls').click();
   await mapApple.waitFor({state:'visible'});
   await page.locator('#mapControlsPanel').screenshot({path:'pwa-iphone-map-panel.png'});
   await mapApple.click();
   await page.waitForURL(base+'/app/web/');
   assert.equal(await page.locator('[data-pwa-language=pt]').first().isVisible(),true);
   assert.equal(await page.locator('[data-pwa-prompt]').isVisible(),false);
   await page.screenshot({path:'pwa-iphone-instructions.png',fullPage:true});
   await page.locator('a[href="?lang=en"]').click();
   assert.equal(await page.locator('[data-pwa-language=en]').first().isVisible(),true);
  }
  if(name==='desktop'){
   const cdp=await context.newCDPSession(page);
   const answer=await cdp.send('Page.getAppManifest');
   assert.ok(answer.url.endsWith('meteofox.webmanifest'),JSON.stringify(answer));
   assert.ok(answer.data.includes('"display": "standalone"'));
   assert.ok(!answer.errors.some(e=>e.critical),JSON.stringify(answer.errors));
   await page.goto(base+'/app/web/',{waitUntil:'domcontentloaded'});
   // Simulate the browser's native offer; never display CTA before an offer,
   // auto-prompt, or invoke prompt twice. This is not a physical install.
   assert.equal(await page.locator('[data-pwa-prompt]').isVisible(),false);
   await page.evaluate(()=>{
    window.promptCalls=0;
    const event=new Event('beforeinstallprompt',{cancelable:true});
    event.prompt=()=>{window.promptCalls++;return Promise.resolve()};window.dispatchEvent(event);
   });
   await page.locator('[data-pwa-prompt]').click();
   assert.equal(await page.evaluate(()=>window.promptCalls),1);
   assert.equal(await page.locator('[data-pwa-prompt]').isVisible(),false);
  }
  console.log('PASS '+name+' PWA metadata/CTA and original APK CTA');
  await context.close();
 }
 for(const [zone,locale,stored,query,expected] of [
  ['Europe/Lisbon','en-GB',null,'','pt'],
  ['Atlantic/Azores','fr-FR',null,'','pt'],
  ['Atlantic/Madeira','de-DE',null,'','pt'],
  ['Europe/Madrid','pt-PT',null,'','en'],
  ['America/Sao_Paulo','pt-BR',null,'','en'],
  ['UTC','en-PT',null,'','pt'],
  ['UTC','en-GB',null,'','en'],
  ['Europe/Paris','pt-PT','pt','','pt'],
  ['Europe/Lisbon','pt-PT','fr','','en'],
  ['Europe/Lisbon','pt-PT','pt','?lang=en','en']
 ]){
  const {page,context}=await setup(browser,'instructions-locale',ios,false,zone,locale);
  if(stored) await page.addInitScript(saved=>localStorage.setItem('meteofox.language',saved),stored);
  await page.goto(base+'/app/web/'+query,{waitUntil:'domcontentloaded'});
  assert.equal(await page.locator('html').getAttribute('lang'),expected==='pt'?'pt-PT':'en-GB',[zone,locale,stored,query].join('/'));
  assert.equal(await page.evaluate(()=>localStorage.getItem('meteofox.language')),stored);
  await context.close();
 }
 console.log('PASS 10 installation page local defaults and explicit choices');
 await browser.close();
})().catch(err=>{console.error(err);process.exit(1)});
