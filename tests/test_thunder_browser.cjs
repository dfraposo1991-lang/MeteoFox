const {chromium,devices}=require('playwright');const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(root+'/mapa.html','utf8');
const run=new Date(Math.floor(Date.now()/21600000)*21600000).toISOString(),stamp=Date.parse(run)+12*3600000;
const bounds=[-49,30,17,65],models=['ifs','gfs','icon'],runs={ifs:run,gfs:run,icon:run};
const old=Buffer.alloc(317*193),next=Buffer.alloc(317*193);
for(let y=0;y<193;y++)for(let x=0;x<317;x++){
 const lon=-49+x/4,lat=17+y/4,k=y*317+x;
 const region=Math.hypot((lon+9)/4,(lat-54)/3);
 old[k]=region<.2?50:region<1?10:0;
 next[k]=region<.2?50:region<.7?25:region<1?22:0;
}
const core={bounds,run_utc:run,runs,models,version:26,frames:[]},c8={bounds,run_utc:run,runs,models,version:1,base_version:26,icon_eu_run:run,source_signature:'a'.repeat(64),frames:[]};
for(let step=9;step<=54;step+=3){core.frames.push({step,k_index:old.toString('base64'),tcucb:old.toString('base64')});c8.frames.push({step,tcucb:next.toString('base64'),source:'A+B selective + ICON-EU'});}
const base=JSON.stringify(core),side=JSON.stringify(c8);
const mask=Buffer.alloc(Math.ceil(317*193/8)).toString('base64');
const canonical=JSON.stringify({...core,version:30,icon_eu_run:run,
 source_signature:'b'.repeat(64),rain_digest:'c'.repeat(64),conv_version:'C8',
 thunder_version:'A+B selective + ICON-EU',cloud_profile_mask_version:1,point_thunder3h_version:1,profile_thunder65_exclusions_version:1,gfs_convective_bounds_version:1,
 frames:core.frames.map((f,i)=>({...f,k_index:next.toString('base64'),tcucb:c8.frames[i].tcucb,
 source:c8.frames[i].source,cloud_profile_mask:mask,point_thunder3h:mask,profile_thunder65_exclusions:'',gfs_convective_bounds:''}))});

const placeholder=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR42mNgAAAAAgAB3u7XvQAAAABJRU5ErkJggg==','base64');
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.MF_CHROMIUM?{executablePath:process.env.MF_CHROMIUM}:{})});
for(const [name,profile] of [['desktop',{viewport:{width:1440,height:900}}],['android',devices['Pixel 7']]]){
const ctx=await browser.newContext({...profile,locale:'pt-PT',serviceWorkers:'block'});await ctx.addInitScript(()=>{
  localStorage.setItem('mf-map-tour-completed','1');
  const native=window.setInterval.bind(window);
  window.__intervals=[];
  window.setInterval=(callback,ms,...a)=>{if(ms===60000&&typeof callback==='function')window.__intervals.push(callback);return native(callback,ms,...a);};
 });
const page=await ctx.newPage();let ready=false,canonicalReady=false,legacyRequests=0,canonicalRequests=0;let errors=[];page.on('pageerror',e=>errors.push(String(e)));
await ctx.route('**/*',async r=>{const u=new URL(r.request().url()),p=u.pathname;
 if(p.endsWith('/mapa.html'))return r.fulfill({contentType:'text/html',body:html.replace("window.addEventListener('pagehide',stopWindCanvas);","window.addEventListener('pagehide',stopWindCanvas);window.__c8QA=source=>eval(source);")});
 if(p.endsWith('/convection-thunder-v30.json')){canonicalRequests++;return canonicalReady?r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:canonical}):r.fulfill({status:404,headers:{'access-control-allow-origin':'*'}});}
 if(/\/(convection-v26|convection-c8|thunder-selective-eu)\.json$/.test(p)){legacyRequests++;if(canonicalReady)return r.fulfill({status:404,headers:{'access-control-allow-origin':'*'}});}
 if(p.endsWith('/convection-v26.json'))return r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:base});
 if(p.endsWith('/thunder-selective-eu.json'))return ready?r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:side}):r.fulfill({status:404,headers:{'access-control-allow-origin':'*'}});
 const n=p.split('/').pop();
 if(u.hostname==='unpkg.com'&&['leaflet.js','leaflet.css'].includes(n))return r.fulfill({contentType:n.endsWith('.js')?'application/javascript':'text/css',path:root+'/node_modules/leaflet/dist/'+n});
 if((u.origin==='http://127.0.0.1:8765'||u.hostname==='unpkg.com')&&/^[\w.-]+\.(js|css)$/.test(n)&&fs.existsSync(root+'/'+n))return r.fulfill({contentType:n.endsWith('.js')?'application/javascript':'text/css',path:root+'/'+n});
 if(r.request().resourceType()==='image')return r.fulfill({contentType:'image/png',body:placeholder});
 return r.fulfill({status:404,headers:{'access-control-allow-origin':'*'}});
});
await page.goto('http://127.0.0.1:8765/mapa.html',{waitUntil:'domcontentloaded',timeout:45000});
await page.waitForFunction(()=>typeof window.__c8QA==='function'&&typeof window.MeteoFoxRender==='object'&&typeof appMap?.getZoom==='function',{timeout:15000});
await page.evaluate(()=>appMap.setView([54,-8],5,{animate:false}));
await page.evaluate(t=>window.__c8QA("select('tcucb',"+t+")"),stamp);
await page.waitForFunction(()=>window.__c8QA("selectedProducts.has('tcucb')&&renderedFrame!==null"),{timeout:15000});
assert.equal(await page.evaluate(()=>window.__c8QA("!!selectedProducts.get('tcucb').thunderRevision")),false);
ready=true;
await page.evaluate(async()=>{
  window.__c8QA("thunderChecked=0;pairChecked=0");
  const refresh=window.__intervals.find(fn=>String(fn).includes("thunderMapData"));
  if(!refresh)throw Error('Missing C8 refresh interval');
  await refresh();
 });
