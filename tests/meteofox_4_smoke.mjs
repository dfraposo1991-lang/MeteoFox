import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { mkdir, readFile } from 'node:fs/promises';

const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const meteogramMobile=process.argv[2]==='meteogram-mobile';
const page=await browser.newPage({viewport:meteogramMobile?{width:390,height:844}:{width:1440,height:900},locale:'pt-PT',timezoneId:'Europe/Lisbon',...(meteogramMobile?{isMobile:true,hasTouch:true,deviceScaleFactor:2,userAgent:'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'}:{})});
// The first-visit tour is outside these interaction tests.
await page.addInitScript(()=>localStorage.setItem('mf-map-tour-completed','1'));
const errors=[];
page.on('pageerror',e=>errors.push(String(e)));
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNwaPgPAALDAcBv0mA2AAAAAElFTkSuQmCC','base64');
const respondPNG=r=>r.fulfill({status:200,contentType:'image/png',body:png,headers:{'access-control-allow-origin':'*'}});
let mockCycleUTC='2026-11-20T06:00:00Z';
const mockDirectory=()=>mockCycleUTC.slice(0,13).replace(/\D/g,'');
const productSteps=Array.from({length:16},(_,i)=>9+i*3);
const gridRequests=[];
const obsoleteChartRequests=[];
const gridURL=(kind,step)=>`/produtos_area_b/${mockDirectory()}/forecast_B_${kind}_${String(step).padStart(3,'0')}.json`;
const current=Math.floor(Date.now()/600000)*600000;
const frames=Array.from({length:5},(_,i)=>current-(4-i)*600000);
await page.route(/\/(chuva|rajadas)_\d{3}\.png(?:\?.*)?$/,route=>{
 obsoleteChartRequests.push(route.request().url());
 return route.abort();
});
await page.route('**/produtos_area_b/manifest.json*',route=>route.fulfill({json:{
 schema:2,cycle_utc:mockCycleUTC,area:'B',resolution:.1,directory:mockDirectory(),complete_products:true,steps:productSteps
}}));
await page.route(/\/produtos_area_b\/\d{10}\/forecast_B_(rain|gust|ceiling)_(index|\d{3})\.json(?:\?.*)?$/,route=>{
 const path=new URL(route.request().url()).pathname;
 const [,kind,frame]=path.match(/forecast_B_(rain|gust|ceiling)_(index|\d{3})\.json$/);
 const meta=step=>({step,valid_utc:new Date(Date.parse(mockCycleUTC)+step*3600000).toISOString(),file:gridURL(kind,step).split('/').pop()});
 if(frame==='index')return route.fulfill({json:{run_utc:mockCycleUTC,frames:productSteps.map(meta)}});
 gridRequests.push(path);
 const step=Number(frame),grid=[[step,step+1],[step+2,step+3]];
 return route.fulfill({json:{run_utc:mockCycleUTC,frame:{...meta(step),resolution:.1,x:[-10,-6],y:[36.9,42.2],
  [kind]:grid,u:[[2,3],[4,5]],v:[[2,3],[4,5]]}}});
});
const visHash='a'.repeat(64),visHashes=Object.fromEntries(Array.from({length:20},(_,i)=>[`${i%5}_${Math.floor(i/5)}.png`,visHash]));
await page.route('**/meteofox-gfs-hourly/visibility/manifest.json*',route=>route.fulfill({headers:{'access-control-allow-origin':'*'},json:{schema:1,runs:[{
 run_utc:mockCycleUTC,product:'gfs-visibility',source:'NOAA GFS',parameter:'VIS:surface',unit:'m',resolution:.25,projection:'EPSG:3857',bounds:[[17,-49],[65,30]],
 directory:mockDirectory()+'-gfs1',point_tiles:{version:1,width:317,height:193,tile_size:64,hashes:visHashes},frames:Array.from({length:41},(_,i)=>i*3).map(step=>({step,
 valid_utc:new Date(Date.parse(mockCycleUTC)+step*3600000).toISOString(),file:`VIS_${String(step).padStart(3,'0')}.png`,sha256:visHash}))
}]}}));
await page.route(/\/meteofox-gfs-hourly\/visibility\/.*\/VIS_\d{3}\.png(?:\?.*)?$/,respondPNG);
await page.route('**/meteofox-gfs-hourly/ceiling/manifest.json*',route=>route.fulfill({headers:{'access-control-allow-origin':'*'},json:{schema:1,runs:[{
 run_utc:mockCycleUTC,product:'gfs-ceiling',diagnostic_version:2,rendering:'bilinear-classes-v1',size:[2400,1800],source:'NOAA GFS',parameter:'HGT:cloud ceiling',unit:'ft AGL',clear_code:16777214,missing_code:16777215,resolution:.25,projection:'EPSG:3857',bounds:[[17,-49],[65,30]],
 directory:mockDirectory()+'-gfs2',point_tiles:{version:1,width:317,height:193,tile_size:64,hashes:visHashes},frames:Array.from({length:41},(_,i)=>i*3).map(step=>({step,
 valid_utc:new Date(Date.parse(mockCycleUTC)+step*3600000).toISOString(),file:`CEIL_${String(step).padStart(3,'0')}.png`,sha256:visHash}))
}]}}));
await page.route(/\/meteofox-gfs-hourly\/ceiling\/.*\/CEIL_\d{3}\.png(?:\?.*)?$/,respondPNG);
// OPERA can extend the unified timeline before the first Meteosat image.
// Keep two such readings to exercise keyboard navigation across that boundary.
const opera=[-60,-50].map(minutes=>{
 const time=new Date(current+minutes*60000).toISOString();
 return {time,rate_start:time,rate_end:time,rate:'radar-'+time.slice(0,16).replace(/[-:]/g,'')+'Z-rate.bin.gz'};
});
const mockJSON=json=>r=>r.fulfill({headers:{'access-control-allow-origin':'*'},json});
const airportPlaces=JSON.parse(await readFile('meteofox_airport_places.json','utf8'));
assert.equal(airportPlaces.schema,1);
assert.ok(Object.keys(airportPlaces.places).length>8000);
assert.deepEqual(['EGLL','LFPG','LEMD','GMMN','KJFK'].map(id=>airportPlaces.places[id]),['London','Paris','Madrid','Casablanca','New York']);
assert.ok(Object.keys(airportPlaces.places).every(id=>/^[A-Z]{4}$/.test(id)&&!id.startsWith('LP')&&id!=='LEVC'));
assert.ok(Object.keys(airportPlaces.countries).length>8000);
assert.deepEqual(['EGLL','LFPG','LEMD','GMMN','KJFK','LEVC'].map(id=>airportPlaces.countries[id]),['GB','FR','ES','MA','US','ES']);
assert.ok(Object.entries(airportPlaces.countries).every(([id,country])=>/^[A-Z]{4}$/.test(id)&&!id.startsWith('LP')&&/^[A-Z]{2}$/.test(country)));
let airportPlaceRequests=0;
await page.route('**/meteofox_airport_places.json*',r=>{airportPlaceRequests++;return mockJSON(airportPlaces)(r);});

await page.route('**/observations-data/observations.json*',mockJSON({version:1,radar:{frames:opera,grid:{bounds:[[-82,-82],[82,82]]}}}));
// An old archive separated by nine hours must not enter the recent VIS/Fog timeline.
const staleSatelliteArchive=mode=>[-590,-580].map(minutes=>{
 const time=new Date(current+minutes*60000).toISOString();
 return {time,path:'data/satellite_archive_disk/'+mode+'/'+time.slice(0,16).replace(/:/g,'-')+'Z.jpg'};
});
await page.route('**/data/satellite_archive_disk/manifest.json*',mockJSON({bbox:[-82,-82,82,82],layers:{geo:staleSatelliteArchive('geo'),fog:staleSatelliteArchive('fog')}}));
await page.route('**/api.rainviewer.com/**',r=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({host:'https://tilecache.rainviewer.com',radar:{past:frames.map((t,i)=>({time:Math.floor(t/1000),path:'/mock'+i}))}})}));
await page.route('**/raw.githubusercontent.com/**/data/satellite_fog_status.json*',r=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({ready:true,checked_utc:new Date().toISOString(),geo_layer:'mtg_fd:rgb_geocolour',fog_layer:'mtg_fd:rgb_fog',matching_time_utc:new Date().toISOString()})}));
await page.route('**/raw.githubusercontent.com/**/data/satellite_times.json*',r=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({layer:'mtg_fd:rgb_geocolour',checked_utc:new Date().toISOString(),times_utc:frames.map(t=>new Date(t).toISOString()),fog_times_utc:frames.map(t=>new Date(t).toISOString())})}));
await page.route('**/api/aviation/public-snapshot',route=>{
 const utc=new Date().toISOString();
 return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},json:{
  ok:true,revision:2,utc,stations:[{station:'LPPT',
   metar:{raw:'METAR LPPT 191100Z 27007KT 9999 BKN030 16/12 Q1022',issued_utc:new Date(Date.parse(utc)-1800000).toISOString()},
   speci:{raw:'SPECI LPPT 191115Z 28008KT 8000 -RA BKN025 16/12 Q1022',issued_utc:utc},
   taf:{raw:'TAF LPPT 191000Z 1912/2012 25008KT CAVOK',issued_utc:new Date(Date.parse(utc)-3600000).toISOString()},
   recent_observations:[
    {kind:'SPECI',raw:'SPECI LPPT 191115Z 28008KT 8000 -RA BKN025 16/12 Q1022',issued_utc:utc,nil:false},
    {kind:'METAR',raw:'METAR LPPT 191100Z 27007KT 9999 BKN030 16/12 Q1022',issued_utc:new Date(Date.parse(utc)-1800000).toISOString(),nil:false},
    {kind:'METAR',raw:'METAR LPPT 191030Z 25006KT CAVOK 16/12 Q1022',issued_utc:new Date(Date.parse(utc)-3600000).toISOString(),nil:false}
   ]},...['LPPR','LPFR','LPOV','LPMR','LPST','LPCS','LPMT','LPBJ','LPMA','LPPS','LPPD','LPLA','LPHR','LPFL','LPPI','LPSJ','LPGR','LPCR','LPAZ'].map((station,i)=>({station,
    metar:{raw:'METAR '+station+' 191100Z '+String((40+i*20)%360).padStart(3,'0')+String(5+i).padStart(2,'0')+'KT CAVOK '+String(11+i%8).padStart(2,'0')+'/10 Q1022',issued_utc:new Date(Date.parse(utc)-(i%3)*120000).toISOString()}
   }))]
 }});
});
// Deliberately include Portugal and LEVC in the worldwide fixture to prove
// the browser rejects overlap even before the next filtered collector run.
let worldFetches=0;
await page.route('**/raw.githubusercontent.com/**/data/aviation_world.json.gz*',r=>{
 worldFetches++;
 const utc=new Date().toISOString();
 const report=raw=>({raw,utc});
 const stalePT=report('METAR LPPT 191100Z 00000KT 0100 FG OVC001 10/10 Q0999');
 const lfpg=report('METAR LFPG 262230Z 22005KT 1600 BKN003 15/14 Q1015');
 const taf=report('TAF LFPG 262200Z 2623/2723 25008KT CAVOK PROB30 TEMPO 2701/2705 3000 TSRA BKN010CB BECMG 2706/2708 27012KT FM271100 28015G25KT 9999 SCT030');
 const payload={checked_utc:utc,metar:{LPPT:stalePT,LFPG:lfpg,LFPO:report('METAR LFPO 262230Z NIL'),GMMN:report('METAR GMMN 262230Z 18005KT CAVOK'),LEVC:report('METAR LEVC 262230Z 9999 CAVOK')},speci:{},taf:{LPPT:report('TAF LPPT INVALID WORLD'),LFPG:taf,LEVC:report('TAF LEVC CAVOK')},positions:{LPPT:[38.781,-9.136],LFPG:[49.0097,2.5479],LFPO:[48.7233,2.3794],GMMN:[33.367,-7.59],LEVC:[39.4893,-.4816]}};
 return r.fulfill({status:200,contentType:'application/gzip',headers:{'access-control-allow-origin':'*'},body:gzipSync(JSON.stringify(payload))});
});
await page.route('**/raw.githubusercontent.com/**/data/aviation.json*',r=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({metar:{LPPT:{raw:'METAR LPPT 191100Z 27007KT 9999 BKN030 16/12 Q1022'}},taf:{},speci:{},metar_checked_utc:new Date().toISOString()})}));
await page.route('**/raw.githubusercontent.com/**/data/aviation_valencia.json*',r=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({
 checked_utc:new Date().toISOString(),source:'NOAA',metar:{LEVC:{raw:'METAR LEVC 201900Z 28012G20KT 9999 FEW030 18/10 Q1018',utc:new Date().toISOString()}},
 taf:{LEVC:{raw:'TAF LEVC 201700Z 2018/2118 29010KT CAVOK TX23/2112Z TN11/2106Z TEMPO 2021/2101 4000 SHRA BKN020',utc:new Date().toISOString()}},speci:{}
})}));
const hourlyTimes=Array.from({length:186},(_,i)=>new Date(Math.floor(Date.now()/3600000)*3600000+(i-8)*3600000).toISOString().slice(0,16));
const fakeHours={time:hourlyTimes,temperature_2m:hourlyTimes.map(()=>18),
 relative_humidity_2m:hourlyTimes.map(()=>65),apparent_temperature:hourlyTimes.map(()=>19),
 precipitation:hourlyTimes.map(()=>0.2),precipitation_probability:hourlyTimes.map(()=>20),
 wind_speed_10m:hourlyTimes.map(()=>28),wind_direction_10m:hourlyTimes.map(()=>280),
 wind_gusts_10m:hourlyTimes.map(()=>45),pressure_msl:hourlyTimes.map(()=>1018),
 dew_point_2m:hourlyTimes.map(()=>10),cloud_cover:hourlyTimes.map(()=>45),
 weather_code:hourlyTimes.map(()=>2)};
const fakeDaily={time:Array.from({length:7},(_,i)=>new Date(Date.now()+i*86400000).toISOString().slice(0,10)),
 temperature_2m_max:Array(7).fill(20),temperature_2m_min:Array(7).fill(13),
 precipitation_sum:Array(7).fill(1.2),precipitation_probability_max:Array(7).fill(30),
 uv_index_max:Array(7).fill(2),weather_code:Array(7).fill(2)};
await page.route('**/api.open-meteo.com/v1/forecast?*',route=>{
 const u=new URL(route.request().url());
 if(u.searchParams.get('latitude')!=='39.4893'||u.searchParams.get('longitude')!=='-0.4816')return route.continue();
  assert.equal(u.searchParams.get('wind_speed_unit'),'kn','Valência uses the uniform wind unit');
 route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({
 latitude:39.4893,longitude:-0.4816,utc_offset_seconds:0,
 current:{time:hourlyTimes[8],temperature_2m:18,apparent_temperature:19,
 relative_humidity_2m:65,precipitation:0.2,wind_speed_10m:28,wind_gusts_10m:45},
 hourly:fakeHours,daily:fakeDaily})});
});
await page.route(/tilecache\.rainviewer\.com/,respondPNG);
await page.route(/tile\.openstreetmap\.org/,respondPNG);
await page.route(/view\.eumetsat\.int/,respondPNG);

const nativeCycle=new Date(Math.floor(Date.now()/21600000)*21600000).toISOString();
const nativeFrames=Array.from({length:29},(_,i)=>({step:9+i*3,valid_utc:new Date(Date.parse(nativeCycle)+(9+i*3)*3600000).toISOString()}));
await page.route(/\/forecast_A_(rain|gust|temperature|cloud_rgb|snow)_index\.json$/,r=>{
 const p=r.request().url().match(/forecast_A_(rain|gust|temperature|cloud_rgb|snow)_index/)[1];
 return r.fulfill({json:{run_utc:nativeCycle,frames:nativeFrames.map(f=>({...f,file:'forecast_A_'+p+'_'+String(f.step).padStart(3,'0')+'.json'}))}});
});
await page.route(/\/forecast_A_(rain|gust|temperature|cloud_rgb|snow)_\d{3}\.json$/,r=>{
 const [,p,step]=r.request().url().match(/forecast_A_(rain|gust|temperature|cloud_rgb|snow)_(\d{3})/);
 const values={rain:{rain:[[1,1],[1,1]]},gust:{gust:[[20,20],[20,20]],u:[[3,3],[3,3]],v:[[4,4],[4,4]]},temperature:{temperature:[[18,18],[18,18]]},cloud_rgb:{lcc:[[20,20],[20,20]],mcc:[[30,30],[30,30]],hcc:[[40,40],[40,40]]},snow:{snow:[[0,0],[0,0]]}};
 return r.fulfill({json:{run_utc:nativeCycle,frame:{step:Number(step),resolution:.25,x:[-.5,-.25],y:[39.25,39.5],...values[p]}}});
});
 // Hover previews the validity at the pointed index, never seeks or changes
 // the committed timestamp; actual native thumb travel excludes 13px on either side.
 const auditTimelineHover=async(expectedTimes,label)=>{
  const mapTimeline=page.locator('#mfUnifiedSlider'),tip=page.locator('#mfUnifiedHover');
  const viewport=page.viewportSize();
  let box=await mapTimeline.boundingBox(),resized=false;
  // The wind subprocess toggles CDP touch emulation and may leave both
  // pointer media queries unmatched. Exercise its real DOM with a synthetic
  // mouse pointer in a visible narrow layout; satellite/radar uses real mouse.
  const emulated=label!=='Satellite/radar';
  if(!box){
   assert.equal(await page.locator('#mfUnifiedTime').getAttribute('hidden'),null,label);
   await page.setViewportSize({width:800,height:viewport.height});
   await mapTimeline.waitFor({state:'visible'});
   box=await mapTimeline.boundingBox();resized=true;
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  }
  assert.ok(box,label+' slider must be visible');
  const before=await page.evaluate(()=>({value:document.getElementById('mfUnifiedSlider').value,stamp:document.getElementById('mfUnifiedStamp').textContent}));
  const max=Number(await mapTimeline.getAttribute('max'));
  assert.equal(expectedTimes.length,max+1,label);
  try{
   for(const i of [0,Math.round(max/2),max]){
    const expected=await page.evaluate(t=>mfCompactUTC(t,true),expectedTimes[i]);
    if(emulated){
     // Dispatch and read atomically, before an asynchronous emulated viewport
     // resize can legitimately dismiss the hover.
     const state=await page.evaluate(({i,max})=>{
      const slider=document.getElementById('mfUnifiedSlider'),tip=document.getElementById('mfUnifiedHover'),box=slider.getBoundingClientRect();
      slider.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',clientX:box.left+13+(box.width-26)*i/max,clientY:box.top+box.height/2}));
      const rect=tip.getBoundingClientRect();
      return {visible:!tip.hidden&&rect.width>0,label:tip.textContent,bounded:rect.left>=0&&rect.right<=innerWidth+1,value:slider.value,stamp:document.getElementById('mfUnifiedStamp').textContent};
     },{i,max});
     assert.ok(state.visible&&state.bounded,label+' visible and bounded');
     assert.equal(state.label,expected,label);
     assert.deepEqual({value:state.value,stamp:state.stamp},before,label+' hover never seeks');
    }else{
     await page.mouse.move(box.x+13+(box.width-26)*i/max,box.y+box.height/2);
     await tip.waitFor({state:'visible'});
     assert.equal(await tip.textContent(),expected,label);
     const rect=await tip.boundingBox();
     assert.ok(rect&&rect.x>=0&&rect.x+rect.width<=await page.evaluate(()=>innerWidth)+1,label);
     assert.deepEqual(await page.evaluate(()=>({value:document.getElementById('mfUnifiedSlider').value,stamp:document.getElementById('mfUnifiedStamp').textContent})),before,label+' hover never seeks');
    }
   }
   if(emulated)await mapTimeline.dispatchEvent('pointerleave',{pointerType:'mouse'});
   else await page.mouse.move(box.x+box.width/2,Math.max(0,box.y-80));
   assert.equal(await tip.isHidden(),true,label+' leave');
   console.log('TIMELINE HOVER AUDIT',label,'first/middle/last; no seek; bounded; hidden on leave',emulated?'(emulated pointer)':'(mouse)');
  }finally{if(resized)await page.setViewportSize(viewport);}
 };
