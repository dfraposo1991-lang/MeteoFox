const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),zlib=require('node:zlib');
const fixture=JSON.parse(fs.readFileSync('tests/taf_colours_fixture.json'));
const snapshot=fixture.local,world=zlib.gzipSync(JSON.stringify(fixture.world));
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 let all=[];
 for(const [name,viewport] of [['desktop',{width:1280,height:900}],['android',{width:390,height:844}]]){
  const page=await browser.newPage({viewport,deviceScaleFactor:1});
  let localCount=0,worldCount=0,errs=[];
  page.on('pageerror',e=>errs.push(e.message));
  await page.clock.install({time:new Date('2026-12-26T05:30:00Z')});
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
    return r.fulfill({json:{ok:true,revision:2,utc:'2026-12-26T05:30:00Z',stations},headers:{'Access-Control-Allow-Origin':'*'}});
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
  assert.equal(await page.locator('#tafColoursGrid .taf-time-table tbody tr').count(),4);
  const pd=page.locator('#tafColoursGrid .taf-time-table tbody tr').nth(0);
  assert.equal(await pd.locator('.taf-colour-cell').count(),24);
  const continuous=await pd.locator('.taf-colour-cell').evaluateAll(nodes=>nodes.slice(1).every((e,i)=>Math.abs(e.getBoundingClientRect().left-nodes[i].getBoundingClientRect().right)<0.51&&getComputedStyle(e).borderRadius==='0px'));
  assert.ok(continuous,'Adjacent hourly squares must touch with no horizontal gap or rounded corners');
  assert.ok(await pd.getByText('PROB30 TEMPO',{exact:true}).count()>0);
  assert.ok(await pd.getByText('TEMPO',{exact:true}).count()>0);
  assert.ok(await page.locator('#tafColoursGrid .taf-time-table tbody tr').nth(2).getByText('PROB40 TEMPO',{exact:true}).count()>0);
  assert.ok((await page.locator('#tafColoursGrid .taf-label-table tbody tr').nth(3).textContent()).includes('TAF expirado'));
  assert.equal(await page.locator('#tafColoursGrid .taf-time-table tbody tr').nth(3).locator('.taf-colour-cell').count(),0);
  assert.equal(localCount,baseline,'local query must reuse existing snapshot');
  assert.equal(worldCount,0,'local query must not load world data');
  await pd.locator('.taf-colour-cell').first().click();
  assert.ok(await page.locator('#tafColoursDetail').isVisible());
  assert.ok((await page.locator('#tafColoursDetail pre').textContent()).includes('TAF LPPD'));
  await page.locator('#tafColoursScale').selectOption('flight');
  assert.ok(await pd.locator('[aria-label*=VFR]').count()>0);
  assert.ok(await pd.locator('[aria-label*=LIFR]').count()>0);
  assert.equal(await pd.locator('.taf-base').first().textContent(),'');
  const lppt=page.locator('#tafColoursGrid .taf-time-table tbody tr').nth(1);
  assert.equal(await lppt.locator('.taf-base[data-transition=becmg]').count(),4);
  assert.ok((await lppt.locator('.taf-base[data-transition=becmg]').first().evaluate(e=>e.style.backgroundImage)).includes('135deg'));
  assert.equal(localCount,baseline);assert.equal(worldCount,0);
  const size=await page.locator('#tafColoursGrid .taf-time-scroll').evaluate(e=>({scroll:e.scrollWidth,client:e.clientWidth,body:document.documentElement.scrollWidth,window:innerWidth}));
  assert.ok(size.scroll>size.client,'table must scroll horizontally');
  assert.ok(size.body<=size.window+2,'table cannot widen page '+JSON.stringify(size));
  assert.equal(await page.locator('#aviationMap').isVisible(),true);
  assert.ok(await page.locator('#airportReports .aviation-card').count()>0);
  assert.ok(await page.locator('.taf-colour-icao small').evaluateAll(nodes=>nodes.every(e=>e.scrollWidth<=e.clientWidth+1)),'issue times must not overlap cells');
  assert.equal(await pd.locator('.taf-colour-cell').first().evaluate(e=>getComputedStyle(e).opacity),'1','past hours retain exact category colours');
  // Show the real preview at the 06–09/07–10 UTC intervals, rather than only expired hours.
  await page.locator('#tafColoursGrid .taf-time-scroll').evaluate(e=>{
    const col=[...e.querySelectorAll('th.taf-hour')].find(x=>x.textContent.includes('07–08Z'));
    if(col)e.scrollLeft=col.getBoundingClientRect().left-e.getBoundingClientRect().left+e.scrollLeft;
  });
  // The fixed ICAO labels are square and outside the scroller, with
  // identical row heights and no content behind their corners.
  const layout=await page.locator('#tafColoursGrid').evaluate(e=>{
    const sc=e.querySelector('.taf-time-scroll'),labels=e.querySelector('.taf-label-table');
    const boxes=[...labels.querySelectorAll('tbody .taf-label-box')];
    const rows=[...sc.querySelectorAll('tbody tr')];
    return {separate:labels.getBoundingClientRect().right<=sc.getBoundingClientRect().left+0.1,
     square:boxes.every(x=>Math.abs(x.getBoundingClientRect().height-x.getBoundingClientRect().width)<0.51&&getComputedStyle(x).borderRadius==='0px'),
     aligned:boxes.every((x,i)=>Math.abs(x.getBoundingClientRect().top-rows[i].getBoundingClientRect().top)<0.51),
     cellSize:rows[0].querySelector('button').getBoundingClientRect().width,
     hourLine:getComputedStyle(rows[0].querySelector('button')).borderRightWidth};
  });
  assert.ok(layout.separate&&layout.square&&layout.aligned,JSON.stringify(layout));
  assert.ok(layout.cellSize<=66&&layout.hourLine==='1px',JSON.stringify(layout));
  await page.locator('#tafColoursPanel').screenshot({path:'taf-'+name+'.png'});
  await page.locator('#tafColoursIcao').fill('LPPT EGLL KJFK XX');
  await page.locator('#tafColoursSubmit').click();
  await page.locator('#tafColoursGrid .taf-time-table tbody tr').nth(2).waitFor({timeout:15000});
  assert.equal(worldCount,1,'mixed query uses world archive at most once');
  assert.equal(localCount,baseline);
  assert.ok((await page.locator('#tafColoursStatus').textContent()).includes('XX'));
  await page.locator('#tafColoursScale').selectOption('military');
  assert.equal(worldCount,1);
  await page.locator('#tafColoursOpen').click();
  assert.equal(await page.locator('#tafColoursPanel').isVisible(),false);
  assert.ok(!errs.some(e=>/MeteoFoxTafColours|tafColours|taf-colour|prevailingAt|parseState/.test(e)),errs.join(';'));
  all.push({name,baseline,localCount,worldCount,size,layout,errs:errs.slice(0,4)});
  await page.close();
 }
 await browser.close();console.log(JSON.stringify(all,null,2));console.log('PASS desktop/mobile: local cache reuse, mixed ICAO, no extra world download, scale toggle, original reports and map, scroll confined');
})().catch(e=>{console.error(e);process.exit(1)});
