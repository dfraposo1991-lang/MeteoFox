const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const api=require('../meteofox_taf_colours.js');
const {parse,cell,HOUR,parseState}=api;
const shared=fs.readFileSync('meteofox_aviation_codes.js','utf8');
const colors=vm.runInNewContext(shared+'\n;({military:MILITARY_SCALE,flight:flightColors})',{document:{querySelectorAll:()=>[]}});
const at=(s)=>Date.parse(s);
const issue='2026-12-26T05:00:00Z';
const raw='TAF LPPT 260500Z 2606/2615 03008KT 9999 SCT020 TEMPO 2606/2608 3000 BR BKN006 PROB30 TEMPO 2607/2609 1200 BR BKN003 BECMG 2608/2610 4000 BR BKN008 PROB40 TEMPO 2611/2613 0600 FG BKN001 BECMG 2612/2614 9999 NSW SCT020';
const forecast=parse({raw,utc:issue},'LPPT');
assert.equal(forecast.error,undefined);
assert.equal((forecast.end-forecast.start)/HOUR,9);
function get(f,h,mode='military'){return cell(f,h,mode,colors.military,colors.flight);}
for(const mode of ['military','flight']){
 const got=Array.from({length:9},(_,i)=>get(forecast,forecast.start+i*HOUR,mode));
 assert.deepEqual(got.map(c=>c.main.code),mode==='military'?['BLU','BLU','GRN','GRN','GRN','GRN','GRN','GRN','BLU']:['VFR','VFR','IFR','IFR','IFR','IFR','IFR','IFR','VFR']);
 assert.deepEqual(got[1].bands.map(c=>c.label),['TEMPO','PROB30 TEMPO']);
 assert.deepEqual(got[1].bands.map(c=>c.code),mode==='military'?['YLO','AMB']:['IFR','LIFR']);
 assert.equal(got[6].bands[0].label,'PROB40 TEMPO');
 assert.equal(got[6].bands[0].code,mode==='military'?'RED':'LIFR');
 assert.equal(got[3].bands.length,0);
 assert.deepEqual(got[2].mainParts.map(x=>x.code),mode==='military'?['BLU','GRN']:['VFR','IFR']);
 assert.equal(got[2].transition,true);
 assert.deepEqual(got[6].mainParts.map(x=>x.code),mode==='military'?['GRN','BLU']:['IFR','VFR']);
 assert.equal(got[6].transition,true);
 assert.equal(got[4].transition,false);

 assert.equal(get(forecast,forecast.end,mode),null);
 assert.equal(get(forecast,forecast.start-HOUR,mode),null);
}
const month=parse({utc:'2026-12-31T23:00:00Z',raw:'TAF AMD EGLL 312300Z 3124/0124 9999 BKN009 TEMPO 0101/0103 1200 PROB40 0102/0104 BKN002 FM010430 P6SM SCT030'},'EGLL');
assert.equal(month.error,undefined);
assert.equal(month.start,at('2027-01-01T00:00:00Z'));
assert.equal(month.end,at('2027-01-02T00:00:00Z'));
assert.equal(get(month,month.start).main.code,'GRN');
assert.deepEqual(get(month,month.start+2*HOUR).bands.map(x=>x.label),['TEMPO','PROB40']);
assert.equal(get(month,month.start+2*HOUR).bands[0].code,'AMB'); // inherited BKN009
assert.equal(get(month,month.start+2*HOUR).bands[1].code,'AMB'); // inherited vis9999
assert.equal(get(month,month.start+4*HOUR).main.code,'GRN'); // FM within hour: conservative
assert.equal(get(month,month.start+5*HOUR).main.code,'BLU');
// FM does not inherit missing data; conditional groups prior to FM do not survive.
const fm=parse({utc:issue,raw:'TAF LPPT 260500Z 2606/2615 CAVOK PROB30 2606/2615 0800 FG BKN002 FM260930 P6SM'},'LPPT');
assert.equal(get(fm,at('2026-12-26T09:00:00Z')).main.code,'—');
assert.equal(get(fm,at('2026-12-26T10:00:00Z')).bands.length,0);
assert.equal(parseState(['1','1/2SM','SCT008']).visibility,1.5*1609.344);
assert.equal(parseState(['M1/4SM','VV///']).ceiling,null);
assert.equal(parseState(['9999','SCT005','BKN015','OVC050']).ceiling,1500);
assert.equal(parseState(['CAVOK']).ceiling,Infinity);
const overlap=parse({utc:issue,raw:'TAF LPPT 260500Z 2606/2615 CAVOK BECMG 2608/2610 3000 BR BKN006 BECMG 2609/2611 9999 NSW SCT015 PROB30 INTER 2609/2612 0800 FG BKN002'},'LPPT');
assert.equal(get(overlap,overlap.start+3*HOUR).main.code,'YLO');
assert.equal(get(overlap,overlap.start+5*HOUR).main.code,'BLU');
assert.equal(get(overlap,overlap.start+3*HOUR).bands[0].label,'PROB30 INTER');
for(const raw of ['TAF LPPT 260500Z 2606/2615 NIL','TAF LPPT 260500Z 2606/2615 CNL','TAF LPPT 260500Z 2606/2615 CAVOK PROB25 2607/2608 3000','TAF LPPT 260500Z 2606/2615 CAVOK TEMPO 2615/2616 1000','TAF LPPT 260500Z 2606/2615 CAVOK TEMPO']){
 assert.ok(parse({raw,utc:issue},'LPPT').error);
}
assert.ok(parse({raw,utc:issue},'EGLL').error);
// Ceiling changes replace prior cloud layers, wind-only groups keep the prevailing category.
const patch=parse({utc:issue,raw:'TAF LPPT 260500Z 2606/2615 9999 BKN005 BECMG 2608/2610 NSW SCT015 TEMPO 2611/2613 21020G35KT PROB30 2612/2615 3000'},'LPPT');
assert.equal(get(patch,patch.start+2*HOUR).main.code,'YLO');
assert.equal(get(patch,patch.start+4*HOUR).main.code,'BLU');
assert.deepEqual(get(patch,patch.start+6*HOUR).bands.map(b=>[b.label,b.code]),[['PROB30','YLO']]);
assert.equal(get(patch,patch.start+5*HOUR).bands.length,0);
// A visibility change can matter in one scale but not in the other.
const same=parse({utc:issue,raw:'TAF LPPT 260500Z 2606/2615 CAVOK TEMPO 2607/2609 8000 SCT010 PROB40 2607/2609 21020G35KT'},'LPPT');
assert.equal(get(same,same.start+HOUR,'military').bands.length,0);
assert.deepEqual(get(same,same.start+HOUR,'flight').bands.map(b=>[b.label,b.code]),[['TEMPO','MVFR']]);
// BECMG: compare each possible prevailing state rather than only the worst.
// A conditional group may change one state but not the other.
const changing=parse({utc:issue,raw:'TAF LPPT 260500Z 2606/2615 CAVOK BECMG 2608/2610 4000 BKN008 TEMPO 2608/2611 4000 BKN008 PROB30 2608/2611 21020G35KT'},'LPPT');
for(const mode of ['military','flight']){
 assert.deepEqual(get(changing,changing.start+2*HOUR,mode).bands.map(b=>b.label),['TEMPO']);
 assert.equal(get(changing,changing.start+4*HOUR,mode).bands.length,0);
}
// Exact LPMT bulletin reported by the user: wind TEMPO stays BLU (or VFR).
const lpmt=parse({utc:'2026-12-26T11:08:00Z',raw:'TAF LPMT 261108Z 2612/2712 05005KT CAVOK TEMPO 2618/2708 33008KT PROB30 2703/2708 6000 BCFG SCT008'},'LPMT');
for(const mode of ['military','flight']){
 const all=Array.from({length:24},(_,i)=>get(lpmt,lpmt.start+i*HOUR,mode));
 assert.equal(all.flatMap(c=>c.bands).length,5);
 assert.ok(all.flatMap(c=>c.bands).every(b=>b.label==='PROB30'&&b.code===(mode==='military'?'WHT':'MVFR')));
 assert.ok(lpmt.raw.includes('TEMPO 2618/2708 33008KT'));
}
if(fs.existsSync('tests/taf_colours_fixture.json')){
 const snapshot=JSON.parse(fs.readFileSync('tests/taf_colours_fixture.json')).local;
 let actual=0;
 for(const [id,item] of Object.entries(snapshot.taf)){
  if(!item?.raw)continue;const f=parse(item,id);assert.ok(!f.error,id+' '+f.error);
  assert.ok((f.end-f.start)/HOUR<=48,id);
  for(let t=f.start;t<f.end;t+=HOUR){
   for(const mode of ['military','flight'])assert.ok(get(f,t,mode).main.code!=='—',id+' '+item.raw);
  }
  actual++;
 }
 console.log('PASS: '+actual+' TAF test fixtures (including original Portugal reports)');
}
console.log('PASS: 9-hour example, all conditional labels, month/year midnight, FM, BECMG, missing data and cloud/visibility inheritance');
