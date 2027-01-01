/* Offline regression for the immutable geographic pack and viewport selection. */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
global.window={};
require('../meteofox_satelite.js');
const prototype=window.MeteoFoxSatellite.prototype,dir=path.join(__dirname,'../data/map_borders');
const view=(w,s,e,n)=>({getWest:()=>w,getSouth:()=>s,getEast:()=>e,getNorth:()=>n,pad:()=>view(w,s,e,n)});
(async()=>{
 const manifest=JSON.parse(await fs.readFile(path.join(dir,'manifest-v1.json'))),all=new Map();
 let bytesA=0,total=0;
 for(const [group,parts] of Object.entries(manifest.groups))for(const p of parts){
  const packed=await fs.readFile(path.join(dir,p.file));assert.equal(packed.length,p.bytes);assert.equal(crypto.createHash('sha256').update(packed).digest('hex'),p.sha256);
  const d=JSON.parse(zlib.gunzipSync(packed));assert.equal(d.features.length,p.features);
  total+=p.bytes;if(group==='A')bytesA+=p.bytes;
  for(const f of d.features){assert.ok(!all.has(f.id));assert.ok(f.geometry.coordinates.length>0);all.set(f.id,f);const [w,s,e,n]=f.bbox;
   assert.equal(group==='A',w<=30&&e>=-49&&s<=65&&n>=17);}
 }
 assert.equal(all.size,242);assert.ok(bytesA<300000);assert.ok(total<900000);
 // Test the production loader using only the actual immutable local static bytes.
 const origFetch=global.fetch;let requests=0;
 global.fetch=async u=>{requests++;const f=u.split('/').pop();return new Response(await fs.readFile(path.join(dir,f)),{headers:{'content-type':'application/octet-stream'}})};
 try{
  const sat=Object.create(prototype),ingested=new Set();
  sat.addBorderFeatures=fs=>{for(const f of fs){assert.ok(!ingested.has(f.id));ingested.add(f.id)};};
  await Promise.all([sat.loadBorderGroup('A'),sat.loadBorderGroup('A')]);assert.equal(ingested.size,65);assert.equal(requests,manifest.groups.A.length);
  await sat.loadBorderGroup('A');assert.equal(requests,manifest.groups.A.length);
  await sat.loadBorderGroup('world');assert.equal(ingested.size,242);assert.equal(requests,manifest.groups.A.length+manifest.groups.world.length);
 }finally{global.fetch=origFetch}
 const sat=Object.create(prototype),rendered=new Map();
 sat.satOn=true;sat.bordersPending=[...all.values()];
 sat.bordersLayer={addData(features){for(const f of features){assert.ok(!rendered.has(f.id));rendered.set(f.id,f)}}};
 let bounds=view(-25,27,3,51);sat.map={getBounds:()=>bounds};
 assert.equal(sat.needsWorldBorders(),false);sat.ensureVisibleBorders();
 assert.ok(rendered.size>0&&rendered.size<all.size);
 const checkView=(w,s,e,n)=>{
  bounds=view(w,s,e,n);sat.ensureVisibleBorders();
  for(const [id,f] of all){const [x0,y0,x1,y1]=f.bbox;if(x0<=e&&x1>=w&&y0<=n&&y1>=s)assert.ok(rendered.has(id));}
 };
 checkView(-49,17,30,65);checkView(110,15,160,50);assert.equal(sat.needsWorldBorders(),true);
 checkView(-180,-90,180,90);assert.equal(rendered.size,242);assert.equal(sat.bordersPending.length,0);
 const map=await fs.readFile(path.join(__dirname,'../mapa.html'),'utf8');
 assert.match(map,/initialBase=Object\.hasOwn\(baseLayers,savedMapView\?\.base\)/);
 assert.match(map,/if\(appMap\.hasLayer\(markers\)\)\{paintMarkers\(\);refreshVisibleAviation\(\);queueWorldAviation\(\);\}/);
 assert.match(map,/const valenciaRequest=fetch\(VALENCIA_DATA_URL/);
 console.log('242 exact geometries, SHA, regional/world viewport, no duplicates, restored-base and aviation guards: OK');
})().catch(e=>{console.error(e);process.exit(1)});
