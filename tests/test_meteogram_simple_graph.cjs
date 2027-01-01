const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const base='https://meteofox.pt',run='2026-12-28T00:00:00Z',now=new Date('2026-12-28T12:23:00Z');
const frames=Array.from({length:30},(_,i)=>6+i*3),products=['rain','gust','temperature','cloud_rgb','snow'];
const point={lat:38.69,lon:-9.30};
const fixture=(region,product,step)=>{
 const value=region==='B'?16:14;
 const f={step,valid_utc:new Date(Date.parse(run)+step*3600000).toISOString(),resolution:region==='B'?.1:.25,x:[-10,-9,-8],y:[37,38.5,40]};
 const grid=v=>Array.from({length:3},()=>[v,v,v]);
 if(product==='temperature')f.temperature=grid(value);
 if(product==='rain')f.rain=grid(step%2?0.6:0);
 if(product==='snow')f.snow=grid(step%2?0.2:0);
 if(product==='gust')Object.assign(f,{u:grid(3),v:grid(4),gust:grid(16)});
 if(product==='cloud_rgb')Object.assign(f,{lcc:grid(25),mcc:grid(0),hcc:grid(70)});
 return {run_utc:run,frame:f};
};
function thunderFixture(mismatch=false,mixed=false){
 const modelRun=mismatch?'2026-12-28T06:00:00Z':run;
 const gx=(point.lon+49)*4,gy=(point.lat-22.5)*4,i=Math.floor(gx),j=Math.floor(gy),k=j*273+i;
 const empty=Buffer.alloc(273*113).toString('base64');
 const frames=Array.from({length:mixed?14:16},(_,n)=>{
  const step=9+n*3,grid=Buffer.alloc(273*113);
  // Four surrounding values at the positive hour; at 21Z nearest-neighbour
  // would incorrectly report 40, but bilinear interpolation is below 25.
  if(step===(mismatch?12:18)){grid[k]=10;grid[k+1]=10;grid[k+273]=10;grid[k+274]=10;}
  if(step===21)grid[k+274]=40;
  const category={24:50,27:70,30:90}[step];
  if(category!==undefined)for(const cell of [k,k+1,k+273,k+274])grid[cell]=category;
  return {step,k_index:empty,tcucb:grid.toString('base64')};
 });
 return {version:26,bounds:[-49,19,22.5,50.5],run_utc:modelRun,models:['ifs','gfs','icon'],runs:{ifs:mixed?'2026-12-27T18:00:00Z':modelRun,gfs:mixed?'2026-12-27T18:00:00Z':modelRun,icon:modelRun},frames};
}
function selectiveFixture(mismatch=false,mixed=false){
 const core=thunderFixture(mismatch,mixed);
 const gx=(point.lon+49)*4,gy=(point.lat-22.5)*4,i=Math.floor(gx),j=Math.floor(gy),k=j*273+i;
 return {...core,version:1,base_version:26,icon_eu_run:core.runs.icon,source_signature:'a'.repeat(64),frames:core.frames.map(f=>{
  const grid=Buffer.from(f.tcucb,'base64');
  if(f.step===(mismatch?12:18)){grid[k]=37;grid[k+1]=38;grid[k+273]=35;grid[k+274]=38;}
  return {step:f.step,tcucb:grid.toString('base64'),source:'A+B selective + ICON-EU'};
 })};
}
async function setup(browser,name){
 const mobile=name!=='desktop',landscape=name.includes('landscape'),mismatch=name.includes('mismatch'),mixed=name.includes('mixed');
 const viewport=landscape?(name.includes('short')?{width:740,height:320}:{width:844,height:390}):mobile?{width:390,height:844}:{width:1440,height:900};
 const context=await browser.newContext({locale:'pt-PT',timezoneId:'Europe/Lisbon',viewport,...(mobile?{isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 15; Pixel 8'+(name.includes('apk')?'; wv':'')+') AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36'}:{})});
 const page=await context.newPage();
 await page.clock.install({time:now});
 await page.addInitScript(()=>{localStorage.setItem('meteofox_language','pt');localStorage.setItem('meteofox.analytics-consent.v1','denied');});
 const reads=[];
 await page.route('**/*',r=>{
  const u=new URL(r.request().url()),n=u.pathname;
  if(u.hostname==='raw.githubusercontent.com'&&n.endsWith('/thunder-selective-eu.json')){reads.push('selective');return r.fulfill({json:selectiveFixture(mismatch,mixed),headers:{'Access-Control-Allow-Origin':'*'}});}
  if(u.hostname==='raw.githubusercontent.com'&&n.endsWith('/convection-v26.json')){
   reads.push('thunder');return r.fulfill({json:thunderFixture(mismatch,mixed),headers:{'Access-Control-Allow-Origin':'*'}});
  }
  if(u.hostname==='meteofox.pt'){
   let match=/^\/forecast_([AB])_(rain|gust|temperature|cloud_rgb|snow)_index\.json$/.exec(n);
   if(match){const [,region,product]=match;reads.push(n);return r.fulfill({json:{run_utc:run,frames:frames.map(step=>({step,valid_utc:new Date(Date.parse(run)+step*3600000).toISOString(),file:'fixture/'+region+'/'+product+'/'+step+'.json'}))}});}
   match=/^\/fixture\/([AB])\/(rain|gust|temperature|cloud_rgb|snow)\/(\d+)\.json$/.exec(n);
   if(match){reads.push(n);return r.fulfill({json:fixture(match[1],match[2],Number(match[3]))});}
   if(n==='/mapa.html'){
    const original=fs.readFileSync('mapa.html','utf8');
    // Keep profile rendering, menu and map clicks real; substitute only its
    // separate, computationally expensive forecast source for the CI fixture.
    const anchor="void fillPointMeteogramVisibility(chart,samples,point,rainRun,request);\n}";
    assert.equal(original.split(anchor).length,2);
    return r.fulfill({contentType:'text/html',body:original.replace(anchor,anchor+`
loadPointMeteogramProduct=async product=>Array.from({length:24},(_,i)=>({
 stamp:Date.parse('2026-12-28T15:00:00Z')+i*3*3600000,run:Date.parse('2026-12-28T00:00:00Z'),product,
 values:product==='rain'?{rain:i%3,rainA:i%3}:product==='gust'?{gust:13,wind:5,direction:270}:product==='temperature'?{temperature:17}:{}
}));
fillPointMeteogramVisibility=async()=>{};
window.__mfTestOpenPoint=openForecastPointMeteogram;
window.__mfTestPair=()=>convectionPair().then(thunderMapData);window.__mfTestThunderReading=pointThunderReading;
`)});
   }
   const file=path.resolve('.'+decodeURIComponent(n));
   if(file.startsWith(process.cwd()+'/')&&fs.existsSync(file)&&fs.statSync(file).isFile()&& !n.endsWith('.json'))return r.fulfill({path:file});
  }
  if(n.endsWith('/chart.umd.min.js'))return r.fulfill({path:'node_modules/chart.js/dist/chart.umd.js'});
  if(n.endsWith('/leaflet.js'))return r.fulfill({path:'node_modules/leaflet/dist/leaflet.js'});
  if(n.endsWith('/leaflet.css'))return r.fulfill({path:'node_modules/leaflet/dist/leaflet.css'});
  return r.fulfill({status:404,body:''});
 });
 return {page,context,reads,mobile,landscape,mismatch};
}
async function graph(page){return page.locator('#meteoLargeSvg').evaluate(svg=>({markup:svg.innerHTML,viewBox:svg.getAttribute('viewBox'),texts:[...svg.querySelectorAll('text')].map(x=>x.textContent),rain:[...svg.querySelectorAll('rect[fill="#3797ec"]')].length,snow:[...svg.querySelectorAll('rect[fill="#b9dff5"]')].length,icons:svg.querySelectorAll('g').length}));}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  let reference;
  for(const name of ['desktop','android','apk','android-landscape','apk-landscape-short','apk-landscape-mismatch','apk-landscape-mixed']){
   const {page,context,reads,mobile,landscape,mismatch}=await setup(browser,name);
   await page.goto(base+'/mapa.html',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>typeof appMap!=='undefined'&&appMap&&typeof window.__mfTestOpenPoint==='function');
   await page.evaluate(({lat,lon})=>appMap.setView([lat,lon],8,{animate:false}),point);
   if(name==='desktop'){
    const parity=await page.evaluate(async p=>{
     const pair=await window.__mfTestPair(),frame=pair.frames.find(f=>f.step===18),below=pair.frames.find(f=>f.step===21);
     const pt=L.latLng(p.lat,p.lon);
     return {value:window.MeteoFoxMeteogram.thunderPotential(frame,p),map:window.__mfTestThunderReading(frame,pt,false),
      belowValue:window.MeteoFoxMeteogram.thunderPotential(below,p),belowMap:window.__mfTestThunderReading(below,pt,false)};
    },point);
    assert.ok(parity.value>=25&&parity.map[1]==='Moderado'&&parity.belowValue<25&&parity.belowMap===null,JSON.stringify(parity));
   }
   if(!await page.locator('#pointMeteogramToggle').isVisible())await page.locator('#mfMapMenusToggle').click();
   await page.locator('#pointMeteogramToggle').click();
   await page.locator('[data-meteogram-mode=simple]').click();
   assert.equal(await page.locator('#pointMeteogramToggle').getAttribute('aria-pressed'),'true');
   // Exercise the real map selection handler with the same exact geographic point.
   await page.evaluate(({lat,lon})=>{
    const xy=appMap.latLngToContainerPoint([lat,lon]),el=appMap.getContainer(),r=el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('click',{bubbles:true,button:0,clientX:r.left+xy.x,clientY:r.top+xy.y}));
   },point);
   await page.locator('#meteoDialog').waitFor({state:'visible'});
   await page.waitForFunction(()=>document.querySelector('#meteoRunFooter')?.textContent==='ECMWF · Run 28/12/2026 00Z');
   if(!mismatch)await page.waitForFunction(()=>document.querySelectorAll('#meteoLargeSvg [data-mf-thunder]').length===4);
   else await page.clock.runFor(250);
   const smallModal=await page.locator('.meteo-modal').boundingBox(),compactGraph=await graph(page),compactReads=reads.length;
   assert.equal(await page.locator('#mfSimpleMeteoSize').getAttribute('aria-expanded'),'false',name+' starts compact');
   await page.locator('#mfSimpleMeteoSize').click();
   assert.equal(await page.locator('#mfSimpleMeteoSize').getAttribute('aria-expanded'),'true');
   const expandedModal=await page.locator('.meteo-modal').boundingBox();
   assert.ok(expandedModal.height>smallModal.height,JSON.stringify({name,smallModal,expandedModal}));
   assert.equal((await graph(page)).markup,compactGraph.markup,name+' expanded preserves graph');
   assert.equal(reads.length,compactReads,name+' no extra reads on expand');
   const g=await graph(page);
   assert.match(await page.locator('#meteoModalTitle').textContent(),/38\.690°, -9\.300°/,name+' coordinates remain in title');
   assert.doesNotMatch(await page.locator('#meteoDetails').textContent(),/[-+]?\d{1,2}\.\d{3}°/,name+' coordinates not repeated below');
   assert.match(await page.locator('#meteoDetails').textContent(),/^segunda, 28\/12 15h UTC/,name+' details begin with the date and time');

   assert.equal(reads.filter(r=>r==='thunder').length,1,name+' reuses one published V26 product request');
   assert.equal(reads.filter(r=>r==='selective').length,1,name+' reuses one selective product request');
   assert.equal(await page.locator('#meteoLargeSvg [data-mf-thunder]').count(),mismatch?0:4,name+' exact cycle, time and interpolated point only');
   if(!mismatch){
    assert.equal(await page.locator('#meteoLargeSvg [data-mf-thunder] path[fill="#ffc83d"]').count(),4,name+' visible SVG lightning bolt');
    await page.locator('#meteoNext').click();
    assert.match(await page.locator('#meteoDetails').textContent(),/18h UTC.*Potencial de Trovoada: Moderado/);
    assert.doesNotMatch(await page.locator('#meteoDetails').textContent(),/[-+]?\d{1,2}\.\d{3}°/,name+' no coordinates after moving slider');
    const levels=['Moderado','Elevado','Muito elevado','Extremo'];
    for(const [index,level] of levels.entries()){
     const symbol=page.locator('#meteoLargeSvg [data-mf-thunder-level="'+(index+1)+'"]');
     assert.equal(await symbol.getAttribute('aria-label'),'Potencial de Trovoada: '+level);
    }
    const seek=async i=>page.locator('#meteoTimeSlider').evaluate((e,i)=>{e.value=String(i);e.dispatchEvent(new Event('input',{bubbles:true}));},i);
    for(const [i,level] of [[3,'Elevado'],[4,'Muito elevado'],[5,'Extremo']]){
     await seek(i);
     assert.ok((await page.locator('#meteoDetails').textContent()).includes('Potencial de Trovoada: '+level),name+' level on cursor');
     if(landscape&&i===4){
      const fits=await page.locator('.meteo-modal-body').evaluate(e=>{
       const b=e.getBoundingClientRect(),g=e.querySelector('svg').getBoundingClientRect();
       return g.top>=b.top-1&&g.bottom<=b.bottom+1&&e.scrollHeight<=e.clientHeight+1&&g.height>130;
      });
      assert.ok(fits,name+' full graph with the longest thunder level in landscape');
     }
    }
    await seek(1);
    await page.screenshot({path:'meteogram-simple-'+name+'-level.png'});
    await seek(2);
    assert.ok(!(await page.locator('#meteoDetails').textContent()).includes('Potencial de Trovoada:'),name+' no false level below 25');
    await seek(0);
   }
   if(mismatch)assert.ok(!(await page.locator('#meteoDetails').textContent()).includes('Potencial de Trovoada:'),name+' no wrong-cycle level');
   assert.ok(g.icons>6&&g.rain>0&&g.snow>0,JSON.stringify({name,...g,markup:undefined}));
   assert.ok(g.texts.includes('16°')&&g.texts.includes('14°')&&g.texts.includes('Nuvens')&&g.texts.includes('Precipitação'));
   assert.equal(await page.locator('.mf-point-forecast[open]').count(),0);
   assert.ok(reads.some(n=>n.includes('/fixture/B/temperature/'))&&reads.some(n=>n.includes('/fixture/A/temperature/')));
   // The drawing in the map must match the one generated by the actual Síntese
   // component for identical model rows and point, not just approximate styling.
   if(!reference)reference=g.markup;
   else if(!mismatch)assert.equal(g.markup,reference,name+' identical rendered graph');
   await page.locator('#meteoNext').click();
   assert.equal(await page.locator('#meteoTimeSlider').inputValue(),'1');
   await page.keyboard.press('ArrowRight');
   assert.equal(await page.locator('#meteoTimeSlider').inputValue(),'2');
   const geometry=await page.locator('.meteo-modal').evaluate(e=>{
    const box=e.getBoundingClientRect(),scroll=e.querySelector('.meteo-modal-body');
    const body=scroll.getBoundingClientRect(),svg=scroll.querySelector('svg').getBoundingClientRect(),foot=e.querySelector('.meteo-modal-foot').getBoundingClientRect();
    return {fits:box.left>=0&&box.right<=innerWidth+1&&box.top>=0&&box.bottom<=innerHeight+1,
     horizontal:scroll.scrollWidth>scroll.clientWidth+1,fullHeight:svg.top>=body.top-1&&svg.bottom<=body.bottom+1&&scroll.scrollHeight<=scroll.clientHeight+1&&foot.bottom<=box.bottom+1,
     width:box.width,chartHeight:svg.height,bodyHeight:body.height,scrollHeight:scroll.scrollHeight,clientHeight:scroll.clientHeight};
   });
   assert.ok(geometry.fits,JSON.stringify({name,geometry}));
   if(name==='desktop')assert.ok(geometry.width<=1181,'desktop popup is compact');
   if(landscape)assert.ok(geometry.fullHeight&&geometry.chartHeight>130,JSON.stringify({name,geometry}));
   if(mobile&&!landscape){
    assert.ok(geometry.horizontal,name+' mobile scroll');
    await page.locator('#meteoTimeSlider').evaluate(e=>{e.value=e.max;e.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.ok(await page.locator('.meteo-modal-body').evaluate(e=>e.scrollLeft)>0,name+' selected hour brought into view');
   }
   if(landscape&&geometry.horizontal){
    await page.locator('#meteoTimeSlider').evaluate(e=>{e.value=e.max;e.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.ok(await page.locator('.meteo-modal-body').evaluate(e=>e.scrollLeft)>0,name+' landscape scroll');
    await page.locator('#meteoTimeSlider').evaluate(e=>{e.value=e.min;e.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.equal(await page.locator('.meteo-modal-body').evaluate(e=>e.scrollLeft),0,name+' first hour restores all row labels');
   }
   await page.screenshot({path:'meteogram-simple-'+name+'.png'});
   await page.locator('#meteoClose').click();
   assert.equal(await page.locator('#meteoDialog').isVisible(),false);
   // Original profile remains distinct, with its own table and legend.
   await page.evaluate(()=>window.__mfTestOpenPoint({lat:38.69,lng:-9.3},null,'profile'));
   await page.locator('.mf-point-forecast[open] .mf-point-cloud-cut').waitFor();
   assert.equal(await page.locator('.mf-point-forecast[open] .mf-point-legend-button').count(),1);
   assert.equal(await page.locator('.mf-point-forecast[open] [data-mf-profile-thunder]').count(),mismatch?0:4,name+' profile displays the same selective thunder hours');
   if(!mismatch)assert.equal(await page.locator('.mf-point-forecast[open] [data-mf-profile-thunder]').first().getAttribute('aria-label'),'Potencial de Trovoada: Moderado');
   await page.locator('.mf-point-forecast[open] .mf-point-close').click();
   assert.equal(await page.locator('#meteoDialog').isVisible(),false);
   console.log(name,'graph, controls, profile, geometry OK');
   if(name==='desktop'){
    await page.goto(base+'/index.html',{waitUntil:'domcontentloaded'});
    // The full page may start the overview on location permission, so wait
    // for the active request to settle before the exact point comparison.
    await page.evaluate(async ({lat,lon})=>{
     const rows=await window.MeteoFoxMeteogram.nativeOverview(lat,lon,true,false,{signal:new AbortController().signal,onProgress(){}});
     window.MeteoFoxMeteogram.setForecast('Fixture',rows,{point:{lat,lon}});
     document.querySelector('#meteoPreview').click();
    },point);
    await page.waitForFunction(()=>document.querySelectorAll('#meteoLargeSvg [data-mf-thunder]').length===4);
    const fromSummary=await page.locator('#meteoLargeSvg').evaluate(svg=>svg.innerHTML);
    assert.equal(fromSummary,reference,'exact SVG parity with Síntese');
    await page.locator('#meteoNext').click();
    assert.match(await page.locator('#meteoDetails').textContent(),/^Fixture · .*Potencial de Trovoada: Moderado/);
   }
   await context.close();
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

