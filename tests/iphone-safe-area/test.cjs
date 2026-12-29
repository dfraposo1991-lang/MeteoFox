const {webkit,chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const profiles=[
 ['iphone-se','webkit',{...devices['iPhone SE']}],
 ['iphone-13','webkit',{...devices['iPhone 13']}],
 ['iphone-15-pro-max','webkit',{...devices['iPhone 15 Pro Max']}],
 ['iphone-landscape','webkit',{...devices['iPhone 13 landscape']}],
 ['android','chromium',{...devices['Pixel 7']}],
 ['desktop','chromium',{viewport:{width:1366,height:850}}]
];
const selectors=['.map-header','#toggleMapControls','#forecastPanel','#mfModelBar','#mfMapMenusToggle','#routeTool','#largeMap'];
const readRects=p=>p.evaluate(selectors=>Object.fromEntries(selectors.map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return [s,{x:r.x,y:r.y,w:r.width,h:r.height,shown:getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility!=='hidden'}]})),selectors);
(async()=>{
 for(const [name,engine,opts] of profiles){
  const b=await (engine==='webkit'?webkit:chromium).launch({headless:true});
  try{
   async function load(file){
    const c=await b.newContext({...opts,locale:'pt-PT'});
    await c.route('**/*',async r=>{
     const u=new URL(r.request().url());
     if(u.hostname==='127.0.0.1')return r.continue();
     if(u.pathname.endsWith('/leaflet.js'))return r.fulfill({path:require.resolve('leaflet/dist/leaflet.js'),contentType:'application/javascript'});
     if(u.pathname.endsWith('/leaflet.css'))return r.fulfill({path:require.resolve('leaflet/dist/leaflet.css'),contentType:'text/css'});
     return r.abort()
    });
    const p=await c.newPage();await p.goto('http://127.0.0.1:8793/'+file,{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>typeof appMap!=='undefined'&&appMap&&document.querySelector('#mfMapMenusToggle'),null,{timeout:15000});
    await p.waitForTimeout(300);
    return {c,p};
   }
   const before=await load('mapa-before.html'),after=await load('mapa.html');
   const expected=name.startsWith('iphone')?(name.includes('landscape')?8:24):0;
   const classes=await after.p.locator('html').getAttribute('class');assert.equal((classes||'').includes('mf-iphone'),expected>0,name);
   const from=await readRects(before.p),to=await readRects(after.p);
   assert.deepEqual(to['#largeMap'],from['#largeMap'],name+' map geometry');
   for(const s of selectors.slice(0,-1)){
    if(!from[s].shown||!to[s].shown)continue;
    assert(Math.abs(to[s].y-from[s].y-expected)<1.1,name+' '+s+' y '+JSON.stringify([from[s],to[s]]));
    assert(Math.abs(to[s].x-from[s].x)<1.1,name+' x '+s);
   }
   // Controls' actual center hit targets remain operable, not covered by page UI.
   if(expected){
    const hits=await after.p.evaluate(()=>['.map-brand','#toggleMapControls','#fcToggle','#modelSet button[aria-pressed=true]','#mfMapMenusToggle'].filter(s=>{const r=document.querySelector(s).getBoundingClientRect();return r.width>0&&r.height>0}).map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return [s,!!hit&&e.contains(hit)]}));
    assert(hits.every(x=>x[1]),name+' obscured controls '+JSON.stringify(hits));
   }
   if(name==='iphone-13'){
    await before.p.screenshot({path:'iphone-before.png'});await after.p.screenshot({path:'iphone-after.png'});
   }
   if(expected){
    // Playwright does not implement native iPhone status-bar pixels. Simulate
    // different real-world CSS safe insets and validate geometry, without
    // falsely claiming this is a physical phone.
    for(const inset of [0,44,59,62]){
     await after.p.evaluate(i=>document.documentElement.style.setProperty('--mf-ios-safe-top','calc('+i+'px + var(--mf-ios-edge-clearance))'),inset);
     const r=await after.p.locator('#fcToggle').boundingBox();
     assert(Math.abs(r.y-(7+expected+inset))<=8,name+' inset '+inset+' '+JSON.stringify(r));
     if(!await after.p.locator('#fcPlay').isVisible())await after.p.locator('#fcToggle').click();
     const panel=await after.p.locator('#fcBody').boundingBox(),v=after.p.viewportSize();
     assert(panel&&panel.y>=r.y+r.height-2&&panel.y+panel.height<=v.height+1,name+' panel '+JSON.stringify(panel));
     await after.p.locator('#fcToggle').click();
    }
    await after.p.evaluate(()=>document.documentElement.style.removeProperty('--mf-ios-safe-top'));
   }
   console.log(name, 'PASS shift',expected,'px; same map extent; browser-only viewport');
   await before.c.close();await after.c.close()
  }finally{await b.close()}
 }
})().catch(e=>{console.error(e);process.exit(1)});
