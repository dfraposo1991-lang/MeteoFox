const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const script=fs.readFileSync('meteofox_ui_freshness.js','utf8');
const a='a'.repeat(64),b='b'.repeat(64);
async function run({ua='Android',platform='',maxTouchPoints=0,standalone=false,appleStandalone=false,current=a,revision=b,href='https://meteofox.pt/index.html?tab=aerodromes#visual-dados',online=true,fail=false,previous=null}={}){
 const location=new URL(href),reloads=[],timers=[],handlers={},stored=new Map(),fetches=[];
 location.replace=url=>reloads.push(url);
 if(previous)stored.set('meteofox.ui.lastReload.v1',JSON.stringify(previous));
 const window={matchMedia:()=>({matches:standalone}),addEventListener:(name,fn)=>handlers[name]=fn};window.parent=window;
 const document={documentElement:{classList:{contains:()=>false}},querySelector:()=>({content:current}),visibilityState:'visible',addEventListener:(name,fn)=>handlers[name]=fn};
 const fakeDate={now:()=>1800000000000};
 vm.runInNewContext(script,{window,location,document,navigator:{userAgent:ua,platform,maxTouchPoints,onLine:online,standalone:appleStandalone},URL,URLSearchParams,Date:fakeDate,AbortSignal,Element:class{},setTimeout:fn=>timers.push(fn),sessionStorage:{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)},fetch:async(url,options)=>{fetches.push([url,options]);if(fail)throw Error('offline');return{ok:true,text:async()=>JSON.stringify({revision})}}});
 for(const fn of timers)await fn();
 if(handlers.pageshow)await handlers.pageshow(); // rate limit
 return {reloads,fetches};
}
(async()=>{
 let r=await run();assert.equal(r.fetches.length,1);assert.equal(r.reloads.length,1);
 let dest=new URL(r.reloads[0]);assert.equal(dest.searchParams.get('tab'),'aerodromes');assert.equal(dest.searchParams.get('mf_ui'),b);assert.equal(dest.hash,'#visual-dados');assert.equal(r.fetches[0][1].cache,'no-store');
 assert.equal((await run({revision:a})).reloads.length,0);
 assert.equal((await run({revision:'bad'})).reloads.length,0);
 assert.equal((await run({fail:true})).reloads.length,0);
 assert.equal((await run({online:false})).fetches.length,0);
 assert.equal((await run({ua:'Windows'})).fetches.length,0);
 assert.equal((await run({ua:'iPhone'})).reloads.length,1);
 assert.equal((await run({ua:'Macintosh',platform:'MacIntel',maxTouchPoints:5})).reloads.length,1);
 assert.equal((await run({ua:'Macintosh',platform:'MacIntel',maxTouchPoints:0})).fetches.length,0);
 assert.equal((await run({ua:'iPhone',appleStandalone:true})).reloads.length,1);
 assert.equal((await run({ua:'Windows',standalone:true})).reloads.length,1);
 assert.equal((await run({href:'https://localhost/index.html'})).fetches.length,0);
 assert.equal((await run({current:'__MF_UI_REVISION__'})).fetches.length,0);
 assert.equal((await run({href:'https://meteofox.pt/index.html?mf_ui='+b,previous:{revision:b,time:1800000000000-2000}})).reloads.length,0);
 console.log('PASS Android UI revision, throttled, same/invalid/offline no refresh, preserved deep link.');
})().catch(e=>{console.error(e);process.exit(1)});
