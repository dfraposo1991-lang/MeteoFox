/* Optional analytics bootstrap. No UI, policy or transport script loaded until approved/configured. */
(() => {
 'use strict';
 const config=Object.freeze({
  enabled:false,
  endpoint:'',
  controller:'',
  contact:''
 });
 if(!config.enabled||window.top!==window||location.origin!=='https://meteofox.pt'||!['/index.html','/mapa.html','/modelos-lab.html','/app/','/app/index.html','/app/web/','/app/web/index.html'].includes(location.pathname))return;
 try{
  const u=new URL(config.endpoint);
  if(u.protocol!=='https:'||!/^meteofox-analytics-private\.[a-z0-9][a-z0-9-]{0,62}\.workers\.dev$/.test(u.hostname)||
     u.port||u.username||u.password||u.pathname!=='/events'||u.search||u.hash||
     !config.controller.trim()||!/^\S+@\S+\.\S+$/.test(config.contact))return;
  window.MeteoFoxAnalyticsConfig=config;
  function load(src,next){
   const script=document.createElement('script');script.async=true;script.src=src;
   script.onload=()=>{try{next?.();}catch(_){}};
   (document.head||document.documentElement).append(script);
  }
  load('/meteofox_analytics_policy.js?v=1',()=>{
   if(window.MeteoFoxAnalyticsPolicy)load('/meteofox_analytics.js?v=1');
  });
 }catch(_){}
})();
