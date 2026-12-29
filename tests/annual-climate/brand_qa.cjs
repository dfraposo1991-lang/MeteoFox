const { chromium, devices }=require(process.env.CI?'playwright':'../meteofx/node_modules/playwright');
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const a=require('./web/meteofox_annual.js');
const root=path.resolve(__dirname,'web');
const d=require('./web/annual_climate/calendar_paris_2027.json');
assert(a.validCalendar(d,2027));assert(!a.validCalendar({...d,days:d.days.slice(1)},2027));
const start=Date.UTC(2027,0,1),ts=Array.from({length:8},(_,i)=>({valid_utc:new Date(start+(i+1)*10800000).toISOString(),run_utc:'2026-12-29T06:00:00Z',temp_c:i,rain_3h_mm:.2,cloud_percent:90,snow_3h_mm:0}));
let v=a.mergeForecast(d,{rows:ts,thunder:{[start+10800000]:0}},Date.UTC(2026,11,29));assert.equal(v.days[0].actual,true);assert.equal(v.days[0].thunder_level,0);assert.equal(v.days[0].thunder_historical_frequency,null);assert(Math.abs(v.days[0].precipitation_mm-1.6)<1e-8);assert.equal(a.mergeForecast(d,{rows:ts.slice(1)},0).days[0].actual,undefined);
for(const [lat,lon,exp] of [[48.82,2.34,true],[39.48,-.36,true],[38.7813,-9.1359,true],[37.7412,-25.6979,true],[32.6979,-16.7745,true],[33.0734,-16.3499,true],[39.671,-31.1136,true],[39.455,-31.1314,true],[17.07,-25.18,true],[18,-12,true],[25,29,true],[37.5,-25.5,false],[35,-30,false],[38.72,-9.5,false],[66,20,false]]){
 const p={lat,lon},f=path.join(root,'annual_land',a.tile(p)+'.json');let got=fs.existsSync(f)&&a.inLand(JSON.parse(fs.readFileSync(f)),p);assert.equal(got,exp,'mask '+lat+' '+lon);
}
console.log('Node tests: land including islands and coast; valid 365 days; complete forecast aggregation.');
(async()=>{
 const b=await chromium.launch({...(process.env.CI?{}:{executablePath:'/usr/bin/chromium'}),headless:true,args:['--no-sandbox']});
 try{
 for(const [name,opts] of [['desktop',{viewport:{width:1366,height:850}}],['small',{viewport:{width:320,height:720},isMobile:true,hasTouch:true,deviceScaleFactor:1}],['mobile',{viewport:{width:360,height:800},isMobile:true,hasTouch:true,deviceScaleFactor:1}],['pixel',{...devices['Pixel 7']}],['landscape',{viewport:{width:820,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:2}]]){
   const context=await b.newContext({...opts,permissions:['geolocation'],locale:'pt-PT',geolocation:{latitude:48.82,longitude:2.34}});
   await context.route('**/*',async r=>{
     const u=new URL(r.request().url());
     if(u.hostname==='127.0.0.1')return r.continue();
     if(u.pathname.endsWith('/leaflet.js'))return r.fulfill({path:process.env.CI?require.resolve('leaflet/dist/leaflet.js'):path.resolve(__dirname,'../mf-viewport-test-preview/dist/leaflet.js'),contentType:'application/javascript'});
     if(u.pathname.endsWith('/leaflet.css'))return r.fulfill({path:process.env.CI?require.resolve('leaflet/dist/leaflet.css'):path.resolve(__dirname,'../mf-viewport-test-preview/dist/leaflet.css'),contentType:'text/css'});
     return r.abort();
   });
   const p=await context.newPage();
   await p.goto('http://127.0.0.1:8768/index.html?tab=overview#visual-dados',{waitUntil:'domcontentloaded'});
   await p.locator('#mfSummaryAnnual').waitFor({state:'visible',timeout:15000});
   await p.locator('#mfSummaryAnnual').click();
   await p.locator('.mf-annual-day').first().waitFor({timeout:15000});
   assert.equal(await p.locator('.mf-annual-day').count(),365);
   assert.equal(await p.locator('.mf-annual-month').count(),12);
   assert((await p.locator('.mf-annual-day .mf-annual-thunder').count())>0);
   const style=await p.locator('#mfAnnualDialog').evaluate(e=>{const s=getComputedStyle(e);return {background:s.backgroundColor,font:s.fontFamily}});assert.equal(style.background,'rgb(255, 255, 255)');assert(style.font.includes('Inter'));
   let widths=await p.locator('#mfAnnualDialog').evaluate(e=>[e.scrollWidth,e.clientWidth]);assert(widths[0]<=widths[1]+1,'dialog overflow '+name+':'+widths);
   let cellsOverflow=await p.locator('.mf-annual-day').evaluateAll(es=>es.filter(e=>e.scrollWidth>e.clientWidth+1).slice(0,4).map(e=>({text:e.textContent,scroll:e.scrollWidth,width:e.clientWidth,children:[...e.children].map(c=>({text:c.textContent,width:c.getBoundingClientRect().width,scroll:c.scrollWidth}))})));assert.equal(cellsOverflow.length,0,'day overflow '+name+' '+JSON.stringify(cellsOverflow));
   await p.screenshot({path:path.join(__dirname,'annual-'+name+'.png')});
   await p.locator('.mf-annual-close').click();assert.equal(await p.locator('#mfAnnualDialog').evaluate(e=>e.open),false);
   // Test sync with manual selection and an unsupported location (never aliases another station).
   await p.locator('#place').selectOption('Lisboa');await p.locator('#mfSummaryAnnual').waitFor({state:'visible'});
   await p.locator('#mfSummaryAnnual').click();await p.locator('.mf-annual-day').first().waitFor();
   assert((await p.locator('.mf-annual-head p').textContent()).includes('Lisboa'));
   await p.locator('.mf-annual-close').click();
   await p.locator('#place').selectOption('Madeira');await p.locator('#mfSummaryAnnual').waitFor({state:'visible'});
   await p.locator('#mfSummaryAnnual').click();await p.locator('.mf-annual-day').first().waitFor();
   assert((await p.locator('.mf-annual-reference').textContent()).includes('Referência climatológica'));
   await p.locator('.mf-annual-close').click();
   await p.locator('#place').selectOption('Porto');await p.locator('#mfSummaryAnnual').waitFor({state:'visible'});
   await p.locator('#mfSummaryAnnual').click();await p.locator('.mf-annual-status').filter({hasText:/indisponível|unavailable/i}).waitFor();
   assert(/indisponível|unavailable/i.test(await p.locator('.mf-annual-status').textContent()));
   await p.locator('.mf-annual-close').click();
   // Actual map's simple entry point, with existing native forecast path.
   await p.goto('http://127.0.0.1:8768/mapa.html',{waitUntil:'domcontentloaded'});
   p.on('pageerror',e=>console.log('map page error',e.message));
   await p.waitForFunction(()=>typeof appMap!=='undefined'&&appMap&&document.querySelector('[data-meteogram-mode="simple"]'),null,{timeout:20000});
   async function selectPoint(lat,lon,mode='simple'){
    await p.evaluate(([lat,lon])=>appMap.setView([lat,lon],8,{animate:false}),[lat,lon]);
    const collapsed=await p.locator('#fcBody').evaluate(e=>e.hidden);
    if(!await p.locator('#pointMeteogramToggle').isVisible())await p.locator('#fcToggle').click();
    await p.locator('#pointMeteogramToggle').click();
    await p.locator('[data-meteogram-mode="'+mode+'"]').click();
    if(collapsed&&!await p.locator('#fcBody').evaluate(e=>e.hidden))await p.locator('#fcToggle').click();
    const pos=await p.evaluate(([lat,lon])=>{const c=appMap.latLngToContainerPoint([lat,lon]),r=appMap.getContainer().getBoundingClientRect();return {x:r.left+c.x,y:r.top+c.y}},[lat,lon]);
    await p.mouse.click(pos.x,pos.y);
    await p.locator(mode==='simple'?'#meteoDialog':'.mf-point-forecast[open]').waitFor({state:'visible',timeout:10000});
   }
   await selectPoint(48.82,2.34);
   await p.locator('#mfPointAnnual').waitFor({state:'visible',timeout:10000});
   await p.waitForTimeout(100);
   const header=await p.locator('.meteo-modal-head').evaluate(e=>{const h=e.querySelector('h2'),r=document.createRange();r.selectNodeContents(h);return {blue:getComputedStyle(e).backgroundColor,lines:new Set([...r.getClientRects()].map(x=>Math.round(x.top))).size,sw:e.scrollWidth,cw:e.clientWidth,title:h.scrollWidth,tw:h.clientWidth}});
   assert.equal(header.blue,'rgb(7, 81, 139)');assert.equal(header.lines,1);assert(header.sw<=header.cw+1&&header.title<=header.tw+1,JSON.stringify(header));
   // Stress a long accented location and an enlarged starting type size on narrow phones.
   if(name==='small'||name==='mobile'){
    const oldTitle=await p.locator('#meteoModalTitle').textContent();
    const long='Meteograma · São Bartolomeu de Messines, Algarve';
    await p.addStyleTag({content:'html{font-size:125%}.meteo-dialog.meteo-dialog .meteo-modal-head h2{font-size:18px}'});
    await p.evaluate(l=>{document.getElementById('meteoModalTitle').textContent=l;MeteoFoxMeteogram.fitLayout()},long);await p.waitForTimeout(100);
    const measure=await p.locator('.meteo-modal-head').evaluate(e=>{const h=e.querySelector('h2'),r=document.createRange();r.selectNodeContents(h);return{title:h.textContent,lines:new Set([...r.getClientRects()].map(x=>Math.round(x.top))).size,sw:h.scrollWidth,cw:h.clientWidth,font:parseFloat(getComputedStyle(h).fontSize),buttonRects:[...e.querySelectorAll('button:not([hidden])')].map(b=>{const r=b.getBoundingClientRect();return [r.width,r.height,r.right<=e.getBoundingClientRect().right+.5]})}});
    assert.equal(measure.title,long);assert.equal(measure.lines,1);assert(measure.sw<=measure.cw+1&&measure.font>=6.5&&measure.buttonRects.every(r=>r[0]>=25&&r[1]>=25&&r[2]),JSON.stringify(measure));
    await p.evaluate(t=>{document.getElementById('meteoModalTitle').textContent=t;MeteoFoxMeteogram.fitLayout()},oldTitle)
   }
   await p.locator('#mfPointAnnual').click();await p.locator('.mf-annual-day').first().waitFor();
   assert.equal(await p.locator('.mf-annual-day').count(),365);
   assert.equal(await p.locator('#mfAnnualDialog').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 255, 255)');
   const firstLocationDay=await p.locator('.mf-annual-day').first().textContent();
   await p.screenshot({path:path.join(__dirname,'annual-map-'+name+'.png')});
   await p.locator('.mf-annual-close').click();
   assert.equal(await p.locator('#meteoDialog').evaluate(e=>e.hidden),false);
   await p.locator('#meteoClose').click();
   await selectPoint(38.7813,-9.1359);await p.locator('#mfPointAnnual').waitFor({state:'visible'});
   await p.locator('#mfPointAnnual').click();await p.locator('.mf-annual-day').first().waitFor();
   assert.equal(await p.locator('.mf-annual-day').count(),365);
   const locationB=await p.locator('.mf-annual-head p').first().textContent();assert(/LPPT|38\.\d+.*-9\.\d+/.test(locationB),locationB);assert(!locationB.includes('48.'));assert.notEqual(await p.locator('.mf-annual-day').first().textContent(),firstLocationDay,'stale climate data');
   await p.locator('.mf-annual-close').click();await p.locator('#meteoClose').click();
   await selectPoint(38.7813,-9.1359,'profile');assert(!(await p.locator('.mf-point-forecast[open] [id="mfPointAnnual"]').count()));await p.locator('.mf-point-close').click();
   await selectPoint(35,-30);
   await p.waitForTimeout(600);assert.equal(await p.locator('#mfPointAnnual').isVisible(),false);
   await p.locator('#meteoClose').click();
   console.log(name,'summary / manual selection / map simple / ocean / no-data / overflow PASS');
   await context.close()
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)});
