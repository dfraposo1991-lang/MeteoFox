const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const langs=[['en-GB','My location'],['es-ES','Mi ubicación'],['fr-FR','Ma position'],['de-DE',null],['it-IT',null],['ru-RU',null],['uk-UA',null],['zh-CN',null],['pt-PT','A minha localização']];
const code=fs.readFileSync('meteofox_language.js','utf8');
const dict=JSON.parse(code.slice(code.indexOf('const additionalTranslations = {')+'const additionalTranslations = '.length,code.lastIndexOf('\n};')+2));
for(let i=1;i<=7;i++)langs[i][1]=dict['A minha localização'][i-1];
const fixture=JSON.parse(fs.readFileSync('tests/taf_colours_fixture.json')).local;
const stations=Object.keys(fixture.metar).map(station=>{
 const row={station};
 for(const k of ['metar','speci','taf']){
  const v=fixture[k]?.[station];if(v?.raw)row[k]={raw:v.raw,issued_utc:v.utc};
 }
 return row;
});
const android='Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/133.0.0.0 Mobile Safari/537.36';
const revisionA='a'.repeat(64),revisionB='b'.repeat(64);
async function setup(browser,viewport,mobile=false,fresh=false,timezoneId='Europe/Lisbon',locale='pt-PT'){
 const page=await browser.newPage({viewport,deviceScaleFactor:1,timezoneId,locale,...(mobile?{userAgent:android,hasTouch:true,isMobile:true}:{})});
 await page.clock.install({time:new Date('2026-12-26T11:30:00Z')});
 let docCount=0,markerCount=0;
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.pathname==='/api/aviation/public-snapshot')return r.fulfill({json:{ok:true,revision:2,utc:'2026-12-26T11:30:00Z',stations},headers:{'Access-Control-Allow-Origin':'*'}});
  if(u.hostname==='meteofox.pt'){
   if(u.pathname==='/meteofox_ui_version.json'){markerCount++;return r.fulfill({json:{revision:revisionB}});}
   const file=path.resolve('.'+decodeURIComponent(u.pathname));
   if(file.startsWith(process.cwd()+'/')&&fs.existsSync(file)&&fs.statSync(file).isFile()&&(r.request().resourceType()!=='image'||u.pathname.endsWith('/MeteoFox_icon_v1_solid.svg'))){
    if(fresh&&u.pathname==='/index.html'){
     docCount++;
     const body=fs.readFileSync(file,'utf8').replace('__MF_UI_REVISION__',u.searchParams.get('mf_ui')===revisionB?revisionB:revisionA);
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
 return {page,counts:()=>({docCount,markerCount})};
}
async function bounds(page){
 return page.locator('.visual-nav').evaluate(nav=>{
  const controls=[...nav.querySelectorAll('.tab,.visual-logo,.mf-language-trigger')].map(e=>{
   const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,top:r.top,bottom:r.bottom};
  }).sort((a,b)=>a.left-b.left);
  const nr=nav.getBoundingClientRect();
  return {controls,fit:controls.every(x=>x.width>0&&x.left>=0&&x.right<=innerWidth+0.5&&x.top>=nr.top-1&&x.bottom<=nr.bottom+1),separate:controls.slice(1).every((a,i)=>a.left>=controls[i].right-0.8),logoCenter:(nav.querySelector('.visual-logo').getBoundingClientRect().left+nav.querySelector('.visual-logo').getBoundingClientRect().right)/2,viewport:innerWidth};
 });
}
async function noFrame(trigger){
 const v=await trigger.evaluate(e=>{
  const s=getComputedStyle(e),svg=getComputedStyle(e.querySelector('svg'));
  return {border:s.borderTopWidth,background:s.backgroundColor,shadow:s.boxShadow,flagShadow:svg.boxShadow};
 });
 assert.deepEqual(v,{border:'0px',background:'rgba(0, 0, 0, 0)',shadow:'none',flagShadow:'none'});
}
async function menuOpen(page){
 const trigger=page.locator('.visual-portal-language .mf-language-trigger');
 await noFrame(trigger);
 await trigger.click();
 await noFrame(trigger);
 const menu=page.locator('#mf-language-menu');
 await menu.waitFor({state:'visible'});
 assert.equal(await menu.locator('button').count(),9);
 const b=await menu.evaluate(e=>{const r=e.getBoundingClientRect();return {fit:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight+1,w:r.width,h:r.height};});
 assert.ok(b.fit,JSON.stringify(b));
 return menu;
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 let output=[];
 for(const [name,viewport,mobile] of [['desktop',{width:1280,height:900},false],['android',{width:390,height:844},true],['narrow',{width:320,height:780},true]]){
  const {page,counts}=await setup(browser,viewport,mobile);
  const errs=[];page.on('pageerror',e=>errs.push(e.message));
  await page.goto('https://meteofox.pt/index.html?tab=overview',{waitUntil:'domcontentloaded',timeout:45000});
  await page.locator('.visual-portal-language .mf-language-trigger').waitFor();
  assert.equal(await page.locator('.visual-portal-language .mf-language-trigger').count(),1);
  const b=await bounds(page);
  assert.ok(b.fit&&b.separate,JSON.stringify(b));assert.ok(Math.abs(b.logoCenter-b.viewport/2)<3,JSON.stringify(b));
  const menu=await menuOpen(page);await page.locator('.visual-masthead').screenshot({path:'lang-'+name+'-header.png'});
  await page.screenshot({path:'lang-'+name+'-menu.png'});
  await page.keyboard.press('Escape');
  assert.equal(await menu.isVisible(),false);
  assert.equal(await page.locator('.mf-language-trigger').evaluate(e=>e===document.activeElement),true);
  const selected=name==='desktop'?langs:[langs[1],langs[7],langs[8]];
  for(const [locale,expected] of selected){
   const menu=await menuOpen(page);
   const button=menu.locator('button[lang="'+locale+'"]');
   await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),button.click()]);
   await page.waitForFunction(({locale,expected})=>document.documentElement.lang===locale&&document.querySelector('#mfMyLocation>span')?.textContent.trim()===expected,{locale,expected});
   assert.equal(await page.locator('.mf-language-trigger').getAttribute('lang'),locale);
   const b=await bounds(page);assert.ok(b.fit&&b.separate,JSON.stringify({name,locale,b}));
  }
  if(name==='desktop'){
   const menu=await menuOpen(page);
   await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),menu.locator('button[lang="zh-CN"]').click()]);
   await page.locator('[data-tab="aerodromes"]').click();
   await page.locator('#tafColoursOpen').click();
   assert.equal(await page.locator('#tafColoursOpen').textContent(),'颜色表');
   await page.locator('#tafColoursIcao').fill('LPMT');
   await page.locator('#tafColoursSubmit').click();
   await page.locator('.taf-colour-cell').first().waitFor();
   await page.locator('.taf-colour-cell').first().click();
   const raw=await page.locator('#tafColoursDetail pre').textContent();
   assert.ok(raw.includes('TAF LPMT 261108Z 2612/2712 05005KT CAVOK')&&raw.includes('TEMPO 2618/2708 33008KT')&&raw.includes('PROB30 2703/2708 6000 BCFG SCT008'));
   await page.goto('https://meteofox.pt/mapa.html',{waitUntil:'domcontentloaded'});
   assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');
   await page.locator('#mfObservationTools .mf-language-trigger').waitFor({state:'attached'});
  }
  if(mobile){
   await page.goto('https://meteofox.pt/mapa.html',{waitUntil:'domcontentloaded'});
   const anchor=page.locator('#mfObservationTools .mf-language-trigger');
   await anchor.waitFor({state:'attached'});
   if(!await anchor.isVisible())await page.locator('#mfCategory-observations').click();
   await anchor.waitFor({state:'visible'});
   // The category can scroll after the rail move; settle the actual scroll before opening the language menu.
   await anchor.scrollIntoViewIfNeeded();
   await page.clock.runFor(300);
   await noFrame(anchor);
   await anchor.click();
   await noFrame(anchor);
   assert.equal(await page.locator('#mf-language-menu button').count(),9);
   await page.locator('#mf-language-menu').waitFor({state:'visible'});
   await page.keyboard.press('Escape');
  }
  output.push({name,b,locale:await page.locator('html').getAttribute('lang'),counts:counts(),errs:errs.filter(e=>/language|MeteoFoxLanguage|revision|tafColours/.test(e))});
  assert.equal(output.at(-1).errs.length,0);
  await page.close();
 }
 // Test the publication-stamped current document and a changed version marker in Android.
 const {page,counts}=await setup(browser,{width:390,height:844},true,true);
 await page.goto('https://meteofox.pt/index.html?tab=aerodromes#visual-dados',{waitUntil:'domcontentloaded'});
 await page.waitForURL(u=>u.searchParams.get('mf_ui')===revisionB,{timeout:15000});
 await page.waitForLoadState('domcontentloaded');
 assert.equal(new URL(page.url()).searchParams.get('tab'),'aerodromes');
 assert.equal(new URL(page.url()).hash,'#visual-dados');
 await page.waitForTimeout(500);
 assert.equal(counts().docCount,2,'once-only replacement of stale UI');
 output.push({freshness:counts()});await page.close();

 // International first launch: a Portuguese-language phone in Spain opens English.
 const foreign=(await setup(browser,{width:390,height:844},true,false,'Europe/Madrid','pt-PT')).page;
 await foreign.goto('https://meteofox.pt/mapa.html',{waitUntil:'domcontentloaded'});
 assert.equal(await foreign.locator('html').getAttribute('lang'),'en-GB');
 assert.equal(await foreign.evaluate(()=>localStorage.getItem('meteofox.language')),null);
 await foreign.goto('https://meteofox.pt/index.html?tab=overview',{waitUntil:'domcontentloaded'});
 await foreign.waitForFunction(()=>document.querySelector('#mfMyLocation>span')?.textContent.trim()==='My location');
 assert.equal(await foreign.locator('html').getAttribute('lang'),'en-GB');
 let firstMenu=await menuOpen(foreign);
 // Deliberately choosing the already selected automatic default locks it without reloading.
 let navigations=0;
 foreign.on('framenavigated',frame=>{if(frame===foreign.mainFrame())navigations++;});
 await firstMenu.locator('button[lang="en-GB"]').click();
 assert.equal(await foreign.evaluate(()=>localStorage.getItem('meteofox.language')),'en');
 assert.equal(await firstMenu.isVisible(),false);
 assert.equal(navigations,0);
 firstMenu=await menuOpen(foreign);
 await Promise.all([foreign.waitForNavigation({waitUntil:'domcontentloaded'}),firstMenu.locator('button[lang="pt-PT"]').click()]);
 await foreign.waitForFunction(()=>document.documentElement.lang==='pt-PT'&&document.querySelector('#mfMyLocation>span')?.textContent.trim()==='A minha localização');
 await foreign.goto('https://meteofox.pt/mapa.html',{waitUntil:'domcontentloaded'});
 assert.equal(await foreign.locator('html').getAttribute('lang'),'pt-PT');
 await foreign.close();
 // Conversely a foreign-language browser in mainland Portugal defaults to Portuguese.
 const domestic=(await setup(browser,{width:1280,height:900},false,false,'Europe/Lisbon','en-GB')).page;
 await domestic.goto('https://meteofox.pt/index.html?tab=overview',{waitUntil:'domcontentloaded'});
 assert.equal(await domestic.locator('html').getAttribute('lang'),'pt-PT');
 assert.equal(await domestic.evaluate(()=>localStorage.getItem('meteofox.language')),null);
 await domestic.close();
 output.push({initialLocale:'foreign and domestic defaults, same-language click pinned, manual override survives navigation'});
 await browser.close();
 console.log(JSON.stringify(output,null,2));console.log('PASS 9 languages, bounded selector, preserved raw TAF, one UI revision refresh.');
})().catch(e=>{console.error(e);process.exit(1)});
