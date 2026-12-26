/* Inert analytics policy prototype. No DOM, timers, fetch, workers or third-party code. */
(function(factory){
  if(typeof module==='object'&&module.exports) module.exports=factory();
  else if(typeof window!=='undefined') window.MeteoFoxAnalyticsPolicy=factory();
})(function(){
  'use strict';
  const CONSENT_KEY='meteofox.analytics-consent.v1';
  const SESSION_KEY='meteofox.analytics-session.v1';
  const FEATURES=Object.freeze([
    'map','overview','products','comparator','aerodromes','synop','space_weather',
    'warnings_auto','warnings_official','warnings_cimfa',
    'radar','satellite','meteogram','skew_t','taf_colours','aviation_history',
    'route','app_download','pwa_install'
  ]);
  const PLATFORMS=Object.freeze(['browser','android_apk','pwa']);
  const ENTITIES=Object.freeze({
    'overview':'overview','precipGust':'products','models':'comparator',
    'aerodromes':'aerodromes','synop':'synop','spaceWeather':'space_weather'
  });
  const featureSet=new Set(FEATURES), platformSet=new Set(PLATFORMS);
  const SESSION_MAX_MS=24*60*60*1000;
  const FEATURE_MIN_MS=60*1000, PRESENCE_MIN_MS=4*60*1000;
  const ID_RE=/^[a-f0-9]{32}$/;
  function read(storage,key){try{return storage.getItem(key);}catch(_){return null;}}
  function store(storage,key,value){try{storage.setItem(key,value);return storage.getItem(key)===value;}catch(_){return false;}}
  function remove(storage,key){try{storage.removeItem(key);}catch(_){}}
  function isEligible({origin,topLevel,protocol}){
    return origin==='https://meteofox.pt'&&protocol==='https:'&&topLevel===true;
  }
  function platform({apk,standalone}={}){
    return apk===true?'android_apk':standalone===true?'pwa':'browser';
  }
  function create(options){
    const prefs=options.preferences, sessions=options.sessions, now=options.now, randomId=options.randomId;
    let lastFeature=new Map(), lastPresence=-Infinity, visitSent=false, session=null;
    const eligible=()=>isEligible(options)&&!options.privacySignal();
    function clearSession(){
      session=null;lastFeature.clear();lastPresence=-Infinity;visitSent=false;
      remove(sessions,SESSION_KEY);
    }
    function consent(){
      if(revoke||!eligible())return 'denied';
      const value=read(prefs,CONSENT_KEY);
      return value==='granted'||value==='denied'?value:'unset';
    }
    function setConsent(value){
      if(value!=='denied'&&value!=='granted')return false;
      if(value==='denied'){
        // Revocation clears in-memory and browser-session state, even if storage is unavailable.
        clearSession();
        revoke=true;
        const saved=store(prefs,CONSENT_KEY,'denied');
        if(!saved)remove(prefs,CONSENT_KEY);
        else revoke=false;
        return saved;
      }
      if(!eligible())return false;
      if(!store(prefs,CONSENT_KEY,'granted'))return false;
      revoke=false;
      return true;
    }
    let revoke=false;
    function obtainSession(t){
      if(session&&session.createdAt<=t&&t-session.createdAt<SESSION_MAX_MS)return session;
      let saved=null;
      try{saved=JSON.parse(read(sessions,SESSION_KEY));}catch(_){}
      if(saved&&ID_RE.test(saved.id)&&Number.isSafeInteger(saved.createdAt)&&saved.createdAt<=t&&t-saved.createdAt<SESSION_MAX_MS){
        session={id:saved.id,createdAt:saved.createdAt};
        return session;
      }
      let id;
      try{id=randomId();}catch(_){return null;}
      if(typeof id!=='string'||!ID_RE.test(id))return null;
      const next={id,createdAt:t};
      if(!store(sessions,SESSION_KEY,JSON.stringify(next)))return null;
      session=next;lastFeature.clear();lastPresence=-Infinity;visitSent=false;
      return session;
    }
    function prepare(kind,feature,ctx={}){
      if(revoke||consent()!=='granted'){if(session||read(sessions,SESSION_KEY)!==null)clearSession();return null;}
      if(ctx.visible!==true||ctx.online!==true)return null;
      if(!platformSet.has(ctx.platform))return null;
      if(kind==='feature'){
        if(!featureSet.has(feature))return null;
      }else if(kind==='visit'||kind==='presence'){
        if(feature!==null&&feature!==undefined)return null;
      }else return null;
      const t=now();
      if(!Number.isSafeInteger(t)||t<0)return null;
      const active=obtainSession(t);
      if(!active)return null;
      if(kind==='feature'){
        if(t-(lastFeature.get(feature)??-Infinity)<FEATURE_MIN_MS)return null;
        lastFeature.set(feature,t);
      }else if(kind==='presence'){
        if(t-lastPresence<PRESENCE_MIN_MS)return null;lastPresence=t;
      }else if(kind==='visit'){
        if(visitSent)return null;visitSent=true;
      }
      // Fixed event shape. NEVER copy user content, URL, queries, ICAO, coordinates,
      // page titles, referrer, identifiers from other app components, device properties.
      const event={v:1,kind,platform:ctx.platform,session:active.id};
      if(kind==='feature')event.feature=feature;
      return Object.freeze(event);
    }
    return Object.freeze({consent,setConsent,prepare,clearSession});
  }
  // Server-side schema gate: reject extra keys rather than silently retain
  // accidental query strings or coordinates. Does not authenticate public events.
  function validateEvent(event){
    if(!event||typeof event!=='object'||Array.isArray(event))return false;
    if(event.v!==1||!platformSet.has(event.platform)||typeof event.session!=='string'||!ID_RE.test(event.session))return false;
    if(event.kind!=='feature'&&event.kind!=='visit'&&event.kind!=='presence')return false;
    const keys=event.kind==='feature'?['feature','kind','platform','session','v']:['kind','platform','session','v'];
    if(Object.keys(event).sort().join(',')!==keys.join(','))return false;
    return event.kind!=='feature'||featureSet.has(event.feature);
  }
  function featureForTab(id){return Object.prototype.hasOwnProperty.call(ENTITIES,id)?ENTITIES[id]:null;}
  return Object.freeze({create,platform,featureForTab,isEligible,validateEvent,FEATURES,PLATFORMS,CONSENT_KEY,SESSION_KEY});
});
