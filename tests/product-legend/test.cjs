const {chromium,devices}=require(process.env.CI?'playwright':'../meteofx/node_modules/playwright');
const assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({...(process.env.CI?{}:{executablePath:'/usr/bin/chromium'}),headless:true,args:['--no-sandbox']});
 try{
 for(const [name,opts] of [['desktop',{viewport:{width:1366,height:850}}],['android',{...devices['Pixel 7']}],['narrow',{viewport:{width:320,height:720},hasTouch:true,isMobile:true,deviceScaleFactor:1}],['landscape',{viewport:{width:820,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:1}]]){
 const c=await browser.newContext({...opts,locale:'pt-PT'});
 await c.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='127.0.0.1')return r.continue();
  if(u.pathname.endsWith('/leaflet.js'))return r.fulfill({path:process.env.CI?require.resolve('leaflet/dist/leaflet.js'):path.resolve(__dirname,'../mf-viewport-test-preview/dist/leaflet.js'),contentType:'application/javascript'});
  if(u.pathname.endsWith('/leaflet.css'))return r.fulfill({path:process.env.CI?require.resolve('leaflet/dist/leaflet.css'):path.resolve(__dirname,'../mf-viewport-test-preview/dist/leaflet.css'),contentType:'text/css'});
  if(!process.env.CI&&u.pathname.endsWith('/convection-v26.json'))return r.fulfill({path:path.resolve(__dirname,'../mf-annual-candidate/web/convection-v26.json'),contentType:'application/json'});
  return r.abort()
 });
 const p=await c.newPage();await p.goto('http://127.0.0.1:8792/mapa.html',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>typeof appMap!=='undefined'&&appMap&&document.querySelector('#fcLegend'),null,{timeout:15000});
 if(!await p.locator('#fcPlay').isVisible())await p.locator('#fcToggle').click();
 await p.waitForSelector('#fcPlay',{state:'visible'});
 const results=await p.evaluate(()=>{
   const status=document.querySelector('#fcStatus'),legend=document.querySelector('#fcLegend'),play=document.querySelector('#fcPlay');
   const old=legend.innerHTML;const original=status.textContent,origAlert=status.hasAttribute('data-forecast-alert');
   const tests=[];
   // Direct DOM contract: representative status strings, all model families, real layout.
   for(const model of ['IFS','GFS','ICON','AIFS']){
    for(const text of ['Ceiling · RUN 2026-12-29 12Z','Potencial de Trovoada (IFS 06Z · GFS 12Z · ICON 12Z)','A carregar '+model+'…','Rajadas · '+model+' RUN']){
     status.removeAttribute('data-forecast-alert');status.textContent=text;
     const r=status.getBoundingClientRect();
     const onlyLegend=legend.previousElementSibling.contains(play)&&!legend.previousElementSibling.contains(status);
     tests.push({model,hidden:r.width<=1.1&&r.height<=1.1&&getComputedStyle(status).clipPath.includes('50%'),onlyLegend});
    }
   }
   for(const attr of ['data-gust-period','data-thetae-companions']){const e=document.createElement('span');e.setAttribute(attr,'');e.textContent='Descrição redundante';legend.append(e);const r=e.getBoundingClientRect();tests.push({hidden:r.width<=1.1&&r.height<=1.1});}
   status.textContent='Animação em pausa · fotograma indisponível';status.setAttribute('data-forecast-alert','');const alert=status.getBoundingClientRect(),button=play.getBoundingClientRect();
   tests.push({alert:alert.height>1&&alert.top<button.top});
   legend.innerHTML=old;status.textContent=original;status.toggleAttribute('data-forecast-alert',origAlert);
   return tests;
 });
 assert(results.every(x=>x.alert??(x.hidden&&(x.onlyLegend??true))),JSON.stringify(results));
 let actual=0;
 for(const selector of ['#fcRain','#fcGust','[data-fc-product="snow"]','[data-fc-product="cloud_rgb"]','[data-fc-product="tcucb"]']){
  const box=p.locator(selector);if(!await box.isVisible())continue;
  await box.click({force:true});try{await p.waitForFunction(()=>document.querySelector('#fcLegend [data-forecast-product]'),null,{timeout:3000});actual++;
   let legend=await p.locator('#fcLegend').evaluate(e=>({visible:e.getBoundingClientRect().height>0,labels:e.querySelectorAll('strong').length,notes:e.querySelectorAll('[data-gust-period],[data-thetae-companions]').length}));
   assert(legend.visible&&legend.labels>0&&legend.notes===0,JSON.stringify(legend));await p.screenshot({path:path.resolve(__dirname,'legend-'+name+'.png')});
  }catch(e){if(!String(e).includes('Timeout'))throw e;}
  await box.click({force:true});await p.waitForTimeout(100);
 }
 assert(actual>=2,'No actual forecast legend samples '+name);
 for(const model of ['a','g','i','f']){
  await p.evaluate(m=>document.querySelector('#modelSet [data-m="'+m+'"]').click(),model);
  await p.waitForTimeout(100);
  assert(await p.locator('#fcPlay').isVisible());
  const r=await p.locator('#fcStatus').evaluate(e=>({hidden:!e.hasAttribute('data-forecast-alert')&&e.getBoundingClientRect().height<=1.1,alert:e.hasAttribute('data-forecast-alert')&&e.compareDocumentPosition(document.querySelector('#fcPlay'))&Node.DOCUMENT_POSITION_FOLLOWING}));assert(r.hidden||r.alert,JSON.stringify(r));
 }
 console.log(name, '16 routine statuses hidden; 4 model switches; alert above controls; actual legend selections:',actual);
 await c.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
