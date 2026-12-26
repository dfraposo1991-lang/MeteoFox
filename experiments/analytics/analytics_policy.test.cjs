'use strict';
const assert=require('node:assert/strict');
const policy=require('./analytics_policy.cjs');
function storage(initial={}){
  const values=new Map(Object.entries(initial));
  return {values,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
}
let t=1700000000000, signal=false,n=0;
function make(overrides={}){
  return policy.create({origin:'https://meteofox.pt',protocol:'https:',topLevel:true,
    preferences:storage(),sessions:storage(),privacySignal:()=>signal,now:()=>t,
    randomId:()=>String(++n).padStart(32,'0'), ...overrides});
}
const ctx={visible:true,online:true,platform:'browser',icao:'LPPT',coords:[1,2],url:'?q=private'};
let prefs=storage(),sess=storage(),p=make({preferences:prefs,sessions:sess});
assert.equal(p.consent(),'unset');
assert.equal(p.prepare('feature','map',ctx),null);
assert.equal(prefs.values.size,0);assert.equal(sess.values.size,0);assert.equal(n,0);
assert.equal(p.setConsent('granted'),true);
assert.equal(p.prepare('feature','LPPT',ctx),null);
assert.equal(p.prepare('feature','__proto__',ctx),null);
assert.equal(p.prepare('feature','map',{...ctx,platform:'secret'}),null);
assert.equal(p.prepare('feature','map',{...ctx,visible:false}),null);
assert.equal(p.prepare('feature','map',{...ctx,online:false}),null);
assert.equal(n,0);
const e=p.prepare('feature','map',ctx);
assert.deepEqual(e,{v:1,kind:'feature',platform:'browser',session:'00000000000000000000000000000001',feature:'map'});
assert.equal(Object.isFrozen(e),true);
assert.equal(policy.validateEvent(e),true);
for(const malformed of [null,[],{...e,icao:'LPPT'},{...e,coords:[1,2]},
  {...e,session:'actual-user'},{...e,feature:'query=private'},{...e,kind:'error'},
  {...e,v:2},{...e,platform:'untrusted'}])assert.equal(policy.validateEvent(malformed),false);
assert.equal(p.prepare('feature','map',ctx),null);
assert.ok(p.prepare('feature','radar',ctx));
t+=59999;assert.equal(p.prepare('feature','map',ctx),null);
t++;assert.ok(p.prepare('feature','map',ctx));
assert.ok(policy.validateEvent(p.prepare('visit',null,ctx)));assert.equal(p.prepare('visit',null,ctx),null);
assert.ok(policy.validateEvent(p.prepare('presence',null,ctx)));assert.equal(p.prepare('presence',null,ctx),null);
assert.equal(p.prepare('presence','secret',ctx),null);
t+=209999;assert.equal(p.prepare('presence',null,ctx),null);
t++;assert.ok(p.prepare('presence',null,ctx));
t+=239000;assert.ok(p.prepare('presence',null,ctx));
assert.ok(p.setConsent('denied'));assert.equal(p.prepare('feature','taf_colours',ctx),null);
assert.equal(sess.values.size,0);assert.equal(p.consent(),'denied');
assert.ok(p.setConsent('granted'));let e2=p.prepare('feature','map',ctx);assert.notEqual(e2.session,e.session);
const same=make({preferences:prefs,sessions:sess});
assert.equal(same.prepare('feature','map',ctx).session,e2.session);
t+=24*60*60*1000;
assert.notEqual(same.prepare('feature','map',ctx).session,e2.session);
assert.ok(same.setConsent('granted'));
signal=true;assert.equal(same.consent(),'denied');assert.equal(same.prepare('feature','map',ctx),null);assert.equal(same.setConsent('granted'),false);
signal=false;
for(const patch of [{origin:'https://meteofox.pt.invalid'},{origin:'http://meteofox.pt',protocol:'http:'},{topLevel:false},{origin:'null'}]){
  let pp=make(patch);assert.equal(pp.setConsent('granted'),false);assert.equal(pp.prepare('visit',null,ctx),null);
}
const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')},removeItem(){throw Error('blocked')}};
assert.equal(make({preferences:blocked}).setConsent('granted'),false);
let blockedSession=make({sessions:blocked});assert.ok(blockedSession.setConsent('granted'));assert.equal(blockedSession.prepare('visit',null,ctx),null);
assert.equal(policy.featureForTab('models'),'comparator');
assert.equal(policy.featureForTab('precipGust'),'products');assert.equal(policy.featureForTab('__proto__'),null);
assert.equal(policy.platform({apk:true,standalone:true}),'android_apk');
assert.equal(policy.platform({standalone:true}),'pwa');assert.equal(policy.platform({}),'browser');
console.log('Analytics policy tests passed: consent, denial, withdrawal, signals, eligibility, scope, safe payloads, throttling, and session expiry');
