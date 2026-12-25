import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const js=readFileSync(new URL('../meteofox_warning_preview.js',import.meta.url),'utf8');
const snapshots={};
const {warningRows,areaSummary,intensity,nationalClock,indexAt,territory}=runInNewContext(
 js.slice(js.indexOf('const kinds='),js.indexOf('function autoCard('))+';({warningRows,areaSummary,intensity,nationalClock,indexAt,territory})',
 {snapshots,thermal:k=>['heat','cold'].includes(k)});
const t=Date.parse('2026-12-23T12:00Z'),h=3600000;
const times=[0,3,6,9,12].map(i=>new Date(t+i*h).toISOString());
const rows=(now=t)=>warningRows({pos:0},now);
assert.equal(rows().length,0);
snapshots.rain={regions:{PT:{combined:{times,values:[[0,1,1,0,1]],mm1:[[0,11,13,0,10]],mm6:[[0,34,32,0,31]]}}}};
snapshots.gust={regions:{PT:{combined:{times,values:[[3,3,2,0,0]],kmh:[[135,141,111,0,0]]}}}};
snapshots.cold={regions:{PT:{IFS:{times:['2026-12-23T00:00Z','2026-12-24T00:00Z'],
 ends:['2026-12-24T00:00Z','2026-12-25T00:00Z'],values:[[1,1]],celsius:[[-3,-6]]}}}};
const events=rows();
assert.equal(events.length,5);
assert.equal(events[0].b,t+6*h);
assert.equal(intensity(events[0]),'76 kt (141 km/h)');
assert.equal(events[1].n,2);
assert.equal(intensity(events[2]),'-6 °C');
assert.equal(intensity(events[3]),'13 mm/1h · 34 mm/6h');
assert.equal(events[4].a,t+12*h);
assert.equal(rows(t+6*h)[0].n,2);
// An individual model must never introduce or suppress a combined warning.
snapshots.rain.regions.PT.GFS={times,values:[[3,3,3,3,3]]};
assert.equal(rows().filter(r=>r.k==='rain').length,2);
assert.equal(rows().some(r=>r.source==='GFS'),false);
assert.equal(rows(t+36*h).length,0);

// Different model runs and local dates share a UTC cursor, never a positional index.
const west={times:times.slice(1,4)},east={times:times.slice(0,3)};
assert.deepEqual([...nationalClock([west,east],false,[])],[t,t+3*h,t+6*h,t+9*h]);
assert.equal(indexAt(west,t,false),-1);
assert.equal(indexAt(west,t+3*h,false),0);
assert.equal(indexAt(east,t+3*h,false),1);
const day=offset=>({times:[new Date(t+offset*h).toISOString()],ends:[new Date(t+(offset+24)*h).toISOString()]});
assert.deepEqual([...nationalClock([day(0),day(1)],true,[t+3*h,t+27*h])],[t,t+h,t+3*h,t+24*h]);
assert.equal(indexAt(day(1),t,true),-1);
assert.equal(indexAt(day(1),t+24*h,true),0);
assert.equal(indexAt(day(0),t+24*h,true),-1);
assert.equal(territory({properties:{district:'Madeira'}}),'Madeira');
const island={pos:0,properties:{district:'Açores'}};
assert.equal(warningRows(island,t).length,0);
snapshots.rain.regions['Açores']={combined:{times,values:[[0,2,0,0,0]],mm1:[[0,25,0,0,0]]}};
assert.equal(intensity(warningRows(island,t)[0]),'25 mm/1h');

// A chart on another run may share a validity but not its slider index.
const page=readFileSync(new URL('../mapa.html',import.meta.url),'utf8');
const frames=[0,3,9].map(hour=>({stamp:t+hour*h}));
const rendered=[],hidden=[];
const fixture={window:{wxFail:()=>hidden.push(true),wxRefreshPoint:()=>{}},
 grid:{frames},mode:'rain',time:{value:'0'},frameStamp:(_,f)=>f.stamp,
 drawSequence:0,windRequest:0,renderedFrame:null,valid:{},mfCompactUTC:String,
 removeMulti(){fixture.renderedFrame=null},refreshBarbs(){},
 draw(){fixture.renderedFrame=frames[+fixture.time.value];rendered.push(fixture.renderedFrame.stamp)}};
