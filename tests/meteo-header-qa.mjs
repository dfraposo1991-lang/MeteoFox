import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {base,launchOptions,isolate,nativeOverviewFixture} from './meteo-header-fixtures.mjs';
import fs from 'node:fs/promises';
const b=await chromium.launch(launchOptions);
const blue='rgb(7, 81, 139)';
const viewportCases=[['small',{width:320,height:720}],['mobile',{width:360,height:800}],['pixel',{width:393,height:873}],['wide',{width:430,height:932}],['landscape',{width:820,height:390}],['desktop',{width:1366,height:850}]];
const text='terça, 29/12 15h UTC · Precipitação total 0.12 mm/3h · Trovoada (nível 4, muito elevado) · Temperatura 17.2 °C · Vento 12 kt · Rajadas 16 kt · Nuvens 73% · Neve 0.0 mm';
async function dimensions(page,selector){
 return page.locator(selector).evaluate(el=>{
  const rect=el.getBoundingClientRect(),h=el.querySelector('h2'),r=h.getBoundingClientRect();
  const range=document.createRange();range.selectNodeContents(h);
  const lines=new Set(Array.from(range.getClientRects(),x=>Math.round(x.top))).size;
  return {background:getComputedStyle(el).backgroundColor,wrap:getComputedStyle(el).flexWrap,lines,header:[el.clientWidth,el.scrollWidth,rect.height],title:[h.clientWidth,h.scrollWidth],titleText:h.textContent,children:[...el.querySelectorAll('button,.mf-point-run')].map(e=>{const a=e.getBoundingClientRect();return {text:e.textContent.trim(),inside:a.left>=rect.left-.5&&a.right<=rect.right+.5&&a.top>=rect.top-.5&&a.bottom<=rect.bottom+.5}})}
 })
}
function assertHead(a,name){
 assert.equal(a.background,blue,name+' background');assert.equal(a.wrap,'nowrap',name+' wrap');
 assert.equal(a.lines,1,name+' title line');
 assert(a.title[1]<=a.title[0]+1,name+' title overflow '+JSON.stringify(a));
 assert(a.header[1]<=a.header[0]+1,name+' header overflow '+JSON.stringify(a));
 assert(a.children.every(c=>c.inside),name+' control outside header '+JSON.stringify(a));
}
try{
 await fs.mkdir('meteogram-header-previews',{recursive:true});
 for(const [name,viewport] of viewportCases){
  const ctx=await b.newContext({viewport,locale:'pt-PT',isMobile:name!=='desktop',hasTouch:name!=='desktop',deviceScaleFactor:1});
  const p=await ctx.newPage();await isolate(p);await nativeOverviewFixture(p);
  await p.goto(base+'/mapa.html',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>typeof appMap!=='undefined'&&appMap&&document.querySelector('[data-meteogram-mode="simple"]')&&window.MeteoFoxMeteogram,null,{timeout:20000});
  if(name!=='desktop')await p.evaluate(()=>document.documentElement.classList.add('mf-mobile-layout'));
  async function choose(lat,lon,mode){
   await p.evaluate(([lat,lon])=>appMap.setView([lat,lon],8,{animate:false}),[lat,lon]);
   const collapsed=await p.locator('#fcBody').evaluate(e=>e.hidden);
   if(!await p.locator('#pointMeteogramToggle').isVisible())await p.locator('#fcToggle').click();
   await p.locator('#pointMeteogramToggle').click();
   await p.locator('[data-meteogram-mode="'+mode+'"]').click();
   if(collapsed&&!await p.locator('#fcBody').evaluate(e=>e.hidden))await p.locator('#fcToggle').click();
   const pos=await p.evaluate(([lat,lon])=>{const c=appMap.latLngToContainerPoint([lat,lon]),r=appMap.getContainer().getBoundingClientRect();return {x:r.left+c.x,y:r.top+c.y}},[lat,lon]);
   await p.mouse.click(pos.x,pos.y)
  }
  await choose(36.167,-15.199,'simple');
  await p.locator('#meteoDialog').waitFor({state:'visible',timeout:15000});
  await p.waitForFunction(()=>document.querySelector('#meteoLargeSvg text')&&document.querySelector('#meteoDetails')?.textContent.includes('Precipitação'),null,{timeout:20000});
  // Allow asynchronous native forecast/thunder updates to settle before the long-label stress case.
  await p.waitForTimeout(1200);
  // Exercise the real shared drawing path with the requested examples and edge cases.
  await p.evaluate(()=>{const run='2026-12-29T12:00:00Z';const rows=[10,5,25,0,100,null].map((gust,i)=>({run_utc:run,valid_utc:new Date(Date.parse(run)+(i+1)*10800000).toISOString(),temp_c:18,cloud_percent:66,rain_3h_mm:1,snow_3h_mm:0,liquid_3h_mm:1,wind_dir_deg:220,wind_kt:10,gust_kt:gust,sky:'broken'}));window.MeteoFoxMeteogram.setForecast('36.169°, -15.200°',rows)});
  const gusts=await p.locator('#meteoLargeSvg text[y="408"]').evaluateAll(es=>es.slice(1).map(e=>({text:e.textContent,width:e.getBBox().width})));assert.deepEqual(gusts.map(x=>x.text),['G10','G5','G25','G0','G100','—']);assert(gusts.every(x=>x.width<=42),JSON.stringify(gusts));
  const winds=await p.locator('#meteoLargeSvg text[y="373"]').allTextContents();assert(winds.slice(1).every(x=>x==='10'));
  const selected=Number(await p.locator('#meteoTimeSlider').inputValue());const expected=[10,5,25,0,100,null][selected];assert((await p.locator('#meteoDetails').textContent()).includes('Rajadas '+(expected==null?'—':expected)+' kt'));
  await p.waitForTimeout(300);

  await p.evaluate(text=>{document.getElementById('meteoDetails').textContent=text;window.MeteoFoxMeteogram.fitLayout()},text);
  await p.waitForTimeout(100);
  const simple=await dimensions(p,'.meteo-modal-head');assertHead(simple,name+' simple');
  assert.match(simple.titleText,/36\.\d+°.*-15\.\d+°/);
  assert.equal(await p.locator('#meteoClose').textContent(),'✕');
  const footer=await p.locator('#meteoDetails').evaluate(el=>{
   const range=document.createRange();range.selectNodeContents(el);
   return {text:el.textContent,lines:new Set([...range.getClientRects()].map(r=>Math.round(r.top))).size,font:getComputedStyle(el).fontSize,overflow:el.scrollWidth>el.clientWidth+1}
  });
  assert.equal(footer.text,text);assert(footer.lines<=2,name+' details not two lines '+JSON.stringify(footer));assert(!footer.overflow);
  await p.screenshot({path:'meteogram-header-previews/simple-'+name+'.png'});
  await p.locator('#meteoClose').click();assert.equal(await p.locator('#meteoDialog').isVisible(),false);
  await choose(37.160,-15.075,'profile');
  await p.locator('.mf-point-forecast[open]').waitFor({state:'visible'});
  await p.waitForFunction(()=>document.querySelector('.mf-point-forecast .mf-point-run')?.textContent.match(/RUN \d{2}\/\d{2}\/\d{4} \d{2}Z/),null,{timeout:20000});
  await p.waitForTimeout(120);
  const profile=await dimensions(p,'.mf-point-forecast header');assertHead(profile,name+' profile');
  assert.match(profile.titleText,/37\.\d+°.*-15\.\d+°/);
  assert.equal(await p.locator('.mf-point-close').textContent(),'✕');
  assert(profile.children.some(x=>x.text.includes('ECMWF · RUN')),name+' run retained');
  await p.screenshot({path:'meteogram-header-previews/profile-'+name+'.png'});
  await p.locator('.mf-point-close').click();assert.equal(await p.locator('.mf-point-forecast[open]').count(),0);
  console.log(name,JSON.stringify({simple:simple.header,profile:profile.header,details:footer.lines,font:footer.font}));await ctx.close()
 }
}finally{await b.close()}
