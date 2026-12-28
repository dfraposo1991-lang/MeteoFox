const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const base='https://meteofox.pt',run='2026-12-28T00:00:00Z',now=new Date('2026-12-28T12:23:00Z');
const frames=Array.from({length:30},(_,i)=>6+i*3),products=['rain','gust','temperature','cloud_rgb','snow'];
const point={lat:38.69,lon:-9.30};
const fixture=(region,product,step)=>{
 const value=region==='B'?16:14;
 const f={step,resolution:region==='B'?.1:.25,x:[-10,-9,-8],y:[37,38.5,40]};
 const grid=v=>Array.from({length:3},()=>[v,v,v]);
 if(product==='temperature')f.temperature=grid(value);
 if(product==='rain')f.rain=grid(step%2?0.6:0);
 if(product==='snow')f.snow=grid(step%2?0.2:0);
 if(product==='gust')Object.assign(f,{u:grid(3),v:grid(4),gust:grid(16)});
 if(product==='cloud_rgb')Object.assign(f,{lcc:grid(25),mcc:grid(0),hcc:grid(70)});
 return {run_utc:run,frame:f};
};
function thunderFixture(mismatch=false){
 const modelRun=mismatch?'2026-12-28T06:00:00Z':run;
 const grid={lon0:-49,lat0:22.5,resolution:.25,nx:273,ny:113};
 const cell=Math.ceil((point.lat-grid.lat0)/.25-.5)*grid.nx+Math.ceil((point.lon-grid.lon0)/.25-.5);
 const frames=Array.from({length:16},(_,i)=>{
  const step=9+i*3,mask=Buffer.alloc(Math.ceil(grid.nx*grid.ny/8));
  if(step===(mismatch?12:18))mask[cell>>3]|=1<<(cell&7);
  if(step===21){const other=cell+1;mask[other>>3]|=1<<(other&7);}
  return {step,mask:mask.toString('base64')};
 });
 return {thunder:{version:27,run:modelRun,runs:{IFS:modelRun,GFS:modelRun,ICON:modelRun},point_thunder:{version:1,grid,frames}}};
}
async function setup(browser,name){
 const mobile=name!=='desktop',landscape=name.includes('landscape'),mismatch=name.includes('mismatch');
 const viewport=landscape?(name.includes('short')?{width:740,height:320}:{width:844,height:390}):mobile?{width:390,height:844}:{width:1440,height:900};
 const context=await browser.newContext({locale:'pt-PT',timezoneId:'Europe/Lisbon',viewport,...(mobile?{isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 15; Pixel 8'+(name.includes('apk')?'; wv':'')+') AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36'}:{})});
 const page=await context.newPage();
 await page.clock.install({time:now});
 await page.addInitScript(()=>{localStorage.setItem('meteofox_language','pt');localStorage.setItem('meteofox.analytics-consent.v1','denied');});
 const reads=[];
 await page.route('**/*',r=>{
  const u=new URL(r.request().url()),n=u.pathname;
  if(u.hostname==='raw.githubusercontent.com'&&n.endsWith('/avisos_precipitacao.json')){
   reads.push('thunder');return r.fulfill({json:thunderFixture(mismatch),headers:{'Access-Control-Allow-Origin':'*'}});
  }
  if(u.hostname==='meteofox.pt'){
   let match=/^\/forecast_([AB])_(rain|gust|temperature|cloud_rgb|snow)_index\.json$/.exec(n);
   if(match){const [,region,product]=match;reads.push(n);return r.fulfill({json:{run_utc:run,frames:frames.map(step=>({step,file:'fixture/'+region+'/'+product+'/'+step+'.json'}))}});}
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
convectionPair=async()=>null;
window.__mfTestOpenPoint=openForecastPointMeteogram;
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
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  let reference;
  for(const name of ['desktop','android','apk','android-landscape','apk-landscape-short','apk-landscape-mismatch']){
   const {page,context,reads,mobile,landscape,mismatch}=await setup(browser,name);
   await page.goto(base+'/mapa.html',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>typeof appMap!=='undefined'&&appMap&&typeof window.__mfTestOpenPoint==='function');
   await page.evaluate(({lat,lon})=>appMap.setView([lat,lon],8,{animate:false}),point);
   if(!await page.locator('#pointMeteogramToggle').isVisible())await page.locator('#fcToggle').click();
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
   if(!mismatch)await page.waitForFunction(()=>document.querySelectorAll('#meteoLargeSvg [data-mf-thunder]').length===1);
   else await page.clock.runFor(250);
   const g=await graph(page);
   assert.ok(reads.includes('thunder'),name+' reads published AUTO mask');
   assert.equal(await page.locator('#meteoLargeSvg [data-mf-thunder]').count(),mismatch?0:1,name+' exact cycle and point only');
   if(!mismatch){
    assert.equal(await page.locator('#meteoLargeSvg [data-mf-thunder] path[fill="#ffc83d"]').count(),1,name+' visible SVG lightning bolt');
    await page.locator('#meteoNext').click();
    assert.match(await page.locator('#meteoDetails').textContent(),/18h UTC/);
    await page.locator('#meteoPrevious').click();
   }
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
    await page.waitForFunction(()=>document.querySelectorAll('#meteoLargeSvg [data-mf-thunder]').length===1);
    const fromSummary=await page.locator('#meteoLargeSvg').evaluate(svg=>svg.innerHTML);
    assert.equal(fromSummary,reference,'exact SVG parity with Síntese');
   }
   await context.close();
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
