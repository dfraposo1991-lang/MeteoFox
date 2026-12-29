const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||'web'),checks=JSON.parse(fs.readFileSync(process.argv[3]));
const annual=require(path.join(root,'meteofox_annual.js')),api=require(path.join(root,'meteofox_annual_data.js'));
const v=JSON.parse(fs.readFileSync(path.join(root,'annual_climate','validated.json'))),cache=new Map();
function resolve(lat,lon){
 const p={lat,lon},t=annual.tile(p);
 if(!cache.has(t)){const index=path.join(root,'annual_climate','index',t+'.json'),land=path.join(root,'annual_land',t+'.json');cache.set(t,[fs.existsSync(index)?JSON.parse(fs.readFileSync(index)):null,fs.existsSync(land)?JSON.parse(fs.readFileSync(land)):null]);}
 const [ix,poly]=cache.get(t);assert(annual.inLand(poly,p),'Not in land polygon: '+JSON.stringify(p));
 return api.resolveReference(ix,lat,lon);
}
assert.equal(v.mainland.length,21652);assert.equal(checks.length,440);
for(const [lat,lon] of v.mainland){const m=resolve(lat,lon);assert.equal(m?.source,'mainland');assert.deepEqual(m.cell,[lat,lon]);}
for(const [island,name,lat,lon,y,x] of checks){const m=resolve(lat,lon);assert.equal(m?.source,'island',name);assert.equal(m.island,island,name);assert.deepEqual(m.cell,[y,x],name);}
for(const p of [{lat:35,lon:-30},{lat:37.5,lon:-25.5},{lat:65.0001,lon:24.7}]){
 if(!annual.validPoint(p))continue;const t=annual.tile(p),f=path.join(root,'annual_land',t+'.json');assert(!fs.existsSync(f)||!annual.inLand(JSON.parse(fs.readFileSync(f)),p));
}
console.log('All 21,652 continental target cells and 440 island references resolve to the exact validated cell, including Area A northern edge.');
