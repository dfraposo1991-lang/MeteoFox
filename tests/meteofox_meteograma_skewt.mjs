import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {base,launchOptions,isolate,nativeOverviewFixture} from './browser_fixtures.mjs';
const browser=await chromium.launch(launchOptions);
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 await isolate(page);
 await nativeOverviewFixture(page,{temperature:lat=>lat>40?10:lat<34?24:16});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));

 const archiveCycle='2026-11-20T06:00:00Z',archiveDir='2026112006';
 const archiveSteps=Array.from({length:16},(_,i)=>9+3*i);
 await page.route('**/produtos_area_b/manifest.json*',r=>r.fulfill({json:{schema:2,cycle_utc:archiveCycle,area:'B',resolution:.1,directory:archiveDir,complete_products:true,steps:archiveSteps}}));
 await page.route(/\/produtos_area_b\/\d{10}\/forecast_B_(rain|gust|ceiling)_(index|\d{3})\.json(?:\?.*)?$/,r=>{
  const [,kind,frame]=new URL(r.request().url()).pathname.match(/forecast_B_(rain|gust|ceiling)_(index|\d{3})\.json$/);
  const meta=step=>({step,valid_utc:new Date(Date.parse(archiveCycle)+step*3600000).toISOString(),file:`forecast_B_${kind}_${String(step).padStart(3,'0')}.json`});
  if(frame==='index')return r.fulfill({json:{run_utc:archiveCycle,frames:archiveSteps.map(meta)}});
  const step=Number(frame),grid=[[step,step+1],[step+2,step+3]];
  return r.fulfill({json:{run_utc:archiveCycle,frame:{...meta(step),resolution:.1,x:[-10,-6],y:[36.9,42.2],[kind]:grid,u:[[2,3],[4,5]],v:[[2,3],[4,5]]}}});
 });
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNwaPgPAALDAcBv0mA2AAAAAElFTkSuQmCC','base64');
 await page.route('**/produtos_area_b/*/visibility/manifest.json',r=>r.fulfill({json:{run_utc:archiveCycle,product:'medium-visibility',projection:'EPSG:3857',bounds:[[22.5,-49],[50.5,19]],directory:archiveDir+'00-v7',frames:archiveSteps.map(step=>({step,valid_utc:new Date(Date.parse(archiveCycle)+step*3600000).toISOString(),file:`VIS_${String(step).padStart(3,'0')}.png`,sha256:'ok'}))}}));
 await page.route(/\/visibility\/.*\/VIS_\d{3}\.png(?:\?.*)?$/,r=>r.fulfill({status:200,contentType:'image/png',body:png}));
 const calls=[];
 await page.route('https://api.open-meteo.com/v1/forecast?*',async route=>{
  const url=new URL(route.request().url());
  const lat=Number(url.searchParams.get('latitude'));
  calls.push(lat);
  const base=new Date();base.setUTCHours(0,0,0,0);
  const time=Array.from({length:168},(_,i)=>new Date(base.getTime()+i*3600000).toISOString().slice(0,16));
  const temp=lat>40?10:lat<34?24:16;
  const h={time};
  for(const [key,baseValue] of Object.entries({temperature_2m:temp,relative_humidity_2m:80,apparent_temperature:temp-1,precipitation:0.25,precipitation_probability:20,wind_speed_10m:12,wind_direction_10m:270,wind_gusts_10m:22,pressure_msl:1018,dew_point_2m:10,cloud_cover:70,weather_code:3})){
   h[key]=time.map(()=>baseValue);
  }
  const days=Array.from({length:7},(_,i)=>new Date(base.getTime()+i*86400000).toISOString().slice(0,10));
  const daily={time:days,temperature_2m_max:days.map(()=>temp+2),temperature_2m_min:days.map(()=>temp-2),precipitation_sum:days.map(()=>2),precipitation_probability_max:days.map(()=>40),uv_index_max:days.map(()=>3),weather_code:days.map(()=>3)};
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({current:{time:new Date().toISOString().slice(0,16),temperature_2m:temp,apparent_temperature:temp-1,relative_humidity_2m:80,precipitation:0.25,wind_speed_10m:12,wind_gusts_10m:22},hourly:h,daily})});
 });
 await page.goto(base+'/index.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.getElementById('meteoPreview')?.disabled===false,{timeout:20000});
 assert.equal(await page.locator('#meteoSmallSvg rect').count()>5,true,'SVG do meteograma deve estar preenchido');
 await page.waitForFunction(()=>document.querySelectorAll('#meteoSmallSvg text').length>100,null,{timeout:30000});
 assert.equal(await page.locator('#tempChart').count(),0,'O gráfico antigo foi removido');
 assert.equal(await page.locator('#pressure').count(),0);
 assert.equal(await page.locator('#dew').count(),0);
 const previewColor=await page.locator('.meteo-preview').evaluate(el=>getComputedStyle(el).backgroundColor);
 assert.equal(previewColor,'rgb(255, 255, 255)','Meteograma deve ter fundo branco');
 assert.equal(await page.locator('#meteoSmallSvg rect').first().getAttribute('fill'),'#ffffff','SVG deve ter fundo branco');
 await page.locator('#meteoPreview').click();
 assert.equal(await page.locator('#meteoDialog').getAttribute('aria-modal'),'true');
 assert.equal(await page.locator('#meteoDialog').isVisible(),true);
 assert.equal(await page.locator('.meteo-modal').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)','Ampliação deve ter fundo branco');

 await page.locator('#meteoNext').click();
 assert.equal(await page.locator('#meteoTimeSlider').inputValue(),'1');
 await page.keyboard.press('ArrowRight');
 assert.equal(await page.locator('#meteoTimeSlider').inputValue(),'2');
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('#meteoDialog').isVisible(),false);
 const skewURL=new URL(await page.locator('#models a#openSkewT').getAttribute('href'),page.url());
 assert.match(skewURL.pathname,/\/laboratorio\.html$/);
 assert.equal(skewURL.searchParams.get('embedded'),'1');

 assert.doesNotMatch(await page.locator('#overview').innerText(),/idx is not defined/);
 await page.locator('#place').selectOption('Porto');
 await page.waitForFunction(()=>document.getElementById('meteoModalTitle')?.textContent.includes('Porto')&&!document.getElementById('meteoPreview')?.disabled&&document.getElementById('meteoInfo')?.textContent.includes('Run'));
 assert.match(await page.locator('#meteoModalTitle').innerText(),/Porto/);
 assert.match(await page.locator('#meteoSmallSvg').textContent(),/10°/);
 await page.locator('#place').selectOption('Madeira');
 await page.waitForFunction(()=>document.getElementById('meteoModalTitle')?.textContent.includes('Madeira')&&!document.getElementById('meteoPreview')?.disabled&&document.getElementById('meteoInfo')?.textContent.includes('Run'));
 await page.locator('[data-island="1"]').click();
 await page.waitForFunction(()=>document.getElementById('meteoModalTitle')?.textContent.includes('Porto Santo')&&!document.getElementById('meteoPreview')?.disabled&&document.getElementById('meteoInfo')?.textContent.includes('Run'));
 assert.match(await page.locator('#meteoModalTitle').innerText(),/Porto Santo/);
 await page.locator('#place').selectOption('Açores');
 await page.waitForFunction(()=>document.getElementById('meteoModalTitle')?.textContent.includes('Terceira')&&!document.getElementById('meteoPreview')?.disabled&&document.getElementById('meteoInfo')?.textContent.includes('Run'));
 assert.match(await page.locator('#meteoSmallSvg').textContent(),/16°/);
 await page.locator('#place').selectOption('Lisboa');
 await page.waitForFunction(()=>document.getElementById('meteoModalTitle')?.textContent.includes('Lisboa')&&!document.getElementById('meteoPreview')?.disabled&&document.getElementById('meteoInfo')?.textContent.includes('Run'));
 await page.locator('[data-tab="models"]').click();
 await page.locator('#models #openSkewT').click();
 assert.equal(await page.locator('#skewDialog').isVisible(),true,'Skew-T abre no portal sem navegar');
 assert.match(page.url(),/index.html/);
 const embedded=page.frameLocator('#skewFrame');
 await embedded.locator('#hodograph circle').first().waitFor({timeout:20000});
 assert.equal(await embedded.locator('#skew').isVisible(),true);
 assert.equal(await embedded.locator('#hodograph circle').count()>3,true);
 const first=await embedded.locator('#hodograph line').last().getAttribute('x2');
 await embedded.locator('#city').selectOption('Porto');
 assert.equal(await embedded.locator('body').evaluate(()=>window.currentSoundingCity),'Porto');
 const second=await embedded.locator('#hodograph line').last().getAttribute('x2');
 assert.notEqual(first,second,'Hodógrafo muda quando selecionamos Porto');
 await embedded.locator('#skewNext').click();
 assert.equal(await embedded.locator('#skewSlider').inputValue(),'1');
 await embedded.locator('#skewNext').focus();
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>document.getElementById('skewDialog')?.hidden===true,{timeout:3000});
 assert.equal(await page.locator('#skewDialog').isVisible(),false,'Esc fecha o modal mesmo com foco no iframe');
 assert.equal(await page.locator('#meteoDialog').isVisible(),false,'Meteograma permanece independente');
 await page.goto(base+'/index.html?tab=precipGust&vista=ecmwf',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('#ecmwfTimeStep')?.textContent==='+9 h');
 await page.locator('#ecmwfNext').focus();
 for(const [key,hours] of [['Home',9],['ArrowRight',12],['End',54],['Home',9]]){
  await page.keyboard.press(key);
  await page.waitForFunction(h=>document.querySelector('#ecmwfTimeStep').textContent==='+'+h+' h',hours);
 }
 await page.goto(base+'/index.html#visual-dados',{waitUntil:'domcontentloaded'});
 assert.ok(await page.locator('#overview').isVisible());
 await page.reload({waitUntil:'domcontentloaded'});
 assert.ok(await page.locator('#overview').isVisible(),'F5 preserva a síntese');
 assert.ok(calls.some(x=>x>40)&&calls.some(x=>x<34)&&calls.some(x=>x>38&&x<39),'ECMWF requests must use regional coordinates');

 // F5 deve preservar cada separador (nao apenas a Sintese).
 for(const tab of ['models','aerodromes','synop']){
  await page.locator('[data-tab="'+tab+'"]').click();
  assert.equal(new URL(page.url()).searchParams.get('tab'),tab);
  await page.reload({waitUntil:'domcontentloaded'});
  assert.equal(await page.locator('#'+tab).isVisible(),true,'F5 deve preservar '+tab);
  assert.equal(await page.locator('[data-tab="'+tab+'"]').getAttribute('class'),'tab active');
 }
 await page.goto(base+'/index.html?tab=precipGust',{waitUntil:'domcontentloaded'});
 await page.waitForURL('**/modelos-lab.html?vista=mapa');
 await page.locator('#toggleModels').waitFor({state:'visible'});
 await page.reload({waitUntil:'domcontentloaded'});
 assert.ok(await page.locator('#toggleModels').isVisible(),'F5 preserva mapa de Produtos');
 await page.goto(base+'/laboratorio.html?tab=skewt',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.getElementById('skewSlider')?.max==='15'&&!!window.currentSoundingValid,{timeout:20000});
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.getElementById('skewSlider')?.max==='15'&&!!window.currentSoundingValid,{timeout:20000});
 assert.equal(await page.locator('#skew').isVisible(),true,'F5 deve preservar pagina Skew-T');
 assert.equal(await page.locator('header .brand h1').innerText(),'MeteoFox');
 assert.equal(await page.locator('#brandProdutos').getAttribute('href'),'./index.html?tab=precipGust');
 assert.equal(await page.locator('nav.tabs .tab').count(),5);
 assert.equal(await page.locator('nav.tabs .tab.active').innerText(),'▤ Produtos');
 assert.equal(await page.locator('nav.tabs .tab.active').getAttribute('href'),'./modelos-lab.html?vista=mapa');
 assert.equal(await page.locator('.skew-scroll').evaluate(x=>getComputedStyle(x).backgroundColor),'rgb(255, 255, 255)');
 assert.equal(await page.locator('body').evaluate(x=>getComputedStyle(x).color),'rgb(35, 54, 74)','Texto da página Skew-T deve ser escuro');
 assert.equal(await page.locator('main .card').first().evaluate(x=>getComputedStyle(x).backgroundColor),'rgb(255, 255, 255)','Cartões Skew-T devem ser brancos');
 assert.equal(await page.locator('body').evaluate(x=>getComputedStyle(x).backgroundImage),'none','Skew-T sem gradiente azul na página');
 assert.equal(await page.locator('header .topright .pill').evaluate(x=>getComputedStyle(x).backgroundColor),'rgb(255, 255, 255)','Cabeçalho Skew-T também deve ter fundo branco');

 const brandHref=await page.locator('#brandProdutos').getAttribute('href');
 await page.locator('#brandProdutos').click();
 await page.waitForURL('**/modelos-lab.html?vista=mapa');
 assert.ok(await page.locator('#toggleModels').isVisible());
 await page.goto(base+'/laboratorio.html?tab=skewt',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.getElementById('skewSlider')?.max==='15'&&!!window.currentSoundingValid,{timeout:20000});

 assert.equal(await page.locator('#skew circle').count()>10,true);
 assert.equal(await page.locator('#hodograph circle').count()>3,true,'Hodógrafo previsto deve estar presente no laboratório');
 assert.equal(await page.locator('.hodo-scroll').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)');
 assert.equal(await page.locator('.skew-scroll').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)','Skew-T deve ter fundo branco');
 await page.locator('#skewPrev').focus();
 await page.keyboard.press('ArrowRight');
 assert.equal(await page.locator('#skewSlider').inputValue(),'1','Skew-T deve responder com botão focado');
 await page.keyboard.press('Home');
 assert.equal(await page.locator('#skewSlider').inputValue(),'0');
 await page.locator('#skewSlider').focus();
 await page.keyboard.press('ArrowRight');
 assert.equal(await page.locator('#skewSlider').inputValue(),'1');
 await page.keyboard.press('Home');
 assert.equal(await page.locator('#skewSlider').inputValue(),'0');
 await page.locator('#skewNext').click();
 assert.equal(await page.locator('#skewSlider').inputValue(),'1');
 await page.keyboard.press('ArrowRight');
 assert.equal(await page.locator('#skewSlider').inputValue(),'2');
 await page.locator('#city').selectOption('Beja');
 assert.equal(await page.evaluate(()=>window.currentSoundingCity),'Beja');
 await page.locator('#skewPrev').click();
 assert.equal(await page.locator('#skewSlider').inputValue(),'1');
 assert.deepEqual(errors,[],'Sem erros JavaScript inesperados');
 console.log('MeteoFox: Meteograma compacto/ampliado, cronologia Skew-T, navegação e dados ECMWF OK');
}finally{await browser.close();}
