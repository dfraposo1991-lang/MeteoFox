import test from 'node:test';
import assert from 'node:assert/strict';
import {pointDisplayTemperature,pointDisplayWindDirection} from '../scripts/point_meteogram_display.mjs';
test('2m temperature rounds to nearest whole degree, including negative values',()=>{
 for(const [x,y] of [[12.8,13],[11.2,11],[11.5,12],[-11.5,-12],[-3.2,-3],[-.1,0],[0,0]])assert.equal(pointDisplayTemperature(x),y);
 for(const x of [undefined,null,NaN,Infinity,'12.8'])assert.equal(pointDisplayTemperature(x),null);
});
test('wind bearing rounds to closest ten degrees, preserving north as 0 or 360',()=>{
 for(const [x,y] of [[157,160],[146,150],[144.9,140],[145,150],[354.9,350],[355,360],[359,360],[0,0],[4,0],[5,10],[360,360]])assert.equal(pointDisplayWindDirection(x),y);
 for(const x of [undefined,null,NaN,Infinity,'157'])assert.equal(pointDisplayWindDirection(x),null);
});
test('display formatting leaves raw sample intact',()=>{
 const sample=Object.freeze({temperature:12.8,direction:157,rain:3.72,gust:28.2});
 assert.equal(pointDisplayTemperature(sample.temperature),13);
 assert.equal(pointDisplayWindDirection(sample.direction),160);
 assert.deepEqual(sample,{temperature:12.8,direction:157,rain:3.72,gust:28.2});
});