runInNewContext(page.slice(page.indexOf('window.wxProductTimes='),page.indexOf('window.wxNative=select;')),fixture);
fixture.window.wxFollowAuto(t+9*h);
fixture.window.wxFollowAuto(t+9*h);
assert.deepEqual(rendered,[t+9*h]);
fixture.window.wxFollowAuto(t+6*h);
assert.equal(fixture.renderedFrame,null);
assert.equal(hidden.length,1);
fixture.window.wxEndAuto();
assert.deepEqual(rendered,[t+9*h,t+9*h]);
fixture.window.wxFollowAuto(t+3*h);
fixture.window.wxEndAuto();
assert.equal(fixture.time.value,'1');
assert.ok(!js.includes('waRegion'));
snapshots.snow={regions:{PT:{IFS:{times,values:[[2,2,0,0,0]],mm6:[[5,7]],mm24:[[null,12]]}}}};
const snow=rows().find(r=>r.k==='snow');
assert.equal(snow.source,'IFS');
assert.equal(snow.b,t+6*h);
assert.equal(intensity(snow),'7 mm/6h · 12 mm/24h (eq. água)');

// The main map shows the peak while the card retains every distinct period.
snapshots.rain.regions['Açores'].combined.values=[[1,1,2,2,0]];
const summary=areaSummary(island,t);
assert.equal(summary.level,2);
assert.deepEqual([...summary.rows].map(r=>[r.n,r.a,r.b]),[[1,t,t+6*h],[2,t+6*h,t+12*h]]);
assert.equal(areaSummary(island,t+12*h).level,0);

// Presentation order uses existing geographic features without touching forecast indices.
const geo=JSON.parse(readFileSync(new URL('../avisos_limites.json',import.meta.url),'utf8'));
const original=geo.districts.concat(geo.municipalities);
original.forEach((f,i)=>f.pos=i);
const {warningGeographicOrder}=runInNewContext(
 js.slice(js.indexOf('const geographicWarningCache='),js.indexOf('function chronology(host)'))+';({warningGeographicOrder})',
 {territory,regions:['PT','Açores','Madeira']});
const ordered=[...warningGeographicOrder(geo)];
assert.equal(ordered.length,328);
assert.equal(new Set(ordered.map(e=>e.f)).size,328);
assert.equal(geo.districts.concat(geo.municipalities).every((f,i)=>f===original[i]&&f.pos===i),true);
assert.deepEqual(ordered.filter(e=>e.key==='districts').map(e=>e.name),[
 'Viana do Castelo','Braga','Vila Real','Bragança','Porto','Viseu','Guarda','Aveiro','Coimbra','Castelo Branco','Leiria',
 'Santarém','Portalegre','Lisboa','Évora','Setúbal','Beja','Faro','Açores','Madeira']);
assert.equal(ordered.findIndex(e=>e.region==='Açores'),296);
assert.equal(ordered.findIndex(e=>e.region==='Madeira'),316);
for(const district of ordered.filter(e=>e.key==='districts'&&e.region==='PT')){
 const group=ordered.filter(e=>e.district===district.district);
 assert.equal(group[0],district);
 assert.ok(group.slice(1).every((e,i,a)=>i===0||a[i-1].lat>=e.lat));
 assert.equal(ordered.indexOf(group.at(-1))-ordered.indexOf(group[0])+1,group.length);
}
const azores=ordered.filter(e=>e.region==='Açores');
assert.equal(azores[0].name,'Açores');
assert.deepEqual([...new Set(azores.slice(1).map(e=>e.code.slice(0,2)))],['48','49','47','46','45','44','43','42','41']);
const madeira=ordered.filter(e=>e.region==='Madeira');
assert.equal(madeira[0].name,'Madeira');
assert.ok(madeira.slice(1).every((e,i,a)=>i===0||a[i-1].lat>=e.lat));
assert.equal(warningGeographicOrder(geo),warningGeographicOrder(geo));

// Both AUTO tables call chronology. Verify its actual filtering, original warning
// contents/order within an area, and that the timeline exposes icons on bars only.
function element(tag,text='',className=''){
 return {tag,text,className,style:{},dataset:{},children:[],attributes:{},
  append(...items){this.children.push(...items)},replaceChildren(){this.children=[]},
  setAttribute(k,v){this.attributes[k]=v},getBoundingClientRect(){return {left:0,right:0}}};
}
const input={value:''},select={value:'all'},chart=element('div');
const host={innerHTML:'',querySelector:s=>s==='input'?input:s==='select'?select:chart};
let chronRows=[];
const chronContext={db:geo,warningGeographicOrder,Date,regions:['PT','Açores','Madeira'],kinds:['gust'],
 snapshots:{gust:{regions:{PT:{combined:{times:['2099-01-01T00:00Z']}}}}},step:h,thermal:()=>false,
 warningRows:(f,now)=>[{a:now+h,b:now+2*h,n:2,k:'gust'},{a:now,b:now+h,n:1,k:'gust'}],
 symbols:{gust:'💨'},names:{gust:'Rajadas'},palette:['','yellow','orange'],levels:['','Amarelo','Laranja'],intensity:()=> '100 km/h',
 chartObserver:null,window:{MeteoFoxWarningPreview:{timeline:(_,r)=>{chronRows=r;return {disconnect(){}}}}}};
