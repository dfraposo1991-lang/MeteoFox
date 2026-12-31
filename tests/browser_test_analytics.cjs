const {chromium,webkit}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
// The exact released bootstrap is exercised, but every request is intercepted
// in Playwright. No live telemetry or network access to the collector.
const liveBootstrap=fs.readFileSync('meteofox_analytics_boot.js','utf8');
const endpoint=liveBootstrap.match(/endpoint:'([^']+)'/)[1];
assert.equal(endpoint,'https://meteofox-analytics-private.meteofox-analytics.workers.dev/events');
assert.ok(liveBootstrap.includes('enabled:true,'));
const publicController=liveBootstrap.match(/controller:'([^']+)'/)[1];
const publicContact=liveBootstrap.match(/contact:'([^']+)'/)[1];
const consentKey='meteofox.analytics-consent.v1',sessionKey='meteofox.analytics-session.v1';
const revision='a'.repeat(64),nextRevision='b'.repeat(64);
const uaAndroid='Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/133.0.0.0 Mobile Safari/537.36';
const uaAndroidBrowser='Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36';
const uaIphone='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const dictionary=JSON.parse(fs.readFileSync('meteofox_analytics.js','utf8').split('const dictionary=')[1].split(';\n let prefs=')[0]);
const policy=require('../experiments/analytics/analytics_policy.cjs');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn,why){for(let i=0;i<60;i++){if(fn())return;await delay(100);}throw Error(why);}
async function setup(browser,options={}){
 const page=await browser.newPage({viewport:options.mobile?{width:390,height:844}:{width:1280,height:900},
  timezoneId:'Europe/Lisbon',locale:'pt-PT',...options.mobile?{hasTouch:true,isMobile:true,userAgent:options.ua}:{}});
 const requests=[],other=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(({grant,standalone,language,privacy,visibilityMock})=>{
  if(location.origin==='https://meteofox.pt'&&window.top===window){
   if(grant)localStorage.setItem('meteofox.analytics-consent.v1','granted');
   if(language)localStorage.setItem('meteofox.language',language);
  }
  if(standalone)Object.defineProperty(navigator,'standalone',{get:()=>true});
  if(privacy)Object.defineProperty(navigator,'globalPrivacyControl',{get:()=>true});
  if(visibilityMock){
   window.__mfVisibility='visible';
   Object.defineProperty(document,'visibilityState',{get:()=>window.__mfVisibility});
   Object.defineProperty(document,'hidden',{get:()=>window.__mfVisibility!=='visible'});
  }
 },{grant:options.grant,standalone:options.standalone,language:options.language,privacy:options.privacy,visibilityMock:options.visibilityMock});
 await page.clock.install({time:new Date('2026-12-26T14:00:00Z')});
 let docCount=0;
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.href===endpoint){
   const data=JSON.parse(r.request().postData()||'null');
   assert.ok(Array.isArray(data)&&data.length<=4&&data.length>=1);
   for(const event of data)assert.ok(policy.validateEvent(event),JSON.stringify(event));
   assert.ok(!JSON.stringify(data).includes('LPPT')&&!JSON.stringify(data).includes('SECRET'));
   const h=await r.request().allHeaders();assert.equal(h.referer,undefined);assert.equal(h.cookie,undefined);
   requests.push(data);
   return r.fulfill({status:options.fail?503:204,headers:{'Access-Control-Allow-Origin':'https://meteofox.pt','Cache-Control':'no-store'}});
  }
  other.push(u.pathname);
  if(u.pathname==='/api/aviation/public-snapshot')return r.fulfill({json:{ok:true,revision:2,utc:'2026-12-26T14:00:00Z',stations:[]},headers:{'Access-Control-Allow-Origin':'*'}});
  if(u.hostname==='meteofox.pt'){
   if(u.pathname==='/meteofox_ui_version.json')return r.fulfill({json:{revision:options.fresh?nextRevision:revision}});
   if(u.pathname==='/fixture-frame')return r.fulfill({contentType:'text/html',body:'<iframe src="/modelos-lab.html"></iframe>'});
   if(u.pathname==='/meteofox_analytics_boot.js'){
    const src=options.enabled===false?liveBootstrap.replace('enabled:true,','enabled:false,'):liveBootstrap;
    return r.fulfill({contentType:'application/javascript',body:src});
   }
   let pathname=u.pathname;
   if(pathname.endsWith('/'))pathname+='index.html';
   const file=path.resolve('.'+decodeURIComponent(pathname));
   if(file.startsWith(process.cwd()+'/')&&fs.existsSync(file)&&fs.statSync(file).isFile()&&(r.request().resourceType()!=='image'||pathname.endsWith('/MeteoFox_icon_v1_solid.svg'))){
    if(['index.html','mapa.html'].includes(path.basename(file))&&!pathname.startsWith('/app/')){
     docCount++;const body=fs.readFileSync(file,'utf8').replace('__MF_UI_REVISION__',options.fresh&&u.searchParams.get('mf_ui')===nextRevision?nextRevision:revision);
     return r.fulfill({body,contentType:'text/html'});
    }
    return r.fulfill({path:file});
   }
  }
  if(u.pathname.endsWith('/chart.umd.min.js'))return r.fulfill({path:'node_modules/chart.js/dist/chart.umd.js'});
  if(u.pathname.endsWith('/leaflet.js'))return r.fulfill({path:'node_modules/leaflet/dist/leaflet.js'});
  if(u.pathname.endsWith('/leaflet.css'))return r.fulfill({path:'node_modules/leaflet/dist/leaflet.css'});
  return r.fulfill({status:404,body:''});
 });
 return {page,requests,other,errors,docCount:()=>docCount,flat:()=>requests.flat(),features:()=>requests.flat().filter(x=>x.kind==='feature').map(x=>x.feature)};
}
async function go(s,url){await s.page.goto('https://meteofox.pt'+url,{waitUntil:'domcontentloaded',timeout:45000});}
async function tick(s,ms=250){await s.page.clock.runFor(ms);await delay(100);}
const panel=p=>p.locator('#mfAnalyticsConsent');
const choice=(p,name)=>panel(p).locator('button[data-choice="'+name+'"]');
const settings=p=>p.locator('#mfAnalyticsSettings button');
async function consentPrompt(s){await panel(s.page).waitFor({state:'visible',timeout:15000});}
async function accept(s){await consentPrompt(s);await choice(s.page,'accept').click();await tick(s);await waitFor(()=>s.requests.length>0,'no accepted telemetry');}
async function openSettings(s){
 const p=s.page;
 if(new URL(p.url()).pathname==='/mapa.html'&&!await settings(p).isVisible())await p.locator('#mfCategory-observations').click();
 await settings(p).waitFor({state:'visible',timeout:15000});
 await settings(p).click();await panel(p).waitFor({state:'visible'});
}
async function testWebKit(){
 const engine=await webkit.launch({headless:true});
 const s=await setup(engine,{mobile:true,ua:uaIphone,standalone:true});
 await go(s,'/app/web/');await accept(s);
 assert.ok(s.flat().every(e=>e.platform==='pwa'));
 await s.page.close();await engine.close();
 console.log('PASS WebKit app/web entrypoint: iPhone standalone consent and platform.');
}
(async()=>{
 if(process.env.MF_TEST_WEBKIT_ONLY==='1'){await testWebKit();return;}
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 let s=await setup(browser,{enabled:false});
 await go(s,'/index.html?tab=overview');await tick(s,500);
 assert.equal(await panel(s.page).count(),0);assert.equal(s.requests.length,0);
 assert.ok(!s.other.includes('/meteofox_analytics_policy.js')&&!s.other.includes('/meteofox_analytics.js'));
 await s.page.locator('[data-tab="models"]').click();assert.ok(await s.page.locator('#models.active').count());
 await s.page.close();

 // No consent, rejection persists, withdrawal remains available within map controls.
 s=await setup(browser,{mobile:true,ua:uaAndroid});
 await go(s,'/index.html?tab=overview');await consentPrompt(s);
 assert.equal(await s.page.evaluate(key=>sessionStorage.getItem(key),sessionKey),null);
 assert.equal(s.requests.length,0);
 await s.page.locator('[data-tab="aerodromes"]').click();await tick(s);
 assert.ok(await s.page.locator('#aerodromes.active').count());assert.equal(s.requests.length,0);
 await choice(s.page,'decline').click();assert.equal(await panel(s.page).count(),0);
 await go(s,'/mapa.html');await tick(s);assert.equal(s.requests.length,0);assert.equal(await panel(s.page).count(),0);
 assert.equal(await s.page.evaluate(k=>localStorage.getItem(k),consentKey),'denied');
 await openSettings(s);await choice(s.page,'accept').click();await tick(s);await waitFor(()=>s.features().includes('map'),'map not measured');
 assert.ok(s.flat().every(e=>e.platform==='android_apk'));
 assert.ok(!s.features().includes('aerodromes'),'pre-consent activity must not be sent');
 // Observe genuine map layer activation, not icon text (which may be translated).
 const radar=s.page.locator('#satTools [data-mf-analytics-layer="radar"]');
 const radarVisible=s.page.locator('#satTools [data-mf-analytics-layer="radar"]+label input');
 if(!await radarVisible.isVisible())await s.page.locator('#mfCategory-observations').click();
 await radarVisible.waitFor({state:'visible',timeout:15000});
 if(await radar.getAttribute('aria-pressed')!=='true')await radarVisible.check();
 await tick(s);await waitFor(()=>s.features().includes('radar'),'radar layer never measured');
 const session=s.flat()[0].session;
 await go(s,'/index.html?tab=overview');await tick(s);await waitFor(()=>s.features().includes('overview'),'overview not measured');
 await s.page.locator('[data-tab="aerodromes"]').click();await s.page.locator('#tafColoursOpen').click();
 await s.page.locator('#tafColoursIcao').fill('LPPT');await tick(s);
 await waitFor(()=>s.features().includes('taf_colours'),'TAF opened but not measured');
 assert.ok(s.features().includes('aerodromes'));assert.ok(s.flat().every(e=>e.session===session));
 await openSettings(s);await choice(s.page,'decline').click();await tick(s);
 const n=s.requests.length;
 await s.page.evaluate(()=>scrollTo(0,0));await tick(s,350);
 await s.page.locator('[data-tab="models"]').click();await tick(s,300);
 await s.page.clock.fastForward(240000);await delay(250);
 assert.equal(s.requests.length,n);assert.equal(await s.page.evaluate(k=>sessionStorage.getItem(k),sessionKey),null);
 assert.ok(await s.page.locator('#models.active').count());await s.page.close();

 // Visible-only heartbeat, no queue or pulse while hidden/offline.
 s=await setup(browser,{grant:true,visibilityMock:true});
 await go(s,'/mapa.html');await tick(s);await waitFor(()=>s.requests.length>0,'initial telemetry absent');
 const n2=s.requests.length;
 await s.page.evaluate(()=>{window.__mfVisibility='hidden';document.dispatchEvent(new Event('visibilitychange'));});
 await s.page.clock.fastForward(300000);await delay(150);assert.equal(s.requests.length,n2);
 await s.page.evaluate(()=>{window.__mfVisibility='visible';document.dispatchEvent(new Event('visibilitychange'));});
 await tick(s);await waitFor(()=>s.requests.length>n2,'foreground did not resume');
 assert.ok(s.flat().some(e=>e.kind==='presence'));
 const n3=s.requests.length;
 await s.page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{get:()=>false,configurable:true});dispatchEvent(new Event('offline'));});
 await s.page.clock.fastForward(300000);await delay(150);assert.equal(s.requests.length,n3);
 await s.page.close();

 // Failed collector never blocks real tab change or triggers immediate retries.
 s=await setup(browser,{fail:true});
 await go(s,'/index.html?tab=overview');await accept(s);
 const n4=s.requests.length;await s.page.locator('[data-tab="models"]').click();await tick(s,600);
 assert.ok(await s.page.locator('#models.active').count());assert.equal(s.requests.length,n4);
 await s.page.close();

 // Android browser / iPhone browser / home-screen PWA / desktop PWA classification.
 for(const opts of [
  {name:'Android browser',mobile:true,ua:uaAndroidBrowser,expected:'browser'},
  {name:'iPhone Safari UA',mobile:true,ua:uaIphone,expected:'browser'},
  {name:'iPhone home-screen UA',mobile:true,ua:uaIphone,standalone:true,expected:'pwa'},
  {name:'desktop browser',expected:'browser'}]){
   s=await setup(browser,{...opts,grant:true});await go(s,'/mapa.html');await tick(s);
   await waitFor(()=>s.requests.length>0,'no telemetry: '+opts.name);
   assert.ok(s.flat().every(e=>e.platform===opts.expected),opts.name);
   assert.equal(await panel(s.page).count(),0);
   await s.page.close();
 }

 // Nine language choices, no collection before acceptance, shadow-root text independent of translation engine.
 for(const language of Object.keys(dictionary)){
  s=await setup(browser,{language});await go(s,'/index.html?tab=overview');await consentPrompt(s);
  assert.equal(await choice(s.page,'accept').textContent(),dictionary[language][2]);
  assert.equal(await choice(s.page,'decline').textContent(),dictionary[language][3]);
  const notice=await panel(s.page).locator('details').textContent();
  assert.ok(notice.includes(publicController)&&notice.includes(publicContact));
  assert.equal(s.requests.length,0);
  await s.page.close();
 }

 // GPC always overrides a stored grant. Iframes never load policy/collector.
 s=await setup(browser,{grant:true,privacy:true});await go(s,'/mapa.html');await tick(s,300);assert.equal(s.requests.length,0);
 assert.equal(await s.page.evaluate(k=>sessionStorage.getItem(k),sessionKey),null);await openSettings(s);
 assert.equal(await choice(s.page,'accept').isDisabled(),true);await s.page.close();
 s=await setup(browser,{grant:true});await go(s,'/fixture-frame');await tick(s,500);
 assert.equal(s.requests.length,0);assert.ok(!s.other.includes('/meteofox_analytics_policy.js'));
 await s.page.close();

 // App download counts only the real download control; PWA install only browser event.
 s=await setup(browser,{grant:true});await go(s,'/app/');await tick(s);await waitFor(()=>s.requests.length>0,'app page missing');
 assert.ok(!s.features().includes('app_download'));
 await s.page.locator('#download').evaluate(el=>el.addEventListener('click',e=>e.preventDefault()));
 await s.page.locator('#download').click();await tick(s);
 await waitFor(()=>s.features().includes('app_download'),'download action not recorded');
 await go(s,'/app/web/');await tick(s);assert.ok(!s.features().includes('pwa_install'));
 await s.page.evaluate(()=>dispatchEvent(new Event('appinstalled')));await tick(s);
 await waitFor(()=>s.features().includes('pwa_install'),'browser appinstalled not recorded');
 await s.page.close();

 // A published marker change still reloads Android UI exactly once, independently of collector failure.
 s=await setup(browser,{mobile:true,ua:uaAndroid,fresh:true,fail:true,grant:true});
 await go(s,'/index.html?tab=aerodromes#visual-dados');await s.page.waitForURL(u=>u.searchParams.get('mf_ui')===nextRevision,{timeout:15000});
 await tick(s,500);assert.equal(s.docCount(),2);assert.ok(await s.page.locator('#aerodromes.active').count());await s.page.close();

 await browser.close();
 console.log('PASS Chromium real entrypoints: disabled, consent/revoke, genuine feature events, no query/ICAO/referrer, platforms, 9 locales, presence hidden/offline, GPC, iframe, app/PWA, collector failure and UI revision.');
 if(process.env.MF_TEST_WEBKIT==='1')await testWebKit();
})().catch(e=>{console.error(e);process.exit(1)});
