import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';

const html=readFileSync(new URL('../mapa.html',import.meta.url),'utf8');
const asset=JSON.parse(readFileSync(new URL('../meteofox_airport_places.json',import.meta.url),'utf8'));
assert.ok(Object.keys(asset.countries).length>8000);
assert.ok(!Object.hasOwn(asset.countries,'LPPT'));
assert.deepEqual(['LFPG','EGLL','GMMN','LEVC','KJFK','RJTT','UUEE','UKBB','ZBAA'].map(id=>asset.countries[id]),['FR','GB','MA','ES','US','JP','RU','UA','CN']);
const chunk=html.slice(html.indexOf('let aviationWorldPlaces='),html.indexOf('let aviationNameMeasure='));
assert.ok(chunk.length>0);
const updates=[];
const popup=(id,open)=>({aviationId:id,isPopupOpen:()=>open,getPopup:()=>({update:()=>updates.push(id),getContent:()=>()=>id})});
const marker=[popup('LEVC',true),popup('LPPT',true)];
const world=[popup('LFPG',true),popup('GMMN',false)];
const context={
 document:{documentElement:{lang:'pt-PT'}},AbortSignal,Intl,
 console:{warn:(...args)=>{throw Error(args.join(' '));}},
 aviationTextMode:()=>false,worldMapVisible:()=>true,paintWorldMarkers:()=>{throw Error('unexpected repaint');},
 worldMarkers:{eachLayer:fn=>world.forEach(fn),hasLayer:m=>world.includes(m)},markers:{eachLayer:fn=>marker.forEach(fn)},
 aviationHoverMarker:marker[0],aviationHoverPopup:{setContent:s=>updates.push('hover '+s)},
 requests:0,
 fetch:async(url)=>{assert.equal(url,'./meteofox_airport_places.json?v=2');context.requests++;return {ok:true,text:async()=>JSON.stringify({...asset,countries:{...asset.countries,ABCD:'bad',LPPT:'PT',efgh:'ES'}})};}
};
runInNewContext(chunk+'\nthis.calls={load:loadAviationWorldPlaces,title:aviationWorldTitle,country:aviationWorldCountry,place:aviationWorldPlace}',context);
assert.equal(context.calls.title('LFPG'),'LFPG');
await Promise.all([context.calls.load(),context.calls.load()]);
assert.equal(context.requests,1);
assert.deepEqual(updates,['LFPG','LEVC','hover LEVC']);
assert.equal(context.calls.title('LFPG'),'LFPG · Paris · França');
assert.equal(context.calls.title('GMMN'),'GMMN · Casablanca · Marrocos');
assert.equal(context.calls.title('LEVC','Valência / Aeroporto de Valência'),'LEVC · Valência / Aeroporto de Valência · Espanha');
assert.equal(context.calls.country('LPPT'),'');
assert.equal(context.calls.title('ZZZZ'),'ZZZZ');
assert.equal(context.calls.title('ABCD'),'ABCD');
assert.equal(context.calls.country('efgh'),'');
for(const [locale,spain] of Object.entries({'pt-PT':'Espanha','en-GB':'Spain','es-ES':'España','fr-FR':'Espagne','de-DE':'Spanien','it-IT':'Spagna','ru-RU':'Испания','uk-UA':'Іспанія','zh-CN':'西班牙'})){
 context.document.documentElement.lang=locale;
 assert.equal(context.calls.country('LEVC'),spain,locale);
}
assert.ok(html.includes('safe(aviationWorldTitle(a.id))'), 'world popup uses verified country title');
console.log('PASS NOAA country catalogue, 9 locales, async popup refresh, no duplicate downloads, unknown and nationwide fallback.');
