import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const js=readFileSync(new URL('../meteofox_warning_preview.js',import.meta.url),'utf8');
const snapshots={};
const {warningRows,intensity}=runInNewContext(
 js.slice(js.indexOf('const kinds='),js.indexOf('function autoCard('))+';({warningRows,intensity})',
 {snapshots,region:{value:'PT'},thermal:k=>['heat','cold'].includes(k)});
const t=Date.parse('2026-12-23T12:00Z'),h=3600000;
const times=[0,3,6,9,12].map(i=>new Date(t+i*h).toISOString());
const rows=(start=t,now=t)=>warningRows({pos:0},'combined',start,now);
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
assert.equal(rows(t,t+36*h).length,0);
assert.equal(rows(t+36*h).length,0);
