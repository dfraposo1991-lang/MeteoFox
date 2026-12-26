const assert=require('node:assert/strict');
const {gzipSync}=require('node:zlib');
const w=require('../meteofox_world_aviation.js');
const now=Date.parse('2026-12-26T22:30:00Z'), utc=new Date(now).toISOString();
const report=raw=>({raw,utc});
const raw={checked_utc:utc,metar:{LPPT:report('NOAA LPPT must never display'),LFPG:report('METAR LFPG 262230Z 25008KT CAVOK'),LEVC:report('METAR LEVC 262230Z CAVOK')},speci:{LPPT:report('SPECI LPPT'),EGLL:report('SPECI EGLL')},taf:{LPZZ:report('TAF LPZZ'),LFPG:report('TAF LFPG')},positions:{LPPT:[38.7,-9.1],LFPG:[49,2.55],EGLL:[51,-.4],LEVC:[39,-.4],KJFK:[NaN,-70]},history:{LPPT:['never']}};
(async()=>{
 const d=w.sanitize(raw,now);
 assert(!JSON.stringify(d).includes('LPPT'));assert(!JSON.stringify(d).includes('LPZZ'));assert(!d.history);
 assert.equal(w.current(d,'LPPT'),null);assert.equal(w.current(d,'EGLL').raw,'SPECI EGLL');
 assert.deepEqual(d.positions.LFPG,[49,2.55]);assert(!d.positions.KJFK);
 let time=now,calls=0;
 const loader=w.createLoader(async(url)=>{assert.match(url,/raw\.githubusercontent\.com\/dfraposo1991-lang\/MeteoFox\/main\/data\/aviation_world\.json\.gz/);calls++;return new Response(gzipSync(JSON.stringify(raw)))},()=>time);
 await Promise.all([loader.load(),loader.load(),loader.load()]);assert.equal(calls,1);
 time+=599999;await loader.load();assert.equal(calls,1);
 time+=1;await loader.load();assert.equal(calls,2);
 assert.equal(loader.peek().metar.LPPT,undefined);
 console.log('PASS worldwide snapshot filters Portuguese codes, no history, one fetch per ten minutes');
})().catch(err=>{console.error(err);process.exit(1)});
