import assert from 'node:assert/strict';
import {chromium,devices} from 'playwright';
const url='https://meteofox.pt/mapa.html';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let ready=false;
for(let i=0;i<20;i++){
 try{
  const r=await fetch(url+'?qa=legend-188-'+i,{cache:'no-store',signal:AbortSignal.timeout(20000)});
  const html=await r.text();
  if(r.ok&&html.includes('BEGIN MF_POINT_LEGEND')&&html.includes('mf-point-legend-dialog')){ready=true;break;}
 }catch(e){console.log('A aguardar publicação:',e.message);}
 await wait(20000);
}
assert.ok(ready,'A publicação não disponibilizou ainda a legenda');
const browser=await chromium.launch({headless:true});
const run=async mobile=>{
 const context=await browser.newContext(mobile?{...devices['Pixel 7'],locale:'pt-PT',timezoneId:'Europe/Lisbon',serviceWorkers:'block'}:{viewport:{width:1363,height:937},locale:'pt-PT',timezoneId:'Europe/Lisbon',serviceWorkers:'block'});
 try{
  await context.addInitScript(()=>localStorage.setItem('meteofox.language','pt'));
  const page=await context.newPage();
  const exceptions=[];page.on('pageerror',err=>exceptions.push(String(err)));
  await page.goto(url+'?qa=legend-188',{waitUntil:'domcontentloaded',timeout:60000});
  await page.locator('#largeMap.leaflet-container').waitFor({state:'visible',timeout:60000});
  assert.equal(await page.evaluate(()=>[...document.scripts].some(s=>s.textContent.includes('BEGIN MF_POINT_LEGEND'))),true);
  const deny=page.getByRole('button',{name:'Recusar',exact:true});if(await deny.isVisible())await deny.click();
  // Exercise the real map UI with click/tap, no access to private script scopes.
  const pick=page.locator('#pointMeteogramToggle'),products=page.locator('#fcToggle');
  if(!(await pick.isVisible()))await products.click();
  if(mobile)await pick.tap();else await pick.click();
  await page.waitForFunction(()=>document.querySelector('#pointMeteogramToggle').getAttribute('aria-pressed')==='true',null,{timeout:10000});
  if(mobile&&await page.locator('#fcBody').isVisible())await products.tap();
  const map=page.locator('#largeMap'),rect=await map.boundingBox();
  const point=mobile?{x:Math.round(rect.x+rect.width*.65),y:Math.round(rect.y+rect.height*.55)}:{x:1110,y:174};
  if(mobile)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
  console.log('Selecionado no mapa:',await page.locator('#mfPointForecastTitle').innerText({timeout:15000}));
  const parent=page.locator('.mf-point-forecast'),button=page.getByRole('button',{name:'Legendas do meteograma'}),dialog=page.locator('#mfPointLegend');
  await parent.locator('.mf-point-chart table').waitFor({state:'visible',timeout:90000});
  assert.ok(await parent.locator('.mf-point-cloud-cut canvas').isVisible(),'Perfil gráfico disponível');
  assert.equal(await parent.locator('.mf-point-actions').evaluate(el=>Array.from(el.children).map(x=>x.className).join('|')),'mf-point-run|mf-point-legend-button|mf-point-close');
  assert.equal(await button.locator('svg').innerHTML(),await page.locator('#showLegends svg').innerHTML());
  if(mobile)assert.ok(await parent.evaluate(el=>el.classList.contains('is-mobile')),'Layout móvel verdadeiro');
  const sizes=mobile?[[390,844],[320,568],[667,320]]:[[1363,937]];
  for(const [width,height] of sizes){
   await page.setViewportSize({width,height});
   await wait(300);
   const fit=async loc=>{const r=await loc.boundingBox();assert.ok(r&&r.x>=-1&&r.y>=-1&&r.x+r.width<=width+1&&r.y+r.height<=height+1,JSON.stringify({width,height,r}));};
   assert.equal(await dialog.isVisible(),false);await fit(button);await fit(parent.locator('.mf-point-close'));
   const graph=parent.locator('.mf-point-cloud-cut canvas'),before=await graph.boundingBox();
   if(mobile)await button.tap();else await button.click();
   assert.equal(await dialog.isVisible(),true);assert.equal(await button.getAttribute('aria-expanded'),'true');
   await fit(dialog);await fit(dialog.getByRole('button',{name:'Fechar legendas'}));
   assert.equal(await dialog.locator('h4').count(),3);
   for(const name of ['Perfil de nuvens','Nuvens e visibilidade','Meteorologia à superfície','Potencial de convecção profunda','Isotérmica de 0 °C'])assert.equal(await dialog.getByText(name,{exact:true}).count(),1,name);
   assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'A legenda não tem overflow horizontal');
   if(mobile){
    await dialog.evaluate(el=>el.scrollTop=el.scrollHeight);
    assert.ok(await dialog.getByText('Neve em mm de equivalente em água',{exact:true}).isVisible());
    await fit(dialog.getByRole('button',{name:'Fechar legendas'}));
   }
   const close=dialog.getByRole('button',{name:'Fechar legendas'});
   if(mobile)await close.tap();else await close.click();
   await dialog.waitFor({state:'hidden',timeout:5000});
   await page.waitForFunction(()=>document.querySelector('.mf-point-legend-button')?.getAttribute('aria-expanded')==='false',null,{timeout:5000});assert.equal(await parent.isVisible(),true);
   assert.deepEqual(await graph.boundingBox(),before,'O gráfico não mudou de dimensão com a legenda');
   await page.waitForFunction(()=>document.activeElement===document.querySelector('.mf-point-legend-button'),null,{timeout:5000});
   console.log('PASS '+(mobile?'ANDROID TOUCH':'DESKTOP')+' '+width+'x'+height+' — botão RUN/legendas/X visível, painel dentro do ecrã, símbolos, fecho e gráfico preservado');
  }
  if(!mobile){await button.click();await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});assert.equal(await parent.isVisible(),true);}
  const close=parent.getByRole('button',{name:'Fechar meteograma'});if(mobile)await close.tap();else await close.click();await parent.waitFor({state:'hidden'});
  console.log('Erros de página:',JSON.stringify(exceptions));assert.ok(!exceptions.some(e=>/createPointMeteogramLegend|mfPointLegend/.test(e)));
 }finally{await context.close();}
};
try{await run(true);await run(false);}finally{await browser.close();}