runInNewContext(js.slice(js.indexOf('function chronology(host)'),js.indexOf('const onPage='))+';chronology(host)',{...chronContext,host});
assert.equal(chronRows.length,656);
assert.deepEqual(Array.from(chronRows.filter((_,i)=>i%2===0),e=>e.id.split(' · ')[0]),ordered.map(e=>e.name));
assert.equal(chronRows[0].n,1);assert.equal(chronRows[1].n,2);
assert.ok(!host.innerHTML.includes('Experimental, sem valor oficial'));
select.value='districts';select.onchange();assert.equal(chronRows.length,40);
input.value='acores';input.oninput();assert.equal(chronRows.length,2);assert.equal(chronRows[0].id,'Açores · região');
const timeline=runInNewContext(js.slice(js.indexOf(' function timeline(body,'),js.indexOf(' async function mfCentralWarnings'))+';timeline',{
 make:element,warningDays:()=>[],warningAxis(){},boundaryTimes:()=>[],labelLanes:()=>({lanes:[],count:0}),stamp:String,ResizeObserver:class{observe(){}}});
const body=element('body');timeline(body,chronRows,t,t,t+48*h);
const rowGroup=body.children[0].children[0].children[0].children[1];
const first=rowGroup.children[0],second=rowGroup.children[1];
assert.equal(first.children[0].text,'Açores · região');assert.equal(first.children[0].children.length,0);
assert.equal(second.children[0].text,'');assert.equal(second.children[0].children.length,0);
assert.equal(first.children[1].children[0].text,'💨');
assert.ok(first.children[1].children[0].attributes['aria-label'].includes('Rajadas'));
console.log('AUTO chronology: 328 original features, geographic order, scoped search, bar labels and legend verified');

// The main-map AUTO controls link directly to the portal's AUTO tab, but the
// portal's own AUTO map does not show a redundant link to itself.
const styleStart=js.indexOf("document.body.insertAdjacentHTML('beforeend',`<style>");
const styleEnd=js.indexOf('const menu=el(\'waMenu\')',styleStart);
const mapMarkup=home=>{
 let markup='';runInNewContext(js.slice(styleStart,styleEnd),{home,document:{body:{insertAdjacentHTML:(_,html)=>markup=html}}});return markup
};
const more=mapMarkup(false).match(/<a id="waMapMore" href="([^"]+)">Mais informações<\/a>/);
assert.ok(more);
assert.equal(new URL(more[1],'https://meteofox.pt/mapa.html').href,'https://meteofox.pt/index.html?avisos=auto');
assert.ok(!mapMarkup(true).includes('<a id="waMapMore"'));
const renderCard=runInNewContext(js.slice(js.indexOf('function autoCard('),js.indexOf('let activeCard;'))+';autoCard',{
 document:{createElement:tag=>element(tag)},area:{value:'municipalities'},territory,
 labelFor:k=>k,levels:['','Amarelo','Laranja','Vermelho'],intensity:()=> '46 kt (86 km/h)',fmt:ms=>new Date(ms).toISOString().slice(5,13)});
const card=renderCard({properties:{name:'Lajes do Pico',district:'Açores'}},[
 {a:t,b:t+3*h,k:'gust',n:1,source:'combined'},{a:t,b:t+3*h,k:'rain',n:2,source:'combined'}],t-h);
const gustPeriod=card.children[1].children[3],rainPeriod=card.children[2].children[3];
assert.equal(gustPeriod.textContent,'12-23T12 - 12-23T15');
assert.equal(rainPeriod.textContent,gustPeriod.textContent);
assert.match(gustPeriod.title,/estimada/);assert.match(gustPeriod.attributes['aria-label'],/fim estimado/);
assert.equal(rainPeriod.title,undefined);
console.log('AUTO map: direct portal link and clean date separator verified');
