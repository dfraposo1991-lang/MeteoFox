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
