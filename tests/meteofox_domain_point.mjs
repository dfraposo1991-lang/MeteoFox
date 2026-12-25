// Exercise the real map point dialog against deterministic, same-cycle grids.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {base,launchOptions,isolate} from './browser_fixtures.mjs';
if(process.env.METEOFOX_OFFLINE!=='1')throw Error('Use METEOFOX_OFFLINE=1 for the isolated migration test');
const browser=await chromium.launch(launchOptions);
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:844},...(width===390?{isMobile:true,hasTouch:true,deviceScaleFactor:1,userAgent:'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36'}:{})});
  await isolate(page);
  await page.addInitScript(()=>localStorage.setItem('mf-map-tour-completed','1'));
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const run=new Date(Math.floor(Date.now()/21600000)*21600000).toISOString();
  const steps=Array.from({length:29},(_,i)=>9+3*i);
  const x=[-9.75,-9.5,-9.25,-9,-8.75],y=[38.25,38.5,38.75,39,39.25];
  const field=v=>y.map(()=>x.map(()=>v));
  const meta=(product,step)=>({step,valid_utc:new Date(Date.parse(run)+step*3600000).toISOString(),file:`forecast_A_${product}_${String(step).padStart(3,'0')}.json`});
  await page.route(/\/forecast_A_(rain|gust|temperature|cloud_rgb|snow)_(index|\d{3})\.json(?:\?.*)?$/,r=>{
   const [,p,k]=new URL(r.request().url()).pathname.match(/forecast_A_(rain|gust|temperature|cloud_rgb|snow)_(index|\d{3})\.json$/);
   if(k==='index')return r.fulfill({json:{run_utc:run,frames:steps.map(s=>meta(p,s))}});
   const step=Number(k);
   const values={rain:{rain:field(step/3)},gust:{gust:field(21),u:field(3),v:field(4)},temperature:{temperature:field(18)},cloud_rgb:{lcc:field(20),mcc:field(30),hcc:field(40)},snow:{snow:field(0)}};
   return r.fulfill({json:{run_utc:run,frame:{...meta(p,step),resolution:.25,x,y,...values[p]}}});
  });
  // No B grids: exercise the legitimate A-only state during migration.
  await page.route(/\/forecast_B_.*\.json(?:\?.*)?$/,r=>r.fulfill({status:404,json:{}}));
  await page.goto(base+'/mapa.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof appMap!=='undefined'&&!!appMap);
  if(errors.length)throw Error(errors.join('; '));
  // Pick a real position inside the synthetic grid using the actual map control.
  await page.evaluate(()=>appMap.setView([38.75,-9.25],10,{animate:false}));
  const toggle=page.locator('#pointMeteogramToggle');
  if(!await toggle.isVisible())await page.locator('#fcToggle').click();
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  const position=await page.evaluate(()=>{const p=appMap.latLngToContainerPoint([38.75,-9.25]);const b=appMap.getContainer().getBoundingClientRect();return {x:b.left+p.x,y:b.top+p.y};});
  await page.mouse.click(position.x,position.y);
  const dialog=page.locator('dialog.mf-point-forecast');
  await dialog.locator('.mf-point-chart').waitFor({timeout:60000});
  const cells=await dialog.locator('.mf-point-rain-row td').allTextContents();
  assert.deepEqual(cells,steps.map(s=>String(s/3)),'Point forecast must sample all 29 A precipitation steps in order');
  assert.ok((await dialog.locator('.mf-point-gust-row td').allTextContents()).every(x=>x==='G21'));
  assert.ok((await dialog.locator('.mf-point-temperature-row td').allTextContents()).every(x=>x==='18'));
  assert.match(await dialog.locator('.mf-point-run').textContent(),/RUN/);
  await dialog.getByRole('button',{name:'Fechar meteograma'}).click();
  assert.equal(await dialog.isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log(`PASS point ${width}px: 29 A steps, rain/gust/temperature, B absent, dialog close`);
  await page.close();
 }
}finally{await browser.close()}
