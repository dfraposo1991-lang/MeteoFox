const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),zlib=require('node:zlib');
const fixture=JSON.parse(fs.readFileSync('tests/taf_colours_fixture.json'));
const snapshot=fixture.local,world=zlib.gzipSync(JSON.stringify(fixture.world));
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 let all=[];
 for(const [name,viewport] of [['desktop',{width:1280,height:900}],['android',{width:390,height:844}],['narrow',{width:320,height:780}],['landscape',{width:900,height:430}]]){
  const mobile=name!=='desktop';
  const userAgent=mobile?'Mozilla/5.0 (Linux; Android 15; Pixel 8'+(name==='narrow'||name==='landscape'?'; wv':'')+') AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36':undefined;
  const page=await browser.newPage({viewport,deviceScaleFactor:1,...(mobile?{userAgent,hasTouch:true,isMobile:true}:{})});
  let localCount=0,worldCount=0,errs=[];
  page.on('pageerror',e=>errs.push(e.message));
  await page.clock.install({time:new Date('2026-12-26T11:30:00Z')});
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.pathname==='/api/aviation/public-snapshot'){
    localCount++;
    const stations=Object.keys(snapshot.metar).map(station=>{
     const row={station};
     for(const k of ['metar','speci','taf']){
      const v=snapshot[k]?.[station];if(v?.raw)row[k]={raw:v.raw,issued_utc:v.utc};
     }
     return row;
    });
    return r.fulfill({json:{ok:true,revision:2,utc:'2026-12-26T11:30:00Z',stations},headers:{'Access-Control-Allow-Origin':'*'}});
   }
   if(u.pathname.endsWith('/data/aviation_world.json.gz')){
    worldCount++;return r.fulfill({body:world,contentType:'application/gzip',headers:{'Access-Control-Allow-Origin':'*'}});
   }
   if(u.hostname==='meteofox.pt'){
    const file=path.resolve('.'+decodeURIComponent(u.pathname));
    if(file.startsWith(process.cwd()+'/')&&fs.existsSync(file)&&fs.statSync(file).isFile()&&r.request().resourceType()!=='image')return r.fulfill({path:file});
   }
   if(u.pathname.endsWith('/chart.umd.min.js'))return r.fulfill({path:'node_modules/chart.js/dist/chart.umd.js'});
   if(u.pathname.endsWith('/leaflet.js'))return r.fulfill({path:'node_modules/leaflet/dist/leaflet.js'});
   if(u.pathname.endsWith('/leaflet.css'))return r.fulfill({path:'node_modules/leaflet/dist/leaflet.css'});
   return r.fulfill({status:404,body:''});
  });
  await page.goto('https://meteofox.pt/index.html?tab=aerodromes',{waitUntil:'domcontentloaded',timeout:45000});
  await page.locator('#aerodromes.active').waitFor({timeout:20000});
  await page.locator('#airportReports .aviation-card').first().waitFor({timeout:20000});
  await page.waitForTimeout(300);
  const baseline=localCount;
  assert.equal(await page.locator('#tafColoursPanel').isVisible(),false);
  await page.locator('#tafColoursOpen').click();
  await page.locator('#tafColoursIcao').fill('LPPD LPPT LPAZ LPST');
  await page.locator('#tafColoursSubmit').click();
  await page.locator('#tafColoursGrid .taf-time-table tbody tr').first().waitFor({timeout:10000});
  assert.equal(await page.locator('#tafColoursGrid .taf-grid-block').first().locator('.taf-time-table tbody tr').count(),4);
  const pd=page.locator('#tafColoursGrid .taf-time-table tbody tr[data-icao=LPPD]');
  assert.equal(await pd.locator('.taf-colour-cell').count(),24);
  const continuous=await pd.locator('.taf-colour-cell').evaluateAll(nodes=>nodes.slice(1).every((e,i)=>(e.closest('tr')!==nodes[i].closest('tr')||Math.abs(e.getBoundingClientRect().left-nodes[i].getBoundingClientRect().right)<0.51)&&getComputedStyle(e).borderRadius==='0px'));
  assert.ok(continuous,'Adjacent hourly squares must touch with no horizontal gap or rounded corners');
  assert.ok(await pd.getByText('PROB30 TEMPO',{exact:true}).count()>0);
  assert.ok(await pd.getByText('TEMPO',{exact:true}).count()>0);
  assert.ok(await page.locator('#tafColoursGrid .taf-time-table tbody tr[data-icao=LPAZ]').getByText('PROB40 TEMPO',{exact:true}).count()>0);
  assert.ok((await page.locator('#tafColoursGrid .taf-label-table tbody tr').nth(3).textContent()).includes('TAF expirado'));
  assert.equal(await page.locator('#tafColoursGrid .taf-time-table tbody tr[data-icao=LPST]').locator('.taf-colour-cell').count(),0);
  assert.equal(localCount,baseline,'local query must reuse existing snapshot');
  assert.equal(worldCount,0,'local query must not load world data');
  await pd.locator('.taf-colour-cell').first().click();
  assert.ok(await page.locator('#tafColoursDetail').isVisible());
  assert.ok((await page.locator('#tafColoursDetail pre').textContent()).includes('TAF LPPD'));
  await page.locator('#tafColoursScale').selectOption('flight');
  assert.ok(await pd.locator('[aria-label*=VFR]').count()>0);
  assert.ok(await pd.locator('[aria-label*=LIFR]').count()>0);
  assert.equal(await pd.locator('.taf-base').first().textContent(),'');
  const lppt=page.locator('#tafColoursGrid .taf-time-table tbody tr[data-icao=LPPT]');
  assert.equal(await lppt.locator('.taf-base[data-transition=becmg]').count(),4);
  assert.ok((await lppt.locator('.taf-base[data-transition=becmg]').first().evaluate(e=>e.style.backgroundImage)).includes('135deg'));
  assert.equal(localCount,baseline);assert.equal(worldCount,0);
  const layout=await page.locator('#tafColoursGrid').evaluate(e=>{
    const blocks=[...e.querySelectorAll('.taf-grid-block')];
    const headers=[...e.querySelectorAll('th.taf-hour')].map(x=>x.title);
    const checks=blocks.map(b=>{
      const sc=b.querySelector('.taf-time-scroll'),labels=b.querySelector('.taf-label-table');
      const boxes=[...labels.querySelectorAll('tbody .taf-label-box')];
      const rows=[...sc.querySelectorAll('tbody tr')];
      return {fit:b.scrollWidth<=b.clientWidth+1,horizontalScroll:sc.scrollWidth>sc.clientWidth+1,
        separate:labels.getBoundingClientRect().right<=sc.getBoundingClientRect().left+0.1,
        square:boxes.every(x=>Math.abs(x.getBoundingClientRect().height-x.getBoundingClientRect().width)<0.51&&getComputedStyle(x).borderRadius==='0px'),
        aligned:boxes.every((x,i)=>Math.abs(x.getBoundingClientRect().top-rows[i].getBoundingClientRect().top)<0.51),
        cellSize:rows[0].querySelector('td').getBoundingClientRect().width,
        overflow:[...b.querySelectorAll('.taf-band-label,.taf-hour strong,.taf-label-box,.taf-row-status')].filter(x=>x.scrollWidth>x.clientWidth+1||x.scrollHeight>x.clientHeight+1).slice(0,4).map(x=>({text:x.textContent,cls:x.className,w:x.clientWidth,sw:x.scrollWidth,h:x.clientHeight,sh:x.scrollHeight})),
        hourLine:getComputedStyle(b.querySelector('button')||b.querySelector('td')).borderRightWidth};
    });
    return {blocks:blocks.length,checks,headers,body:document.documentElement.scrollWidth,window:innerWidth};
  });
  await page.locator('#tafColoursPanel').screenshot({path:'taf-'+name+'.png'});
  assert.equal(new Set(layout.headers).size,layout.headers.length,'no repeated or lost hours');
  assert.equal(layout.headers.length,await page.locator('.taf-time-table tr[data-icao=LPPT] td').count(),'all periods for each aerodrome');
  assert.ok(layout.checks.every(c=>c.fit&&c.separate&&c.square&&c.aligned&&c.overflow.length===0&&c.cellSize<=37&&c.hourLine==='1px'),JSON.stringify(layout));
  assert.ok(layout.body<=layout.window+2,'table cannot widen page');
  assert.equal(layout.blocks,1,'all 30 hours must stay on the same row of each ICAO');
  assert.equal(layout.checks[0].horizontalScroll,mobile,'mobile scrolls, desktop fits');
  if(mobile){
   const scroll=page.locator('.taf-time-scroll');
   await scroll.evaluate(e=>{e.scrollLeft=10000;});
   const before=await scroll.evaluate(e=>({position:e.scrollLeft,visible:e.clientWidth,total:e.scrollWidth}));
   assert.ok(before.position>0&&before.position+before.visible>=before.total-2,'last hour must be reachable');
   await page.locator('#tafColoursScale').selectOption('military');
   assert.ok(await scroll.evaluate(e=>e.scrollLeft)>0,'scale toggle should retain horizontal position');
   assert.equal(await pd.locator('.taf-colour-cell').count(),24);
  }
  assert.equal(await page.locator('#aviationMap').isVisible(),true);
  assert.ok(await page.locator('#airportReports .aviation-card').count()>0);
  assert.equal(await pd.locator('.taf-colour-cell').first().evaluate(e=>getComputedStyle(e).opacity),'1','past hours retain exact category colours');
  const size={blocks:layout.blocks,headers:layout.headers.length};
  if(name==='desktop'){
   await page.setViewportSize({width:390,height:844});
   await page.waitForFunction(()=>{const e=document.querySelector('.taf-mobile-scroll .taf-time-scroll');return e&&e.scrollWidth>e.clientWidth;});
   assert.equal(await pd.locator('.taf-colour-cell').count(),24);
   await page.setViewportSize(viewport);
   await page.waitForFunction(()=>!document.querySelector('.taf-mobile-scroll')&&document.querySelectorAll('.taf-grid-block').length===1);
   assert.equal(await pd.locator('.taf-colour-cell').count(),24);
   assert.equal(localCount,baseline);assert.equal(worldCount,0);
  }
  await page.locator('#tafColoursIcao').fill('LPPT EGLL KJFK XX');
  await page.locator('#tafColoursSubmit').click();
  await page.locator('#tafColoursGrid .taf-time-table tbody tr').nth(2).waitFor({timeout:15000});
  assert.equal(worldCount,1,'mixed query uses world archive at most once');
  assert.equal(localCount,baseline);
  assert.ok((await page.locator('#tafColoursStatus').textContent()).includes('XX'));
  await page.locator('#tafColoursScale').selectOption('military');
  assert.equal(worldCount,1);
  await page.locator('#tafColoursIcao').fill('LPMT');
  await page.locator('#tafColoursSubmit').click();
  const mt=page.locator('.taf-time-table tr[data-icao=LPMT]');
  await mt.first().waitFor({timeout:15000});
  assert.equal(await mt.locator('.taf-colour-cell').count(),24);
  for(const mode of ['military','flight']){
   await page.locator('#tafColoursScale').selectOption(mode);
   assert.equal(await mt.locator('.taf-band-label').count(),5);
   assert.equal(await mt.getByText('TEMPO',{exact:true}).count(),0);
   assert.equal(await mt.getByText('PROB30',{exact:true}).count(),5);
  }
  await mt.locator('.taf-colour-cell').first().click();
  assert.ok((await page.locator('#tafColoursDetail pre').textContent()).includes('TEMPO 2618/2708 33008KT'),'original TAF must still include wind-only group');
  assert.equal(worldCount,1);assert.equal(localCount,baseline);
  await page.locator('#tafColoursOpen').click();
  assert.equal(await page.locator('#tafColoursPanel').isVisible(),false);
  assert.ok(!errs.some(e=>/MeteoFoxTafColours|tafColours|taf-colour|prevailingAt|parseState/.test(e)),errs.join(';'));
  all.push({name,baseline,localCount,worldCount,size,checks:layout.checks,errs:errs.slice(0,4)});
  await page.close();
 }
 await browser.close();console.log(JSON.stringify(all,null,2));console.log('PASS desktop/mobile: local cache reuse, mixed ICAO, no extra world download, scale toggle, original reports and map, scroll confined');
})().catch(e=>{console.error(e);process.exit(1)});
