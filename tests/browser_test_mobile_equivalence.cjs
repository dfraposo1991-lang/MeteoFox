const {chromium,webkit}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const engine=process.env.MF_BROWSER==='webkit'?'webkit':'chromium';
const base='https://meteofox.pt',now=new Date('2026-12-26T11:30:00Z');
const apple='Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const ipad='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const droid='Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36';
const apk='Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/133.0.0.0 Mobile Safari/537.36';
const aviation=JSON.parse(fs.readFileSync('tests/taf_colours_fixture.json')).local;
const stations=Object.keys(aviation.metar).map(station=>{
 const row={station};
 for(const k of ['metar','speci','taf']){
  const v=aviation[k]?.[station];if(v?.raw) row[k]={raw:v.raw,issued_utc:v.utc};
 }return row;
});
const times=Array.from({length:168},(_,i)=>new Date(Date.parse('2026-12-26T11:00:00Z')+i*3600000).toISOString().slice(0,16));
const days=Array.from({length:7},(_,i)=>new Date(now.getTime()+i*86400000).toISOString().slice(0,10));
function weatherFixture(){
 const current={time:times[0],temperature_2m:17.4,relative_humidity_2m:80,apparent_temperature:16,precipitation:0,wind_speed_10m:5,wind_direction_10m:270,wind_gusts_10m:10,pressure_msl:1020,dew_point_2m:12};
 return {current,hourly:{time:times,temperature_2m:times.map(()=>17),precipitation_probability:times.map(()=>0),wind_speed_10m:times.map(()=>5),pressure_msl:times.map(()=>1020),precipitation:times.map(()=>0),relative_humidity_2m:times.map(()=>80),cloud_cover:times.map(()=>20),wind_direction_10m:times.map(()=>270),wind_gusts_10m:times.map(()=>10)},daily:{time:days,temperature_2m_max:days.map(()=>20),temperature_2m_min:days.map(()=>12),precipitation_sum:days.map(()=>0),weather_code:days.map(()=>0)}};
}
async function setup(browser,name,ua,standalone=false,tablet=false){
 const viewport=tablet?{width:820,height:1180}:ua?{width:390,height:844}:{width:1280,height:900};
 const context=await browser.newContext({locale:'pt-PT',timezoneId:'Europe/Lisbon',viewport,deviceScaleFactor:1,...(ua?{userAgent:ua,isMobile:true,hasTouch:true}:{})});
 const page=await context.newPage();
 await page.clock.install({time:now});
 await page.addInitScript(({standalone,tablet})=>{
  if(standalone)Object.defineProperty(navigator,'standalone',{configurable:true,value:true});
  if(tablet){
   Object.defineProperty(navigator,'platform',{configurable:true,value:'MacIntel'});
   Object.defineProperty(navigator,'maxTouchPoints',{configurable:true,value:5});
  }
  window.gpsTest={watches:0,clears:0};
  // Mock only the permission result and coordinate in an otherwise real page.
  // Never query a real physical device.
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{
   watchPosition(ok){window.gpsTest.watches++;queueMicrotask(()=>ok({coords:{latitude:38.722,longitude:-9.139,accuracy:20},timestamp:Date.now()}));return 1},
   clearWatch(){window.gpsTest.clears++}
  }});
 },{standalone,tablet});
 const calls={weather:[],aviation:0,geo:0};
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='api.open-meteo.com'){
   calls.weather.push(u);return r.fulfill({json:weatherFixture(),headers:{'Access-Control-Allow-Origin':'*'}});
  }
  if(u.pathname==='/api/aviation/public-snapshot'){
   calls.aviation++;return r.fulfill({json:{ok:true,revision:2,utc:'2026-12-26T11:30:00Z',stations},headers:{'Access-Control-Allow-Origin':'*'}});
  }
  if(u.hostname==='meteofox.pt'){
   if(u.pathname==='/meteofox_location_regions.json')calls.geo++;
   const pathname=u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname;
   const file=path.resolve('.'+decodeURIComponent(pathname));
   if(file.startsWith(process.cwd()+'/')&&fs.existsSync(file)&&fs.statSync(file).isFile()){
    if(file.endsWith('.webmanifest'))return r.fulfill({path:file,contentType:'application/manifest+json'});
    if(pathname==='/mapa.html'){
     // In the intercepted test response only, replace meteorological loader
     // outputs with a short deterministic fixture; keep the real point tool,
     // dialog, chart rendering and click path unchanged.
     const original=fs.readFileSync(file,'utf8');
     const anchor="void fillPointMeteogramVisibility(chart,samples,point,rainRun,request);\n}";
     assert.equal(original.split(anchor).length,2,'point fixture injection anchor');
     const injected=anchor+`
loadPointMeteogramProduct=async product=>Array.from({length:29},(_,i)=>({
 stamp:Date.parse('2026-12-26T00:00:00Z')+i*3*3600000,run:Date.parse('2026-12-26T00:00:00Z'),product,
 values:product==='rain'?{rain:i%3,rainA:i%3}:product==='gust'?{gust:13,wind:5,direction:270}:product==='temp'?{temp:17}:{}
}));
fillPointMeteogramVisibility=async()=>{};
window.__mfTestOpenPoint=openForecastPointMeteogram;
`;
     return r.fulfill({body:original.replace(anchor,injected),contentType:'text/html'});
    }
    if(r.request().resourceType()!=='image'||/favicon|pwa-512|MeteoFox_icon/i.test(file))return r.fulfill({path:file});
   }
  }
  if(u.pathname.endsWith('/chart.umd.min.js'))return r.fulfill({path:'node_modules/chart.js/dist/chart.umd.js'});
  if(u.pathname.endsWith('/leaflet.js'))return r.fulfill({path:'node_modules/leaflet/dist/leaflet.js'});
  if(u.pathname.endsWith('/leaflet.css'))return r.fulfill({path:'node_modules/leaflet/dist/leaflet.css'});
  return r.fulfill({status:404,body:''});
 });
 return {page,context,calls,viewport};
}
async function geometry(page){
 return page.evaluate(()=>{
  const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
  const hero=document.querySelector('.visual-hero'),data=document.querySelector('#visual-dados'),overview=document.querySelector('#overview'),metrics=document.querySelector('#overview .metrics'),place=document.querySelector('#mfPlaceBar');
  const nav=document.querySelector('.visual-nav'),buttons=[...nav.querySelectorAll('.tab,.visual-logo,.mf-language-trigger')].map(rect).sort((a,b)=>a.left-b.left);
  const a=rect(document.getElementById('mfMyLocation')),b=rect(document.getElementById('mfOtherPlaces'));
  const children=[...metrics.querySelectorAll('.metric')].map(rect);
  return {viewport:[innerWidth,innerHeight],documentWidth:document.documentElement.scrollWidth,hero:rect(hero),data:rect(data),summary:rect(overview),place:rect(place),metrics:rect(metrics),metricCount:children.length,metricRects:children,layout:getComputedStyle(metrics).gridTemplateColumns,cardRadius:getComputedStyle(metrics.querySelector('.metric')).borderRadius,
   placeFit:a.left>=0&&a.right<=b.left+1&&b.right<=innerWidth+1,navFit:buttons.every(x=>x.width>0&&x.left>=0&&x.right<=innerWidth+1)&&buttons.slice(1).every((x,i)=>x.left>=buttons[i].right-1)};
 });
}
(async()=>{
 const browser=await (engine==='webkit'?webkit:chromium).launch({headless:true,...(engine==='chromium'?{args:['--no-sandbox','--disable-dev-shm-usage']}:{})});
 const cases=engine==='webkit'?[['iphone-webkit',apple,false,false],['iphone-installed-webkit',apple,true,false],['ipad-webkit',ipad,true,true]]:
   [['desktop',undefined,false,false],['android',droid,false,false],['apk',apk,false,false],['iphone',apple,false,false],['iphone-installed',apple,true,false],['ipad',ipad,true,true]];
 const results=[];
 for(const [name,ua,standalone,tablet] of cases){
  const mobile=!!ua;
  const {page,context,calls,viewport}=await setup(browser,name,ua,standalone,tablet);
  await page.goto(base+'/index.html?tab=overview',{waitUntil:'domcontentloaded',timeout:45000});
  await page.waitForFunction(()=>document.querySelector('#temp')?.textContent==='17.4 °C',{timeout:30000});
  await page.waitForFunction(()=>document.querySelector('#mfLocationName')?.textContent==='Lisboa');
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('mf-mobile-layout')),mobile,name);
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('mf-android')),name==='android'||name==='apk',name);
  assert.equal(await page.evaluate(()=>window.gpsTest.watches),1,name+' automatic foreground location');
  assert.equal(calls.weather.length,1,name+' one weather request');
  assert.equal(calls.weather[0].searchParams.get('latitude'),'38.72');
  assert.equal(calls.geo,1);
  assert.equal(await page.locator('#mfMyLocation').getAttribute('aria-pressed'),'true');
  const g=await geometry(page);
  assert.ok(g.placeFit&&g.navFit,JSON.stringify({name,...g}));
  assert.ok(g.documentWidth<=g.viewport[0]+2,JSON.stringify({name,...g}));
  if(mobile){
   assert.ok(Math.abs(g.hero.height-g.viewport[1]/2)<4,JSON.stringify({name,...g}));
   assert.ok(g.place.top>=g.hero.bottom-3&&g.metrics.top>=g.place.bottom-3,JSON.stringify({name,...g}));
   assert.ok(g.metricCount>=4&&g.metricRects.every(x=>x.width>0&&x.height>0&&x.right<=g.viewport[0]+2),name+' metrics available');
   assert.ok(g.summary.bottom>=g.metrics.bottom-1,JSON.stringify({name,...g}));
   assert.equal(g.layout.split(' ').length,2,name+' two-column summary');
   if(!tablet)assert.ok(parseInt(g.cardRadius,10)>=10,name+' rounded cards');
   assert.equal(await page.locator('#ecmwfExpand').isVisible(),false,name+' mobile portal control');
  }
  const install=await page.locator('[data-mf-pwa-install]').isVisible(),apkDownload=await page.locator('#mfAndroidAppDownload').isVisible();
  assert.equal(install,name==='iphone'||name==='iphone-webkit');assert.equal(apkDownload,name==='android');
  await page.screenshot({path:'mobile-'+name+'-summary.png',fullPage:false});
  // Switch tab through the actual portal navigation. Ensure location watch stops.
  await page.locator('[data-tab=aerodromes]').first().click();
  await page.locator('#aerodromes.active').waitFor();
  assert.ok(await page.evaluate(()=>window.gpsTest.clears)>0,name+' stops GPS off Síntese');
  await page.locator('#tafColoursOpen').click();
  await page.locator('#tafColoursIcao').fill('LPPD LPPT');
  await page.locator('#tafColoursSubmit').click();
  await page.locator('.taf-time-table tr[data-icao=LPPD]').waitFor();
  const taf=await page.locator('#tafColoursGrid').evaluate(el=>{
   const block=el.querySelector('.taf-grid-block'),scroll=block.querySelector('.taf-time-scroll'),labels=block.querySelector('.taf-label-table');
   return {blocks:el.querySelectorAll('.taf-grid-block').length,mobile:block.classList.contains('taf-mobile-scroll'),fits:el.getBoundingClientRect().right<=innerWidth+2,scroll:scroll.scrollWidth>scroll.clientWidth+1,
    columns:block.querySelectorAll('th.taf-hour').length,nonoverlap:labels.getBoundingClientRect().right<=scroll.getBoundingClientRect().left+1};
  });
  assert.equal(taf.mobile,mobile,name);assert.equal(taf.blocks,1,name);assert.ok(taf.fits&&taf.nonoverlap&&taf.columns>=24,JSON.stringify({name,taf}));
  if(mobile&&!tablet){
   assert.ok(taf.scroll,name+' TAF scroll');
   const pos=await page.locator('.taf-time-scroll').evaluate(e=>{e.scrollLeft=10000;return {pos:e.scrollLeft,visible:e.clientWidth,total:e.scrollWidth}});
   assert.ok(pos.pos>0&&pos.pos+pos.visible>=pos.total-2,JSON.stringify({name,pos}));
  }
  await page.screenshot({path:'mobile-'+name+'-taf.png',fullPage:false});
  await page.goto(base+'/mapa.html',{waitUntil:'domcontentloaded',timeout:45000});
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('mf-mobile-layout')),mobile,name+' map mobile identity');
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('mf-apk-webview')),name==='apk',name+' native identity');
  if(mobile){
   await page.locator('#toggleMapControls').click();
   await page.locator('#mfMobileObservationExtras .mf-language-trigger').waitFor();
   assert.equal(await page.locator('.map-header .mf-language-switch').count(),0);
   const panel=await page.locator('#mapControlsPanel').boundingBox();
   assert.ok(panel.x>=0&&panel.x+panel.width<=viewport.width+1,JSON.stringify({name,panel}));
   await page.screenshot({path:'mobile-'+name+'-map.png'});
   await page.locator('#toggleMapControls').click();
   await page.locator('#fcToggle').click();
   await page.locator('#pointMeteogramToggle').waitFor();
  }
  if(mobile){
   await page.locator('#pointMeteogramToggle').click();
   // Tap map outside the controls. Click event works for touch emulator too.
   await page.locator('#largeMap').click({position:{x:Math.round(viewport.width*.75),y:Math.round(viewport.height*.65)}});
  }else await page.evaluate(()=>window.__mfTestOpenPoint({lat:38.72,lng:-9.14}));
  await page.locator('.mf-point-forecast[open] .mf-point-chart table').waitFor({timeout:15000});
  if(mobile)await page.locator('.mf-point-scrollbar').waitFor({state:'visible',timeout:10000});
  const m=await page.locator('.mf-point-forecast').evaluate(e=>{
   const d=e.getBoundingClientRect(),chart=e.querySelector('.mf-point-chart'),slider=e.querySelector('.mf-point-scrollbar'),r=chart.getBoundingClientRect();
   return {mobile:e.classList.contains('is-mobile'),fit:d.left>=0&&d.right<=innerWidth+1&&d.top>=0&&d.bottom<=innerHeight+1&&r.right<=d.right+1,hours:chart.querySelectorAll('thead th[scope=col]').length,
    overflow:chart.scrollWidth>chart.clientWidth+1,slider:!!slider&&!slider.hidden,scrollWidth:chart.scrollWidth,clientWidth:chart.clientWidth};
  });
  assert.equal(m.mobile,mobile,name);assert.equal(m.hours,29,name);assert.ok(m.fit,JSON.stringify({name,m}));
  if(mobile){
   assert.ok(m.overflow&&m.slider,JSON.stringify({name,m}));
   const last=await page.locator('.mf-point-chart').evaluate(chart=>{chart.scrollLeft=10000;return chart.scrollLeft+chart.clientWidth>=chart.scrollWidth-2});
   assert.ok(last,name+' last meteogram hour reachable');
  }else assert.equal(m.slider,false);
  await page.screenshot({path:'mobile-'+name+'-meteogram.png'});
  results.push({name,hero:g.hero.height,viewport:g.viewport,metrics:g.metrics.height,cardRadius:g.cardRadius,taf,m});
  await context.close();
 }
 console.log(JSON.stringify(results,null,2));await browser.close();
 console.log('PASS '+engine+' mobile parity: hero, summary, GPS foreground, TAF, map controls, point meteogram, distinct APK identity');
})().catch(err=>{console.error(err);process.exit(1)});
