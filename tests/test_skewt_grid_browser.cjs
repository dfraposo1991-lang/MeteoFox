const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),http=require('node:http');
(async()=>{
 const dir=process.argv[2],mBytes=await fs.readFile(path.join(dir,'manifest.json')),m=JSON.parse(mBytes),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
 const cityData=JSON.parse(await fs.readFile('produtos_experimentais/previsao_ecmwf.json'));
 const data={...cityData,run_utc:m.run_utc,soundings:cityData.soundings.map((s,i)=>({...s,valid_utc:new Date(Date.parse(m.run_utc)+(9+3*i)*3600000).toISOString().replace('.000Z','Z')})),regional_soundings:{schema:1,run_utc:m.run_utc,ref:'a'.repeat(40),manifest_sha256:hash(mBytes)}};
 const server=http.createServer(async(req,res)=>{
  let name=new URL(req.url,'http://localhost').pathname.slice(1)||'laboratorio.html';
  try{
   if(name==='produtos_experimentais/previsao_ecmwf.json'){res.setHeader('content-type','application/json');return res.end(JSON.stringify(data))}
   if(name.includes('..'))throw Error();
   let b;try{b=await fs.readFile(name)}catch{b=await fs.readFile(path.join('../mf-native-summary',name))}
   res.setHeader('content-type',name.endsWith('.html')?'text/html':name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':'application/octet-stream');res.end(b);
  }catch{res.statusCode=404;res.end('') }
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
  for(const [width,height] of [[1440,900],[390,844],[844,390]]){
   const ctx=await browser.newContext({viewport:{width,height},geolocation:{latitude:39.4893,longitude:-.4816},permissions:['geolocation'],locale:'pt-PT'});
   const page=await ctx.newPage();let requests=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('https://raw.githubusercontent.com/**',async route=>{
    const f=route.request().url().split('/').pop();requests++;
    await route.fulfill({status:200,body:await fs.readFile(path.join(dir,f)),contentType:'application/octet-stream',headers:{'access-control-allow-origin':'*'}});
   });
   // All external sources besides the mocked immutable tile store are blocked.
   await page.route(/https:\/\/(?!raw\.githubusercontent\.com)/,route=>route.abort());
   await page.goto(url+'/laboratorio.html?embedded=1');
   await page.waitForFunction(()=>window.currentSoundingCity==='__gps');
   assert.equal(await page.locator('#city').inputValue(),'__gps');assert.match(await page.locator('#skewLocationStatus').innerText(),/Área A/);
   assert.equal(requests,2);assert.equal(await page.locator('#skew polyline').count()>=2,true);
   await page.locator('#skewNext').click();assert.equal(await page.locator('#idxCAPE').isVisible(),false);assert.match(await page.locator('#skewLocationStatus').innerText(),/terreno/);
   await page.locator('#skewPrev').click();assert.equal(await page.locator('#idxCAPE').isVisible(),true);assert.equal(requests,2);
   await page.locator('#city').selectOption('Coimbra');await page.waitForFunction(()=>window.currentSoundingCity==='Coimbra');assert.match(await page.locator('#skewLocationStatus').innerText(),/Área B/);
   await page.locator('#city').selectOption('Lisboa');await page.waitForFunction(()=>window.currentSoundingCity==='Lisboa');assert.equal(await page.locator('#skew polyline').count()>=2,true);
   await page.locator('#city').selectOption('__coords');await page.locator('#skewLat').fill('65');await page.locator('#skewLon').fill('30');await page.locator('#skewCoords button').click();
   await page.waitForFunction(()=>window.currentSoundingCity==='__coords');assert.match(await page.locator('#skewLocationStatus').innerText(),/65\.00/);
   assert.equal(errors.length,0,errors.join('; '));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3));
   console.log(width+'×'+height+': GPS A, Coimbra B, Lisboa legado, limites, 16 validades, sem erros');
   if(width===390)await page.screenshot({path:'/tmp/mf-skewt-phone.png',fullPage:true});
   await ctx.close();
  }
  const ctx=await browser.newContext({locale:'pt-PT'});const page=await ctx.newPage();
  await page.route('https://**',route=>route.abort());
  await page.goto(url+'/laboratorio.html?embedded=1#denied=1&place=Porto&lat=41.15&lon=-8.61');await page.waitForFunction(()=>window.currentSoundingCity==='Porto');assert.match(await page.locator('#skewLocationStatus').innerText(),/alternativa/);console.log('GPS recusado: Porto explicitamente selecionado');await ctx.close();
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
