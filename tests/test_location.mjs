import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),l=require('../meteofox_location.js');
const data=JSON.parse(readFileSync(new URL('../meteofox_location_regions.json',import.meta.url)));
for(const [lat,lon,area,label] of [[38.722,-9.139,'B','Lisboa'],[41.16,-8.63,'B','Porto'],[32.65,-16.91,'A','Funchal · Madeira'],[38.53,-28.63,'A','Horta · Açores'],[37.74,-25.67,'A','Ponta Delgada · Açores'],[40.416,-3.703,'A','Comunidade de Madrid'],[48.857,2.352,'A','Paris'],[39.47,-0.38,'A','Valência'],[51.5,-.13,'A','Cidade de Westminster'],[59.91,10.75,'A','Oslo'],[60.17,24.94,'A','Uusimaa'],[65.25,25,null,null]]){
 assert.equal(l.area(lat,lon),area);assert.equal(l.name(data,lat,lon),label);
}
assert.equal(l.name(data,38,-36),null);
assert.equal(l.forecastPoint(100,0),null);assert.deepEqual(l.forecastPoint(38.7222,-9.139),{lat:38.72,lon:-9.14});
assert.ok(l.distance({lat:38.72,lon:-9.14},{lat:38.73,lon:-9.14})<5);
assert.ok(l.distance({lat:38.72,lon:-9.14},{lat:41.16,lon:-8.63})>5);
console.log('PASS: location regions, coordinate bounds, privacy rounding, and motion guard');