assert.equal(await page.evaluate(()=>window.__c8QA("!!selectedProducts.get('tcucb').thunderRevision")),true);
assert.equal(await page.evaluate(()=>window.__c8QA("!!pairData.thunderRevision")),false);
assert.equal(await page.evaluate(()=>window.__c8QA("productScale('tcucb').levels[0]")),25);
assert.equal(await page.evaluate(()=>window.__c8QA("productScale('k_index').levels[0]")),25);
assert.equal(await page.evaluate(()=>window.__c8QA("grid.thunderRevision")),'a'.repeat(64));
const point=await page.evaluate(({run,stamp})=>window.__c8QA("pointThunderReading(forecastThunderFrame(thunderMap,'IFS',"+Date.parse(run)+","+stamp+"),{lat:54,lng:-7.5},false)"),{run,stamp});
assert.equal(point?.[0],'Trovoada');
const previous=await page.evaluate(({run,stamp})=>window.__c8QA("pointThunderReading(forecastThunderFrame(pairData,'IFS',"+Date.parse(run)+","+stamp+"),{lat:54,lng:-7.5},false)"),{run,stamp});
assert.equal(previous,null);

assert.equal(await page.locator('#fcLegend').innerText().then(x=>x.includes('Potencial de Trovoada')),true);
await page.evaluate(()=>appMap.setZoom(6,{animate:true}));await page.waitForTimeout(500);
await page.screenshot({path:require('os').tmpdir()+'/thunder-preview-'+name+'.png'});
// The long-open page changes to the complete package, same cohort,
// then no consumer may request the obsolete URLs.
canonicalReady=true;
const legacyBefore=legacyRequests;
await page.evaluate(async()=>{
 window.__c8QA("pairChecked=0");
 const refresh=window.__intervals.find(fn=>String(fn).includes("thunderMapData"));await refresh();
});
assert.equal(await page.evaluate(()=>window.__c8QA("pairData.combined")),true);
assert.equal(await page.evaluate(()=>window.__c8QA("grid.thunderRevision")),'b'.repeat(64));
await page.evaluate(t=>window.__c8QA("select('k_index',"+t+")"),stamp);
await page.waitForFunction(()=>window.__c8QA("selectedProducts.has('k_index')&&renderedFrame!==null"),{timeout:15000});
assert.equal(await page.evaluate(()=>window.__c8QA("selectedProducts.get('k_index').c8")),true);
assert.equal(await page.evaluate(()=>window.__c8QA("selectedProducts.get('k_index')===pairData")),true);
assert.equal(legacyRequests,legacyBefore);
const categorical=await page.evaluate(()=>{
 const weak=window.__c8QA("pointConvectionReading(pairData.frames[0],{lat:54,lng:-5.75})");
 const strong=window.__c8QA("pointConvectionReading(pairData.frames[0],{lat:54,lng:-7.5})");
 const samples=[{stamp:Date.now(),temperature:10,convectionReading:weak},{stamp:Date.now()+10800000,temperature:10,convectionReading:strong}];
 const chart=window.__c8QA("renderPointMeteogram("+JSON.stringify(samples)+",false,true)").chart;
 return {weak:weak.level,strong:strong.level,cells:[...chart.querySelectorAll('.mf-point-convection-row td')].map(e=>e.textContent),unavailable:!!chart.querySelector('.mf-point-cloud-cut.is-unavailable')};
});
assert.equal(categorical.weak,0);assert.equal(categorical.strong,1);
assert.deepEqual(categorical.cells,['Fraco','Moderado']);assert.equal(categorical.unavailable,true);

const prePlay=await page.evaluate(()=>window.__c8QA("window.wxNativeStamp()"));
await page.evaluate(()=>document.getElementById('fcPlay').click());
await page.waitForFunction(pre=>window.__c8QA("window.wxNativeStamp()")!==pre,prePlay,{timeout:10000});
await page.evaluate(()=>appMap.setZoom(5,{animate:true}));await page.waitForTimeout(500);
await page.evaluate(()=>{if(window.__c8QA("!!timer"))document.getElementById('fcPlay').click();});
await page.reload({waitUntil:'domcontentloaded'});
await page.waitForFunction(()=>typeof window.__c8QA==='function'&&typeof window.MeteoFoxRender==='object'&&typeof appMap?.getZoom==='function',null,{timeout:15000});
await page.waitForFunction(()=>window.__c8QA("!restoringMapView"),null,{timeout:15000});
await page.evaluate(t=>window.__c8QA("selectedProducts.has('tcucb')?Promise.resolve():select('tcucb',"+t+")"),stamp);
await page.waitForFunction(()=>window.__c8QA("selectedProducts.has('tcucb')&&renderedFrame!==null"),{timeout:15000});
assert.equal(await page.evaluate(()=>window.__c8QA("pairData.combined")),true);
assert.equal(legacyRequests,legacyBefore);
console.log(name,'canonical package fresh and long-open, old URLs blocked, zoom/play passed; combined requests:',canonicalRequests);

console.log(name,'thunder map, same-cycle upgrade, preserved legend, zoom; errors:',errors.slice(0,4));await ctx.close();
}
await browser.close();})().catch(e=>{console.error(e);process.exit(1)});