const moduleName=process.argv[2]||'all';
const enabled=name=>moduleName==='all'||moduleName===name;
try{
 if(enabled('produtos')){
 await page.goto('http://127.0.0.1:8765/index.html',{waitUntil:'domcontentloaded',timeout:45000});
 assert.equal(await page.locator('#place option[value="Valência"]').count(),1,'Valência deve existir na lista da Síntese');
 await page.locator('#place').selectOption('Valência');
 assert.equal(await page.locator('#place option[value="Valência"]').textContent(),'Valência','Sem atalho bilingue especial');
 await page.waitForFunction(()=>document.querySelector('#hours')?.textContent?.includes('kt'),null,{timeout:15000});
 assert.ok((await page.locator('#wind').innerText()).includes('kt'));
 assert.ok((await page.locator('#gust').innerText()).includes('kt'));
 assert.equal(await page.locator('#overview .metric .k').first().innerText(),'Temperatura','Valência respeita o idioma selecionado');
 assert.equal(await page.evaluate(()=>window.MeteoFoxLocation.area(39.4893,-.4816)),'A','Valência usa a grelha A disponível');
 await page.waitForFunction(()=>document.querySelector('#meteoLargeSvg')?.textContent?.includes('Vento médio (kt)'),null,{timeout:30000});
 const valenciaWind=await page.evaluate(async()=>{
  const before=aviationData;
  await updateObservedWind('LEVC',window.meteofoxOverviewToken);
  return {wind:document.querySelector('#wind').textContent,gust:document.querySelector('#gust').textContent,title:document.querySelector('#wind').title,unchanged:aviationData===before};
 });
 assert.equal(valenciaWind.wind,'12 kt','LEVC utiliza o METAR dedicado à semelhança dos restantes aeródromos');
 assert.equal(valenciaWind.gust,'Rajada 20 kt');
 assert.ok(valenciaWind.title.startsWith('METAR LEVC · ')&&valenciaWind.unchanged,'Dados portugueses não são substituídos');
 assert.ok((await page.locator('#meteoLargeSvg').textContent()).includes('18°'));
 assert.ok((await page.locator('#meteoInfo').textContent()).includes('Run'));
 await page.locator('#place').selectOption('Lisboa');
 await page.waitForFunction(()=>document.querySelector('#meteoInfo')?.textContent?.includes('Lisboa'),{timeout:15000});
 assert.equal(await page.locator('#overview .metric .k').first().innerText(),'Temperatura','Lisboa mantém português');
 assert.equal(await page.locator('[data-tab="spaceWeather"] + [data-mf-language-target] .mf-language-switch').isVisible(),true,'Idiomas à direita do Space Weather na Síntese');
 assert.equal(await page.locator('[data-tab="precipGust"]').getAttribute('aria-label'),'Produtos');
 assert.equal(await page.locator('[data-tab="satRadar"]').count(),0);
 await page.getByRole('button',{name:'Comparador',exact:true}).click();
 assert.equal(await page.locator('#models #foxVerifiedButton').isVisible(),true,'Fox Verified está disponível no Comparador');
 assert.equal(await page.locator('#models #openSkewVerified').isVisible(),true,'Verificar Skew-T está disponível no Comparador');
 await page.locator('[data-tab="precipGust"]').click();
 await page.waitForURL(/modelos-lab\.html\?vista=mapa/);
 await page.getByRole('button',{name:'Modelos e produtos'}).click();
 assert.ok(await page.locator('#modelSettings').isVisible());
 assert.equal(await page.locator('#cards canvas').count(),0);
 assert.equal(await page.locator('#mapLayoutToggle').count(),0,'O separador da direita foi eliminado');
 assert.equal(await page.locator('.map-brand').getAttribute('href'),'./mapa.html?v=relevo-dinamico','O símbolo abre o mapa interativo principal');
 await page.getByRole('button',{name:'Modelos e produtos'}).click();
 assert.equal(await page.locator('#modelSettings .summary-link').getAttribute('href'),'./index.html#visual-dados','Voltar à síntese fica no separador Modelos e Produtos');
 assert.equal(await page.locator('#gridColumns').count(),0,'O seletor manual de colunas foi eliminado');
 assert.equal(await page.locator('#gridRows').count(),0,'O seletor manual de linhas foi eliminado');
 assert.equal(await page.locator('#gridPagination').count(),0,'A paginação manual foi eliminada');
 assert.equal(await page.locator('.grid-resize').count(),4,'A grelha tem quatro pegas de redimensionamento');
 assert.equal(await page.locator('#imageZoomIn').count(),1,'O zoom independente das imagens está disponível');
 assert.equal(await page.evaluate(()=>typeof window.meteofoxProductsMap?.getZoom),'function','O mapa tem controlos Leaflet ativos');
 assert.equal(await page.evaluate(()=>window.meteofoxProductsMap.keyboard.enabled()),true,'Os atalhos de teclado do mapa estão ativos');
 const mapBefore=await page.evaluate(()=>window.meteofoxProductsMap.getZoom());
 const wheelOnImage=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.className='published-chart';canvas.width=20;canvas.height=20;
  document.querySelector('#cards').append(canvas);
  const width=()=>getComputedStyle(document.querySelector('#chartBoard')).getPropertyValue('--chart-image-width').trim();
  const before=width();
  const event=new WheelEvent('wheel',{deltaY:-120,bubbles:true,cancelable:true});
  canvas.dispatchEvent(event);
  canvas.remove();
  return {prevented:event.defaultPrevented,before,width:width(),zoom:window.meteofoxProductsMap.getZoom()};
 });
 assert.equal(wheelOnImage.zoom,mapBefore,'A roda sobre uma carta não altera o zoom geográfico');
 assert.equal(wheelOnImage.prevented,true,'A roda sobre uma carta é capturada pelo zoom da imagem');
 assert.notEqual(wheelOnImage.width,wheelOnImage.before,'A roda sobre uma carta amplia a imagem');
 await page.locator('#productsBackdrop').evaluate(el=>el.dispatchEvent(new WheelEvent('wheel',{deltaY:-120,bubbles:true,cancelable:true,clientX:700,clientY:450})));
 await page.waitForTimeout(500);
 const mapAfter=await page.evaluate(()=>window.meteofoxProductsMap.getZoom());
 assert.ok(mapAfter>mapBefore,'A roda do rato sobre o mapa aproxima o mapa');
 const board=page.locator('#chartBoard');
 const initial=await board.boundingBox();
 const initialImageWidth=await board.evaluate(el=>getComputedStyle(el).getPropertyValue('--chart-image-width').trim());
 await page.getByRole('button',{name:'Aumentar zoom das imagens'}).click();
 const zoomedImageWidth=await board.evaluate(el=>getComputedStyle(el).getPropertyValue('--chart-image-width').trim());
 assert.notEqual(zoomedImageWidth,initialImageWidth,'O zoom altera a dimensão de apresentação das imagens');
 assert.deepEqual(await board.boundingBox(),initial,'O zoom das imagens não redimensiona a área da grelha');
 await page.getByRole('button',{name:'Reduzir zoom das imagens'}).click();
 assert.equal(await board.evaluate(el=>getComputedStyle(el).getPropertyValue('--chart-image-width').trim()),initialImageWidth,'O zoom pode regressar ao tamanho original');
 const rightGrip=await page.locator('.grid-resize[data-edge="right"]').boundingBox();
 await page.mouse.move(rightGrip.x+rightGrip.width/2,rightGrip.y+rightGrip.height/2);
 await page.mouse.down();await page.mouse.move(rightGrip.x+rightGrip.width/2+100,rightGrip.y+rightGrip.height/2);await page.mouse.up();
 const wider=await board.boundingBox();
 assert.ok(wider.width>initial.width+70,'A pega lateral aumenta a largura da grelha');
 const bottomGrip=await page.locator('.grid-resize[data-edge="bottom"]').boundingBox();
 await page.mouse.move(bottomGrip.x+bottomGrip.width/2,bottomGrip.y+bottomGrip.height/2);
 await page.mouse.down();await page.mouse.move(bottomGrip.x+bottomGrip.width/2,bottomGrip.y+bottomGrip.height/2+70);await page.mouse.up();
 const taller=await board.boundingBox();
 assert.ok(taller.height>wider.height+45,'A pega inferior aumenta a altura da grelha');
 await page.setViewportSize({width:390,height:844});
 const timeline=await page.locator('.time-control').boundingBox();
 assert.ok(timeline.width>=389,'No Android o cursor ocupa a largura disponível');
 assert.ok(timeline.y+timeline.height>=843,'No Android o cursor fica junto à margem inferior');
 assert.ok(await page.locator('#timeSlider').isVisible(),'O cursor temporal continua disponível no formato móvel');
 await page.goto('http://127.0.0.1:8765/index.html?tab=precipGust&vista=ecmwf',{waitUntil:'domcontentloaded'});

 await page.locator('#ecmwfRain:visible').waitFor();
 await page.locator('#ecmwfGust:visible').waitFor();
 assert.equal(await page.locator('#visSimSlider').count(),0,'SW Europe retirado dos Produtos');
 const first=await page.locator('#ecmwfRain').evaluate(canvas=>canvas.toDataURL());
 await page.getByRole('button',{name:'Reproduzir animação'}).click();
 await page.waitForFunction(()=>Number(document.querySelector('#productsTimeSlider').value)>0);
 await page.getByRole('button',{name:'Pausar animação'}).click();
 await page.locator('#productsTimeSlider').fill('0');
 await page.waitForFunction(()=>document.querySelector('#ecmwfTimeStep').textContent==='+9 h');

 for(const step of productSteps.slice(1)){
  await page.locator('#ecmwfNext').click();
  await page.waitForFunction(h=>document.querySelector('#ecmwfTimeStep').textContent==='+'+h+' h',step);
  assert.ok(gridRequests.includes(gridURL('rain',step)));
  assert.ok(gridRequests.includes(gridURL('gust',step)));
 }
 assert.notEqual(await page.locator('#ecmwfRain').evaluate(canvas=>canvas.toDataURL()),first);
 mockCycleUTC='2026-11-20T12:00:00Z';
 await page.evaluate(()=>ecmwfLoadCycle());
 assert.ok(gridRequests.includes(gridURL('rain',54)),'Novo ciclo carrega a grelha da pasta correspondente');
 assert.ok(gridRequests.includes(gridURL('gust',54)));
 assert.deepEqual(obsoleteChartRequests,[]);

 }
 if(enabled('aerodromos')){
 await page.goto('http://127.0.0.1:8765/index.html',{waitUntil:'domcontentloaded',timeout:45000});
 await page.locator('[data-tab="aerodromes"]').click();
 // Os TAF formam linhas apenas nas mudanças, sem partir palavras ou grupos.
 const tafSpec=await page.evaluate(()=>{
  const short='TAF LPPT 201200Z 2012/2112 25008KT CAVOK BECMG 2015/2017 27012KT TEMPO 2018/2022 4000 SHRA BKN018';
  const long='TAF LPPR 201200Z 2012/2112 25008KT CAVOK PROB30 TEMPO 2018/2022 3000 TSRA BKN010CB FM210600 28015G25KT 9999 SCT030';
  const formatted=[formatTAF(short),formatTAF(long)];
  const sandbox=document.createElement('div');sandbox.className='aviation-results';
  sandbox.style.cssText='position:absolute;left:-3000px;top:0;width:1200px';
  sandbox.innerHTML=[short,long].map((raw,i)=>'<article class="aviation-card"><div class="aviation-bulletins">'+aviationReport('TAF',{raw,utc:new Date().toISOString()},'NOAA')+'</div></article>').join('');
  document.body.append(sandbox);
  const widths=[...sandbox.querySelectorAll('.aviation-card')].map(el=>el.getBoundingClientRect().width);
  const subWidths=[...sandbox.querySelectorAll('.aviation-report')].map(el=>el.getBoundingClientRect().width);
  const whiteSpace=getComputedStyle(sandbox.querySelector('pre.taf-formatted')).whiteSpace;
  sandbox.remove();
  return {formatted,widths,subWidths,whiteSpace};
 });
 assert.ok(tafSpec.formatted[0].includes('\nBECMG '),'BECMG inicia linha');
 assert.ok(tafSpec.formatted[0].includes('\nTEMPO '),'TEMPO inicia linha');
 assert.ok(tafSpec.formatted[1].includes('\nPROB30 TEMPO '),'PROB30 TEMPO permanece junto');
 assert.ok(tafSpec.formatted[1].includes('\nFM210600 '),'FM inicia linha');
 assert.equal(tafSpec.whiteSpace,'pre','A linha não pode partir a meio');
 assert.ok(tafSpec.widths[0]<tafSpec.widths[1],'Cada cartão ajusta à largura do TAF: '+JSON.stringify(tafSpec.widths));
 assert.ok(tafSpec.subWidths[0]<tafSpec.subWidths[1],'Caixas individuais seguem o comprimento do boletim');
 // Mesma estação: o bloco METAR deve ser mais curto que o TAF e
 // nem o cartão exterior nem o <pre> podem impor largura uniforme.
 const pairLayout=await page.evaluate(()=>{
  const metar='METAR LPBJ 201800Z 19005KT 9999 FEW020 16/10 Q1017';
  const taf='TAF LPBJ 201701Z 2018/2118 15005KT 9999 FEW030 BECMG 2110/2112 18012KT SCT015 BKN025 TEMPO 2112/2118 20015G25KT TEMPO 2116/2118 3000 RADZ BR SCT008 BKN014';
  const sandbox=document.createElement('div');
  sandbox.className='aviation-results';
  sandbox.style.cssText='position:absolute;left:-3000px;top:0;width:1200px';
  sandbox.innerHTML='<article class="aviation-card"><div class="aviation-bulletins">'+
   aviationReport('METAR',{raw:metar,utc:new Date().toISOString()},'OGIMET')+
   aviationReport('TAF',{raw:taf,utc:new Date().toISOString()},'NOAA')+'</div></article>';
  document.body.append(sandbox);
  const sections=[...sandbox.querySelectorAll('.aviation-report')];
  const out={widths:sections.map(x=>Math.round(x.getBoundingClientRect().width)),
   preScrolls:sections.map(x=>x.querySelector('pre').scrollWidth),
   contents:[...sections].map(x=>x.querySelector('pre').innerText),
   cardWidth:Math.round(sandbox.querySelector('.aviation-card').getBoundingClientRect().width)};
  sandbox.remove();return out;
 });
 console.log('TAF/METAR REALISTIC WIDTHS',JSON.stringify(pairLayout));
 assert.ok(pairLayout.widths[0]>pairLayout.widths[1],'A caixa METAR deve seguir a linha mais longa, mesmo que o TAF tenha mais texto: '+JSON.stringify(pairLayout.widths));
 assert.ok(pairLayout.widths[0]!==pairLayout.widths[1],'METAR e TAF não podem ser obrigados a ter largura idêntica');
 assert.ok(pairLayout.cardWidth>=Math.max(...pairLayout.widths),'Cartão exterior tem de comportar o boletim mais largo');
 assert.ok(pairLayout.contents[1].includes('\nBECMG ')&&pairLayout.contents[1].includes('\nTEMPO '),'TAF preserva cabeçalhos de grupos');


 // Regressão: popup do MAPA embutido em Aeródromos (não o mapa geral).
 const embeddedPopup=await page.evaluate(()=>{
  const a=AVIATION_AIRPORTS.find(a=>a.id==='LPPR');
  const metar='METAR LPPR 201900Z 14009KT 8000 -RA FEW018CB SCT020 BKN030 14/13 Q1018 RERA=';
  const taf='TAF LPPR 201700Z 2018/2118 15008KT 9999 SCT015 PROB40 TEMPO 2018/2022 4000 SHRA BKN013 FEW020CB BECMG 2022/2024 17015KT SCT006 BKN012 TEMPO 2100/2116 17018G30KT 3000 RADZ BR SCT002 BKN004 BECMG 2116/2118 27015KT SCT020';
  const html=obsAviationPopup(a,{metar:{LPPR:{raw:metar,utc:new Date().toISOString()}},taf:{LPPR:{raw:taf,utc:new Date().toISOString()}},speci:{}});
  const probe=document.createElement('div');probe.className='obs-popup';
  probe.style.cssText='position:absolute;left:-4000px;top:0';
  const root=document.createElement('div');root.className='leaflet-popup';
  const wrapper=document.createElement('div');wrapper.className='leaflet-popup-content-wrapper';
  const content=document.createElement('div');content.className='leaflet-popup-content';
  probe.innerHTML=html.replace(/^<div class="obs-popup">/,'').replace(/<\/div>$/,'');
  content.append(probe);wrapper.append(content);root.append(wrapper);document.body.append(root);
  const sections=[...probe.querySelectorAll('.obs-report')];
  const result={taf:sections[1].querySelector('pre').innerText,
   widths:sections.map(x=>Math.round(x.getBoundingClientRect().width)),
   popupWidth:Math.round(probe.getBoundingClientRect().width),
   whiteSpace:getComputedStyle(sections[1].querySelector('pre')).whiteSpace,
   maxHeight:getComputedStyle(sections[1].querySelector('pre')).maxHeight,
   scrollWidth:sections[1].querySelector('pre').scrollWidth,
   clientWidth:sections[1].querySelector('pre').clientWidth};
  root.remove();return result;
 });
 console.log('POPUP EMBUTIDO AERODROMOS',JSON.stringify(embeddedPopup));
 assert.ok(embeddedPopup.taf.includes('\nBECMG '),'Popup embutido inicia BECMG em linha nova');
 assert.ok(embeddedPopup.taf.includes('\nPROB40 TEMPO '),'PROB40 TEMPO no mesmo grupo');
 assert.ok(embeddedPopup.taf.includes('\nTEMPO '),'TEMPO autónomo em linha nova');
 assert.equal(embeddedPopup.whiteSpace,'pre','TAF popup não deve quebrar linhas');
 assert.equal(embeddedPopup.maxHeight,'none','TAF popup deve crescer em altura');
 assert.ok(embeddedPopup.widths[0]!==embeddedPopup.widths[1],'METAR e TAF devem ter caixas independentes');
 assert.ok(embeddedPopup.popupWidth>340,'Largura do popup não limitada a 340px');
 assert.deepEqual(await page.locator('[data-aviation-scale="military"] tbody tr td:nth-child(2)').allTextContents(),['BLU','WHT','GRN','YLO','AMB','RED']);
 assert.deepEqual(await page.evaluate(()=>{
  const category=obsClasses({raw:'METAR LPCR 131800Z 22005KT 1600 BKN003 15/14 Q1015'});
  const box=document.createElement('div');box.innerHTML=aviationCodeBadges(category);
  return [...box.querySelectorAll('.aviation-code')].map(b=>[b.textContent,b.style.borderLeftColor]);
 }),[['YLO','rgb(250, 204, 21)'],['LIFR','rgb(147, 51, 234)']]);
 assert.equal(await page.locator('#aerodromes .metar-table:nth-child(2) tbody tr').count(),4);
 await page.goto('http://127.0.0.1:8765/mapa.html',{waitUntil:'domcontentloaded',timeout:45000});
 await page.waitForSelector('#satTools button',{state:'attached',timeout:25000});
 if(await page.locator('#mfCategory-observations').getAttribute('aria-expanded')==='false') await page.locator('#mfCategory-observations').click();
 await page.locator('#satTools button:visible').first().waitFor({state:'visible',timeout:25000});
 await page.waitForFunction(()=>data?.metar?.LEVC?.raw&&data?.taf?.LEVC?.raw&&aviationWorldCountries.size>8000,{timeout:20000});
 assert.equal(await page.locator('header #valencia, header #all').count(),0,'Atalhos retirados do mapa principal');
 const reports=await page.evaluate(()=>{
  const find=(lat)=>{let html=null;markers.eachLayer(layer=>{
   if(Math.abs(layer.getLatLng().lat-lat)<.0001){
    const popup=layer.getPopup();const cb=popup.getContent();html=typeof cb==='function'?cb():cb;
   }
  });return html;};
  return {levc:find(39.4893),lisboa:find(38.781)};
 });
 assert.ok(reports.levc?.includes('LEVC · Valência / Aeroporto de Valência · Espanha'),'LEVC utiliza a mesma identificação e país que os restantes aeródromos internacionais');
 assert.ok(!reports.levc?.includes('lang="ru"')&&!reports.levc?.includes('ru-decoded-report'),'Sem caixa especial traduzida');
 const valenciaReports=await page.evaluate(html=>{
  const root=document.createElement('div');root.innerHTML=html;
  return [...root.querySelectorAll('.aviation-map-report pre')].map(e=>e.textContent);
 },reports.levc);
 assert.deepEqual(valenciaReports,[
  'METAR LEVC 201900Z 28012G20KT 9999 FEW030 18/10 Q1018',
  'TAF LEVC 201700Z 2018/2118 29010KT CAVOK TX23/2112Z TN11/2106Z\nTEMPO 2021/2101 4000 SHRA BKN020'
 ],'METAR/TAF originais e grupos TAF como os restantes aeródromos');
 assert.ok(reports.lisboa?.includes('27007KT'),'Lisboa conserva boletim original');
 const observationOrder=await page.evaluate(html=>{
  const root=document.createElement('div');root.innerHTML=html;
  return [...root.querySelectorAll('.aviation-map-report pre')].map(e=>e.textContent);
 },reports.lisboa);
 assert.deepEqual(observationOrder,[
  ['SPECI LPPT 191115Z 28008KT 8000 -RA BKN025 16/12 Q1022',
   'METAR LPPT 191100Z 27007KT 9999 BKN030 16/12 Q1022',
   'METAR LPPT 191030Z 25006KT CAVOK 16/12 Q1022'].join('\n'),
  'TAF LPPT 191000Z 1912/2012 25008KT CAVOK'
 ],'Três observações em linhas da mesma caixa, TAF separado e intacto');
 const popupLayout=await page.evaluate(()=>{
  const sample='TAF LPPT 201200Z 2012/2112 25008KT CAVOK BECMG 2015/2017 27012KT TEMPO 2018/2022 4000 SHRA BKN018';
  const test=formatOriginalTAF(sample);
  const probe=document.createElement('div');probe.className='popup';
  probe.style.cssText='position:absolute;left:-5000px;top:0';
  probe.innerHTML=reportBlock('TAF',{raw:sample,utc:new Date().toISOString()});
  document.body.append(probe);
  const popupRect=probe.getBoundingClientRect();
  const block=probe.querySelector('.aviation-map-report');
  const pre=probe.querySelector('pre');
  const result={test,popupWidth:popupRect.width,blockWidth:block.getBoundingClientRect().width,
    nowrap:getComputedStyle(pre).whiteSpace,maxHeight:getComputedStyle(pre).maxHeight};
  probe.remove();
  return result;
 });
 assert.ok(popupLayout.test.includes('\nBECMG ')&&popupLayout.test.includes('\nTEMPO '),'Mapa principal preserva regras TAF');
 assert.equal(popupLayout.nowrap,'pre','TAF mapa não quebra linhas automaticamente');
 assert.equal(popupLayout.maxHeight,'none','Sem cortes verticais no TAF');
 assert.ok(popupLayout.popupWidth<680,'Popup curta não ocupa largura fixa 680px: '+JSON.stringify(popupLayout));
 console.log('MAP POPUP DIMENSIONS',JSON.stringify(popupLayout));
 // World layer is visible on the initial overview, including the narrow
 // phone viewport. Still lazy/independent of the existing Cloudflare state.
 await page.waitForFunction(()=>worldMarkers?.getLayers().some(x=>x.aviationId==='GMMN'),{timeout:20000});
 const initial=await page.evaluate(()=>({zoom:appMap.getZoom(),national:markers.getLayers().some(x=>x.aviationId==='LPPT'),world:worldMarkers.getLayers().some(x=>x.aviationId==='GMMN')}));
 assert.ok(initial.world&&initial.national&&initial.zoom<6,'A vista inicial mostra também aeródromos internacionais');
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>appMap.setView([37.6,-14.9],5));
 await page.waitForFunction(()=>appMap.getZoom()===5&&worldMarkers.getLayers().some(x=>x.aviationId==='GMMN'),{timeout:20000});
 assert.ok(await page.evaluate(()=>markers.getLayers().some(x=>x.aviationId==='LPPT')),'Portugal continua presente no telemóvel');
 await page.setViewportSize({width:1440,height:900});
 await page.evaluate(()=>appMap.setView([49.0097,2.5479],8));
 await page.waitForFunction(()=>aviationWorldPlaces.size>8000&&worldMarkers?.getLayers().some(x=>x.aviationId==='LFPG'),{timeout:20000});
 const worldwide=await page.evaluate(()=>{
  const airport=worldMarkers.getLayers().find(x=>x.aviationId==='LFPG');
  const box=document.createElement('div');box.className='popup';box.innerHTML=airport.getPopup().getContent()().replace(/^<div class="popup">/,'').replace(/<\/div>$/,'');
  box.style.cssText='position:absolute;left:-5000px;top:0';document.body.append(box);
  const codes=[...box.querySelectorAll('.aviation-code')].map(e=>e.textContent);
  const pre=[...box.querySelectorAll('.aviation-map-report pre')].map(e=>({text:e.textContent,whiteSpace:getComputedStyle(e).whiteSpace}));
  box.remove();
  return {codes,pre,heading:aviationWorldPlace('LFPG'),worldIds:worldMarkers.getLayers().map(x=>x.aviationId),national:data.metar.LPPT.raw,localIds:markers.getLayers().map(x=>x.aviationId)};
 });
 assert.equal(worldwide.heading,'Paris');
 assert.equal(await page.evaluate(()=>aviationWorldTitle('GMMN')),'GMMN · Casablanca · Marrocos');
 assert.equal(await page.evaluate(()=>aviationWorldTitle('ZZZZ')),'ZZZZ','Sem país inventado');
 assert.equal(await page.evaluate(()=>aviationWorldCountry('LPPT')),'','Formato dos aeródromos portugueses inalterado');
 assert.ok(await page.evaluate(()=>worldMarkers.getLayers().find(m=>m.aviationId==='LFPG').getPopup().getContent()().includes('LFPG · Paris · França')),'Localidade e país na caixa internacional');
 assert.deepEqual(worldwide.codes,['YLO','LIFR'],'O mesmo código de cores é usado internacionalmente');
 assert.ok(worldwide.pre[0].text.includes('1600 BKN003'),'METAR original');
 assert.ok(worldwide.pre[1].text.includes('\nPROB30 TEMPO ')&&worldwide.pre[1].text.includes('\nBECMG ')&&worldwide.pre[1].text.includes('\nFM271100 '),'Formatação TAF idêntica');
 assert.ok(worldwide.pre.every(x=>x.whiteSpace==='pre'),'Caixas sem quebra automática');
 assert.ok(worldwide.worldIds.every(id=>!id.startsWith('LP')&&id!=='LEVC'),'Sem duplicação Portugal/Valência');
 assert.ok(worldwide.national.includes('27007KT'),'NOAA nunca substitui Cloudflare nacional');
 assert.ok(worldwide.localIds.includes('LPPT'),'Camada nacional intacta');
 const markerOrder=await page.evaluate(()=>{
  const get=(group,id)=>{const m=group.getLayers().find(x=>x.aviationId===id);return m&&{z:Number(m.getPane().style.zIndex),radius:m.getRadius(),color:m.options.fillColor,svg:!!m.getElement()}};
  const inactiveLocal=markers.getLayers().find(x=>x.options.fillColor==='#89939e');
  return {lisboa:get(markers,'LPPT'),paris:get(worldMarkers,'LFPG'),greyWorld:get(worldMarkers,'LFPO'),greyLocal:inactiveLocal&&get(markers,inactiveLocal.aviationId)};
 });
 assert.ok(markerOrder.greyWorld&&markerOrder.greyLocal,'Marcadores cinzentos nas duas redes');
 assert.ok(Math.max(markerOrder.greyWorld.z,markerOrder.greyLocal.z)<Math.min(markerOrder.lisboa.z,markerOrder.paris.z),'Todos os METAR ativos à frente de todos os cinzentos');
 assert.ok(markerOrder.greyWorld.radius<markerOrder.paris.radius&&markerOrder.greyLocal.radius<markerOrder.lisboa.radius,'Cinzentos mantêm-se menores');
 assert.ok(Object.values(markerOrder).every(m=>m.svg),'Marcadores continuam interativos no SVG');
 assert.ok(await page.evaluate(()=>[markers,worldMarkers].every(group=>group.getLayers().every(m=>!m.getTooltip()))),'Sem caixas pequenas de ICAO/cores nos aeródromos');


 const markerSizes=await page.evaluate(()=>[markers,worldMarkers].map(group=>group.getLayers().map(layer=>({radius:layer.getRadius(),weight:layer.options.weight,color:layer.options.fillColor}))));
 for(const layer of markerSizes){
  assert.ok(layer.length>0,'Camada METAR não vazia');
  assert.ok(layer.every(m=>Math.abs(m.radius-(m.color==='#89939e'?4.32:7.2))<1e-8&&m.weight===1.6),'Marcadores nacionais e internacionais 20% menores: raio e contorno');
 }

 const countBeforeDrag=worldFetches;
 await page.evaluate(()=>appMap.panBy([30,0],{animate:false}));await page.waitForTimeout(500);
 assert.equal(worldFetches,countBeforeDrag,'Mover mapa não repete o download mundial');
 await page.evaluate(()=>appMap.removeLayer(markers));
 await page.waitForFunction(()=>!appMap.hasLayer(worldMarkers));
 await page.evaluate(()=>markers.addTo(appMap));
 await page.waitForFunction(()=>appMap.hasLayer(worldMarkers));
 console.log('PASS worldwide map uses original boxes, colours, TAF grouping; Portugal/LEVC not overwritten');
 // Hover still exposes the full report on desktop, and selection leaves one popup.
 await page.evaluate(()=>{appMap.closePopup();closeAviationHover();});
 await page.waitForFunction(()=>worldMapTimer===null&&worldMarkers.getLayers().some(x=>x.aviationId==='LFPG'));
 await page.mouse.move(1,1);
 const lfpgPoint=await page.evaluate(()=>{const r=worldMarkers.getLayers().find(x=>x.aviationId==='LFPG').getElement().getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};});
 await page.mouse.move(lfpgPoint.x,lfpgPoint.y);
 await page.locator('.mf-aviation-hover-popup .leaflet-popup-content').filter({hasText:'LFPG'}).waitFor({state:'visible'});
 assert.equal(await page.locator('.mf-aviation-hover-popup .leaflet-popup-content h3').innerText(),'LFPG · Paris · França');
 assert.equal(await page.locator('#largeMap .leaflet-tooltip').count(),0);
 await page.mouse.click(lfpgPoint.x,lfpgPoint.y);
 await page.locator('.leaflet-popup:not(.mf-aviation-hover-popup) .leaflet-popup-content').filter({hasText:'LFPG'}).waitFor({state:'visible'});
 assert.equal(await page.locator('.leaflet-popup:not(.mf-aviation-hover-popup) .leaflet-popup-content h3').innerText(),'LFPG · Paris · França');
 await page.locator('.mf-aviation-hover-popup').waitFor({state:'hidden'});
 assert.equal(await page.locator('#largeMap .leaflet-popup:visible').count(),1);
 assert.equal(await page.locator('#largeMap .leaflet-tooltip').count(),0);
 await mkdir('capturas',{recursive:true});
 await page.screenshot({path:'capturas/world-aviation-popup.png'});
 // V1: plain observed text at the original geographical point, no new feeds.
 // Start a fresh map after the earlier popup's camera animation. It uses
 // the same local mocks, and avoids stale Leaflet pan/zoom animation events.
 await page.goto('http://127.0.0.1:8765/mapa.html?qa=localities',{waitUntil:'domcontentloaded',timeout:45000});
 await page.waitForFunction(()=>worldMapData&&data?.metar?.LPPT&&markers?.getLayers().length>0);
 await page.evaluate(()=>appMap.setView([38.78,-9.136],10,{animate:false}));
 await page.waitForFunction(()=>worldMapTimer===null&&appMap.getBounds().contains([38.78,-9.136]));
 const cameraBeforeNames=await page.evaluate(()=>({lat:appMap.getCenter().lat,lon:appMap.getCenter().lng,zoom:appMap.getZoom()}));
 if(await page.locator('#mapControlsPanel').isHidden())await page.locator('#mfCategory-observations').click();
 const worldRequestsBeforeMode=worldFetches;
 await page.waitForFunction(()=>aviationWorldPlaces.size>8000);
 const catalogueRequestsBeforeMode=airportPlaceRequests;
 await page.locator('#mfAviationMode-temperature').check();
 await page.waitForFunction(()=>worldMapTimer===null&&markers.getLayers().some(m=>m.aviationId==='LPPT'&&m.observationText));
 const readout=()=>page.evaluate(()=>{
  const m=markers.getLayers().find(m=>m.aviationId==='LPPT'),el=m.getElement(),r=el.getBoundingClientRect(),map=appMap.getContainer().getBoundingClientRect(),p=appMap.latLngToContainerPoint(m.getLatLng());
  const ids=[...markers.getLayers(),...worldMarkers.getLayers()].filter(x=>x.observationText).map(x=>x.aviationId);
  return {name:el.querySelector('.mf-aviation-name').textContent,value:el.querySelector('.mf-aviation-value').textContent,
   bg:getComputedStyle(el).backgroundColor,border:getComputedStyle(el).borderTopWidth,shadow:getComputedStyle(el).boxShadow,
   gap:Math.hypot(r.left+r.width/2-map.left-p.x,r.top+r.height/2-map.top-p.y),
   unique:ids.length===new Set(ids).size,circles:markers.getLayers().filter(x=>!x.observationText).length,
   nameSize:parseFloat(getComputedStyle(el.querySelector('.mf-aviation-name')).fontSize),valueSize:parseFloat(getComputedStyle(el.querySelector('.mf-aviation-value')).fontSize),color:getComputedStyle(el).color,arrow:el.querySelector('.mf-aviation-wind-arrow')?.dataset.direction,rotation:el.querySelector('.mf-aviation-wind-arrow')?.style.transform};
 });
 let shown=await readout();
 assert.deepEqual([shown.name,shown.value],['Lisboa','16 °C']);
 assert.equal(shown.nameSize,10.8);assert.equal(shown.valueSize,10.5);assert.equal(shown.color,'rgb(198, 214, 224)');
 assert.equal(shown.bg,'rgba(0, 0, 0, 0)');assert.equal(shown.border,'0px');assert.equal(shown.shadow,'none');
 assert.ok(shown.gap<=2&&shown.unique&&shown.circles===0,'Texto na posição original, sem duplicação nem bola');
 assert.ok(await page.evaluate(()=>[markers,worldMarkers].every(group=>group.getLayers().every(m=>!m.getTooltip()))),'Textos também não geram caixa pequena');
 // The name catalogue loads asynchronously, once, independently of meteorology.
 await page.waitForFunction(()=>aviationWorldPlaces.size>8000);
 assert.equal(airportPlaceRequests,catalogueRequestsBeforeMode);
 assert.deepEqual(await page.evaluate(()=>({lat:appMap.getCenter().lat,lon:appMap.getCenter().lng,zoom:appMap.getZoom()})),cameraBeforeNames,'Catálogo não modifica câmara nem zoom');

 await page.locator('#mfAviationMode-wind').check();
 try{await page.waitForFunction(()=>worldMapTimer===null&&markers.getLayers().some(m=>m.aviationId==='LPPT'&&m.observationText?.value==='8 kt'&&m.observationText?.direction===280),null,{timeout:10000});}
 catch(e){console.log('Vento diagnóstico',await page.evaluate(()=>({mode:aviationDisplayMode,timer:worldMapTimer,markers:markers.getLayers().map(x=>[x.aviationId,x.observationText?.value]),names:aviationWorldPlaces.size,center:appMap.getCenter(),zoom:appMap.getZoom(),visible:appMap.hasLayer(markers),world:worldMarkers.getLayers().map(x=>x.aviationId),popup:document.querySelector('.leaflet-popup-content')?.textContent?.slice(0,100)})),errors.slice(-10));throw e;}
 shown=await readout();assert.deepEqual([shown.name,shown.value],['Lisboa','8 kt']);
 assert.equal(shown.arrow,'280');assert.equal(shown.rotation,'rotate(100deg)');
 assert.equal(await page.evaluate(()=>markers.getLayers().find(m=>m.aviationId==='LPPT').getElement().querySelector('.mf-aviation-wind-arrow path').getAttribute('d')),'M8 1 14 14 8 10.2 2 14Z','Seta D de navegação escolhida');
 assert.ok(shown.gap<=2&&shown.unique&&shown.circles===0);
 await page.evaluate(()=>{appMap.stop();appMap.setView([49.0097,2.5479],11,{animate:false});});
 await page.waitForFunction(()=>worldMapTimer===null&&worldMarkers.getLayers().some(m=>m.aviationId==='LFPG'&&m.observationText?.place==='Paris'));
 assert.equal(await page.evaluate(()=>worldMarkers.getLayers().find(m=>m.aviationId==='LFPG').observationText.value),'5 kt');
 assert.equal(await page.evaluate(()=>aviationWorldPlace('ZZZZ')),'ZZZZ','Fallback sem inventar nomes');
 assert.equal(airportPlaceRequests,catalogueRequestsBeforeMode,'O mesmo catálogo estático, sem novos pedidos ao mudar o modo');
 await page.locator('#mfAviationMode-temperature').check();
 await page.waitForFunction(()=>worldMapTimer===null&&worldMarkers.getLayers().some(m=>m.aviationId==='LFPG'&&m.observationText?.place==='Paris'&&m.observationText?.value==='15 °C'));
 assert.equal(airportPlaceRequests,catalogueRequestsBeforeMode,'Catálogo reutilizado ao mudar o modo');
 const worldText=await page.evaluate(()=>{const m=worldMarkers.getLayers().find(m=>m.aviationId==='LFPG'),el=m.getElement();return {text:el.textContent,bg:getComputedStyle(el).backgroundColor,lat:m.getLatLng().lat,lon:m.getLatLng().lng};});
 assert.equal(worldText.text,'Paris15 °C');assert.equal(worldText.bg,'rgba(0, 0, 0, 0)');assert.equal(worldText.lat,49.0097);assert.equal(worldText.lon,2.5479);
 await page.setViewportSize({width:390,height:844});
 await page.waitForFunction(()=>worldMapTimer===null&&worldMarkers.getLayers().some(m=>m.aviationId==='LFPG'&&m.observationText?.place==='Paris'));
 assert.ok(await page.evaluate(()=>document.querySelector('.mf-aviation-text .mf-aviation-name')&&[...document.querySelectorAll('.mf-aviation-text .mf-aviation-name')].some(e=>e.textContent==='Paris')));
 assert.equal(airportPlaceRequests,catalogueRequestsBeforeMode);
 await page.setViewportSize({width:1440,height:900});


 await page.locator('#mfAviationMode-metar').check();
 await page.waitForFunction(()=>worldMapTimer===null&&markers.getLayers().some(m=>m.aviationId==='LPPT'&&!m.observationText));
 assert.equal(await page.locator('.mf-aviation-text').count(),0);
 assert.ok(await page.evaluate(()=>[markers,worldMarkers].every(group=>group.getLayers().every(m=>m.getRadius()===(m.options.fillColor==='#89939e'?4.32:7.2)&&m.options.weight===1.6))));
 assert.equal(worldFetches,worldRequestsBeforeMode,'Modos de apresentação não recolhem mais dados');
 // Three fixed-size marker modes retain the same DOM node during both
 // zoom directions; unrelated markers may appear only after the camera settles.
 const audits=[];
 for(const mode of ['metar','temperature','wind']){
  await page.evaluate(()=>{appMap.stop();appMap.setView([38.78,-9.136],8,{animate:false});});
  await page.waitForFunction(()=>!aviationCameraMoving()&&worldMapTimer===null);
  await page.locator('#mfAviationMode-'+mode).check();
  await page.waitForFunction(mode=>markers.getLayers().some(m=>m.aviationId==='LPPT'&&!!m.observationText===(mode!=='metar')),mode);
  const audit=await page.evaluate(async mode=>{
   const m=markers.getLayers().find(m=>m.aviationId==='LPPT'),el=m.getElement();
   const w=el.getBoundingClientRect().width,h=el.getBoundingClientRect().height;
   let frames=0,bad=0;
   for(const z of [8.8,8]){
    appMap.setZoom(z,{animate:true});
    const until=performance.now()+600;
    while(performance.now()<until){
     await new Promise(requestAnimationFrame);
     const current=markers.getLayers().find(m=>m.aviationId==='LPPT'),rect=el.getBoundingClientRect();
     frames++;
     if(current!==m||!el.isConnected||Math.abs(rect.width-w)>.1||Math.abs(rect.height-h)>.1)bad++;
    }
   }
   return {mode,frames,bad,w,h};
  },mode);
  assert.ok(audit.frames>10&&audit.bad===0,'GPS anchor and size stay fixed: '+JSON.stringify(audit));audits.push(audit);
 }
 console.log('AVIATION ZOOM AUDIT',JSON.stringify(audits));
 // Verify the national priorities are independent of age and keep inactive dots behind.
 await page.locator('#mfAviationMode-metar').check();
 const priorities=await page.evaluate(()=>Object.fromEntries(markers.getLayers().filter(m=>['LPFL','LPCR','LPLA','LPHR','LPPI','LPSJ','LPGR','LPPD','LPAZ'].includes(m.aviationId)).map(m=>[m.aviationId,m.options.zIndexOffset])));
 for(const [a,b] of [['LPFL','LPCR'],['LPLA','LPHR'],['LPLA','LPPI'],['LPLA','LPSJ'],['LPLA','LPGR'],['LPPD','LPAZ']])assert.ok(priorities[a]>priorities[b],a+' prior to '+b);
 // Same priority when the text rectangles overlap; never hide separately fitting labels.
 await page.evaluate(()=>{appMap.stop();appMap.setView([38.7,-28.2],5.3,{animate:false});});
 await page.waitForFunction(()=>worldMapTimer===null&&!aviationCameraMoving());
 for(const mode of ['temperature','wind']){
  await page.locator('#mfAviationMode-'+mode).check();
  const chosen=await page.evaluate(()=>{
   const ids=nationalObservationCandidates().map(a=>a.id);
   return ids;
  });
  assert.ok(chosen.includes('LPFL')&&!chosen.includes('LPCR'),'Flores prioritárias: '+chosen);
  assert.ok(chosen.includes('LPLA')||chosen.includes('LPPD'),'Prioridade central/oriental: '+chosen);
  if(chosen.includes('LPPD'))assert.ok(!chosen.includes('LPAZ'),'Ponta Delgada prioritária quando coincidem');
  console.log('AZORES',mode,chosen.join(','));
 }
 // Actual map screenshots, using deterministic example reports (not live weather).
 await page.evaluate(()=>{appMap.stop();appMap.setView([39.3,-8.25],7,{animate:false});});
 await page.waitForFunction(()=>worldMapTimer===null&&!aviationCameraMoving());
 for(const mode of ['temperature','wind']){
  await page.locator('#mfAviationMode-'+mode).check();
  await page.waitForFunction(()=>worldMapTimer===null&&markers.getLayers().some(m=>m.aviationId==='LPPT'&&m.observationText));
  if(await page.locator('#mapControlsPanel').isVisible())await page.locator('#mfCategory-observations').click();
  await page.waitForTimeout(500);
  await page.screenshot({path:'capturas/aviation-preview-'+mode+'.png'});
  if(await page.locator('#mapControlsPanel').isHidden())await page.locator('#mfCategory-observations').click();
 }
 await page.locator('#mfAviationMode-metar').check();
 assert.equal(worldFetches,worldRequestsBeforeMode,'Zoom e modo não provocam recolhas'); 
 console.log('PASS V2: marcadores estáveis, setas e prioridades nos Açores; sem alteração meteorológica');
 // Actual touch interaction, unlike a desktop viewport resized to phone dimensions.
 const aeroTouch=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'pt-PT',timezoneId:'Europe/Lisbon',userAgent:'Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36'});
 try{
  await aeroTouch.addInitScript(()=>{localStorage.setItem('mf-map-tour-completed','1');localStorage.setItem('meteofox.main-map.camera.v1',JSON.stringify({center:[38.78,-9.136],zoom:10}));});
  // No external meteorological requests from this additional test context.
  await aeroTouch.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.hostname==='127.0.0.1'||['unpkg.com','cdn.jsdelivr.net','fonts.googleapis.com','fonts.gstatic.com'].includes(u.hostname))return r.continue();
   if(r.request().resourceType()==='image')return respondPNG(r);
   return r.fulfill({status:404,body:'',headers:{'access-control-allow-origin':'*'}});
  });
  const utc=new Date().toISOString();
  await aeroTouch.route('**/api/aviation/public-snapshot',mockJSON({ok:true,revision:2,utc,stations:[{station:'LPPT',
   metar:{raw:'METAR LPPT 191100Z 27007KT 9999 BKN030 16/12 Q1022',issued_utc:utc},
   taf:{raw:'TAF LPPT 191000Z 1912/2012 25008KT CAVOK',issued_utc:utc}
  }]}));
  const report=raw=>({raw,utc});
  await aeroTouch.route('**/raw.githubusercontent.com/**/data/aviation_world.json.gz*',r=>r.fulfill({status:200,contentType:'application/gzip',headers:{'access-control-allow-origin':'*'},body:gzipSync(JSON.stringify({checked_utc:utc,
   metar:{LFPG:report('METAR LFPG 262230Z 22005KT 1600 BKN003 15/14 Q1015')},speci:{},taf:{LFPG:report('TAF LFPG 262200Z 2623/2723 25008KT CAVOK')},positions:{LFPG:[49.0097,2.5479]}}))}));
  await aeroTouch.route('**/meteofox_airport_places.json*',mockJSON(airportPlaces));
  await aeroTouch.goto('http://127.0.0.1:8765/mapa.html',{waitUntil:'domcontentloaded',timeout:45000});
  await aeroTouch.waitForFunction(()=>data?.metar?.LPPT&&worldMapData&&aviationWorldCountries.size>8000&&markers?.getLayers().length>0);
  const pop=aeroTouch.locator('#largeMap .leaflet-popup:not(.mf-aviation-hover-popup)');
  for(const [id,coord,group] of [['LPPT',[38.78,-9.136],'national'],['LFPG',[49.0097,2.5479],'world']]){
   await aeroTouch.evaluate(coord=>{appMap.stop();appMap.setView(coord,11,{animate:false});},coord);
   await aeroTouch.waitForFunction(([id,group])=>worldMapTimer===null&&(group==='national'?markers:worldMarkers).getLayers().some(m=>m.aviationId===id),[id,group]);
   const pt=await aeroTouch.evaluate(([id,group])=>{const el=(group==='national'?markers:worldMarkers).getLayers().find(m=>m.aviationId===id).getElement(),r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};},[id,group]);
   await aeroTouch.touchscreen.tap(pt.x,pt.y);
   await pop.filter({hasText:id}).waitFor({state:'visible'});
   assert.equal(await aeroTouch.locator('#largeMap .leaflet-popup:visible').count(),1,'Uma única caixa completa no Android');
   assert.equal(await aeroTouch.locator('#largeMap .leaflet-tooltip').count(),0,'Sem caixa pequena no Android');
   assert.ok((await pop.innerText()).includes('METAR'));
   assert.ok((await pop.innerText()).includes('TAF'));
   if(id==='LFPG')assert.equal(await pop.locator('h3').innerText(),'LFPG · Paris · França','País visível na caixa Android');
   else assert.ok(!(await pop.locator('h3').innerText()).includes('Portugal'),'Caixa nacional mantém formato original');
   await pop.locator('.leaflet-popup-close-button').tap();
   await pop.waitFor({state:'hidden'});
   await aeroTouch.waitForTimeout(550);
  }
  console.log('PASS aeródromos: hover desktop e seleção em Android com uma única caixa completa, sem tooltip de ICAO/cores');
 }finally{await aeroTouch.close();}



 // In mixed ICAO search, the same source isolation applies.
 await page.goto('http://127.0.0.1:8765/index.html',{waitUntil:'domcontentloaded',timeout:45000});
 await page.locator('[data-tab="aerodromes"]').click();
 await page.locator('#airportRegion').selectOption('mundo');
 await page.locator('#airportSearch').fill('LPPT LFPG');
 await page.waitForFunction(()=>document.querySelector('[data-icao="LPPT"] pre')?.textContent.includes('27007KT')&&document.querySelector('[data-icao="LFPG"] pre')?.textContent.includes('1600 BKN003'));
 assert.ok((await page.locator('[data-icao="LPPT"]').innerText()).includes('Cloudflare'));
 assert.ok((await page.locator('[data-icao="LFPG"]').innerText()).includes('NOAA'));

 // SYNOP regional precipitation: no meteorological refetch on view/period changes.
 const boundaries=JSON.parse(await readFile('avisos_limites.json','utf8'));
 const islandBoundaries=JSON.parse(await readFile('avisos_ilhas.json','utf8'));
 const ref=new Date(Math.floor(Date.now()/3600000)*3600000).toISOString();
 const oldRef=new Date(Date.parse(ref)-3*3600000).toISOString();
 const period=(h,mm,utc=ref,extra={})=>({hours:h,mm,utc,trace:false,source:'IPMA',...extra});
 const station=(station,name,lat,lon,h24,h6,h12,old)=>({station,name,lat,lon,latest_utc:ref,
  history:{[ref]:{'24':h24,'6':h6,'12':h12},[oldRef]:{'24':old}},periods:{'24':h24,'6':h6,'12':h12}});
 const synopFixture={source:'OGIMET SYNOP + IPMA',reference_utc:ref,references_utc:[ref,oldRef],stations:[
  station('IPMA:A','Lisboa A',38.72,-9.14,period(24,0),period(6,2),period(12,4),period(24,2,oldRef)),
  station('IPMA:B','Lisboa B',38.73,-9.15,period(24,40),period(6,8),period(12,12),period(24,6,oldRef)),
  station('IPMA:C','Oeiras C',38.71,-9.31,period(24,10),period(6,0),period(12,2),period(24,10,oldRef)),
  station('IPMA:D','Lisboa suspeita',38.72,-9.15,period(24,999,ref,{suspect:true}),null,null,null),
  station('IPMA:E','Lisboa sem dados',38.73,-9.14,null,null,null,null),
  station('IPMA:F','Funchal',32.65,-16.91,period(24,0,ref,{trace:true}),period(6,0),period(12,0),null),
  station('IPMA:G','São Jorge',38.66,-28.17,period(24,39.1),period(6,0),period(12,8.7),null),
  station('IPMA:H','Cabo Raso',38.709008,-9.485383,null,period(6,1),period(12,2),null),
  station('IPMA:I','Faro seco',37.02,-7.93,period(24,0),period(6,0),period(12,0),null),
  station('IPMA:J','São Miguel',37.75,-25.67,period(24,12),period(6,5),period(12,8),null),
  station('IPMA:K','Porto Santo',33.06,-16.34,period(24,10),period(6,2),period(12,4),null)
 ]};
 let synopRequests=0,geoRequests=0,islandRequests=0;
 await page.route('**/data/synop.json*',r=>{synopRequests++;return mockJSON(synopFixture)(r)});
 await page.route('**/avisos_limites.json*',r=>{geoRequests++;return mockJSON(boundaries)(r)});
 await page.route('**/avisos_ilhas.json*',r=>{islandRequests++;return mockJSON(islandBoundaries)(r)});
 await page.goto('http://127.0.0.1:8765/index.html?tab=synop',{waitUntil:'domcontentloaded',timeout:45000});
 await page.waitForFunction(()=>obsSynopLayer?.getLayers().length===11);
 assert.equal(geoRequests,0,'A vista de estações não descarrega limites');
 await page.waitForFunction(()=>[...document.querySelectorAll('#synopRainLegend span')].some(el=>el.textContent.trim()==='0 mm'&&getComputedStyle(el.querySelector('i')).backgroundColor==='rgb(240, 240, 240)'));
 const fetches=synopRequests;
 await page.locator('[data-synop-mode="municipalities"]').click();
 const regions=async names=>page.evaluate(names=>{
  const layer=obsSynopLayer.getLayers()[0];
  return Object.fromEntries(layer.getLayers().filter(l=>names.includes(l.feature.properties.name)).map(l=>[l.feature.properties.name,{
   color:l.options.fillColor,opacity:l.options.fillOpacity,popup:l.getPopup().getContent(),tooltip:l.getTooltip().getContent()
  }]));
 },names);
 await page.waitForFunction(()=>obsSynopLayer?.getLayers()[0]?.getLayers?.().length===308);
 let view=await regions(['Lisboa','Oeiras','Funchal','Velas','Borba','Faro']);
 assert.match(view.Lisboa.popup,/20 mm/);assert.match(view.Lisboa.popup,/Acumulado<\/span>: <strong>40 mm<\/strong>/);assert.match(view.Lisboa.popup,/Estações<\/span>: <strong>2<\/strong>/);
 assert.equal(view.Lisboa.color,'#f18b32');assert.equal(view.Oeiras.color,'#f4cf42');
 assert.match(view.Funchal.popup,/Traços/);assert.match(view.Funchal.popup,/Acumulado<\/span>: <strong>0.05 mm<\/strong>/);assert.equal(view.Funchal.color,'#83c9eb');
 assert.match(view.Velas.popup,/39.1 mm/);assert.doesNotMatch(view.Velas.popup,/junto ao limite/);assert.match(view.Velas.popup,/Acumulado<\/span>: <strong>39.1 mm<\/strong>/);
 assert.equal(view.Borba.color,'#9ba5af');assert.match(view.Borba.popup,/Sem dados/);assert.match(view.Borba.popup,/<strong>0<\/strong>/);assert.match(view.Borba.popup,/Acumulado<\/span>: <strong>Sem dados<\/strong>/);
 assert.equal(view.Borba.opacity,.36,'Sem dados continua cinzento');
 assert.equal(view.Faro.opacity,0,'Município seco transparente');
 assert.match(view.Faro.popup,/<strong>0 mm<\/strong>/);
 assert.match(view.Faro.popup,/Estações<\/span>: <strong>1<\/strong>/);
 assert.equal(view.Funchal.opacity,.78,'Traços não são ausência de chuva');
 await page.waitForFunction(()=>[...document.querySelectorAll('#synopRainLegend span')].some(el=>el.textContent.trim()==='0 mm'&&getComputedStyle(el.querySelector('i')).backgroundColor==='rgba(0, 0, 0, 0)'));
 // A transparent municipality remains selectable in its interior.
 await page.evaluate(()=>obsSynopMap.setView([37.02,-7.93],11,{animate:false}));
 await page.locator('#synopMap').scrollIntoViewIfNeeded();
 const dryTap=await page.evaluate(()=>{const p=obsSynopMap.latLngToContainerPoint([37.02,-7.93]),r=obsSynopMap.getContainer().getBoundingClientRect();return {x:r.x+p.x,y:r.y+p.y};});
 await page.mouse.click(dryTap.x,dryTap.y);
 await page.locator('#synopMap .leaflet-popup').filter({hasText:'Faro'}).filter({hasText:'0 mm'}).waitFor({state:'visible'});
 await page.locator('#synopMap .leaflet-popup-close-button').click();
 await page.locator('#synopMap .leaflet-popup').waitFor({state:'hidden'});
 await page.mouse.move(0,0);
 assert.equal(view.Lisboa.tooltip,view.Lisboa.popup);
 // Real tap/click on the coloured area, rather than a synthetic Leaflet event.
 await page.evaluate(()=>obsSynopMap.setView([38.72,-9.14],11,{animate:false}));
 await page.locator('#synopMap').scrollIntoViewIfNeeded();
 const tap=await page.evaluate(()=>{const p=obsSynopMap.latLngToContainerPoint([38.72,-9.14]),r=obsSynopMap.getContainer().getBoundingClientRect();return {x:r.x+p.x,y:r.y+p.y};});
 await page.mouse.move(tap.x,tap.y);
 await page.locator('#synopMap .leaflet-tooltip').filter({hasText:'Lisboa'}).waitFor({state:'visible'});
 await page.mouse.click(tap.x,tap.y);
 await page.locator('#synopMap .leaflet-popup').filter({hasText:'Estações'}).waitFor({state:'visible'});
 assert.equal(await page.locator('#synopMap .synop-region-tooltip:visible').count(),0,'Só uma caixa no clique desktop');
 const desktopPopup=await page.locator('#synopMap .synop-region-popup .leaflet-popup-content-wrapper').boundingBox();
 assert.ok(desktopPopup.width<=200&&desktopPopup.height<=100,'Caixa regional compacta');
 await page.locator('[data-synop-mode="districts"]').click();
 await page.waitForFunction(()=>obsSynopLayer?.getLayers()[0]?.getLayers?.().length===29);
 view=await regions(['Lisboa','São Jorge','São Miguel','Madeira','Porto Santo','Faro','Flores']);
 assert.equal(view.Faro.opacity,0,'Distrito seco transparente');
 assert.match(view.Lisboa.popup,/16.67 mm/);assert.match(view.Lisboa.popup,/Acumulado<\/span>: <strong>50 mm<\/strong>/);assert.match(view.Lisboa.popup,/Estações<\/span>: <strong>3<\/strong>/);
 assert.equal(view.Lisboa.color,'#f4cf42');
 assert.match(view['São Jorge'].popup,/39.1 mm/);assert.match(view['São Miguel'].popup,/12 mm/);
 assert.match(view.Madeira.popup,/Traços/);assert.match(view['Porto Santo'].popup,/10 mm/);
 await page.locator('[data-synop-hours="6"]').click();
 await page.waitForFunction(()=>obsSynopLayer.getLayers()[0]?.getLayers?.().some(l=>l.feature.properties.name==='Lisboa'&&l.getPopup().getContent().includes('2.75 mm')));
 view=await regions(['Lisboa','São Jorge','São Miguel','Madeira','Porto Santo','Faro','Flores']);assert.match(view.Lisboa.popup,/<strong>4<\/strong>/);
 assert.equal(view['São Jorge'].opacity,0,'São Jorge seco transparente');
 assert.notEqual(view['São Miguel'].opacity,0,'São Miguel não recebe estado de São Jorge');
 assert.equal(view.Flores.opacity,.36,'Ilha sem observações permanece cinzenta');
 assert.match(view['São Miguel'].popup,/Acumulado<\/span>: <strong>5 mm<\/strong>/);
 assert.match(view['Porto Santo'].popup,/Acumulado<\/span>: <strong>2 mm<\/strong>/);
 assert.equal(view.Madeira.opacity,0,'Madeira seca transparente');
 assert.equal(view.Faro.opacity,0,'Faro seco transparente');
 await page.locator('[data-synop-mode="municipalities"]').click();
 await page.waitForFunction(()=>obsSynopLayer?.getLayers()[0]?.getLayers?.().length===308);
 view=await regions(['Funchal','Velas','Faro','Oeiras']);
 assert.equal(view.Funchal.opacity,0);assert.equal(view.Velas.opacity,0);assert.equal(view.Faro.opacity,0);assert.equal(view.Oeiras.opacity,0);
 await page.locator('[data-synop-mode="districts"]').click();
 await page.waitForFunction(()=>obsSynopLayer?.getLayers()[0]?.getLayers?.().length===29);
 await page.locator('[data-synop-hours="12"]').click();
 await page.waitForFunction(()=>obsSynopLayer.getLayers()[0]?.getLayers?.().some(l=>l.feature.properties.name==='Lisboa'&&l.getPopup().getContent().includes('5 mm')));
 view=await regions(['Madeira','Faro']);assert.equal(view.Madeira.opacity,0);assert.equal(view.Faro.opacity,0);
 await page.locator('[data-synop-hours="24"]').click();
 await page.locator('#synopReference').selectOption(oldRef);
 await page.waitForFunction(()=>obsSynopLayer.getLayers()[0]?.getLayers?.().some(l=>l.feature.properties.name==='Lisboa'&&l.getPopup().getContent().includes('6 mm')));
 await page.setViewportSize({width:390,height:844});
 await page.locator('[data-synop-mode="municipalities"]').click();
 await page.waitForFunction(()=>obsSynopLayer?.getLayers()[0]?.getLayers?.().length===308);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+3),'SYNOP sem overflow no telemóvel');
 await page.evaluate(()=>obsSynopMap.setView([38.72,-9.14],11,{animate:false}));
 await page.locator('#synopMap').scrollIntoViewIfNeeded();
 const mobileTap=await page.evaluate(()=>{const p=obsSynopMap.latLngToContainerPoint([38.72,-9.14]),r=obsSynopMap.getContainer().getBoundingClientRect();return {x:r.x+p.x,y:r.y+p.y};});
 await page.mouse.click(mobileTap.x,mobileTap.y);
 await page.locator('#synopMap .leaflet-popup').filter({hasText:'Estações'}).waitFor({state:'visible'});
 assert.equal(await page.locator('#synopMap .synop-region-tooltip:visible').count(),0,'Sem caixa duplicada em viewport estreito');
 await mkdir('capturas',{recursive:true});
 // Real touch context (not simply desktop with a narrow viewport).
 const touchPage=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,locale:'pt-PT',timezoneId:'Europe/Lisbon',userAgent:'Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36'});
 try {
  await touchPage.addInitScript(()=>localStorage.setItem('mf-map-tour-completed','1'));
  await touchPage.route('**/data/synop.json*',mockJSON(synopFixture));
  await touchPage.route('**/avisos_limites.json*',mockJSON(boundaries));
  await touchPage.route('**/avisos_ilhas.json*',mockJSON(islandBoundaries));
  await touchPage.route(/tile\.openstreetmap\.org/,respondPNG);
  await touchPage.goto('http://127.0.0.1:8765/index.html?tab=synop',{waitUntil:'domcontentloaded',timeout:45000});
  for(const [mode,count] of [['municipalities',308],['districts',29]]){
   await touchPage.locator('[data-synop-mode="'+mode+'"]').tap();
   await touchPage.waitForFunction(count=>obsSynopLayer?.getLayers()[0]?.getLayers?.().length===count,count);
   assert.ok(await touchPage.evaluate(()=>obsSynopLayer.getLayers()[0].getLayers().every(l=>!l.getTooltip())),'Touch não regista tooltip');
   await touchPage.evaluate(()=>obsSynopMap.setView([38.72,-9.14],11,{animate:false}));
   await touchPage.locator('#synopMap').scrollIntoViewIfNeeded();
   const pt=await touchPage.evaluate(()=>{const p=obsSynopMap.latLngToContainerPoint([38.72,-9.14]),r=obsSynopMap.getContainer().getBoundingClientRect();return {x:r.x+p.x,y:r.y+p.y};});
   await touchPage.touchscreen.tap(pt.x,pt.y);
   const popup=touchPage.locator('#synopMap .synop-region-popup');
   await popup.filter({hasText:'Estações'}).waitFor({state:'visible'});
   assert.equal(await touchPage.locator('#synopMap .leaflet-popup:visible').count(),1);
   assert.equal(await touchPage.locator('#synopMap .leaflet-tooltip').count(),0);
   const box=await popup.locator('.leaflet-popup-content-wrapper').boundingBox();
   assert.ok(box.width<=200&&box.height<=100, 'Popup touch compacto: '+JSON.stringify(box));
   if(mode==='districts')await touchPage.screenshot({path:'capturas/synop-municipalidades-mobile.png'});
   await popup.locator('.leaflet-popup-close-button').tap();
   await popup.waitFor({state:'hidden'});
   // Allow the previous touch's popup fade and Leaflet double-tap window to finish.
   await touchPage.waitForTimeout(550);
   await touchPage.evaluate(()=>obsSynopMap.setView([37.02,-7.93],11,{animate:false}));
   await touchPage.locator('#synopMap').scrollIntoViewIfNeeded();
   await touchPage.waitForFunction(()=>{
    const layer=obsSynopLayer.getLayers()[0].getLayers().find(l=>l.feature.properties.name==='Faro');
    const p=obsSynopMap.latLngToContainerPoint([37.02,-7.93]),r=obsSynopMap.getContainer().getBoundingClientRect();
    return document.elementFromPoint(r.x+p.x,r.y+p.y)===layer.getElement();
   });
   const dry=await touchPage.evaluate(()=>{const p=obsSynopMap.latLngToContainerPoint([37.02,-7.93]),r=obsSynopMap.getContainer().getBoundingClientRect();return {x:r.x+p.x,y:r.y+p.y};});
   await touchPage.touchscreen.tap(dry.x,dry.y);
   try{await popup.filter({hasText:'Faro'}).filter({hasText:'0 mm'}).waitFor({state:'visible',timeout:8000});}
   catch(e){console.log('Touch dry diagnostic',mode,await touchPage.locator('#synopMap .leaflet-popup').allTextContents());throw e;}
   assert.equal(await touchPage.locator('#synopMap .leaflet-popup:visible').count(),1);
   await popup.locator('.leaflet-popup-close-button').tap();
   await popup.waitFor({state:'hidden'});
  }
 }finally{await touchPage.close();}

 await page.locator('[data-synop-mode="stations"]').click();
 await page.waitForFunction(()=>obsSynopLayer?.getLayers().length===11);
 assert.equal(synopRequests,fetches,'Mudar o mapa ou período não consulta novas observações');
 assert.equal(geoRequests,1,'Geometria estática reutilizada nas duas vistas');
 assert.equal(islandRequests,1,'Geometria insular reutilizada nas duas vistas');
 await page.setViewportSize({width:1440,height:900});
 console.log('PASS SYNOP: estação, município e distrito, média ponderada por estação, períodos, referência histórica, limites costeiros, popups desktop/mobile, zero transparente no Continente e ilhas e sem novas recolhas');


 }
 if(enabled('mapa')||moduleName==='fir'){
 await page.goto('http://127.0.0.1:8765/',{waitUntil:'domcontentloaded',timeout:45000});
 await page.waitForURL(url=>url.pathname.endsWith('/mapa.html'));
 await page.locator('.map-brand').click();
 await page.waitForURL(url=>url.pathname.endsWith('/index.html'));
 assert.equal(await page.locator('#visual-video').isVisible(),true,'O portal abre com a animação');
 await page.getByRole('link',{name:'MeteoFox · Abrir mapa interativo'}).click();
 await page.waitForURL(url=>url.pathname.endsWith('/mapa.html'));
 const initialSatelliteToggle=page.locator('#mfCategory-observations');
 assert.equal(await initialSatelliteToggle.getAttribute('aria-expanded'),'false');
 assert.equal(await page.locator('#mapControlsPanel').isHidden(),true);
 assert.equal(await initialSatelliteToggle.isVisible(),true);
 assert.ok(await initialSatelliteToggle.getAttribute('aria-label'),'Accessible category control');
 await initialSatelliteToggle.click();
 await page.locator('#satTools button:visible').first().waitFor({timeout:25000});
 // The FIR is geographic context; disabling METAR/TAF cannot remove it.
 const firPaths=page.locator('.leaflet-meteofoxFir-pane path');
 await firPaths.first().waitFor({state:'attached'});
 assert.equal(await firPaths.count(),2,'FIR com contorno e linha tracejada');
 assert.ok(await firPaths.last().evaluate(el=>el.getAttribute('d')?.length>10),'Geometria FIR desenhada');
 const firToggle=page.locator('#firToggle');
 await firToggle.click();
 await page.evaluate(()=>appMap.fire('moveend').fire('zoomend'));
 assert.equal(await firPaths.count(),0,'Os limites FIR permanecem ocultos ao navegar');
 assert.equal(await firToggle.getAttribute('aria-pressed'),'false');
 await firToggle.click();
 assert.equal(await firPaths.count(),2,'O botão repõe os dois traços da FIR');
 assert.equal(await firToggle.getAttribute('aria-pressed'),'true');
 const firMetar=page.getByLabel('METAR/TAF',{exact:true});
 const firMetarWasOn=await firMetar.isChecked();
 await firMetar.uncheck();
 assert.equal(await page.evaluate(()=>appMap.hasLayer(markers)),false);
 assert.equal(await firPaths.count(),2,'FIR permanece ao desligar METAR/TAF');
 assert.equal(await firPaths.last().isVisible(),true);
 if(firMetarWasOn)await firMetar.check();
 assert.equal(await firPaths.count(),2);
 console.log('PASS FIR: geometria e visibilidade com METAR/TAF ligado e desligado');
 if(moduleName==='fir'){await browser.close();process.exit(0);}
 assert.equal(await page.locator('#mapLegends').isHidden(),true);
 const viewport=page.viewportSize(),mapBounds=await page.locator('#largeMap').boundingBox(),headerBounds=await page.locator('header').boundingBox();
 assert.ok(Math.abs(mapBounds.y)<3,'Mapa começa no topo do ecrã');
 assert.ok(Math.abs(mapBounds.height-viewport.height)<8,'Mapa ocupa altura integral');
 assert.ok(headerBounds.y>=mapBounds.y-3&&headerBounds.y+headerBounds.height<=mapBounds.y+mapBounds.height,'Cabeçalho sobreposto ao mapa');
 assert.ok(Math.abs(mapBounds.width-viewport.width)<8,'Mapa ocupa largura do ecrã');
 for(const id of ['mainland','islands','madeira','showLegends']){
  assert.equal(await page.locator('header #'+id).count(),1,id+' deve estar no cabeçalho');
 }
 assert.equal(await page.locator('#mapControlsPanel #satTools').count(),1);
 const panelBG=await page.locator('#mapControlsPanel').evaluate(el=>getComputedStyle(el).backgroundColor);
 assert.ok(panelBG.startsWith('rgba(22, 53, 78, 0.22)'), 'Fundo transparente: '+panelBG);
 assert.equal(await page.locator('#count').evaluate(el=>getComputedStyle(el.parentElement).clip),'rect(0px, 0px, 0px, 0px)','Contador fora do ecrã');
 const ctrlBounds=await page.locator('#mapControlsPanel').boundingBox();
 assert.ok(ctrlBounds.y>=mapBounds.y&&ctrlBounds.y<mapBounds.y+mapBounds.height,'Controlos sobre o mapa');
 await page.locator('#showLegends').click();
 assert.equal(await page.locator('#mapLegends').isVisible(),true);
 assert.equal(await page.locator('#showLegends').getAttribute('aria-expanded'),'true');
 await page.locator('#closeLegends').click();
 assert.equal(await page.locator('#mapLegends').isHidden(),true);
 assert.deepEqual(await page.locator('[data-aviation-scale="military"] tbody tr td:nth-child(2)').allTextContents(),['BLU','WHT','GRN','YLO','AMB','RED']);
 assert.deepEqual(await page.evaluate(()=>{
  const category=obsClasses({raw:'METAR LPCR 131800Z 22005KT 1600 BKN003 15/14 Q1015'});
  const box=document.createElement('div');box.innerHTML=aviationCodeBadges(category);
  return [...box.querySelectorAll('.aviation-code')].map(b=>[b.textContent,b.style.borderLeftColor]);
 }),[['YLO','rgb(250, 204, 21)'],['LIFR','rgb(147, 51, 234)']]);
 assert.equal(await page.locator('.metar-table:nth-child(2) tbody tr').count(),4);
 const togglePanel=page.locator('#mfCategory-observations');
 const controlPanel=page.locator('#mapControlsPanel');
 assert.equal(await togglePanel.count(),1,'O botão translúcido deve existir');
 assert.equal(await togglePanel.getAttribute('aria-expanded'),'true');
 await togglePanel.click();
 assert.equal(await togglePanel.getAttribute('aria-expanded'),'false');
 assert.equal(await controlPanel.isHidden(),true,'Painel deve recolher sem esconder botão');
 assert.equal(await togglePanel.isVisible(),true);
 assert.ok(await togglePanel.getAttribute('aria-label'),'Botão tem nome acessível');
 assert.equal(await page.locator('#mapMiniTimeline').isHidden(),true,'No computador as setas flutuantes ficam ocultas');
 await togglePanel.click();
 assert.equal(await controlPanel.isVisible(),true,'Painel deve abrir novamente');
 const opacityButton=page.getByRole('button',{name:/Opacidade/});
 assert.equal(await opacityButton.count(),1,'Botão Opacidade claramente acessível');
 assert.equal(await page.locator('.mf-opacity-controls').isHidden(),true,'Opacidade recolhida por defeito');
 await opacityButton.click();
 assert.equal(await page.locator('.mf-opacity-controls').isVisible(),true);
 await opacityButton.click();
 assert.equal(await page.locator('.mf-opacity-controls').isHidden(),true);
 await opacityButton.click();
 assert.equal(await page.locator('.mf-opacity-controls').isVisible(),true);
 const satOpacity=page.getByRole('slider',{name:'Opacidade satélite'});
 const radarOpacity=page.getByRole('slider',{name:'Opacidade radar'});
 assert.equal(await satOpacity.count(),1);
 assert.equal(await radarOpacity.count(),1);
 await satOpacity.fill('90');
 await radarOpacity.fill('70');
 assert.equal(await satOpacity.inputValue(),'90');
 assert.equal(await radarOpacity.inputValue(),'70');
 const opacityValues=await page.evaluate(()=>({sat:sat.satOpacity,radar:sat.radarOpacity}));
 assert.equal(opacityValues.sat,.9);
 assert.equal(opacityValues.radar,.7);
 const speedControl=page.locator('#satTools').getByRole('button',{name:/Velocidade da animação/});
 assert.equal(await speedControl.count(),1,'Controlo de velocidade deve existir no mapa');
 assert.equal(await speedControl.innerText(),'Velocidade: 1×');
 await speedControl.click();
 assert.equal(await speedControl.innerText(),'Velocidade: 1.5×');
 await speedControl.click();
 assert.equal(await speedControl.innerText(),'Velocidade: 2×');
 // As restantes velocidades também devem estar disponíveis.
 await speedControl.click();
 assert.equal(await speedControl.innerText(),'Velocidade: 3×');
 await speedControl.click();
 assert.equal(await speedControl.innerText(),'Velocidade: 0.5×');
 await speedControl.click();
 assert.equal(await speedControl.innerText(),'Velocidade: 1×');
 // The forecast selector is a sibling of Play and matches the satellite
 // button's computed appearance, without changing its speed state.
 const forecastSpeed=page.locator('#fcSpeed');
 await page.locator('#mfCategory-precipitation').click();
 assert.equal(await forecastSpeed.isVisible(),true);
 assert.equal(await forecastSpeed.innerText(),'Velocidade: 0.5×');
 const buttonStyle=await page.evaluate(()=>{
  const props=['backgroundColor','color','borderColor','borderWidth','borderRadius','fontSize','fontFamily','fontWeight','paddingTop','paddingRight','paddingBottom','paddingLeft'];
  const styles=el=>Object.fromEntries(props.map(p=>[p,getComputedStyle(el)[p]]));
  const fc=document.getElementById('fcSpeed'),play=document.getElementById('fcPlay');
  return {forecast:styles(fc),satellite:styles(sat.speedButton),adjacent:play.nextElementSibling===fc,gap:fc.getBoundingClientRect().left-play.getBoundingClientRect().right};
 });
 assert.equal(buttonStyle.adjacent,true);assert.ok(buttonStyle.gap>=0&&buttonStyle.gap<=10);
 assert.deepEqual(buttonStyle.forecast,{...buttonStyle.satellite,fontSize:'11px'},'Mesmo aspeto, à exceção da letra compacta do novo painel');
 for(const value of [1,1.5,2,.5]){
  await forecastSpeed.click();assert.equal(await forecastSpeed.innerText(),'Velocidade: '+value+'×');
  assert.equal(await page.evaluate(()=>sat.speeds[sat.speedIndex]),1,'Velocidades independentes');
 }
 await page.locator('#mfCategory-precipitation').click();
 if(await page.locator('#mapControlsPanel').isHidden())await page.locator('#mfCategory-observations').click();
 console.log('FORECAST SPEED UI desktop',JSON.stringify(buttonStyle));
 const visButton=page.getByRole('checkbox',{name:'VIS / GeoColour',exact:true});
 assert.equal(await visButton.count(),1);
 assert.equal(await visButton.isChecked(),true);
 assert.equal(await page.getByRole('checkbox',{name:'RGB Fog',exact:true}).count(),1);
 await page.getByRole('checkbox',{name:'Radar',exact:true}).check();
 await page.waitForFunction(()=>{const slider=document.querySelector('#mfUnifiedSlider');return slider&&!slider.disabled&&Number(slider.max)>=1;},{timeout:15000});
 // Esperar a conclusão de ambas as consultas e da transição inicial;
 // caso contrário refreshTimeline pode repor o último prazo durante o teste.
 await page.waitForFunction(()=>sat.satKnown && sat.radarFrames.length>0 && !sat.transition,{timeout:15000});
 await page.waitForTimeout(400);
 // Desktop: navegar com setas do teclado, sem mostrar controlos flutuantes.
 await togglePanel.click();
 assert.equal(await page.locator('#mapMiniTimeline').isHidden(),true);
 const miniStarting=await page.evaluate(()=>sat.index);
 await togglePanel.focus();
 await page.keyboard.press('ArrowLeft');
 assert.equal(await page.evaluate(()=>sat.index),Math.max(0,miniStarting-1),'Teclado deve recuar com painel recolhido');
 await page.keyboard.press('ArrowRight');
 assert.equal(await page.evaluate(()=>sat.index),miniStarting,'Teclado deve avançar com painel recolhido');
 await togglePanel.click();
 const mapTimeline=page.locator('#mfUnifiedSlider');
 await auditTimelineHover(await page.evaluate(()=>sat.timeline.slice()),'Satellite/radar');
 await mapTimeline.fill('0');
 await page.locator('#showLegends').focus();
 await page.keyboard.press('Home');
 await page.waitForFunction(()=>document.querySelector('#mfUnifiedSlider').value==='0');
 const keyboardState=await page.evaluate(()=>{
  const range=document.querySelector('#mfUnifiedSlider');
  const p=document.querySelector('#satTools');
  return {value:range.value,max:range.max,disabled:range.disabled,
    rangeVisible:getComputedStyle(range).display,hostVisible:getComputedStyle(p).display,
    focused:document.activeElement?.id,scriptPresent:!!document.querySelector('script[src="./meteofox_keyboard.js"]')};
 });
 assert.equal(await mapTimeline.inputValue(),'0','Mapa Home deve selecionar a primeira imagem: '+JSON.stringify(keyboardState));
 await page.keyboard.press('ArrowRight');
 await page.waitForFunction(()=>document.querySelector('#mfUnifiedSlider').value==='1');
 assert.equal(await mapTimeline.inputValue(),'1','Mapa com radar/Meteosat deve navegar pelo teclado sem cursor focado');

 // Sample every animation frame, including tile opacity and actual coverage.
 await page.waitForFunction(()=>!sat.transition);
 assert.equal(await page.evaluate(()=>sat.nearestSat(sat.timeline[sat.index])),null,'O segundo instante OPERA não tem imagem Meteosat compatível');
 assert.equal(await page.evaluate(()=>!!sat.satLayer),false,'Um instante exclusivo do radar não deve mostrar uma imagem Meteosat antiga');
 const audit=await page.evaluate(async()=>{
  const results=[];
  for(const mode of ['geo','fog']){
   await sat.setSatellite(true,mode);
   if(sat.archiveFrames?.size!==2)throw Error('O ensaio deve ter dois fotogramas antigos válidos');
   if(sat.satTimes.length!==5||sat.satTimes.some((t,i)=>i>0&&t-sat.satTimes[i-1]!==600000))
    throw Error('A sequência recente não pode incluir arquivo antigo: '+mode+' '+JSON.stringify(sat.satTimes));
   sat.satOpacitySlider.value='100';
   sat.satOpacitySlider.dispatchEvent(new Event('input',{bubbles:true}));
   // setSatellite resolves after scheduling refreshTimeline, not after tile commit.
   const deadline=performance.now()+25000;
   while((sat.transition||!sat.satLayer||sat.satRenderedMode!==mode)&&performance.now()<deadline)
    await new Promise(resolve=>setTimeout(resolve,25));
   if(sat.transition||!sat.satLayer||sat.satRenderedMode!==mode)throw Error('Missing initial '+mode+' after waiting for committed frame');
   sat.satOpacitySlider.value='100';
   sat.satOpacitySlider.dispatchEvent(new Event('input',{bubbles:true}));
   const coverage=()=>{
    const l=sat.satLayer,c=l?.getContainer();
    if(!c?.isConnected||getComputedStyle(c).visibility==='hidden')return [];
    const opacity=Number(getComputedStyle(c).opacity);
    return Object.values(l._tiles||{}).filter(t=>t.current&&t.loaded&&t.el instanceof HTMLCanvasElement&&t.el.isConnected&&t.el.width>0&&t.el.height>0).map(t=>opacity*Number(getComputedStyle(t.el).opacity));
   };
   const settleDeadline=performance.now()+5000;
   while(performance.now()<settleDeadline){
    const values=coverage();
    if(values.length&&values.every(v=>v>=.99))break;
    await new Promise(resolve=>requestAnimationFrame(resolve));
   }
   if(!coverage().length||!coverage().every(v=>v>=.99))throw Error('Initial opacity did not settle: '+mode+' '+JSON.stringify(coverage()));
   const paired=sat.timeline.map((time,i)=>({time,i})).filter(({time})=>sat.nearestSat(time)!==null);
   if(paired.length!==5)throw Error('Esperados cinco instantes Meteosat para '+mode);
   for(const {i} of paired.slice(0,4)){
    let running=true,blank=0,samples=0,dimmed=0;const diagnostics=[];
    const start=performance.now();
    const sample=()=>{
     if(!running)return;
     samples++;
     const layers=[sat.satLayer,...(sat.transition?.layers||[])].filter(Boolean);
     const visible=layers.some(l=>{
      if(!l.wmsParams)return false;
      const c=l.getContainer();if(!c||!c.isConnected)return false;
      const style=getComputedStyle(c);
      if(style.visibility==='hidden'||Number(style.opacity)<.99)return false;
      return Object.values(l._tiles||{}).some(t=>t.current&&t.loaded&&t.el instanceof HTMLCanvasElement&&t.el.width>0&&t.el.height>0&&t.el.isConnected&&Number(getComputedStyle(t.el).opacity)>.99);
     });
     const values=coverage();
     if(!values.some(v=>v>0))blank++;
     if(!visible||values.some(v=>v<.99)){dimmed++;if(diagnostics.length<3)diagnostics.push({opacity:sat.satOpacity,layers:layers.map(l=>{const c=l.getContainer();return {mode:l.meteofoxMode,opacity:c&&getComputedStyle(c).opacity,visibility:c&&getComputedStyle(c).visibility,tiles:Object.values(l._tiles||{}).map(t=>({current:t.current,loaded:!!t.loaded,tag:t.el?.tagName,connected:t.el?.isConnected,opacity:t.el&&getComputedStyle(t.el).opacity}))};})});}
     requestAnimationFrame(sample);
    };
    sample();
    const ok=await sat.select(i);
    sample();running=false;
    results.push({mode,i,ok,blank,samples,dimmed,diagnostics,ms:Math.round(performance.now()-start),time:sat.satRenderedTime,requested:sat.nearestSat(sat.timeline[i]),layer:sat.satLayer?.wmsParams?.layers,wmsTime:Date.parse(sat.satLayer?.wmsParams?.time)});
   }
  }
  return results;
 });
 console.log('SATELLITE FRAME AUDIT',JSON.stringify(audit));
 for(const r of audit){
  assert.equal(r.ok,true,JSON.stringify(r));
  assert.ok(r.samples>0,'No render samples: '+JSON.stringify(r));
  assert.equal(r.blank,0,'Blank render sample: '+JSON.stringify(r));
  assert.equal(r.dimmed,0,'Opacity instability after initial settling: '+JSON.stringify(r));
  assert.equal(r.time,r.requested);
  assert.equal(r.wmsTime,r.requested);
  assert.equal(r.layer,r.mode==='fog'?'mtg_fd:rgb_fog':'mtg_fd:rgb_geocolour');
 }
 await page.evaluate(()=>sat.setSatellite(true,'geo'));
 await page.waitForFunction(()=>sat.satKnown&&sat.radarFrames.length&&sat.timeline.some(t=>sat.nearestSat(t)!==null&&sat.rainViewerAt(t)));
 assert.equal(await page.evaluate(()=>sat.select(sat.timeline.findLastIndex(t=>sat.nearestSat(t)!==null&&sat.rainViewerAt(t)))),true);
 await page.waitForFunction(()=>sat.satLayer?.meteofoxViewportReady?.()&&sat.radarLayer?.meteofoxViewportReady?.()&&!sat.transition);
 // Slow replacement tiles exercise the actual painted level, not merely
 // presence of the layer in Leaflet. The previous centred coverage must not
 // dim or vanish while the final zoom level loads.
 const delayedWeather=async r=>{await new Promise(resolve=>setTimeout(resolve,450));return respondPNG(r);};
 await page.route(/tilecache\.rainviewer\.com/,delayedWeather);
 await page.route(/view\.eumetsat\.int/,delayedWeather);
 const beforeZoom=await page.evaluate(()=>appMap.getZoom());
 const weatherZoom=await page.evaluate(async()=>{
  const results=[];
  for(const delta of [1,1,-1,-1]){
   const oldTime=sat.satRenderedTime,radarTime=sat.radarRenderedTime;
   const start=performance.now(),goal=appMap.getZoom()+delta;
   appMap.setZoom(goal,{animate:true});
   let samples=0,blank=0,overlap=0,wrongTime=0;const diagnostic=[];
   while(performance.now()-start<5500){
    await new Promise(resolve=>requestAnimationFrame(resolve));samples++;
    const center=appMap.getContainer().getBoundingClientRect(),x=center.x+center.width/2,y=center.y+center.height/2;
    for(const layer of [sat.satLayer,sat.radarLayer]){
     const levels=Object.values(layer._levels).filter(l=>Number(getComputedStyle(l.el).opacity)>0&&l.el.querySelector('.leaflet-tile-loaded'));
     if(levels.length!==1)overlap++;
     const covered=levels.some(l=>[...l.el.querySelectorAll('.leaflet-tile-loaded')].some(tile=>{
      const r=tile.getBoundingClientRect(),style=getComputedStyle(tile);
      return r.left<=x+1&&r.right>=x-1&&r.top<=y+1&&r.bottom>=y-1&&Number(style.opacity)>.99&&style.visibility!=='hidden';
     }));
     if(!covered)blank++;
     if((!covered||levels.length!==1)&&diagnostic.length<6)diagnostic.push({mode:layer.meteofoxMode||'radar',animating:appMap._animatingZoom,zoom:appMap.getZoom(),target:layer._tileZoom,levels:Object.values(layer._levels).map(l=>({zoom:l.zoom,opacity:getComputedStyle(l.el).opacity,loaded:l.el.querySelectorAll('.leaflet-tile-loaded').length,transform:getComputedStyle(l.el).transform})),center:[x,y],rects:levels.flatMap(l=>[...l.el.querySelectorAll('.leaflet-tile-loaded')].slice(0,4).map(t=>{const r=t.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom,getComputedStyle(t).opacity,getComputedStyle(t).visibility]}))});
    }
    if(sat.satRenderedTime!==oldTime||sat.radarRenderedTime!==radarTime)wrongTime++;
    if(samples>8&&appMap.getZoom()===goal&&!appMap._animatingZoom&&sat.satLayer.meteofoxViewportReady()&&sat.radarLayer.meteofoxViewportReady())break;
   }
   results.push({goal,zoom:appMap.getZoom(),samples,blank,overlap,wrongTime,diagnostic,ready:sat.satLayer.meteofoxViewportReady()&&sat.radarLayer.meteofoxViewportReady()});
  }
  return results;
 });
 console.log('WEATHER ZOOM AUDIT',JSON.stringify(weatherZoom));
 for(const sample of weatherZoom){
  assert.equal(sample.zoom,sample.goal);assert.equal(sample.ready,true,JSON.stringify(sample));
  assert.equal(sample.blank,0,'Sem falhas de imagem no centro: '+JSON.stringify(sample));
  assert.equal(sample.overlap,0,'Não sobrepor níveis do mesmo produto: '+JSON.stringify(sample));
  assert.equal(sample.wrongTime,0,'Validade não muda com zoom');
 }
 await page.unroute(/tilecache\.rainviewer\.com/,delayedWeather);
 await page.unroute(/view\.eumetsat\.int/,delayedWeather);
 const afterZoom=await page.evaluate(()=>({
  zoom:appMap.getZoom(),satOn:sat.satOn,radarOn:sat.radarOn,
  satVisible:!!sat.satLayer&&appMap.hasLayer(sat.satLayer),
  radarVisible:!!sat.radarLayer&&appMap.hasLayer(sat.radarLayer),
  buffer:sat.satLayer?.options.keepBuffer,
  zoomUpdate:sat.satLayer?.options.updateWhenZooming
 }));
 assert.equal(afterZoom.zoom,beforeZoom);
 assert.equal(afterZoom.satOn,true);
 assert.equal(afterZoom.radarOn,true);
 assert.ok(afterZoom.satVisible&&afterZoom.radarVisible);
 assert.equal(afterZoom.buffer,0,'Não aumentar o buffer de mosaicos');
 assert.equal(afterZoom.zoomUpdate,false,'Pedir apenas a resolução final durante o gesto');
 // Test the actual Play button: cursor and both layers advance together.
 // The next frame is staged while the present one remains visible.
 const weatherPlay=await page.evaluate(async()=>{
  const paired=sat.timeline.map((t,i)=>({t,i})).filter(({t})=>sat.nearestSat(t)!==null&&sat.rainViewerAt(t));
  const first=paired[0].i;
  if(!await sat.select(first))throw Error('Initial frame unavailable');
  const start=performance.now(),commits=[];let last=first,previous=start,blank=0,wrongTime=0;
  sat.togglePlay();
  while(commits.length<3&&performance.now()-start<8000&&sat.playing){
   await new Promise(resolve=>requestAnimationFrame(resolve));
   if(!sat.satLayer||!sat.radarLayer||!appMap.hasLayer(sat.satLayer)||!appMap.hasLayer(sat.radarLayer))blank++;
   const t=sat.timeline[sat.index],rad=sat.rainViewerAt(t);
   if(sat.satRenderedTime!==sat.nearestSat(t)||sat.radarRenderedTime!==rad?.time*1000||+sat.slider.value!==sat.index||
      +document.getElementById('mfUnifiedSlider').value!==sat.index||document.getElementById('mfUnifiedStamp').textContent!==mfCompactUTC(sat.renderedTimelineTime,true))wrongTime++;
   if(sat.index!==last){const now=performance.now();commits.push({index:sat.index,expected:(last+1)%sat.timeline.length,ms:Math.round(now-previous)});last=sat.index;previous=now;}
  }
  sat.stop();
  const stopped=sat.index;await new Promise(r=>setTimeout(r,500));
  return {commits,blank,wrongTime,stopped,after:sat.index};
 });
 console.log('WEATHER PLAY AUDIT',JSON.stringify(weatherPlay));
 assert.equal(weatherPlay.commits.length,3,JSON.stringify(weatherPlay));
 assert.equal(weatherPlay.blank,0);assert.equal(weatherPlay.wrongTime,0);
 assert.equal(weatherPlay.stopped,weatherPlay.after,'Pausar cancela o próximo fotograma');
 for(const f of weatherPlay.commits){assert.equal(f.index,f.expected);assert.ok(f.ms>=255,JSON.stringify(f));}
 assert.ok(weatherPlay.commits.map(x=>x.ms).sort((a,b)=>a-b)[1]<500,'Sem atraso adicional de 500 ms: '+JSON.stringify(weatherPlay));
 // Delay the next radar load beyond 300 ms: previous image and time remain,
 // then swap immediately, without an extra 300 ms after the response.
 await page.route(/tilecache\.rainviewer\.com/,delayedWeather);
 const slow=await page.evaluate(async()=>{
  const first=sat.timeline.findIndex(t=>sat.nearestSat(t)!==null&&sat.rainViewerAt(t));
  const next=sat.rainViewerAt(sat.timeline[first+1]);next.path+='/slow-play-fixture';
  await sat.select(first);
  const old=sat.satRenderedTime,start=performance.now();
  sat.togglePlay();await new Promise(r=>setTimeout(r,320));
  const held=sat.index===first&&sat.satRenderedTime===old&&!!sat.radarLayer;
  while(sat.index===first&&performance.now()-start<5000)await new Promise(r=>requestAnimationFrame(r));
  const elapsed=Math.round(performance.now()-start);sat.stop();
  return {held,elapsed,advanced:sat.index===first+1};
 });
 await page.unroute(/tilecache\.rainviewer\.com/,delayedWeather);
 console.log('WEATHER PLAY DELAY',JSON.stringify(slow));
 assert.ok(slow.held&&slow.advanced,JSON.stringify(slow));assert.ok(slow.elapsed>=400&&slow.elapsed<1300,JSON.stringify(slow));
 // The visible range input follows the finger immediately; during a slow
 // backwards seek the UTC label and radar/satellite remain on the committed
 // image. Two intermediate requests are superseded by the latest one.
 await page.route(/tilecache\.rainviewer\.com/,delayedWeather);
 const manualCursor=await page.evaluate(async()=>{
  const paired=sat.timeline.map((t,i)=>({t,i})).filter(({t})=>sat.nearestSat(t)!==null&&sat.rainViewerAt(t));
  const first=paired.at(-1).i,intermediate=paired.at(-2).i,target=paired.at(-3).i;
  for(const i of [intermediate,target])sat.rainViewerAt(sat.timeline[i]).path+='/slow-seek-fixture';
  await sat.select(first);
  const oldTime=sat.renderedTimelineTime,oldRadar=sat.radarLayer,oldSatellite=sat.satLayer;
  const slider=document.getElementById('mfUnifiedSlider'),stamp=document.getElementById('mfUnifiedStamp');
  const seek=i=>{slider.value=String(i);slider.dispatchEvent(new Event('input',{bubbles:true}));};
  seek(intermediate);await new Promise(r=>setTimeout(r,45));seek(target);
  let sampleCount=0,wrongLabel=0,blank=0,jumped=0;
  const start=performance.now();
  while(sat.renderedTimelineTime===oldTime&&performance.now()-start<5000){
   if(+slider.value!==target)jumped++;
   if(stamp.textContent!==mfCompactUTC(oldTime,true)+' …'||slider.getAttribute('aria-busy')!=='true')wrongLabel++;
   if(sat.radarLayer!==oldRadar||sat.satLayer!==oldSatellite||!appMap.hasLayer(oldRadar)||!appMap.hasLayer(oldSatellite))blank++;
   sampleCount++;await new Promise(r=>requestAnimationFrame(r));
  }
  const exact=sat.renderedTimelineTime===sat.timeline[target]&&+slider.value===target&&stamp.textContent===mfCompactUTC(sat.renderedTimelineTime,true)&&slider.getAttribute('aria-busy')==='false';
  return {first,target,sampleCount,wrongLabel,blank,jumped,exact};
 });
 await page.unroute(/tilecache\.rainviewer\.com/,delayedWeather);
 console.log('MANUAL OBSERVATION CURSOR AUDIT',JSON.stringify(manualCursor));
 assert.ok(manualCursor.sampleCount>3&&manualCursor.exact,JSON.stringify(manualCursor));
 assert.equal(manualCursor.wrongLabel,0);assert.equal(manualCursor.blank,0);assert.equal(manualCursor.jumped,0);
 // Cloud Type Modified uses the same scheduler, but the cached global image
 // rather than WMS tiles. One URL per exact satellite validity.
 let ocaImages=0;
 await page.route('**/oca-global-data/manifest.json*',r=>r.fulfill({json:{bounds:[[-82,-82],[82,82]],frames:[...Array.from({length:4},(_,i)=>frames[0]-(4-i)*600000),...frames].map(t=>({start:new Date(t).toISOString(),end:new Date(t+600000).toISOString(),file:new Date(t).toISOString().replace(/[-:]|\.000/g,'')+'.webp'}))},headers:{'access-control-allow-origin':'*'}}));
 await page.route('**/oca-global-data/*.webp',r=>{ocaImages++;return respondPNG(r);});
 await page.route('**/server.arcgisonline.com/**',respondPNG);
 await page.evaluate(()=>sat.setSatellite(true,'oca'));
 await page.waitForFunction(()=>sat.satLayer?.meteofoxMode==='oca'&&sat.satLayer.meteofoxViewportReady());
 const ocaPlay=await page.evaluate(async()=>{
  const first=sat.timeline.findIndex(t=>sat.nearestSat(t)!==null&&sat.rainViewerAt(t));
  await sat.select(first);sat.togglePlay();
  let last=first,commits=[],blank=0,wrongTime=0;const start=performance.now();
  while(commits.length<2&&performance.now()-start<6000&&sat.playing){
   await new Promise(r=>requestAnimationFrame(r));
   if(!sat.satLayer||!appMap.hasLayer(sat.satLayer)||sat.satLayer.meteofoxMode!=='oca')blank++;
   if(sat.satRenderedTime!==sat.nearestSat(sat.timeline[sat.index]))wrongTime++;
   if(sat.index!==last){commits.push({index:sat.index,expected:last+1});last=sat.index;}
  }
  sat.stop();return {commits,blank,wrongTime};
 });
 console.log('OCA PLAY AUDIT',JSON.stringify(ocaPlay),'image requests',ocaImages);
 assert.equal(ocaPlay.commits.length,2,JSON.stringify(ocaPlay));assert.equal(ocaPlay.blank,0);assert.equal(ocaPlay.wrongTime,0);
 for(const f of ocaPlay.commits)assert.equal(f.index,f.expected);
 assert.ok(ocaImages<=5,'Não descarregar o arquivo completo para preparar o próximo instante');
 await page.evaluate(()=>sat.setSatellite(true,'geo'));
 await page.waitForFunction(()=>sat.satLayer?.meteofoxMode==='geo'&&sat.satLayer.meteofoxViewportReady());
 // Preload de apenas um instante: não acumular mosaicos escondidos.
 await page.waitForTimeout(900);
 const prefetched=await page.evaluate(()=>({
  count:sat.prefetchSat?1:0,
  time:sat.prefetchSat?.time??null,
  matched:sat.prefetchSat? sat.nearestSat(sat.timeline[(sat.index+1)%sat.timeline.length])===sat.prefetchSat.time : true,
  currentStillVisible:!!sat.satLayer&&appMap.hasLayer(sat.satLayer)
 }));
 assert.ok(prefetched.count<=1,'Pré-carregamento limitado a um fotograma');
 assert.equal(prefetched.matched,true,'Pré-carregar apenas instante seguinte');
 assert.equal(prefetched.currentStillVisible,true,'Não ocultar o fotograma atual');
 const endText=await page.locator('#satTools .sat-clock').last().innerText();
 assert.ok(endText.includes('Z'),endText);
 console.log('PASS desktop: Produtos, 16 passos +9..+54 chuva+rajadas, independência VIS, METAR, mapa radar/Meteosat');
 // Telemóvel: cursor único, sem setas, independente da expansão.
 await page.setViewportSize({width:390,height:844});
 await togglePanel.click();
 assert.equal(await page.locator('#mapMiniTimeline').isHidden(),true);
 const unified=page.locator('#mfUnifiedSlider');
 await unified.waitFor({state:'visible'});
 await page.waitForFunction(()=>!document.querySelector('#mfUnifiedSlider').disabled);
 assert.equal(await page.locator('#mfUnifiedSource').isHidden(),true);
 await unified.fill('0');
 assert.equal(await page.evaluate(()=>sat.index),0);
 await unified.fill('1');
 assert.equal(await page.evaluate(()=>sat.index),1);
 // Touch still moves the native slider normally; no hover popup is left over.
 await unified.dispatchEvent('pointermove',{pointerType:'touch',clientX:150});
 assert.equal(await page.locator('#mfUnifiedHover').isHidden(),true);
 assert.equal(await unified.inputValue(),'1');
 await togglePanel.click();
 assert.equal(await unified.isVisible(),true);
 assert.equal(await page.locator('#mapMiniTimeline').isHidden(),true);
 await page.locator('#mfCategory-precipitation').click();
 for(const width of [390,320]){
  await page.setViewportSize({width,height:844});
  const mobileButtons=await page.evaluate(()=>{
   const p=document.getElementById('fcPlay').getBoundingClientRect(),b=document.getElementById('fcSpeed').getBoundingClientRect(),body=document.getElementById('mfForecastPlayback');
   const styles=el=>['backgroundColor','color','borderColor','borderWidth','borderRadius','fontSize','fontFamily','fontWeight','paddingTop','paddingRight','paddingBottom','paddingLeft'].map(k=>getComputedStyle(el)[k]);
   return {sameRow:Math.abs((p.top+p.bottom)/2-(b.top+b.bottom)/2)<2,gap:b.left-p.right,right:b.right,left:p.left,bodyWidth:body.clientWidth,scrollWidth:body.scrollWidth,style:JSON.stringify(styles(document.getElementById('fcSpeed')))===JSON.stringify(styles(sat.speedButton).map((value,index)=>index===5?'11px':value))};
  });
  assert.equal(mobileButtons.sameRow,true,JSON.stringify(mobileButtons));
  assert.ok(mobileButtons.gap>=0&&mobileButtons.right<=width&&mobileButtons.left>=0,JSON.stringify(mobileButtons));
  assert.ok(mobileButtons.scrollWidth<=mobileButtons.bodyWidth+3,JSON.stringify(mobileButtons));
  assert.equal(mobileButtons.style,true,JSON.stringify(mobileButtons));
 }
 await page.setViewportSize({width:390,height:844});
 await forecastSpeed.click();assert.equal(await forecastSpeed.innerText(),'Velocidade: 1×');
 assert.equal(await page.evaluate(()=>sat.speeds[sat.speedIndex]),1);
 for(let n=0;n<3;n++)await forecastSpeed.click();
 assert.equal(await forecastSpeed.innerText(),'Velocidade: 0.5×');
 await page.locator('#mfCategory-precipitation').click();
 console.log('FORECAST SPEED UI Android/320: lado a lado, tamanho/estilo iguais, sem overflow');
 await page.evaluate(async()=>{await sat.setSatellite(false);await sat.setRadar(false);});
 await page.locator('#mfUnifiedTime').waitFor({state:'hidden'});
 await page.goto('http://127.0.0.1:8765/index.html',{waitUntil:'domcontentloaded',timeout:45000});
 const mobile=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,pageWidth:document.documentElement.scrollWidth}));
 assert.ok(mobile.pageWidth<=mobile.viewport+3,'Overflow horizontal na página principal: '+JSON.stringify(mobile));
 console.log('PASS mobile 390px: página sem overflow horizontal');
 }
 if(moduleName==='thetae'){
  const steps=[9,12,15],at=step=>new Date(Date.parse(nativeCycle)+step*3600000).toISOString();
  const axis=(a,b,h)=>Array.from({length:Math.round((b-a)/h)+1},(_,i)=>+(a+i*h).toFixed(3));
  const tx=axis(-65,25,.5),ty=axis(25,65,.5),wx=axis(-49,19,.25),wy=axis(22.5,50.5,.25);
  const a=wy.map(()=>wx.map(()=>8)),v=wy.map(()=>wx.map(()=>4));
  const tg=ty.map((lat)=>tx.map(lon=>300+lon*.55+(lat-40)*.45));
  const requests=[];
  await page.route(/\/forecast_A_(thetae|gust)_(index|\d{3})\.json(?:\?.*)?$/,r=>{
   const [,kind,step]=new URL(r.request().url()).pathname.match(/forecast_A_(thetae|gust)_(index|\d{3})\.json$/);
   requests.push(kind+':'+step);
   if(step==='index')return mockJSON({run_utc:nativeCycle,frames:steps.map(h=>({step:h,valid_utc:at(h),file:'forecast_A_'+kind+'_'+String(h).padStart(3,'0')+'.json'}))})(r);
   const h=Number(step),surface=kind==='thetae'?{x:tx,y:ty,thetae:tg,resolution:.5}:{x:wx,y:wy,u:a,v,gust:wy.map(()=>wx.map(()=>35)),resolution:.25};
   return mockJSON({run_utc:nativeCycle,frame:{...surface,step:h,valid_utc:at(h)}})(r);
  });
  await page.route(/\/forecast_B_gust_index\.json(?:\?.*)?$/,r=>r.fulfill({status:404}));
  await page.route('**/data/fronts/index.json*',r=>{requests.push('isobars:index');return mockJSON({schema:2,area:'A',cycle_utc:nativeCycle,steps:[0,12,24]})(r);});
  await page.route(/\/data\/fronts\/natl_t\d{3}\.geojson(?:\?.*)?$/,r=>{
   const h=Number(r.request().url().match(/natl_t(\d{3})/)[1]);requests.push('isobars:'+h);
   return mockJSON({type:'FeatureCollection',properties:{area:'A',version:8,cycle_utc:nativeCycle,valid_utc:at(h),step_hours:h},
    features:[{type:'Feature',properties:{kind:'isobar',pressure_hpa:1012},geometry:{type:'LineString',coordinates:[[-49,35],[-20,39],[19,45]]}}]})(r);
  });
  await page.goto('http://127.0.0.1:8765/mapa.html',{waitUntil:'domcontentloaded',timeout:45000});
  await page.waitForFunction(()=>window.MeteoFoxThetae&&window.wxTime&&typeof appMap?.getZoom==='function');
  await page.evaluate(()=>appMap.setView([39,-20],5,{animate:false}));
  await page.evaluate(()=>window.wxNative('thetae'));
  const overlay=page.locator('.mf-thetae-synoptic');
  const waitFrame=async(step,isobars)=>page.waitForFunction(({valid,isobars})=>{
   const c=document.querySelector('.mf-thetae-synoptic');
   return c&&!c.hidden&&c.dataset.valid===valid&&Number(c.dataset.isobars)===isobars&&Number(c.dataset.thetaContours)>0;
  },{valid:at(step),isobars},{timeout:20000});
  const seek=async i=>page.evaluate(i=>{const e=document.getElementById('fcTime');e.value=String(i);e.dispatchEvent(new Event('input',{bubbles:true}));},i);
  await waitFrame(9,0);
  assert.ok(Number(await overlay.getAttribute('data-barbs'))>0);
  assert.equal(await overlay.evaluate(e=>e.style.opacity),'0.8');
  assert.match(await page.locator('[data-thetae-companions]').textContent(),/sem dados neste prazo/);
  assert.ok(!requests.some(r=>r==='isobars:9'));
  await seek(1);await waitFrame(12,1);
  assert.match(await page.locator('[data-thetae-companions]').textContent(),/Isóbaras: hPa/);
  const before=requests.length;
  await page.evaluate(()=>{const e=document.getElementById('fcOpacity');e.value='43';e.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await overlay.evaluate(e=>e.style.opacity),'0.43');
  assert.equal(await page.evaluate(()=>appMap.getPane('forecastMulti_thetae').querySelector('canvas').style.opacity),'0.43');
  await page.evaluate(()=>appMap.setZoom(6,{animate:false}));
  await waitFrame(12,1);assert.equal(requests.length,before,'zoom e opacidade não pedem novas grelhas');
  await seek(2);await waitFrame(15,0);
  assert.ok(!requests.some(r=>r==='isobars:15'));
  // Existing playback commits the label/raster/network companions together.
  await seek(0);await waitFrame(9,0);
  await page.evaluate(()=>document.getElementById('fcPlay').click());
  await waitFrame(12,1);
  await page.evaluate(()=>document.getElementById('fcPlay').click());
  await seek(1);await waitFrame(12,1);
  // Overlapping gust product keeps its existing renderer and native barbs.
  await page.evaluate(()=>window.wxNative('gust'));
  await page.waitForFunction(()=>document.querySelector('.mf-thetae-synoptic')?.dataset.barbs==='0'&&document.querySelector('.mf-wind-barb-symbol'));
  await page.evaluate(()=>window.wxNative('gust'));
  await page.waitForFunction(()=>Number(document.querySelector('.mf-thetae-synoptic')?.dataset.barbs)>0);
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>appMap.invalidateSize({animate:false}));
  await waitFrame(12,1);
  assert.ok(await overlay.evaluate(e=>e.width>0&&e.height>0));
  assert.equal(await overlay.evaluate(e=>e.style.opacity),'0.43');
  await page.evaluate(()=>window.wxNative('thetae'));
  await page.waitForFunction(()=>document.querySelector('.mf-thetae-synoptic')?.hidden===true&&!document.querySelector('[data-thetae-companions]'));
  console.log('Theta-E V2: exact pressure validity, native wind, 80% default opacity, zoom, Play, mobile viewport, gust coexistence PASSED',requests);
 }
 if(moduleName==='meteogram-desktop'||moduleName==='meteogram-mobile'){
  // Exercise the toolbar and the full cloud-profile dialog with deterministic
  // data. The separate graphical mode (Síntese SVG) is tested by
  // test_meteogram_simple_graph.cjs, including the real V26 source contract.
  await page.route(/\/mapa\.html(?:\?.*)?$/,async route=>{
   const response=await route.fetch();
   const body=(await response.text()).replace("window.addEventListener('pagehide',stopWindCanvas);","window.addEventListener('pagehide',stopWindCanvas);window.__mfMeteogramQA=source=>eval(source);");
   return route.fulfill({response,body});
  });
  await page.goto('http://127.0.0.1:8765/mapa.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof window.__mfMeteogramQA==='function');
  await page.evaluate(()=>window.__mfMeteogramQA('('+(()=>{
   window.__mfMeteogramCalls=[];
   const run=Date.UTC(2026,11,28,0),stamps=Array.from({length:29},(_,i)=>run+(9+i*3)*3600000);
   loadPointMeteogramProduct=async(product,point,request)=>{
    window.__mfMeteogramCalls.push({product,lat:point.lat,lng:point.lng});
    return stamps.map((stamp,i)=>{
     const values={temperature:{temperature:12+i/2},gust:{gust:30,wind:12,direction:270},rain:{rain:2,rainA:2},snow:{snow:i===3?1:0},cloud_rgb:{lcc:60,mcc:20,hcc:10},cloud_profile:{profile:[{height:0,kind:1,strength:.8,t:12,rh:99},{height:5000,kind:2,strength:.5,t:-8,rh:90},{height:45000,kind:0,strength:0,t:-55,rh:25}]}}[product];
     return {stamp,values,run,product};
    });
   };
   convectionPair=async()=>null;
   readPointVisibilityCodes=async(point,run,stamps)=>stamps.map(()=>({code:4,metres:2500,run}));
   MeteoFoxCeiling.point=async(point,stamps)=>stamps.map((_,i)=>i===1?{clear:true,run}:i===2?null:{feet:1200,run});
  }).toString()+')()'));
  const toggle=page.locator('#pointMeteogramToggle'),options=page.locator('#pointMeteogramOptions'),dialog=page.locator('.mf-point-forecast');
  await toggle.waitFor({state:'visible'});
  const openMenu=async()=>{
   await toggle.click();
   await options.waitFor({state:'visible'});
   const labels=await options.locator('button').allTextContents();
   assert.deepEqual(labels,['Meteograma simplificado','Com perfil de nuvens']);
   const bounds=await options.boundingBox(),viewport=page.viewportSize();
   assert.ok(bounds&&bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=viewport.width&&bounds.y+bounds.height<=viewport.height,'Menu fits viewport');
  };
  await openMenu();
  assert.equal(await page.evaluate(()=>window.__mfMeteogramCalls.length),0,'Opening menu does not request forecasts');
  await page.keyboard.press('Escape');
  assert.equal(await options.isHidden(),true);
  const openProfile=async()=>{
   await openMenu();
   await options.locator('[data-meteogram-mode="profile"]').click();
   assert.equal(await options.isHidden(),true);
   assert.equal(await toggle.getAttribute('aria-pressed'),'true');
   // Select the forecast point in the full profile mode.
   await page.locator('#largeMap').click({position:{x:Math.floor(page.viewportSize().width*.5),y:Math.floor(page.viewportSize().height*.64)}});
   await dialog.waitFor({state:'visible'});
   await dialog.locator('.mf-point-chart table').waitFor();
   await page.waitForFunction(()=>document.querySelector('.mf-point-visibility-row td')?.textContent!=='—');
   assert.equal(await dialog.locator('.mf-point-cloud-cut').count(),1);
   assert.equal(await dialog.locator('.mf-point-cloud-cut canvas').count(),1);
   const result=await dialog.locator('table').evaluate(t=>({
    days:[...t.querySelectorAll('thead th[scope="colgroup"]')].map(e=>e.dataset.longDate),
    hours:[...t.querySelectorAll('thead th[scope="col"]')].map(e=>e.textContent),
    rows:[...t.tBodies[0].rows].map(r=>[...r.cells].map(c=>c.textContent))
   }));
   assert.equal(result.hours.length,29);
   assert.equal(result.rows.length,7);
   assert.ok(result.rows[4].join(' ').includes('❄'),'Snow retained');
   assert.ok(result.rows[6].some(v=>v.includes('km')),'Visibility retained');
   assert.deepEqual(result.rows[5].slice(1,4),['T1200','ST','NB60%']);
   if(meteogramMobile){
    const sc=dialog.locator('.mf-point-scrollbar');
    await sc.waitFor({state:'visible'});
    await sc.evaluate(e=>{e.value=e.max;e.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.ok(await dialog.locator('.mf-point-chart').evaluate(e=>e.scrollLeft>0),'Horizontal scrolling works');
   }
   await dialog.locator('.mf-point-legend-button').click();
   const legend=dialog.locator('.mf-point-legend-dialog');
   await legend.waitFor({state:'visible'});
   assert.equal(await legend.locator('.mf-point-legend-section').count(),3);
   await legend.locator('.mf-point-legend-dismiss').click();
   await dialog.locator('.mf-point-close').click();
   await dialog.waitFor({state:'hidden'});
   return result;
  };
  await openProfile();
  const calls=await page.evaluate(()=>window.__mfMeteogramCalls);
  assert.equal(calls.length,6,'Full profile uses six IFS loaders plus GFS ceiling and visibility');
  assert.deepEqual(calls.map(c=>c.product),['temperature','gust','rain','snow','cloud_rgb','cloud_profile']);
  if(meteogramMobile){
   await page.setViewportSize({width:320,height:680});
   await toggle.waitFor({state:'visible'});
   await openMenu();await page.keyboard.press('Escape');
  }
  console.log('METEOGRAM MODE AUDIT',meteogramMobile?'Android 390/320 px':'Desktop','two menu options, full profile 29 timestamps and 7 rows, cloud profile, scroll, legend and seven product loads; simplified SVG has dedicated test');
 }
 if(moduleName==='wind'){

 await page.setViewportSize({width:1440,height:900});
 // Exercise the real map entry point with reproducible A and B grids.
 // No upstream weather requests; these are synthetic regression fixtures.
 const windNetwork=[];
 let releaseB12,startedB12,releaseB15,startedB15;
 const gateB12=new Promise(resolve=>releaseB12=resolve),requestB12=new Promise(resolve=>startedB12=resolve);
 const gateB15=new Promise(resolve=>releaseB15=resolve),requestB15=new Promise(resolve=>startedB15=resolve);
 const makeWindField=(x0,x1,y0,y1,res,step,local=false)=>{
  const axis=(a,b)=>Array.from({length:Math.round((b-a)/res)+1},(_,i)=>+(a+i*res).toFixed(3));
  const x=axis(x0,x1),y=axis(y0,y1);
  const u=y.map((lat,j)=>x.map((lon,i)=>local?-12:((i+j)%53===0?0:8+Math.sin(i/15)*8)));
  const v=y.map((lat,j)=>x.map((lon,i)=>local?4:((i+j)%53===0?0:9+Math.cos(j/12)*7)));
  return {x,y,u,v,gust:y.map(()=>x.map(()=>22)),resolution:res,step,valid_utc:new Date(Date.parse(nativeCycle)+step*3600000).toISOString()};
 };
 const fixtureA=makeWindField(-49,19,22.5,50.5,.25,9);
 const fixtureB=makeWindField(-10,-6,36.9,42.2,.1,9,true);
 await page.route(/\/forecast_[AB]_gust_(index|\d{3})\.json(?:\?.*)?$/,async r=>{
  const [,area,step]=new URL(r.request().url()).pathname.match(/forecast_([AB])_gust_(index|\d{3})\.json$/);
  windNetwork.push(area+':'+step);
  if(area==='B'&&step==='012'){startedB12();await gateB12;}
  if(area==='B'&&step==='015'){startedB15();await gateB15;}
  if(step==='index')return r.fulfill({json:{run_utc:nativeCycle,frames:[9,12,15].map(step=>({step,valid_utc:new Date(Date.parse(nativeCycle)+step*3600000).toISOString(),file:'forecast_'+area+'_gust_'+String(step).padStart(3,'0')+'.json'}))}});
  return r.fulfill({json:{run_utc:nativeCycle,frame:{...(area==='A'?fixtureA:fixtureB),step:Number(step),valid_utc:new Date(Date.parse(nativeCycle)+Number(step)*3600000).toISOString()}}});
 });
 // Register all model fixtures before opening the map: the point panel can
 // preload the shared manifest before the regional opacity tests begin.
 // Deterministic regional GFS grid (357 points, actual 3-hour loader).
 const regularGrid=Array.from({length:357},(_,i)=>[37+Math.floor(i/17)*.25,-10+(i%17)*.25]);
 const gfsFixture=gzipSync(JSON.stringify({cycle:nativeCycle,grid:regularGrid,frames:Array.from({length:54},()=>regularGrid.map(()=>1))}));
 let modelRequests=0;
 const cors={'access-control-allow-origin':'*'};
 await page.route('**/meteofox-gfs-hourly/regional.json.gz',r=>{modelRequests++;return r.fulfill({body:gfsFixture,contentType:'application/gzip',headers:cors});});
 // ICON fixture uses IC03 and a dense 0.125-degree mesh across the entire old A.
 // A complete mesh is necessary for the new coverage check; actual published IC03 has ~115k cells.
 const iconNx=545,iconNy=225,iconCount=iconNx*iconNy,icon=Buffer.alloc(12+18*iconCount*4);
 icon.writeUInt32BE(0x49433033,0);icon.writeUInt32LE(Date.parse(nativeCycle)/1000,4);icon.writeUInt32LE(iconCount,8);
 for(let i=0;i<iconCount;i++){
  icon.writeFloatLE(22.5+Math.floor(i/iconNx)/8,12+i*4);
  icon.writeFloatLE(-49+(i%iconNx)/8,12+(iconCount+i)*4);
  for(let j=2;j<18;j++)icon.writeFloatLE(3,12+(j*iconCount+i)*4);
 }
 const iconFixture=gzipSync(icon);
 await page.route('**/icon-rain-3h.bin.gz',r=>{modelRequests++;return r.fulfill({body:iconFixture,contentType:'application/gzip',headers:cors});});
 // AIFS official model manifest shape, 6h accumulation and cloud field.
 const aifsSha='a'.repeat(40),shortCycle=nativeCycle.slice(0,13)+'Z';
 const aifsEntry={status:'success',cycle:shortCycle,steps:Object.fromEntries([6,12,18].map(lead=>[String(lead),{lead_hours:lead,valid_time:new Date(Date.parse(nativeCycle)+lead*3600000).toISOString().slice(0,13)+'Z',fields:{
  precipitation_total:{status:'success',file:'rain_'+lead+'.csv',temporal:{step_type:'accum',start_step:lead-6,end_step:lead}},
  cloud_total:{status:'success',file:'cloud_'+lead+'.csv'}
 }}]))};
 // Use a same-origin fixture for the manifest and CSV endpoints. Keep the
 // production parser/loader intact and avoid depending on an external DNS,
 // GitHub API rate limit, or CORS preflight in the isolated browser test.
 let fixtureRefs=0,fixtureEntries=0,fixtureCsv=0;
 await page.route('**/meteofox_model_sources.js*',async r=>{
  const response=await r.fetch();
  const body=(await response.text())
   .replace('https://api.github.com/repos/','http://127.0.0.1:8765/__model_qa__/repos/')
   .replace('https://raw.githubusercontent.com/','http://127.0.0.1:8765/__model_qa__/raw/');
  await r.fulfill({response,body});
 });
 await page.route('**/__model_qa__/repos/**',r=>{modelRequests++;fixtureRefs++;return r.fulfill({json:[{ref:'refs/heads/meteofox-model-data-aifs_single',object:{sha:aifsSha}}],headers:cors});});
 await page.route('**/'+aifsSha+'/current/entry.json',r=>{modelRequests++;fixtureEntries++;return r.fulfill({json:aifsEntry,headers:cors});});
 await page.route('**/'+aifsSha+'/status.json',r=>r.fulfill({json:{status:'success'},headers:cors}));
 await page.route(new RegExp('/'+aifsSha+'/current/(rain|cloud)_\\d+\\.csv$'),r=>{modelRequests++;fixtureCsv++;const value=r.request().url().includes('cloud_')?65:3;return r.fulfill({body:'latitude,longitude,value\n'+regularGrid.map(([lat,lon])=>lat+','+lon+','+value).join('\n'),contentType:'text/csv',headers:cors});});

 // Insert a strictly test-local inspection hook inside the map's private
 // forecast closure. No production global or instrumentation is shipped.
 const windMapRoute='**/mapa.html';
 await page.route(windMapRoute,async route=>{
  const response=await route.fetch();
  const body=(await response.text()).replace("window.addEventListener('pagehide',stopWindCanvas);","window.addEventListener('pagehide',stopWindCanvas);window.__mfWindQA=source=>eval(source);");
  await route.fulfill({response,body});
 });
 await page.goto('http://127.0.0.1:8765/mapa.html',{waitUntil:'domcontentloaded',timeout:45000});
 await page.waitForFunction(()=>typeof appMap?.getZoom==='function'&&typeof window.__mfWindQA==='function');
 await page.evaluate(()=>appMap.setView([39,-11],7,{animate:false}));
 if(await page.locator('#animateWind').isHidden())await page.locator('#mfCategory-wind').click();
 await page.locator('#animateWind').click();
 await page.waitForFunction(()=>window.__mfWindQA('windParticles.length>20&&windRaf!==null&&!!animatedWindLocal?.u'),{timeout:20000});
 assert.deepEqual([...windNetwork].sort(),['A:009','A:index','B:009','B:index']);
 assert.equal(await page.locator('.mf-wind-canvas').count(),1);
 assert.equal(await page.locator('.mf-wind-trail').count(),0);
 assert.equal(await page.locator('.mf-wind-canvas').evaluate(e=>e.style.opacity),'0.8');
 assert.equal(await page.locator('#fcOpacity').inputValue(),'80');
 assert.equal(await page.locator('#fcOpacity').isDisabled(),false);
 await page.evaluate(()=>{const e=document.getElementById('fcOpacity');e.value='40';e.dispatchEvent(new Event('input',{bubbles:true}));});
 assert.equal(await page.locator('.mf-wind-canvas').evaluate(e=>e.style.opacity),'0.4');
 await page.evaluate(()=>{const e=document.getElementById('fcOpacity');e.value='80';e.dispatchEvent(new Event('input',{bubbles:true}));});

 const compareSource="function legacyDrawBarbs(f,local=null,trailsOnly=false){const pane=appMap.getPane('forecastBarbs')||appMap.createPane('forecastBarbs');pane.classList.toggle('mf-wind-animated',windAnimationActive);pane.style.zIndex='620';pane.style.pointerEvents='none';pane.style.setProperty('--wind-barb-opacity',String(forecastOpacity.get('gust')??1));barbs??=L.layerGroup().addTo(appMap);const occupied=[];const targetSpacing=trailsOnly?13:52;const inside=(lat,lon)=>local&&lat>=local.y[0]&&lat<=local.y.at(-1)&&lon>=local.x[0]&&lon<=local.x.at(-1);for(const field of [local,f].filter(Boolean)){const x=field.x,y=field.y;const spacing=Math.max(1,Math.ceil(targetSpacing/Math.max(1,Math.abs(appMap.latLngToContainerPoint([y[0],x[1]]).x-appMap.latLngToContainerPoint([y[0],x[0]]).x))));const bounds=appMap.getBounds().pad(.1);const first=(a,min)=>{const i=a.findIndex(v=>v>=min);return i<0?a.length:Math.ceil(i/spacing)*spacing;};for(let j=first(y,bounds.getSouth());j<y.length&&y[j]<=bounds.getNorth();j+=spacing)for(let i=first(x,bounds.getWest());i<x.length&&x[i]<=bounds.getEast();i+=spacing){if(field===f&&inside(y[j],x[i]))continue;const u=field.u?.[j]?.[i],v=field.v?.[j]?.[i];if(!Number.isFinite(u)||!Number.isFinite(v))continue;const pt=appMap.latLngToContainerPoint([y[j],x[i]]);const speed=Math.hypot(u,v);\nif(trailsOnly&&speed*1.9438444924406<2.5)continue;\nconst trailStyle=trailsOnly?windTrailStyle(speed):null;\nconst minimumSpacing=trailStyle?.spacing??40;\nif(occupied.some(({point,spacing})=>point.distanceTo(pt)<(spacing+minimumSpacing)/2))continue;\noccupied.push({point:pt,spacing:minimumSpacing});let k=Math.round(speed*1.9438444924406/5)*5;const angle=Math.atan2(-u,-v)*180/Math.PI;const calm=k===0;let paths=calm?'<circle cx=\"0\" cy=\"0\" r=\"3\" fill=\"none\"/>':'<path d=\"M0 0V-25\"/>';let p=-25;while(k>=50){paths+='<path d=\"M0 '+p+' L10 '+(p+4)+' L0 '+(p+8)+' Z\" fill=\"#172B3D\"/>';p+=8;k-=50;}while(k>=10){paths+='<path d=\"M0 '+p+' l10 -4\"/>';p+=4;k-=10;}if(k===5){if(p===-25)p+=4;paths+='<path d=\"M0 '+p+' l5 -2\"/>';}const showBarb=!trailsOnly;\nif(!showBarb&&calm)continue;\nconst barb=showBarb?'<g class=\"mf-wind-barb-symbol\" transform=\"rotate('+angle+')\" stroke=\"#172B3D\" stroke-width=\"1.6\" fill=\"none\" stroke-linecap=\"round\">'+paths+'</g>':'';\nlet trail='';\nif(trailsOnly&&!calm){\n const dx=u/speed,dy=-v/speed,offset=selectedProducts.has('gust')?7:0;\n const x0=-dy*offset,y0=dx*offset;\n const duration=trailStyle.duration;\n const delay=-duration*((i*17+j*31)%23)/23;\n const tailSegments=[[-10,-7,.16],[-7,-4,.36],[-4,-1,.64],[-1,3,1]];\n const lines=tailSegments.map(([start,end,opacity])=>\n  '<line x1=\"'+(x0+dx*start).toFixed(2)+'\" y1=\"'+(y0+dy*start).toFixed(2)+\n  '\" x2=\"'+(x0+dx*end).toFixed(2)+'\" y2=\"'+(y0+dy*end).toFixed(2)+'\" opacity=\"'+opacity+'\"/>'\n ).join('');\n trail='<g class=\"mf-wind-trail\" style=\"'+(trailStyle.color?'--wind-color:'+trailStyle.color+';':'')+'--wind-x:'+(dx*15).toFixed(2)+'px;--wind-y:'+(dy*15).toFixed(2)+'px;--wind-duration:'+duration+'s;--wind-delay:'+delay+'s\" stroke-linecap=\"round\" stroke-width=\"1.4\">'+lines+'</g>';\n}\nconst svg='<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"64\" height=\"64\" viewBox=\"-32 -32 64 64\">'+barb+trail+'</svg>';L.marker([y[j],x[i]],{pane:'forecastBarbs',interactive:false,keyboard:false,icon:L.divIcon({className:'mf-wind-barb',html:svg,iconSize:[64,64],iconAnchor:[32,32]})}).addTo(barbs);}}}\n";
 const compareCSS=".mf-wind-trail{display:none;stroke:var(--wind-color,#000)}\n#largeMap:is([data-base-map=\"blueMarble\"],[data-base-map=\"worldImagery\"]) .mf-wind-trail{stroke:var(--wind-color,#8ddcff)}\n.mf-wind-animated .mf-wind-trail{display:inline;animation:mf-wind-flow var(--wind-duration) linear var(--wind-delay) infinite}\n@keyframes mf-wind-flow{\n 0%{transform:translate(0,0);opacity:0}\n 18%,72%{opacity:.9}\n 100%{transform:translate(var(--wind-x),var(--wind-y));opacity:0}\n}\n";
 const v1SampleSource="function sampleWindTrails(f,local,size){\n const mobile=matchMedia('(pointer:coarse)').matches||size.x<=720;\n const limit=mobile?480:1000;\n const factor=Math.max(1,Math.sqrt(size.x*size.y/(limit*400)));\n const targetSpacing=13*factor, bucketSize=48*factor, buckets=new Map(), samples=[];\n const bounds=appMap.getBounds().pad(.1);\n const offset=selectedProducts.has('gust')?7:0;\n const inside=(lat,lon)=>local&&lat>=local.y[0]&&lat<=local.y.at(-1)&&lon>=local.x[0]&&lon<=local.x.at(-1);\n for(const field of [local,f].filter(Boolean)){\n  const {x,y}=field;\n  if(!x||!y||x.length<2||y.length<2)continue;\n  const spacing=Math.max(1,Math.ceil(targetSpacing/Math.max(1,Math.abs(appMap.latLngToContainerPoint([y[0],x[1]]).x-appMap.latLngToContainerPoint([y[0],x[0]]).x))));\n  const first=(a,min)=>{const i=a.findIndex(v=>v>=min);return i<0?a.length:Math.ceil(i/spacing)*spacing;};\n  for(let j=first(y,bounds.getSouth());j<y.length&&y[j]<=bounds.getNorth();j+=spacing)\n   for(let i=first(x,bounds.getWest());i<x.length&&x[i]<=bounds.getEast();i+=spacing){\n    if(field===f&&inside(y[j],x[i]))continue;\n    const u=field.u?.[j]?.[i],v=field.v?.[j]?.[i];\n    if(!Number.isFinite(u)||!Number.isFinite(v))continue;\n    const speed=Math.hypot(u,v);\n    if(speed*1.9438444924406<2.5)continue;\n    const point=appMap.latLngToContainerPoint([y[j],x[i]]);\n    if(point.x < -40||point.y < -40||point.x>size.x+40||point.y>size.y+40)continue;\n    const style=windTrailStyle(speed), minimum=style.spacing*factor;\n    const bx=Math.floor(point.x/bucketSize),by=Math.floor(point.y/bucketSize);\n    let collision=false;\n    for(let b=by-1;b<=by+1&&!collision;b++)for(let a=bx-1;a<=bx+1&&!collision;a++)\n     for(const other of buckets.get(a+','+b)||[]){\n      const r=(minimum+other.spacing)/2,dx=point.x-other.px,dy=point.y-other.py;\n      if(dx*dx+dy*dy<r*r){collision=true;break;}\n     }\n    if(collision)continue;\n    const dx=u/speed,dy=-v/speed,particle={px:point.x,py:point.y,spacing:minimum,\n      x:point.x-dy*offset,y:point.y+dx*offset,dx,dy,color:style.color,\n      duration:style.duration*1000,phase:((i*17+j*31)%23)/23};\n    const key=bx+','+by;\n    if(!buckets.has(key))buckets.set(key,[]);\n    buckets.get(key).push(particle);samples.push(particle);\n   }\n }\n // If an unusually dense viewport hits the cap, sample uniformly instead of\n // dropping one geographical edge or the regional field.\n return samples.length<=limit?samples:Array.from({length:limit},(_,i)=>samples[Math.floor(i*samples.length/limit)]);\n}\n";
 const compare=async label=>await page.evaluate(args=>window.__mfWindQA('('+ (async({label,compareSource,compareCSS,v1SampleSource})=>{
  const frames=async()=>{
   let last=null,start=null,intervals=[];
   await new Promise(resolve=>{const f=t=>{if(start===null)start=t;if(last!==null)intervals.push(t-last);last=t;if(t-start<1400)requestAnimationFrame(f);else resolve();};requestAnimationFrame(f);});
   intervals.sort((a,b)=>a-b);
   return {fps:Math.round(1000/(intervals.reduce((a,b)=>a+b,0)/intervals.length)),p95:Math.round(intervals[Math.floor(intervals.length*.95)])};
  };
  const measure=()=>performance.now();
  // Same actual fields, map, viewport and browser; compare old SVG renderer.
  const newerCount=windParticles.length,newerNodes=document.querySelectorAll('.mf-wind-canvas').length;
  const motion=windParticles.every(p=>Number.isFinite(p.dx)&&Number.isFinite(p.dy)&&Math.abs(Math.hypot(p.dx,p.dy)-1)<1e-8);
  const local=windParticles.filter(p=>p.dx<0);
  const validLocal=local.length>0&&local.every(p=>p.dy<0);
  const pixels=windCanvas.width*windCanvas.height,strokeWidth=windContext.lineWidth;
  const expectedSpeed=windTrailDistance/15;
  const fresh=await frames();
  const drawnCount=windRenderParticles.length,budget=windRenderFraction,phaseCount=new Set(windParticles.map(p=>p.phase)).size;
  const phaseMotion=windParticles.every(p=>p.times.every((t,i)=>i===0||t>p.times[i-1])&&p.duration>0);
  // Compare to the published Canvas V1 on the same viewport and throttle.
  // Both painters use the same canvas and source U/V grids, never extra requests.
  if(windRaf!==null)cancelAnimationFrame(windRaf);windRaf=null;
  const v1Sampler=eval('('+v1SampleSource+')'),size=appMap.getSize();
  const t1=measure(),v1Particles=v1Sampler(animatedWindFrame,animatedWindLocal,size),v1Build=measure()-t1;
  const v1Ctx=windContext;v1Ctx.lineWidth=1.4;
  let v1Raf=null;
  const paintV1=now=>{
   v1Ctx.clearRect(0,0,size.x+1,size.y+1);
   const base=appMap.getContainer().dataset.baseMap,fallback=base==='blueMarble'||base==='worldImagery'?'#8ddcff':'#000';
   for(const p of v1Particles){
    const phase=(now/p.duration+p.phase)%1,distance=26*phase,opacity=.9*Math.min(1,phase/.18,(1-phase)/.28);
    const x=p.x+p.dx*distance,y=p.y+p.dy*distance;v1Ctx.strokeStyle=p.color||fallback;
    for(const [start,end,fade] of [[-10,-7,.16],[-7,-4,.36],[-4,-1,.64],[-1,3,1]]){
     v1Ctx.globalAlpha=opacity*fade;v1Ctx.beginPath();v1Ctx.moveTo(x+p.dx*start,y+p.dy*start);v1Ctx.lineTo(x+p.dx*end,y+p.dy*end);v1Ctx.stroke();
    }
   }
   v1Ctx.globalAlpha=1;v1Raf=requestAnimationFrame(paintV1);
  };
  v1Raf=requestAnimationFrame(paintV1);const v1=await frames();cancelAnimationFrame(v1Raf);
  const t2=measure();const candidate=sampleWindTrails(animatedWindFrame,animatedWindLocal,size);const v2Build=measure()-t2;
  const sampleFlow=(x,y)=>{const u=2,v=1+x/30,speed=Math.hypot(u,v);return {dx:u/speed,dy:-v/speed,speed};};
  const curve=windFlowPath(0,0,sampleFlow(0,0),sampleFlow);
  const flat=windFlowPath(0,0,{dx:1,dy:0,speed:5},()=>({dx:1,dy:0,speed:5}));
  const actualCurvature=curve.path.some(p=>Math.abs(p.y+.5*p.x)>1);
  const uniformStraight=flat.path.every(p=>Math.abs(p.y)<1e-8);
  // The chosen silhouette is the original tapered V1 streak, not an arrow.
  const strokes=[],commands=[];
  const mock={globalAlpha:1,beginPath(){commands.length=0;},moveTo(x,y){commands.push(['M',x,y]);},lineTo(x,y){commands.push(['L',x,y]);},stroke(){strokes.push({alpha:this.globalAlpha,commands:commands.map(x=>[...x])});}};
  paintWindParticles(mock,[{...flat,phase:0,offsetX:0,offsetY:0,color:'#8ddcff'}],flat.duration*.5,'#8ddcff');
  const originalSilhouette=strokes.length===4&&strokes.every((s,i)=>s.commands.length===2&&s.commands[0][0]==='M'&&s.commands[1][0]==='L'&&Math.abs(s.alpha/strokes[3].alpha-[.16,.36,.64,1][i])<1e-8)&&
   Math.abs(strokes[3].commands[1][1]-strokes[0].commands[0][1]-20)<1e-8;

  stopWindCanvas();
  const style=document.createElement('style');style.textContent=compareCSS;document.head.append(style);
  const legacy=eval('('+compareSource+')');
  const start=measure();
  legacy(animatedWindFrame,animatedWindLocal,true);
  const oldNodes=document.querySelectorAll('.mf-wind-trail').length;
  const oldBuild=measure()-start;
  const previous=await frames();
  if(barbs){appMap.removeLayer(barbs);barbs=null;}
  style.remove();appMap.getPane('forecastBarbs').classList.remove('mf-wind-animated');
  const t=measure();refreshWindCanvas();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const newReady=measure()-t;
  return {label,newerCount,drawnCount,budget,phaseCount,phaseMotion,newerNodes,oldNodes,oldBuild:Math.round(oldBuild),newReady:Math.round(newReady),fresh,previous,v1,v1Count:v1Particles.length,v1Build:Math.round(v1Build),v2Build:Math.round(v2Build),candidateCount:candidate.length,actualCurvature,uniformStraight,originalSilhouette,pixels,strokeWidth,motion,validLocal,expectedSpeed};
 }).toString()+')')(args),{label,compareSource,compareCSS,v1SampleSource});
 const desktopWind=await compare('desktop');
 console.log('WIND CANVAS BENCHMARK',JSON.stringify(desktopWind));
 assert.ok(desktopWind.newerCount>20&&desktopWind.newerCount<=1200);
 assert.ok(desktopWind.oldNodes>20&&desktopWind.newerNodes===1&&desktopWind.motion&&desktopWind.validLocal);
 assert.ok(desktopWind.pixels<=3002000&&desktopWind.expectedSpeed>1.7);
 assert.ok(desktopWind.actualCurvature&&desktopWind.uniformStraight&&desktopWind.originalSilhouette&&Math.abs(desktopWind.strokeWidth-2.2)<1e-6&&desktopWind.phaseMotion&&desktopWind.phaseCount>23);
 assert.ok(desktopWind.drawnCount>desktopWind.v1Count,'Densidade superior à V1 desktop: '+JSON.stringify(desktopWind));
 assert.ok(desktopWind.fresh.fps>=desktopWind.v1.fps*.9&&desktopWind.fresh.p95<=Math.max(33,desktopWind.v1.p95*1.25),'Sem regressão significativa desktop: '+JSON.stringify(desktopWind));
 // Mobile viewport + real Chromium touch emulation and reduced CPU.
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:3});
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>appMap.setView([39,-9],8,{animate:false}));
 await page.waitForFunction(()=>window.__mfWindQA("windCanvas?.style.width==='390px'&&windParticles.length>20"));
 const mobileWind=await compare('Android emulado, CPU 3x');
 console.log('WIND CANVAS BENCHMARK',JSON.stringify(mobileWind));
 assert.ok(mobileWind.newerCount>20&&mobileWind.newerCount<=576&&mobileWind.newerNodes===1);
 assert.ok(mobileWind.oldNodes>20&&mobileWind.motion&&mobileWind.validLocal);
 assert.ok(mobileWind.pixels<=3002000&&mobileWind.fresh.fps>=20,'Canvas frames sustain useful rate: '+JSON.stringify(mobileWind));
 assert.ok(mobileWind.actualCurvature&&mobileWind.uniformStraight&&mobileWind.originalSilhouette&&Math.abs(mobileWind.strokeWidth-2.2)<1e-6&&mobileWind.phaseMotion&&mobileWind.phaseCount>23);
 assert.ok(mobileWind.drawnCount>mobileWind.v1Count,'Densidade superior à V1 mobile: '+JSON.stringify(mobileWind));
 assert.ok(mobileWind.fresh.fps>=mobileWind.v1.fps*.9&&mobileWind.fresh.p95<=Math.max(33,mobileWind.v1.p95*1.25),'Sem regressão significativa Android: '+JSON.stringify(mobileWind));
 // Verify a real rendered pixel changes, and viewport stays aligned after panning.
 const changed=await page.evaluate(()=>window.__mfWindQA('('+ (async()=>{
  const canvas=windCanvas;const pixels=()=>canvas.toDataURL();
  const before=pixels();await new Promise(r=>setTimeout(r,150));return before!==pixels();
 }).toString()+')')());
 assert.ok(changed,'Canvas displays moving wind trails');
 const mobileZoom=await page.evaluate(()=>window.__mfWindQA('('+ (async()=>{
  const old=windCanvas,original=appMap.getZoom();let blanks=0;
  for(const offset of [.25,.5,.75,1,.75,.5,.25,0]){
   appMap.setZoomAround(L.point(195,422),original+offset,{animate:false});
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   if(windCanvas!==old||!old.isConnected||getComputedStyle(old).visibility!=='visible'||!windParticles.length)blanks++;
  }
  return {blanks,zoom:appMap.getZoom(),original};
 }).toString()+')()'));
 assert.equal(mobileZoom.blanks,0,JSON.stringify(mobileZoom));assert.equal(mobileZoom.zoom,mobileZoom.original);
 await page.evaluate(()=>appMap.panBy([90,40],{animate:false}));
 await page.waitForFunction(()=>window.__mfWindQA('windCanvas&&L.DomUtil.getPosition(windCanvas).equals(appMap.containerPointToLayerPoint([0,0]))&&!windLayoutDirty'));
 assert.equal(windNetwork.length,4,'Sem pedidos adicionais ao deslocar ou animar');
 // Native Play: hold the next B response beyond several animation frames.
 // The actual Play button must preserve the previous rendered validity until
 // the new wind and the native product can be committed together.
 await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false});
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
 await page.setViewportSize({width:1440,height:900});
 await page.evaluate(()=>window.wxNative('gust'));
 await page.waitForFunction(()=>window.__mfWindQA('renderedFrame?.step===9&&animatedWindFrame?.step===9&&!!windCanvas'));
 // Zoom smoothly with the real raster and wind elements, not a mock layer.
 const canvasZoom=await page.evaluate(()=>window.__mfWindQA('('+ (async()=>{
  const result=[],raster=multiLayers.get('gust'),wind=windCanvas,forecast=raster.canvas;
  for(const delta of [1,-1]){
   const goal=appMap.getZoom()+delta,samples=[];
   appMap.setZoom(goal,{animate:true});
   const start=performance.now();
   do{
    await new Promise(resolve=>requestAnimationFrame(resolve));
    samples.push({animating:!!appMap._animatingZoom,visible:[wind,forecast].every(c=>c.isConnected&&getComputedStyle(c).visibility==='visible'&&getComputedStyle(c).display!=='none'&&c.getBoundingClientRect().width>0),same:wind===windCanvas&&forecast===multiLayers.get('gust')?.canvas});
   }while(performance.now()-start<600);
   const p=appMap.latLngToContainerPoint(raster.bounds.getNorthWest()),r=forecast.getBoundingClientRect(),m=appMap.getContainer().getBoundingClientRect();
   result.push({goal,zoom:appMap.getZoom(),count:samples.length,animated:samples.filter(x=>x.animating).length,blank:samples.filter(x=>!x.visible||!x.same).length,aligned:Math.abs(r.left-m.left-p.x)<2&&Math.abs(r.top-m.top-p.y)<2});
  }
  return result;
 }).toString()+')()'));
 console.log('FORECAST ZOOM AUDIT',JSON.stringify(canvasZoom));
 for(const q of canvasZoom){assert.equal(q.zoom,q.goal);assert.ok(q.animated>0);assert.equal(q.blank,0,JSON.stringify(q));assert.equal(q.aligned,true);}
 assert.equal(windNetwork.length,4,'Zoom não solicita novas grelhas meteorológicas');
 // Gust V1 reuses the loaded forecast and preserves Dot's 80% opacity and barbs.
 assert.equal(await page.evaluate(()=>window.__mfWindQA("multiLayers.get('gust').canvas.style.opacity")), '0.8');
 assert.ok(await page.locator('.mf-wind-barb-symbol').count()>0);
 const v1Raster=await page.evaluate(()=>window.__mfWindQA('('+ (()=>{
  const d={run_utc:'gust-v1-qa'},f={x:[-49,-48.75],y:[22.5,22.75],gust:[[20,40],[20,40]],step:999,resolution:.25};
  const filled=makeRaster(d,'gust',f,null,false).canvas,outline=makeRaster(d,'gust',f,null,true).canvas;
  const colorAt=(c,x)=>[...c.getContext('2d').getImageData(x,900,1,1).data];
  const data=outline.getContext('2d').getImageData(0,0,outline.width,outline.height).data;
  let painted=0;for(let i=3;i<data.length;i+=4)if(data[i])painted++;
  for(const key of rasterCache.keys())if(key.startsWith('gust-v1-qa|'))rasterCache.delete(key);
  return {below:colorAt(filled,0),middle:colorAt(filled,1320),interior:colorAt(outline,700),ratio:painted/(outline.width*outline.height)};
 }).toString()+')()'));
 assert.equal(v1Raster.below[3],0,'Below 22 kt remains transparent');
 assert.equal(v1Raster.middle[3],255,'Raster alpha stays independent from the 80% layer control');
 assert.deepEqual(v1Raster.middle.slice(0,3),[247,94,94],'Continuous original 30–32 kt colours');
 assert.equal(v1Raster.interior[3],0,'No painted gust background in overlay mode');
 assert.ok(v1Raster.ratio>0&&v1Raster.ratio<.12,'Isolines only: '+JSON.stringify(v1Raster));
 assert.equal(windNetwork.length,4,'Gust style rendering requires no new requests');
 console.log('PASS GUST V1 browser: original gradient, transparent contours, existing opacity and barbs',JSON.stringify(v1Raster));
 // Rain V1b: the native raster keeps normalized alpha, and the Dot layer slider
 // composes the user's approved curve at its existing 80% default.
 const rainV1b=await page.evaluate(()=>window.__mfWindQA('('+ (()=>{
  const d={run_utc:'rain-v1b-qa'},f={x:[-49,-48.75],y:[22.5,22.75],rain:[[0,.6],[0,.6]],step:998,resolution:.25};
  const c=makeRaster(d,'rain',f,null,false).canvas,ctx=c.getContext('2d');
  const alpha=x=>ctx.getImageData(x,900,1,1).data[3];
  const low=[399,400,800,1200,1400,1600,2000].map(alpha);
  const h={...f,step:997,rain:[[10,20],[10,20]]};
  const hctx=makeRaster(d,'rain',h,null,false).canvas.getContext('2d');
  const color=[...hctx.getImageData(600,900,1,1).data];
  for(const key of rasterCache.keys())if(key.startsWith('rain-v1b-qa|'))rasterCache.delete(key);
  return {low,color};
 }).toString()+')()'));
 assert.equal(rainV1b.low[0],0);assert.ok(rainV1b.low[1]>=1);
 for(const [i,target] of [[2,48],[3,80],[4,128],[5,191],[6,255]])assert.ok(Math.abs(rainV1b.low[i]-target)<=1,JSON.stringify(rainV1b));
 assert.deepEqual(rainV1b.color,[247,114,36,255],'Continuous colour above 10 mm, not V2 discrete bands');
 assert.equal(windNetwork.length,4,'Rain rendering requires no additional requests');
 console.log('PASS RAIN V1b browser: approved fade and full palette gradient',JSON.stringify(rainV1b));


 await page.evaluate(()=>window.__mfWindQA('window.__mfPrevCanvas=windCanvas'));
 await page.evaluate(()=>document.getElementById('fcPlay').click());
 await page.waitForFunction(()=>window.__mfWindQA('timer!==null'));
 await Promise.race([requestB12,new Promise((_,reject)=>setTimeout(()=>reject(Error('Play did not request B +12: '+JSON.stringify(windNetwork))),12000))]);
 const continuity=await page.evaluate(()=>window.__mfWindQA('('+ (async()=>{
  let samples=0;const until=performance.now()+350;
  do{
   if(windCanvas!==window.__mfPrevCanvas||!windCanvas.isConnected||!windParticles.length||animatedWindFrame?.step!==9||renderedFrame?.step!==9||+time.value!==0||+document.getElementById('mfUnifiedSlider').value!==0||document.getElementById('mfUnifiedStamp').textContent!==mfCompactUTC(Date.parse(renderedFrame.valid_utc),true))return {ok:false,samples};
   samples++;await new Promise(r=>requestAnimationFrame(r));
  }while(performance.now()<until);
  return {ok:true,samples};
 }).toString()+')')());
 assert.ok(continuity.ok&&continuity.samples>2,'Old wind and validity must remain visible while B is pending');
 releaseB12();
 await page.waitForFunction(()=>window.__mfWindQA('renderedFrame?.step===12&&animatedWindFrame?.step===12&&animatedWindStamp===Date.parse(renderedFrame.valid_utc)&&windCanvas===window.__mfPrevCanvas'));
 assert.equal(await page.evaluate(()=>window.__mfWindQA("+document.getElementById('mfUnifiedSlider').value===1&&document.getElementById('mfUnifiedStamp').textContent===mfCompactUTC(Date.parse(renderedFrame.valid_utc),true)")),true,'Cursor e hora avançam imediatamente no commit IFS');
 await page.evaluate(()=>document.getElementById('fcPlay').click());
 assert.ok(windNetwork.slice(4).includes('A:012')&&windNetwork.slice(4).includes('B:012'));
 assert.ok(windNetwork.slice(4).every(key=>['A:012','B:012','A:015','B:015'].includes(key)));
 assert.equal(new Set(windNetwork).size,windNetwork.length,'Apenas o próximo prazo pode ser preparado, sem pedidos duplicados');
 console.log('PASS WIND PLAY: same canvas and same previous validity throughout delayed B; atomic +12 swap',JSON.stringify(continuity));
 // AUTO Play prepares the exact next wind before advancing the shared cursor.
 await page.evaluate(()=>window.__mfWindQA('('+ (()=>{
  const t=animatedWindStamp;
  window.__mfTestAuto={active:true,i:0,times:[t,t+3*3600000],set(i){this.i=i;this.pending=window.wxFollowAuto(this.times[i]);}};
  timer=setInterval(()=>{},100000);
  void advanceAutoWithWind(window.__mfTestAuto,1);
 }).toString()+')')());
 await Promise.race([requestB15,new Promise((_,reject)=>setTimeout(()=>reject(Error('AUTO Play did not request B +15')),12000))]);
 assert.ok(await page.evaluate(()=>window.__mfWindQA("window.__mfTestAuto.i===0&&animatedWindFrame?.step===12&&windCanvas===window.__mfPrevCanvas&&windParticles.length>0&&multiLayers.has('gust')")));
 releaseB15();
 await page.waitForFunction(()=>window.__mfWindQA('window.__mfTestAuto.i===1&&renderedFrame?.step===15&&animatedWindFrame?.step===15&&animatedWindStamp===Date.parse(renderedFrame.valid_utc)&&windCanvas===window.__mfPrevCanvas'));
 await page.evaluate(()=>window.wxStop());
 assert.deepEqual(windNetwork.slice(6).sort(),['A:015','B:015']);
 console.log('PASS WIND AUTO PLAY: deferred cursor, atomic wind swap, no extra requests');
 const autoManual=await page.evaluate(()=>window.__mfWindQA('('+ (async()=>{
  const previous=window.mfAuto,a=window.__mfTestAuto,slider=document.getElementById('mfUnifiedSlider'),label=document.getElementById('mfUnifiedStamp');
  window.mfAuto=a;syncUnified();
  slider.value='0';slider.dispatchEvent(new Event('input',{bubbles:true}));
  const held=a.i===1&&+slider.value===0&&label.textContent===mfCompactUTC(a.times[1],true)+' …';
  const start=performance.now();
  while(a.i!==0&&performance.now()-start<3000)await new Promise(r=>requestAnimationFrame(r));
  await a.pending;
  await new Promise(r=>requestAnimationFrame(r));
  const exact=a.i===0&&+slider.value===0&&label.textContent===mfCompactUTC(a.times[0],true)&&Date.parse(renderedFrame.valid_utc)===a.times[0];
  window.mfAuto=previous;syncUnified();
  return {held,exact};
 }).toString()+')()'));
 console.log('MANUAL AUTO CURSOR AUDIT',JSON.stringify(autoManual));assert.ok(autoManual.held&&autoManual.exact);
 await page.evaluate(()=>window.__mfWindQA('window.__mfSavedAuto=window.mfAuto;window.mfAuto=window.__mfTestAuto;syncUnified();'));
 await auditTimelineHover(await page.evaluate(()=>window.mfAuto.times.slice()),'AUTO');
 await page.evaluate(()=>window.__mfWindQA('window.mfAuto=window.__mfSavedAuto;syncUnified();'));

 // Restore mobile controls and let the existing static/stop checks run.
 await page.evaluate(()=>window.wxNative('gust'));
 await page.waitForFunction(()=>window.__mfWindQA('!grid&&animatedWindFrame?.step===9&&windParticles.length>0'));
 await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
 await page.setViewportSize({width:390,height:844});
 // Static barbs coexist, including original opacity and SVG marks.
 const staticCheck=await page.evaluate(()=>window.__mfWindQA('('+ (()=>{
  selectedProducts.set('gust',{});gustFrame=animatedWindFrame;gustLocal=animatedWindLocal;
  refreshBarbs();
  const count=document.querySelectorAll('.mf-wind-barb-symbol').length;
  selectedProducts.delete('gust');gustFrame=gustLocal=null;refreshBarbs();
  return count;
 }).toString()+')')());
 assert.ok(staticCheck>0);
 // Wind controls are accessed through the same category rail at every viewport.
 if(await page.locator('#animateWind').isHidden())await page.locator('#mfCategory-wind').click();
 await page.locator('#animateWind').click();
 await page.waitForFunction(()=>window.__mfWindQA('windRaf===null&&windParticles.length===0&&!windCanvas'));
 assert.equal(await page.locator('.mf-wind-canvas').count(),0);
 assert.equal(await page.locator('#animateWind').getAttribute('aria-pressed'),'false');
 assert.equal(windNetwork.length,8);
 await page.locator('#animateWind').click();
 await page.waitForFunction(()=>window.__mfWindQA('windParticles.length>0&&windRaf!==null'));
 await page.locator('#animateWind').click();
 await page.waitForFunction(()=>window.__mfWindQA('windRaf===null&&!windCanvas'));
 assert.equal(windNetwork.length,8,'Reativação usa as mesmas grelhas em cache');
 await page.locator('#animateWind').click();
 await page.waitForFunction(()=>window.__mfWindQA('windParticles.length>0'));
 await page.evaluate(()=>window.__mfWindQA('updateAnimatedWind(Date.parse(animatedWindFrame.valid_utc)+99*3600000)'));
 await page.waitForFunction(()=>window.__mfWindQA('!windCanvas&&animatedWindStamp===null'));
 assert.ok((await page.locator('#animateWind').getAttribute('title')).includes('Sem vento'));
 await page.locator('#animateWind').click();
 assert.equal(windNetwork.length,8,'Prazo sem dados não faz pedidos extra nem mostra vento antigo');
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
 await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false});
 await cdp.detach();
 await page.setViewportSize({width:1440,height:900});
 await page.unroute(windMapRoute);
 await page.unroute(/\/forecast_[AB]_gust_(index|\d{3})\.json(?:\?.*)?$/);
 console.log('PASS WIND CANVAS: desktop e Android, A/B, prazo, movimento, deslocação, rajadas estáticas, pausa, zero pedidos adicionais');
 // Match Diogo's screenshot: two native IFS layers, no redundant name + run.
 // Colours, model run on the unified timeline and failure notices remain.
 await page.route(/\/forecast_A_(rain|snow)_(index|\d{3})\.json(?:\?.*)?$/,async r=>{
  const [,kind,step]=new URL(r.request().url()).pathname.match(/forecast_A_(rain|snow)_(index|\d{3})\.json$/);
  if(step==='index')return r.fulfill({json:{run_utc:nativeCycle,frames:[9,12].map(step=>({step,valid_utc:new Date(Date.parse(nativeCycle)+step*3600000).toISOString(),file:'forecast_A_'+kind+'_'+String(step).padStart(3,'0')+'.json'}))}});
  if(kind==='snow'&&step==='012'){await new Promise(resolve=>setTimeout(resolve,450));return r.fulfill({status:404,body:'Unavailable'});}
  return r.fulfill({json:{run_utc:nativeCycle,frame:{step:Number(step),resolution:.25,x:[-10,-9.75,-9.5],y:[39,39.25,39.5],[kind]:[[1,2,1],[1,2,1],[1,2,1]]}}});
 });
 await page.route('**/forecast_B_rain_index.json',r=>r.fulfill({json:{run_utc:nativeCycle,frames:[]}}));
 await page.evaluate(()=>window.wxNative('rain'));
 await page.waitForFunction(()=>window.__mfWindQA("renderedFrame?.step===9&&multiLayers.has('rain')"));
 await page.evaluate(()=>window.wxNative('snow'));
 await page.waitForFunction(()=>window.__mfWindQA("renderedFrame?.step===9&&multiLayers.has('rain')&&multiLayers.has('snow')"));
 await auditTimelineHover(await page.evaluate(()=>window.__mfWindQA('grid.frames.map(f=>frameStamp(grid,f))')),'IFS');
 // Measure real snow sprites against the previous size at the current zoom/DPR.
 // The layer must remain animated and anchored to the same forecast field.
 const snowGlyphs=await page.evaluate(()=>window.__mfWindQA('('+(() => {
  const layer=multiLayers.get('snow'),zoom=appMap.getZoom(),ratio=Math.min(2,window.devicePixelRatio||1);
  const key=[true,zoom<6,ratio,Math.min(8,Math.max(6,zoom))].join('|');
  const sprites=symbolTiles.get(key);
  const arm=new Path2D('M0 0 V-6 M-1.6 -4.8 L0 -3.2 L1.6 -4.8'),flake=new Path2D();
  for(let n=0;n<6;n++)flake.addPath(arm,new DOMMatrix().rotate(n*60));
  const extent=tile=>{
   const {width:w,height:h}=tile,rgba=tile.getContext('2d').getImageData(0,0,w,h).data;
   let left=w,right=-1,top=h,bottom=-1;
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(rgba[(y*w+x)*4+3]<128)continue;
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
   }
   return Math.max(right-left+1,bottom-top+1,0);
  };
  const sizes=sprites.map((sprite,k)=>{
   const previous=document.createElement('canvas');previous.width=sprite.width;previous.height=sprite.height;
   const pen=previous.getContext('2d'),boost=Math.max(0,Math.min(1,(8-zoom)/2));
   const width=1.55+.10*k,scale=(zoom<6?11+.4*k-width:14+1.15*k+boost-width)/12;
   pen.setTransform(scale*ratio,0,0,scale*ratio,previous.width/2,previous.height/2);
   pen.lineJoin=pen.lineCap='round';pen.lineWidth=width/scale;
   pen.shadowBlur=2.5*ratio;pen.shadowOffsetY=1.2*ratio;pen.shadowColor='rgba(5,16,35,.95)';
   pen.strokeStyle=scales.snow.colors[k];pen.stroke(flake);
   return {before:extent(previous),after:extent(sprite)};
  });
  return {sizes,layer:layer instanceof WeatherSymbols,snow:layer.snow,field:layer.field===renderedFrame||!!layer.field?.snow,positions:symbolPositions.get(layer.field)?.particles?.length??0};
 }).toString()+')()'));
 console.log('SNOW GLYPH SIZE AUDIT',JSON.stringify(snowGlyphs));
 assert.ok(snowGlyphs.layer&&snowGlyphs.snow&&snowGlyphs.field);
 assert.equal(snowGlyphs.sizes.length,7);
 assert.ok(snowGlyphs.sizes.every(({before,after})=>after>0&&after<before),JSON.stringify(snowGlyphs));
 assert.equal(await page.locator('#fcStatus').textContent(),'');
 assert.deepEqual(await page.evaluate(()=>window.__mfWindQA("['rain','snow'].map(p=>multiLayers.get(p).canvas.style.opacity)")),['0.8','0.8']);
 assert.equal(await page.locator('#fcOpacity').inputValue(),'80');
 await page.evaluate(()=>{const e=document.getElementById('fcOpacity');e.value='35';e.dispatchEvent(new Event('input',{bubbles:true}));});
 assert.deepEqual(await page.evaluate(()=>window.__mfWindQA("['rain','snow'].map(p=>multiLayers.get(p).canvas.style.opacity)")),['0.8','0.35']);

 assert.equal(await page.locator('#fcStatus').isHidden(),true);
 assert.ok((await page.locator('#fcLegend').textContent()).includes('Precipitação'));
 assert.ok((await page.locator('#fcLegend').textContent()).includes('Neve'));
 await page.waitForFunction(()=>document.getElementById('mfUnifiedRun').textContent.includes('RUN'));
 const nativeManual=await page.evaluate(()=>window.__mfWindQA('('+ (async()=>{
  const slider=document.getElementById('mfUnifiedSlider'),label=document.getElementById('mfUnifiedStamp'),old=Date.parse(renderedFrame.valid_utc);
  slider.value='1';slider.dispatchEvent(new Event('input',{bubbles:true}));
  let frames=0,bad=0;const start=performance.now();
  while(Date.parse(renderedFrame?.valid_utc)===old&&performance.now()-start<4000){
   if(+slider.value!==1||label.textContent!==mfCompactUTC(old,true)+' …'||slider.getAttribute('aria-busy')!=='true'||!multiLayers.has('rain')||!multiLayers.has('snow'))bad++;
   frames++;await new Promise(resolve=>requestAnimationFrame(resolve));
  }
  return {frames,bad,exact:+slider.value===1&&label.textContent===mfCompactUTC(Date.parse(renderedFrame.valid_utc),true)&&slider.getAttribute('aria-busy')==='false'};
 }).toString()+')()'));
 console.log('MANUAL IFS CURSOR AUDIT',JSON.stringify(nativeManual));
 assert.ok(nativeManual.frames>3&&nativeManual.exact,JSON.stringify(nativeManual));assert.equal(nativeManual.bad,0);
 await page.waitForFunction(()=>document.getElementById('fcStatus').textContent==='Indisponível: Neve');
 assert.ok(await page.locator('#fcStatus').textContent()==='Indisponível: Neve');
 console.log('PASS IFS STATUS: nomes/ciclos redundantes ocultos; escalas, RUN e erro preservados');
 // The point popup uses the same canonical V30 cohort as the map.
 // A slow optional pair must not delay the standard forecast rows.
 let thunderRequests=0;
 const n=317*193,mask=Buffer.alloc(Math.ceil(n/8)).toString('base64');
 const thunderFixture={version:30,bounds:[-49,30,17,65],run_utc:nativeCycle,models:['ifs','gfs','icon'],
  runs:{ifs:nativeCycle,gfs:nativeCycle,icon:nativeCycle},icon_eu_run:nativeCycle,
  conv_version:'C8',thunder_version:'A+B selective + ICON-EU',rain_digest:'a'.repeat(64),source_signature:'b'.repeat(64),
  cloud_profile_mask_version:1,point_thunder3h_version:1,profile_thunder65_exclusions_version:1,gfs_convective_bounds_version:1,
  frames:Array.from({length:16},(_,i)=>({step:9+i*3,k_index:Buffer.alloc(n,70).toString('base64'),
   tcucb:Buffer.alloc(n,i===0?65:i===1?24:85).toString('base64'),source:'A+B selective + ICON-EU',
   cloud_profile_mask:mask,point_thunder3h:mask,profile_thunder65_exclusions:'',gfs_convective_bounds:''}))};
 await page.route('**/convection-thunder-v30.json',async r=>{
  thunderRequests++;await new Promise(resolve=>setTimeout(resolve,300));return mockJSON(thunderFixture)(r);
 });
 const queryThunder=step=>page.evaluate(({cycle,step})=>window.__mfWindQA('('+((cycle,step)=>{
  forecastPoint=L.latLng(39.25,-9.75);
  pointForecastStamp=Date.parse(cycle)+step*3600000;
  // Real popup, the same native rain + snow row construction as normal query.
  const f={x:[-10,-9.75,-9.5],y:[39,39.25,39.5],rain:[[2,2,2],[2,2,2],[2,2,2]]};
  pointProductFrames.clear();pointProductFrames.set('rain',{f,local:null});
  pointProductFrames.set('snow',{f:{...f,snow:[[1,1,1],[1,1,1],[1,1,1]]},local:null});
  preparePointThunder(++pointQuerySequence,'IFS',Date.parse(cycle),pointForecastStamp);
  updateForecastPoint();
 }).toString()+')('+JSON.stringify(cycle)+','+step+')'),{cycle:nativeCycle,step});
 await page.evaluate(()=>window.__mfWindQA('pairData=null;pairChecked=0;pointThunderFrame=null;thunderSource=null;thunderMap=null;thunderChecked=0;'));
 await queryThunder(9);
 assert.equal(await page.locator('.mf-forecast-point-row').filter({hasText:'Precipitação'}).count(),1);
 assert.equal(await page.locator('.mf-forecast-point-row').filter({hasText:'Trovoada'}).count(),0);
 await page.waitForFunction(()=>window.__mfWindQA("pointThunderFrame?.step===9"));
 const getPointRows=()=>page.locator('.mf-forecast-point-row').evaluateAll(rows=>rows.map(r=>[r.children[0].textContent,r.children[1].textContent]));
 let thunderRows=await getPointRows();
 assert.ok(thunderRows.some(([k,v])=>k==='Trovoada'&&v==='Muito elevado'),JSON.stringify(thunderRows));
 const rainIndex=thunderRows.findIndex(([k])=>k==='Precipitação');
 assert.deepEqual(thunderRows.slice(rainIndex,rainIndex+3).map(([k])=>k),['Precipitação','Neve','Trovoada']);
 await queryThunder(12);
 assert.equal((await getPointRows()).some(([k])=>k==='Trovoada'),false,'Submoderado não aparece');
 await queryThunder(15);
 assert.ok((await getPointRows()).some(([k,v])=>k==='Trovoada'&&v==='Extremo'));
 const thunderAudit=await page.evaluate(cycle=>window.__mfWindQA('('+((cycle)=>{
  const run=Date.parse(cycle),stamp=run+9*3600000,frame=forecastThunderFrame(pairData,'IFS',run,stamp);
  const levels=[0,24,25,44,45,64,65,84,85,100,null,NaN].map(v=>pointThunderReading(
   {x:[-10,-9.75],y:[39,39.25],tcucb:[[v,v],[v,v]]},L.latLng(39.1,-9.9),false)?.[1]??null);
  return {levels,gfs:!!forecastThunderFrame(pairData,'GFS',run,stamp),
   icon:!!forecastThunderFrame(pairData,'ICON',run,stamp),
   aifs:!!forecastThunderFrame(pairData,'AIFS',run,stamp),
   wrongCycle:!!forecastThunderFrame(pairData,'IFS',run-21600000,stamp),
   missingTime:!!forecastThunderFrame(pairData,'IFS',run,stamp+3600000),
   outside:pointThunderReading(frame,L.latLng(0,0),false),
   english:pointThunderReading(frame,L.latLng(39.25,-9.75),true)?.slice(0,2)};
 }).toString()+')('+JSON.stringify(cycle)+')'),nativeCycle);
 assert.deepEqual(thunderAudit,{levels:[null,null,'Moderado','Moderado','Elevado','Elevado','Muito elevado','Muito elevado','Extremo','Extremo',null,null],gfs:true,icon:true,aifs:false,wrongCycle:false,missingTime:false,outside:null,english:['Thunderstorm','Very high']});
 assert.equal(thunderRequests,1,'Próximos prazos reutilizam o único pedido V30');
 await page.evaluate(()=>window.__mfWindQA('++pointQuerySequence;forecastPoint=null;pointThunderFrame=null;pointProductFrames.clear();pointForecastStamp=NaN;updateForecastPoint();'));
 console.log('THUNDER POINT AUDIT',JSON.stringify({thunderAudit,thunderRequests,rows:thunderRows}));
 // IFS native + regional models: use real renderers, mocked data only.
 await page.evaluate(()=>window.wxNative('snow'));
 await page.waitForFunction(()=>window.__mfWindQA("mode==='rain'&&renderedFrame?.step===12&&multiLayers.has('rain')"));
 assert.equal(await page.locator('#fcOpacity').inputValue(),'80');
 const setOpacity=async value=>page.evaluate(value=>{const e=document.getElementById('fcOpacity');e.value=String(value);e.dispatchEvent(new Event('input',{bubbles:true}));},value);
 await setOpacity(55);
 assert.equal(await page.evaluate(()=>window.__mfWindQA("multiLayers.get('rain').canvas.style.opacity")),'0.55');
 const checkModel=async(code,model,opacity)=>{
  await page.evaluate(code=>document.querySelector('#modelSet [data-m="'+code+'"]').click(),code);
  try{await page.waitForFunction(({model,opacity})=>window.wxTime.model===model&&[...appMap.getPane('modelCloud').querySelectorAll('canvas.mf-regional-raster')].some(e=>Number(e.style.opacity)===opacity),{model,opacity},{timeout:45000});}catch(error){console.log('MODEL OPACITY DIAGNOSTIC',model,await page.evaluate(()=>({model:window.wxTime.model,missing:window.wxTime.missing,target:window.wxTime.opacityTarget(),notice:document.getElementById('wxUnavailable').textContent,imgs:[...appMap.getPane('modelCloud').querySelectorAll('canvas.mf-regional-raster')].map(e=>e.style.opacity),slider:document.getElementById('fcOpacity').value})),modelRequests);throw error;}
  assert.equal(await page.locator('#fcOpacity').isDisabled(),false);
  assert.equal(await page.locator('#fcOpacity').inputValue(),String(Math.round(opacity*100)));
  console.log('PASS MODEL OPACITY',model,opacity);
 };
 const checkRegionOpacity=async(v)=>{
  const prior=modelRequests;
  await setOpacity(v);
  await page.waitForFunction(value=>{const imgs=[...appMap.getPane('modelCloud').querySelectorAll('canvas.mf-regional-raster')];return imgs.length>0&&imgs.every(e=>Math.abs(Number(e.style.opacity)-value/100)<.001);},v);
  assert.equal(modelRequests,prior,'Mudar a opacidade não recolhe dados');
 };
 const checkRegionalPlay=async model=>{
  const result=await page.evaluate(async()=>{
   const wx=window.wxTime,original=wx.index,button=document.getElementById('fcSpeed'),results=[];
   for(const speed of [.5,1,1.5,2]){
    while(!button.textContent.includes(' '+speed+'×'))button.click();
    await wx.set(0);
    const img=appMap.getPane('modelCloud').querySelector('canvas.mf-regional-raster');
    let last=0,commits=[],blank=0,inconsistent=0;
    const start=performance.now();let prev=start,lastRaf=start;const raf=[];
    document.getElementById('fcPlay').click();
    while(commits.length<2&&performance.now()-start<12000){
     await new Promise(r=>requestAnimationFrame(r));const now=performance.now();raf.push(now-lastRaf);lastRaf=now;
     const imgs=appMap.getPane('modelCloud').querySelectorAll('canvas.mf-regional-raster');
     if(imgs.length!==1||!imgs[0].isConnected||!imgs[0].width||!imgs[0].height)blank++;
     if(wx.index!==last){commits.push({index:wx.index,expected:(last+1)%wx.times.length,time:wx.times[wx.index],ms:Math.round(now-prev)});prev=now;last=wx.index;if(imgs[0]!==img||+document.getElementById('mfUnifiedSlider').value!==wx.index||document.getElementById('mfUnifiedStamp').textContent!==mfCompactUTC(wx.renderedTime,true))inconsistent++;}
    }
    window.wxStop();const stopped=wx.index;await new Promise(r=>setTimeout(r,350));
    results.push({speed,commits,blank,inconsistent,stopped,after:wx.index,fps:Math.round(1000*raf.length/raf.reduce((a,b)=>a+b,0)*10)/10});
   }
   while(!button.textContent.includes(' 0.5×'))button.click();
   await wx.set(original);
   return results;
  });
  console.log('REGIONAL FOUR SPEED AUDIT',model,JSON.stringify(result));
  for(const test of result){
   assert.equal(test.commits.length,2,JSON.stringify(test));assert.equal(test.blank,0);assert.equal(test.inconsistent,0);
   assert.equal(test.after,test.stopped);for(const f of test.commits)assert.equal(f.index,f.expected);
  }
 };
 await page.evaluate(()=>document.getElementById('gfsInterval').value='3');
 await checkModel('g','GFS',.8);await auditTimelineHover(await page.evaluate(()=>window.wxTime.times.slice()),'GFS');await checkRegionOpacity(42);await checkRegionalPlay('GFS');
 const speedTiming=await page.evaluate(async()=>{
  const wx=window.wxTime,original=wx.index,button=document.getElementById('fcSpeed');
  const speeds=[];
  const measure=async()=>{
   await wx.set(0);
   const started=performance.now();let last=0,commits=[],blank=0;
   document.getElementById('fcPlay').click();
   let prev=started;
   while(commits.length<2&&performance.now()-started<5000){
    await new Promise(r=>requestAnimationFrame(r));
    if(appMap.getPane('modelCloud').querySelectorAll('canvas.mf-regional-raster').length!==1)blank++;
    if(wx.index!==last){const now=performance.now();commits.push({index:wx.index,expected:last+1,ms:Math.round(now-prev)});prev=now;last=wx.index;}
   }
   window.wxStop();return {label:button.textContent,commits,blank,satellite:sat.speeds[sat.speedIndex]};
  };
  for(let n=0;n<3;n++)button.click();speeds.push(await measure()); // 2x
  button.click();speeds.push(await measure()); // 0.5x
  await wx.set(original); // restore default forecast 0.5x and exact validity
  return {speeds,reset:button.textContent};
 });
 console.log('FORECAST SPEED PLAY',JSON.stringify(speedTiming));
 assert.equal(speedTiming.reset,'Velocidade: 0.5×');
 for(const result of speedTiming.speeds){
  assert.equal(result.commits.length,2,JSON.stringify(result));assert.equal(result.blank,0);assert.equal(result.satellite,1);
  for(const f of result.commits)assert.equal(f.index,f.expected);
 }
 assert.equal(speedTiming.speeds[0].label,'Velocidade: 2×');assert.equal(speedTiming.speeds[1].label,'Velocidade: 0.5×');
 assert.ok(Math.max(...speedTiming.speeds[0].commits.map(f=>f.ms))<Math.min(...speedTiming.speeds[1].commits.map(f=>f.ms)),JSON.stringify(speedTiming));
 assert.ok(speedTiming.speeds[1].commits.every(f=>f.ms>=550),JSON.stringify(speedTiming));

 await page.evaluate(()=>{window.__mfPrevModelImage=appMap.getPane('modelCloud').querySelector('canvas.mf-regional-raster');return window.wxTime.set(window.wxTime.index+1);});
 await page.waitForFunction(()=>[...appMap.getPane('modelCloud').querySelectorAll('canvas.mf-regional-raster')].length===1&&appMap.getPane('modelCloud').querySelector('canvas.mf-regional-raster')===window.__mfPrevModelImage&&Number(appMap.getPane('modelCloud').querySelector('canvas.mf-regional-raster').style.opacity)===.42);
 assert.equal(await page.locator('#fcOpacity').inputValue(),'42');
 await checkModel('i','ICON',.8);await checkRegionOpacity(61);await checkRegionalPlay('ICON');
 // +15 is not a native AIFS validity. Restore the exact common +12, not an approximation.
 await page.evaluate(t=>window.wxTime.set(window.wxTime.times.indexOf(t)),Date.parse(nativeCycle)+12*3600000);
 await checkModel('a','AIFS',.8);await checkRegionOpacity(27);await checkRegionalPlay('AIFS');
 assert.ok(fixtureRefs>0&&fixtureEntries>0&&fixtureCsv>0,'AIFS uses deterministic fixtures, not a live upstream source');
 await page.evaluate(()=>{const box=document.querySelector('[data-cloud="tcc"]');box.checked=true;box.dispatchEvent(new Event('change',{bubbles:true}));});
 await page.waitForFunction(()=>window.wxTime.opacityTarget()==='a:tcc'&&Number(appMap.getPane('modelCloud').querySelector('canvas.mf-regional-raster')?.style.opacity)===.8,{timeout:45000});
 assert.equal(await page.locator('#fcOpacity').inputValue(),'80');
 await checkRegionOpacity(38);await checkRegionalPlay('AIFS · nebulosidade');
 await page.evaluate(()=>window.wxNative('rain'));
 await page.waitForFunction(()=>window.wxTime.opacityTarget()==='a:rain'&&Number(appMap.getPane('modelCloud').querySelector('canvas.mf-regional-raster')?.style.opacity)===.27);
 assert.equal(await page.locator('#fcOpacity').inputValue(),'27');
 await checkModel('g','GFS',.42);
 await checkModel('i','ICON',.61);
 await page.evaluate(()=>document.querySelector('#modelSet [data-m="f"]').click());
 await page.waitForFunction(()=>window.wxTime.model==='IFS'&&window.__mfWindQA("mode==='rain'&&multiLayers.get('rain')?.canvas.style.opacity==='0.55'"));
 assert.equal(await page.locator('#fcOpacity').inputValue(),'55');
 console.log('PASS FORECAST OPACITY: IFS, GFS, ICON, AIFS default 80%, per model/product, retained across steps and switches; no extra fetch on slider');
 // Returning to IFS rain correctly restores snow and thunder. The earlier
 // manual-cursor scenario deliberately advertised snow +12 but returned 404.
 // Verify that this remains the only non-gap failure, then explicitly remove
 // that deliberately broken companion for the separate chart-sync case.
 const restored=await page.evaluate(()=>window.__mfWindQA('('+ (async()=>{
  const ready=await prepareNativeFrame(1);
  return {products:[...selectedProducts.keys()],target:ready.target?.step,failures:ready.result?.filter(item=>item.error&&!item.gap).map(item=>item.p)};
 }).toString()+')()'));
 assert.equal(restored.target,12);
 assert.ok(restored.products.includes('snow')&&restored.products.includes('tcucb'));
 assert.deepEqual(restored.failures,['snow']);
 await page.evaluate(()=>window.wxNative('snow'));
 await page.waitForFunction(()=>window.__mfWindQA("!selectedProducts.has('snow')&&mode==='rain'&&multiLayers.has('rain')"));

 // Native IFS plus surface synoptic chart: their cached pixels and validity
 // change together, not via a second asynchronous chart render every 250ms.
 await page.route('**/data/fronts/index.json',r=>r.fulfill({json:{area:'A',cycle_utc:nativeCycle,steps:[9,12,15]}}));
 await page.route(/\/data\/fronts\/natl_t(009|012|015)\.geojson(?:\?.*)?$/,r=>{
  const step=Number(new URL(r.request().url()).pathname.match(/natl_t(\d+)\.geojson$/)[1]);
  return r.fulfill({json:{type:'FeatureCollection',properties:{area:'A',version:8,cycle_utc:nativeCycle,valid_utc:new Date(Date.parse(nativeCycle)+step*3600000).toISOString()},
   features:[{type:'Feature',properties:{kind:'pressure_center',pressure_hpa:1000+step,code:step===9?'B':'A'},geometry:{type:'Point',coordinates:[-9,39]}}]}});
 });
 await page.evaluate(()=>document.getElementById('tracado').click());
 await page.waitForFunction(()=>window.wxTime.chart&&window.wxTime.chartRun&& !appMap.getPane('synopticIFS').querySelector('canvas').hidden);
 const chartPlay=await page.evaluate(()=>window.__mfWindQA('('+ (async()=>{
  const c=appMap.getPane('synopticIFS').querySelector('canvas'),now=()=>c.toDataURL();
  const select=async i=>{time.value=String(i);await draw();return now();};
  const first=await select(0),second=await select(1);await select(0);
  document.getElementById('fcPlay').click();
  let blank=0,changed=false;const start=performance.now();
  while(performance.now()-start<5000){
   await new Promise(r=>requestAnimationFrame(r));
   if(c.hidden||!multiLayers.has('rain'))blank++;
   if(renderedFrame?.step===12){changed=now()===second;break;}
  }
  stop();
  return {different:first!==second,changed,blank};
 }).toString()+')()'));
 console.log('IFS CHART PLAY AUDIT',JSON.stringify(chartPlay));
 assert.ok(chartPlay.different&&chartPlay.changed&&chartPlay.blank===0,JSON.stringify(chartPlay));




 }
 assert.deepEqual(errors,[],'Erros JavaScript inesperados');
}finally{await browser.close();}

// A fresh browser and process isolate synthetic grids and touch emulation.
if(enabled('mapa')){
 const {spawnSync}=await import('node:child_process');
 const wind=spawnSync(process.execPath,[process.argv[1],'wind'],{stdio:'inherit'});
 if(wind.error)throw wind.error;
 assert.equal(wind.status,0,'Wind Canvas regression suite');
 for(const mode of ['meteogram-desktop','meteogram-mobile']){
  const result=spawnSync(process.execPath,[process.argv[1],mode],{stdio:'inherit'});
  if(result.error)throw result.error;
  assert.equal(result.status,0,mode+' regression suite');
 }
}
