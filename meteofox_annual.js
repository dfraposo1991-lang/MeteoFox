/* MeteoFox annual climate calendar. No location leaves the site; only a coarse
   same-origin tile is requested, on demand. Preview data is never operational. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoFoxAnnual=api})(typeof window==='undefined'?globalThis:window,function(){
'use strict';
const DAY=86400000,box=[-49,17,30,65],icons=new Set(['☀️','🌤️','⛅','☁️','🌦️','🌧️','🌨️','❄️','⛈️','🌫️']);
const finite=Number.isFinite,cache=new Map(),bound=new WeakMap();
const vocabulary={
pt:['Ano','Clima e Tendências','Fechar','Máxima','Mínima','Precipitação','Trovoada','frequência histórica','dias','A consultar…','Climatologia indisponível neste ponto.','Calendário indicativo: previsões disponíveis e médias climatológicas ajustadas às tendências sazonais quando disponíveis. Os dias distantes não são previsões exatas.','Exemplo de teste, não operacional.','Potencial de trovoada','Sem dados'],
en:['Year','Climate and Trends','Close','Maximum','Minimum','Precipitation','Thunderstorm','historical frequency','days','Loading…','Climatology unavailable at this point.','Indicative calendar: available forecasts and climate averages adjusted for seasonal trends where available. Distant dates are not exact forecasts.','Test example, not operational.','Thunderstorm potential','No data'],
es:['Año','Clima y tendencias','Cerrar','Máxima','Mínima','Precipitación','Tormenta','frecuencia histórica','días','Cargando…','Climatología no disponible en este punto.','Calendario orientativo: previsiones disponibles y medias climáticas ajustadas a tendencias estacionales cuando existan. Las fechas lejanas no son previsiones exactas.','Ejemplo de prueba, no operativo.','Potencial de tormenta','Sin datos'],
fr:['Année','Climat et tendances','Fermer','Maximale','Minimale','Précipitations','Orage','fréquence historique','jours','Chargement…','Climatologie indisponible à ce point.','Calendrier indicatif : prévisions disponibles et moyennes climatiques ajustées aux tendances saisonnières disponibles. Les dates lointaines ne sont pas des prévisions exactes.','Exemple de test, non opérationnel.','Potentiel orageux','Pas de données'],
de:['Jahr','Klima und Trends','Schließen','Maximum','Minimum','Niederschlag','Gewitter','historische Häufigkeit','Tage','Laden…','Klimatologie an diesem Punkt nicht verfügbar.','Indikativer Kalender: verfügbare Vorhersagen und an saisonale Trends angepasste Klimamittel. Ferne Tage sind keine exakten Vorhersagen.','Testbeispiel, nicht operationell.','Gewitterpotenzial','Keine Daten'],
it:['Anno','Clima e tendenze','Chiudi','Massima','Minima','Precipitazioni','Temporale','frequenza storica','giorni','Caricamento…','Climatologia non disponibile in questo punto.','Calendario indicativo: previsioni disponibili e medie climatiche corrette con le tendenze stagionali disponibili. I giorni lontani non sono previsioni esatte.','Esempio di prova, non operativo.','Potenziale temporalesco','Dati non disponibili'],
ru:['Год','Климат и тенденции','Закрыть','Максимум','Минимум','Осадки','Гроза','историческая частота','дней','Загрузка…','Климатология недоступна в этой точке.','Ориентировочный календарь: доступные прогнозы и климатические средние с поправкой на сезонные тенденции. Дальние даты не являются точным прогнозом.','Тестовый пример, неоперативный.','Потенциал грозы','Нет данных'],
uk:['Рік','Клімат і тенденції','Закрити','Максимум','Мінімум','Опади','Гроза','історична частота','днів','Завантаження…','Кліматологія недоступна в цій точці.','Орієнтовний календар: доступні прогнози та кліматичні середні з поправкою на сезонні тенденції. Далекі дати не є точним прогнозом.','Тестовий приклад, неоперативний.','Потенціал грози','Немає даних'],
zh:['年','气候与趋势','关闭','最高','最低','降水','雷暴','历史频率','天','正在加载…','此地点暂无气候数据。','参考日历：已有预报及按季节趋势调整的气候平均值。较远日期并非精确预报。','测试示例，非业务产品。','雷暴潜势','无数据']
};
const detailVocabulary={
 pt:['Referência climatológica','Referências podem partilhar uma célula; altitude do local, não do modelo','Granizo','Neve caída','Chuva','Precipitação sólida','Chuva e precipitação sólida no mesmo dia','Equivalente em água'],
 en:['Climate reference','References may share a source cell; site elevation, not model elevation','Hail','Falling snow','Rain','Solid precipitation','Rain and solid precipitation on the same day','Water equivalent'],
 es:['Referencia climática','Las referencias pueden compartir celda; altitud del lugar, no del modelo','Granizo','Nieve caída','Lluvia','Precipitación sólida','Lluvia y precipitación sólida el mismo día','Equivalente en agua'],
 fr:['Référence climatique','Les références peuvent partager une maille ; altitude du lieu, pas du modèle','Grêle','Neige tombée','Pluie','Précipitations solides','Pluie et précipitations solides le même jour','Équivalent en eau'],
 de:['Klimareferenz','Referenzen können eine Quellzelle teilen; Ortshöhe, nicht Modellhöhe','Hagel','Schneefall','Regen','Fester Niederschlag','Regen und fester Niederschlag am selben Tag','Wasseräquivalent'],
 it:['Riferimento climatico','I riferimenti possono condividere una cella; quota del luogo, non del modello','Grandine','Neve caduta','Pioggia','Precipitazioni solide','Pioggia e precipitazioni solide nello stesso giorno','Equivalente in acqua'],
 ru:['Климатический ориентир','Ориентиры могут иметь общую ячейку; высота места, не модели','Град','Выпавший снег','Дождь','Твёрдые осадки','Дождь и твёрдые осадки в один день','Водный эквивалент'],
 uk:['Кліматичний орієнтир','Орієнтири можуть мати спільну комірку; висота місця, не моделі','Град','Снігопад','Дощ','Тверді опади','Дощ і тверді опади в один день','Водний еквівалент'],
 zh:['气候参考点','参考点可能共用源网格；地点海拔，并非模型海拔','冰雹','降雪','降雨','固态降水','同一天出现降雨和固态降水','水当量']
};
const snowfallDetails={
 pt:['Precipitação não-neve','Neve e precipitação não-neve no mesmo dia','Total ERA5-Land'],
 en:['Non-snow precipitation','Snow and non-snow precipitation on the same day','ERA5-Land total'],
 es:['Precipitación no nival','Nieve y precipitación no nival el mismo día','Total ERA5-Land'],
 fr:['Précipitations hors neige','Neige et précipitations hors neige le même jour','Total ERA5-Land'],
 de:['Niederschlag ohne Schnee','Schnee und übriger Niederschlag am selben Tag','ERA5-Land gesamt'],
 it:['Precipitazioni diverse dalla neve','Neve e altre precipitazioni nello stesso giorno','Totale ERA5-Land'],
 ru:['Осадки без снега','Снег и другие осадки в один день','Итого ERA5-Land'],
 uk:['Опади без снігу','Сніг та інші опади в один день','Усього ERA5-Land'],
 zh:['非降雪降水','同一天出现降雪和其他降水','ERA5-Land 总量']
};
const indicativeLabels={
 pt:'Dias distantes indicativos · médias climatológicas, não previsões diárias exatas',
 en:'Distant days are indicative · climate averages, not exact daily forecasts',
 es:'Días lejanos orientativos · medias climáticas, no previsiones exactas',
 fr:'Dates lointaines indicatives · moyennes climatiques, pas de prévisions quotidiennes exactes',
 de:'Ferne Tage sind Richtwerte · Klimamittel, keine exakten Tagesprognosen',
 it:'Date lontane indicative · medie climatiche, non previsioni esatte',
 ru:'Дальние даты ориентировочны · климатические средние, не точный прогноз',
 uk:'Далекі дати орієнтовні · кліматичні середні, не точний прогноз',
 zh:'远期日期仅供参考 · 气候平均值，并非精确逐日预报'
};
const locale=()=>typeof document==='undefined'?'pt-PT':document.documentElement.lang||'pt-PT';
const tr=()=>vocabulary[locale().split('-')[0]]||vocabulary.en;
const details=()=>detailVocabulary[locale().split('-')[0]]||detailVocabulary.en;
const snowDetails=()=>snowfallDetails[locale().split('-')[0]]||snowfallDetails.en;
const number=(n,d=0)=>finite(n)?new Intl.NumberFormat(locale(),{maximumFractionDigits:d,minimumFractionDigits:d}).format(n):'—';
function validPoint(p){return p&&finite(p.lat)&&finite(p.lon)&&p.lat>=box[1]&&p.lat<=box[3]&&p.lon>=box[0]&&p.lon<=box[2]}
function tile(p){return Math.min(9,Math.floor((p.lat-box[1])/5))+'_'+Math.min(15,Math.floor((p.lon-box[0])/5))}
function contains(r,x,y){let inside=false;const eps=1e-6;for(let i=0,j=r.length-2;i<r.length;j=i,i+=2){const ax=r[i],ay=r[i+1],bx=r[j],by=r[j+1],dx=bx-ax,dy=by-ay;if(x>=Math.min(ax,bx)-eps&&x<=Math.max(ax,bx)+eps&&y>=Math.min(ay,by)-eps&&y<=Math.max(ay,by)+eps&&Math.abs((x-ax)*dy-(y-ay)*dx)<=eps*Math.max(1,Math.abs(dx)+Math.abs(dy)))return true;if((ay>y)!==(by>y)&&x<dx*(y-ay)/dy+ax)inside=!inside}return inside}
function inLand(polys,p){if(!validPoint(p)||!Array.isArray(polys))return false;return polys.some(rings=>rings.reduce((v,r)=>v!==contains(r,p.lon*10000,p.lat*10000),false))}
async function json(path){if(!cache.has(path)){const changing=/\/annual_climate\/(?:manifest\.json|seasonal\/)/.test(path);cache.set(path,fetch(path,{cache:changing?'no-cache':'force-cache'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).catch(e=>{cache.delete(path);throw e}))}return cache.get(path)}
async function isLand(p){if(!validPoint(p))return false;try{return inLand(await json('./annual_land/'+tile(p)+'.json'),p)}catch{return false}}
function iso(t){return new Date(t).toISOString().slice(0,10)}
function yearDays(year){return Array.from({length:Math.round((Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/DAY)},(_,i)=>iso(Date.UTC(year,0,1)+i*DAY))}
function validCalendar(d,year){
 const expected=yearDays(year);return d&&d.year===year&&Array.isArray(d.days)&&d.days.length===expected.length&&d.days.every((r,i)=>r.date===expected[i]&&finite(r.tmax)&&finite(r.tmin)&&r.tmax>=r.tmin&&finite(r.precipitation_mm)&&r.precipitation_mm>=0&&icons.has(r.icon)&&(r.thunder_historical_frequency==null||(finite(r.thunder_historical_frequency)&&r.thunder_historical_frequency>=0&&r.thunder_historical_frequency<=1)))
}
// Complete UTC days only: precisely eight consecutive 3-h accumulations, same run.
// Temperature extremes refer to available 3-h samples, not hourly maxima/minima.
function mergeForecast(data,snapshot,now=Date.now()){
 const by=new Map();const records=snapshot?.rows||[];
 for(const r of records){const t=Date.parse(r.valid_utc);if(!finite(t)||t<=now||t%(3*3600000)!==0)continue;const key=iso(t-1);if(!by.has(key))by.set(key,[]);by.get(key).push(r)}
 const days=data.days.map(d=>{
  const rr=by.get(d.date);if(!rr||rr.length!==8)return d;
  rr.sort((a,b)=>Date.parse(a.valid_utc)-Date.parse(b.valid_utc));
  const start=Date.parse(d.date+'T00:00:00Z'),run=rr[0].run_utc;
  if(!finite(Date.parse(run))||rr.some((r,i)=>r.run_utc!==run||Date.parse(r.valid_utc)!==start+(i+1)*3*3600000||![r.temp_c,r.rain_3h_mm,r.cloud_percent].every(finite)||r.rain_3h_mm<0))return d;
  const rain=rr.reduce((s,r)=>s+r.rain_3h_mm,0),snow=rr.reduce((s,r)=>s+(finite(r.snow_3h_mm)?r.snow_3h_mm:0),0),cloud=rr.reduce((s,r)=>s+r.cloud_percent,0)/8;
  const levels=rr.map(r=>snapshot?.thunder?.[Date.parse(r.valid_utc)]).filter(finite);
  return {...d,tmax:Math.max(...rr.map(r=>r.temp_c)),tmin:Math.min(...rr.map(r=>r.temp_c)),precipitation_mm:rain,icon:snow>=.1?'🌨️':rain>=.3?(cloud>=85?'🌧️':'🌦️'):cloud>=85?'☁️':cloud>=55?'⛅':cloud>=25?'🌤️':'☀️',thunder_historical_frequency:null,hail_historical_frequency:null,snow_historical_frequency:null,rain_frequency:null,solid_frequency:null,rain_solid_same_day_frequency:null,snowfall_frequency:null,snowfall_water_mm:null,non_snow_frequency:null,snow_non_snow_same_day_frequency:null,snow_source_total_mm:null,thunder_level:levels.length?Math.max(...levels):null,actual:true}
 });
 // Keep the displayed monthly sum and returned monthly total consistent.
 const months=data.months?.map(m=>({...m,precipitation_total_mm:days.filter(d=>Number(d.date.slice(5,7))===m.month).reduce((s,d)=>s+d.precipitation_mm,0)}));
 return {...data,days,...(months?{months}:{})}
}
function element(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
let dialog=null,serial=0;
function getDialog(){
 if(dialog)return dialog;
 dialog=element('dialog','mf-annual-dialog');dialog.id='mfAnnualDialog';dialog.setAttribute('aria-labelledby','mfAnnualTitle');
 dialog.addEventListener('close',()=>{serial++;});dialog.addEventListener('click',e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close()}});
 document.body.append(dialog);return dialog
}
function header(label,year){
 const t=tr(),head=element('header','mf-annual-head'),titles=element('div');
 const h=element('h2','',t[1]+' '+year);h.id='mfAnnualTitle';titles.append(h,element('p','',label));
 const close=element('button','mf-annual-close','✕ '+t[2]);close.type='button';close.onclick=()=>dialog.close();head.append(titles,close);return head
}
function render(data,label,preview){
 const t=tr(),dt=details(),head=header(label,data.year),wrap=element('div','mf-annual-months');
 const noteTop=element('div','mf-annual-indicative',indicativeLabels[locale().split('-')[0]]||indicativeLabels.en);
 if(preview)noteTop.append(element('div','mf-annual-preview-note',t[12]));
 if(data.reference?.source==='island'){const r=data.reference;const title=head.querySelector('div');title.append(element('p','mf-annual-reference',dt[0]+': '+r.name+(finite(r.site_altitude_m)?' · '+r.site_altitude_m+' m':'')));}
 const note=element('footer','mf-annual-note');const legend=element('div','mf-annual-legend');legend.append(element('span','mf-annual-high',t[3]),element('span','mf-annual-low',t[4]),element('span','mf-annual-rain',t[5]),element('span','mf-annual-thunder','⚡ '+t[6]+' ('+t[7]+')'));
 if(data.days.some(d=>finite(d.hail_historical_frequency)))legend.append(element('span','mf-annual-hail','🧊 '+dt[2]+' ('+t[7]+')'));
 note.append(legend,element('p','',t[11]),...(data.reference?.source==='island'?[element('p','',dt[1])]:[]));
 const credits=element('p','mf-annual-credits','Copernicus C3S (ERA5, AgERA5, ERA5-Land) · NOAA CPC (NMME) · Météo-France. Contains modified Copernicus Climate Change Service information 2026.');
 credits.append(document.createElement('br'),document.createTextNode('Neither the European Commission nor ECMWF is responsible for any use of this information.'));note.append(credits);
 for(let month=1;month<=12;month++){
  const days=data.days.filter(r=>Number(r.date.slice(5,7))===month),section=element('section','mf-annual-month'),mh=element('div','mf-annual-month-head'),title=element('h3','',new Intl.DateTimeFormat(locale(),{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(data.year,month-1,1))));
  const sum=days.reduce((a,r)=>a+r.precipitation_mm,0),ts=data.months?.find(m=>m.month===month)?.historical_thunder_days_per_month;
  const hs=data.months?.find(m=>m.month===month)?.historical_hail_days_per_month;
  const totals=element('div','mf-annual-totals');if(finite(ts))totals.append(element('span','mf-annual-thunder','⚡ '+number(ts,1)+' '+t[8]));if(finite(hs)&&hs>0)totals.append(element('span','mf-annual-hail','🧊 '+number(hs,1)+' '+t[8]));totals.append(element('span','mf-annual-rain',number(sum,1)+' mm'));mh.append(title,totals);section.append(mh);
  const grid=element('div','mf-annual-grid');
  for(let i=0;i<7;i++)grid.append(element('span','mf-annual-weekday',new Intl.DateTimeFormat(locale(),{weekday:'short',timeZone:'UTC'}).format(new Date(Date.UTC(2024,0,i+1)))));
  const offset=(new Date(Date.UTC(data.year,month-1,1)).getUTCDay()+6)%7;for(let i=0;i<offset;i++)grid.append(element('span','mf-annual-empty'));
  for(const d of days){
   const cell=element('div','mf-annual-day');cell.dataset.date=d.date;
   const top=element('div','mf-annual-day-top');top.append(element('span','',String(Number(d.date.slice(-2)))));
   const hasHistorical=finite(d.thunder_historical_frequency)&&d.thunder_historical_frequency>=.05;
   if(hasHistorical)top.append(element('span','mf-annual-thunder','⚡'+number(d.thunder_historical_frequency*100)+'%'));
   else if(finite(d.thunder_level))top.append(element('span','mf-annual-thunder','⚡'+String(d.thunder_level+1)));
   const temp=element('div','mf-annual-temp');temp.append(element('span','mf-annual-high',number(d.tmax)+'°'),element('span','mf-annual-low',number(d.tmin)+'°'));
   const rain=element('span','mf-annual-rain',Math.round(d.precipitation_mm*10)>=1?number(d.precipitation_mm,1)+' mm':'');
   cell.append(top,element('div','mf-annual-icon',d.icon),temp,rain);
   cell.title=d.date+' · '+t[3]+' '+number(d.tmax,1)+'° · '+t[4]+' '+number(d.tmin,1)+'° · '+t[5]+' '+number(d.precipitation_mm,1)+' mm'+(finite(d.thunder_historical_frequency)?' · '+t[6]+' ('+t[7]+') '+number(d.thunder_historical_frequency*100)+'%':finite(d.thunder_level)?' · '+t[13]+' '+(d.thunder_level+1):'');
   for(const [field,title] of [['hail_historical_frequency',dt[2]+' ('+t[7]+')'],['snowfall_frequency',dt[3]],['snow_historical_frequency',dt[3]+' ('+t[7]+')'],['rain_frequency',dt[4]],['solid_frequency',dt[5]],['rain_solid_same_day_frequency',dt[6]]])if(finite(d[field]))cell.title+=' · '+title+' '+number(d[field]*100,1)+'%';
   if(data.observedReference&&(finite(d.thunder_historical_frequency)||finite(d.hail_historical_frequency)||finite(d.snow_historical_frequency)))cell.title+=' · '+data.observedReference;
   if(finite(d.snow_source_total_mm)){const sd=snowDetails();cell.title+=' · '+sd[0]+' '+number(d.non_snow_frequency*100,1)+'% · '+sd[1]+' '+number(d.snow_non_snow_same_day_frequency*100,1)+'% · '+sd[2]+' '+number(d.snow_source_total_mm,1)+' mm'+(data.snowReference?' ('+data.snowReference.map(v=>number(v,1)).join(', ')+')':'');}
   if(finite(d.snowfall_water_mm))cell.title+=' · '+dt[3]+' '+number(d.snowfall_water_mm,1)+' mm ('+dt[7]+')';
   grid.append(cell)
  }
  section.append(grid);wrap.append(section)
 }
 dialog.replaceChildren(head,noteTop,wrap,note)
}
function dist(a,b){const r=Math.PI/180,dy=(a.lat-b.lat)*r,dx=(a.lon-b.lon)*r;return 6371*2*Math.asin(Math.min(1,Math.sqrt(Math.sin(dy/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dx/2)**2)))}
async function optionalJson(path){try{return await json(path)}catch{return null}}
const binaryCache=new Map();
async function binary(path){
 if(!binaryCache.has(path))binaryCache.set(path,fetch(path,{cache:'force-cache'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.arrayBuffer()}).then(b=>globalThis.MeteoFoxAnnualData.unpack(b)).catch(e=>{binaryCache.delete(path);throw e}));
 return binaryCache.get(path)
}
function observedOverlay(data,records){
 if(records?.method==null)return data;
 const fields=records.fields||{};
 for(const d of data.days){
  const [m,day]=d.date.slice(5).split('-').map(Number),i=Math.round((Date.UTC(2000,m-1,day)-Date.UTC(2000,0,1))/DAY);
  for(const [src,k] of [['thunder','thunder_historical_frequency'],['hail','hail_historical_frequency'],['falling_snow','snow_historical_frequency']]){
   const f=fields[src];if(f?.status==='valid_observed_frequency'&&finite(f.daily_frequency[i]))d[k]=f.daily_frequency[i]
  }
  if(!finite(d.snowfall_frequency)&&finite(d.snow_historical_frequency)&&d.snow_historical_frequency>=.12)d.icon='🌨️'
 }
 for(const m of data.months)for(const [src,k] of [['thunder','historical_thunder_days_per_month'],['hail','historical_hail_days_per_month']]){
  const f=fields[src],v=f?.months?.find(x=>x.month===m.month)?.expected_days;
  if(f?.status==='valid_observed_frequency'&&finite(v))m[k]=v
 }
 return data
}
async function loadV2(p,year,manifest){
 const api=globalThis.MeteoFoxAnnualData;
 if(!api||!['preview','operational'].includes(manifest.mode)||manifest.mode==='preview'&&manifest.year!==year||manifest.mode==='operational'&&manifest.complete!==true)throw Error('Invalid annual data version');
 const prefix='./annual_climate/',ix=await optionalJson(prefix+'index/'+tile(p)+'.json'),ref=api.resolveReference(ix,p.lat,p.lon);
 if(!ref){
  if(manifest.mode==='preview'&&Array.isArray(manifest.stations)){
   const fallback=manifest.stations.find(s=>dist(s,p)<=s.radius_km);
   if(fallback)return {data:await json(prefix+fallback.file),preview:true}
  }
  throw Error('No valid same-island or mainland climate reference');
 }
 const [lat,lon]=ref.cell,base=api.parse(await binary(prefix+'baseline/'+api.tile(lat,lon)+'.bin.gz'));
 const cell=base.get(api.key(lat,lon));if(!cell)throw Error('Missing climate baseline');
 const seasonal=await optionalJson(prefix+'seasonal/'+api.seasonTile(...ref.location)+'.json');
 let types=null;
 if(manifest.types===true){try{types=api.parseTypes(await binary(prefix+'types/'+Math.round(lat*100)+'_'+Math.round(lon*100)+'.bin.gz'))}catch{}}
 let snow=null;
 if(manifest.snow===true){try{snow=api.parseSnowTile(await binary(prefix+'snow/'+api.tile(lat,lon)+'.bin.gz')).get(api.key(lat,lon))||null}catch{}}
 const data=api.yearScenario(cell,...ref.location,year,seasonal,types,snow?.view);data.reference=ref;if(snow)data.snowReference=snow.source;
 const stations=manifest.observations||[];
 const observed=stations.filter(s=>dist(s,p)<=s.radius_km).sort((a,b)=>dist(a,p)-dist(b,p))[0];
 if(observed){const a=await optionalJson(prefix+observed.file);observedOverlay(data,a);data.observedReference=observed.station||a?.station}
 return {data,preview:manifest.mode==='preview'}
}
async function load(p,year,manifest){
 manifest=manifest||await json('./annual_climate/manifest.json');
 if(manifest.version===2)return loadV2(p,year,manifest);
 if(manifest.version!==1||manifest.year!==year)throw Error('Invalid manifest');
 // Explicitly marked isolated prototype. Never silently substitute a nearby city
 // on production: only a published valid climate cell may be used.
 if(manifest.mode==='preview'){
   const station=manifest.stations.find(s=>dist(s,p)<=s.radius_km);
   if(!station)throw Error('No preview station');
   return {data:await json('./annual_climate/'+station.file),preview:true}
 }
 if(manifest.mode!=='operational'||!finite(manifest.resolution)||manifest.resolution<=0||manifest.resolution>1)throw Error('Invalid manifest');
 const step=manifest.resolution,q={lat:Math.round(p.lat/step)*step,lon:Math.round(p.lon/step)*step};
 const data=await json('./annual_climate/'+year+'/'+tile(q)+'.json'),key=q.lat.toFixed(3)+','+q.lon.toFixed(3);
 if(!(key in data.cells))throw Error('No valid climate cell');
 return {data:data.cells[key],preview:false}
}
async function open(p,label,snapshotFn){
 if(!await isLand(p))return;const t=tr(),d=getDialog(),initialYear=new Date().getUTCFullYear(),id=++serial;
 d.replaceChildren(header(label,initialYear),element('p','mf-annual-status',t[9]));if(!d.open)d.showModal();
 try{
  const manifest=await json('./annual_climate/manifest.json'),year=manifest.mode==='operational'?Math.max(initialYear,manifest.year):manifest.year;
  if(!Number.isInteger(year)||year<initialYear||year>initialYear+1)throw Error('Stale calendar');
  const {data,preview}=await load(p,year,manifest);if(id!==serial||!d.open)return;if(!validCalendar(data,year))throw Error('Invalid calendar');
  render(mergeForecast(data,snapshotFn?.()),label,preview);
 }catch(e){if(id===serial&&d.open)d.replaceChildren(header(label,initialYear),element('p','mf-annual-status',t[10]))}
}
async function bind(button,p,label,snapshotFn){
 if(!button)return;const id={};bound.set(button,id);button.hidden=true;button.onclick=null;
 button.textContent=tr()[0];if(!await isLand(p)||bound.get(button)!==id)return;
 button.hidden=false;window.MeteoFoxMeteogram?.fitLayout?.();button.onclick=()=>open(p,typeof label==='function'?label():label,snapshotFn)
}
function clear(button){if(button){bound.delete(button);button.hidden=true;button.onclick=null;window.MeteoFoxMeteogram?.fitLayout?.()}}
return {validPoint,tile,inLand,isLand,validCalendar,mergeForecast,bind,clear,open,isOpen:()=>!!dialog?.open}
});
