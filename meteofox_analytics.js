/* MeteoFox optional analytics. Disabled unless a dedicated endpoint and privacy notice are configured.
 * No meteorological integration or network dependency. No consent = no token, no telemetry.
 */
(() => {
 'use strict';
 const policyModule=window.MeteoFoxAnalyticsPolicy;
 const config=window.MeteoFoxAnalyticsConfig;
 const PATHS=new Set(['/index.html','/mapa.html','/modelos-lab.html','/app/','/app/index.html','/app/web/','/app/web/index.html']);
 if(!policyModule||!config||config.enabled!==true||window.top!==window||location.origin!=='https://meteofox.pt'||!PATHS.has(location.pathname))return;
 let endpoint;
 try{
  endpoint=new URL(config.endpoint);
  // Only the dedicated, isolated analytics account's collector. No proxy to weather workers.
  if(endpoint.protocol!=='https:'||!/^meteofox-analytics-private\.[a-z0-9][a-z0-9-]{0,62}\.workers\.dev$/.test(endpoint.hostname)||
     endpoint.port||endpoint.username||endpoint.password||endpoint.pathname!=='/events'||endpoint.search||endpoint.hash)return;
  if(typeof config.controller!=='string'||!config.controller.trim()||config.controller.length>120||
     typeof config.contact!=='string'||!/^\S+@\S+\.\S+$/.test(config.contact)||config.contact.length>160)return;
 }catch(_){return;}
 const dictionary={"pt":["Privacidade e estatísticas","Aceitas estatísticas de utilização opcionais? Servem para melhorar o MeteoFox. Apenas país aproximado, tipo de aplicação e funcionalidades utilizadas, sem GPS, ICAO ou termos de pesquisa.","Aceitar","Recusar","Fechar","Mais informações","As estatísticas estão autorizadas.","As estatísticas não estão autorizadas.","A preferência de privacidade do navegador impede a recolha.","Responsável e contacto","A escolha é voluntária; recusar não altera os mapas, previsões ou aplicação. Guardamos a escolha localmente. Depois de aceitares, um código aleatório de sessão dura no máximo 24 horas. A Cloudflare recebe a ligação para obter o país aproximado; o MeteoFox não guarda endereços IP. A base estatística utiliza jurisdição UE; o processamento da rede pode ocorrer fora da UE. As marcas pseudónimas são eliminadas da base ativa em cerca de 48 horas, com cópias de segurança até 7 dias; os agregados duram 182 dias. Podes retirar o consentimento aqui a qualquer momento e contactar o responsável para exercer os teus direitos, incluindo acesso, apagamento e reclamação à CNPD."],"en":["Privacy and statistics","Allow optional usage statistics? They help improve MeteoFox. Only approximate country, app type and features used; no GPS, ICAO codes or search terms.","Accept","Decline","Close","More information","Statistics are allowed.","Statistics are not allowed.","Your browser privacy preference prevents collection.","Controller and contact","Your choice is voluntary; declining does not affect the maps, forecasts or app. We store your choice locally. Once you accept, a random session code lasts up to 24 hours. Cloudflare receives the connection to determine approximate country; MeteoFox does not store IP addresses. The statistics database uses EU jurisdiction; network processing may occur outside the EU. Pseudonymous markers are removed from the active database after about 48 hours, with backups retained for up to 7 days; aggregates last 182 days. Withdraw consent here at any time and contact the controller to exercise your rights, including access, erasure and complaint to the data protection authority."],"es":["Privacidad y estadísticas","¿Aceptas estadísticas de uso opcionales? Ayudan a mejorar MeteoFox. Solo país aproximado, tipo de aplicación y funciones utilizadas; sin GPS, códigos ICAO ni búsquedas.","Aceptar","Rechazar","Cerrar","Más información","Estadísticas autorizadas.","Estadísticas no autorizadas.","La preferencia de privacidad de tu navegador impide la recopilación.","Responsable y contacto","La decisión es voluntaria; rechazar no afecta a los mapas, previsiones ni aplicación. Guardamos tu elección localmente. Tras aceptar, un código de sesión aleatorio dura como máximo 24 horas. Cloudflare recibe la conexión para determinar el país aproximado; MeteoFox no almacena direcciones IP. La base estadística usa jurisdicción de la UE; el procesamiento de red puede ocurrir fuera de la UE. Las marcas seudónimas se eliminan de la base activa en unas 48 horas, con copias de seguridad de hasta 7 días; los agregados se conservan 182 días. Puedes retirar tu consentimiento aquí en cualquier momento y contactar con el responsable para ejercer tus derechos, incluido acceso, supresión y reclamación ante la autoridad de protección de datos."],"fr":["Confidentialité et statistiques","Autoriser les statistiques d’utilisation facultatives ? Elles améliorent MeteoFox. Uniquement le pays approximatif, le type d’application et les fonctions utilisées ; ni GPS, ni codes OACI (ICAO), ni recherches.","Accepter","Refuser","Fermer","Plus d’informations","Statistiques autorisées.","Statistiques non autorisées.","La préférence de confidentialité du navigateur empêche la collecte.","Responsable et contact","Votre choix est volontaire ; le refus ne modifie ni les cartes, ni les prévisions, ni l’application. Votre choix est stocké localement. Après acceptation, un code de session aléatoire dure au plus 24 heures. Cloudflare reçoit la connexion pour déterminer le pays approximatif ; MeteoFox ne stocke pas les adresses IP. La base statistique relève de la juridiction de l’UE ; le traitement réseau peut avoir lieu hors UE. Les marqueurs pseudonymes sont supprimés de la base active après environ 48 heures, les sauvegardes peuvent durer 7 jours ; les agrégats sont conservés 182 jours. Vous pouvez retirer votre consentement ici à tout moment et contacter le responsable pour exercer vos droits, notamment d’accès, d’effacement et de réclamation auprès de l’autorité de protection des données."],"de":["Datenschutz und Statistik","Optionale Nutzungsstatistik erlauben? Sie hilft, MeteoFox zu verbessern. Nur ungefähres Land, App-Typ und genutzte Funktionen; kein GPS, keine ICAO-Codes oder Suchbegriffe.","Akzeptieren","Ablehnen","Schließen","Weitere Informationen","Statistik erlaubt.","Statistik nicht erlaubt.","Die Datenschutzeinstellung des Browsers verhindert die Erfassung.","Verantwortlicher und Kontakt","Die Entscheidung ist freiwillig; eine Ablehnung beeinträchtigt weder Karten, Vorhersagen noch App. Die Auswahl wird lokal gespeichert. Nach der Zustimmung bleibt ein zufälliger Sitzungscode höchstens 24 Stunden gültig. Cloudflare erhält die Verbindung, um das ungefähre Land zu ermitteln; MeteoFox speichert keine IP-Adressen. Die Statistikdatenbank unterliegt EU-Jurisdiktion; Netzwerkverarbeitung kann außerhalb der EU stattfinden. Pseudonyme Merker werden nach etwa 48 Stunden aus der aktiven Datenbank gelöscht, Sicherungskopien können bis zu 7 Tage bestehen; aggregierte Daten werden 182 Tage aufbewahrt. Sie können die Einwilligung hier jederzeit widerrufen und sich zur Ausübung Ihrer Rechte, einschließlich Auskunft, Löschung und Beschwerde bei der Datenschutzbehörde, an den Verantwortlichen wenden."],"it":["Privacy e statistiche","Acconsenti alle statistiche facoltative di utilizzo? Aiutano a migliorare MeteoFox. Solo Paese approssimativo, tipo di app e funzioni utilizzate; niente GPS, codici ICAO o ricerche.","Accetta","Rifiuta","Chiudi","Maggiori informazioni","Statistiche autorizzate.","Statistiche non autorizzate.","La preferenza sulla privacy del browser impedisce la raccolta.","Titolare e contatto","La scelta è volontaria; rifiutare non altera mappe, previsioni o app. Memorizziamo la scelta localmente. Dopo il consenso, un codice casuale di sessione dura al massimo 24 ore. Cloudflare riceve la connessione per determinare il Paese approssimativo; MeteoFox non conserva indirizzi IP. Il database statistico usa la giurisdizione UE; l’elaborazione di rete può avvenire fuori dall’UE. I marcatori pseudonimi sono eliminati dal database attivo dopo circa 48 ore, con backup fino a 7 giorni; gli aggregati durano 182 giorni. Puoi revocare il consenso qui in qualsiasi momento e contattare il titolare per esercitare i tuoi diritti, tra cui accesso, cancellazione e reclamo all’autorità di protezione dei dati."],"ru":["Конфиденциальность и статистика","Разрешить необязательную статистику использования? Она помогает улучшать MeteoFox. Только приблизительная страна, тип приложения и используемые функции; без GPS, кодов ICAO и поисковых запросов.","Принять","Отклонить","Закрыть","Подробнее","Статистика разрешена.","Статистика не разрешена.","Настройка конфиденциальности браузера препятствует сбору.","Ответственный и контакт","Выбор добровольный; отказ не влияет на карты, прогнозы или приложение. Выбор сохраняется локально. После согласия случайный код сеанса действует не более 24 часов. Cloudflare получает соединение для определения приблизительной страны; MeteoFox не хранит IP-адреса. База статистики находится в юрисдикции ЕС; обработка сетевого трафика может происходить за пределами ЕС. Псевдонимные отметки удаляются из активной базы примерно через 48 часов, в резервных копиях они могут сохраняться до 7 дней; агрегированные данные хранятся 182 дня. Вы можете в любое время отозвать согласие здесь и обратиться к ответственному для осуществления своих прав, включая доступ, удаление и жалобу в орган по защите данных."],"uk":["Конфіденційність і статистика","Дозволити необов’язкову статистику використання? Вона допомагає вдосконалювати MeteoFox. Лише приблизна країна, тип застосунку та використані функції; без GPS, кодів ICAO чи пошукових запитів.","Прийняти","Відхилити","Закрити","Докладніше","Статистику дозволено.","Статистику не дозволено.","Налаштування конфіденційності браузера перешкоджає збиранню.","Відповідальний і контакт","Вибір добровільний; відмова не впливає на карти, прогнози чи застосунок. Вибір зберігається локально. Після згоди випадковий код сеансу діє щонайбільше 24 години. Cloudflare отримує з’єднання для визначення приблизної країни; MeteoFox не зберігає IP-адрес. База статистики перебуває в юрисдикції ЄС; обробка мережі може відбуватися поза ЄС. Псевдонімні позначки видаляються з активної бази приблизно через 48 годин, резервні копії можуть зберігатися до 7 днів; агреговані дані зберігаються 182 дні. Ви можете в будь-який час відкликати згоду тут та звернутися до відповідального для здійснення своїх прав, зокрема доступу, видалення та скарги до органу захисту даних."],"zh":["隐私与统计","是否允许可选的使用统计？统计有助于改进 MeteoFox。仅记录大致国家、应用类型和使用的功能；不收集 GPS、ICAO 代码或搜索词。","接受","拒绝","关闭","更多信息","已允许统计。","未允许统计。","浏览器的隐私设置阻止数据收集。","数据控制者及联系方式","您可以自由选择，拒绝不会影响地图、预报或应用。我们在本地保存您的选择。同意后，随机会话代码最长有效 24 小时。Cloudflare 接收网络连接以推断大致国家；MeteoFox 不存储 IP 地址。统计数据库使用欧盟管辖区；网络处理可能发生在欧盟以外。假名化标记约 48 小时后从活动数据库删除，备份最长保留 7 天；汇总统计保留 182 天。您可随时在此撤回同意，并联系数据控制者行使访问、删除及向数据保护机构投诉等权利。"]};
 let prefs=null,sessions=null;
 try{prefs=window.localStorage;sessions=window.sessionStorage;}catch(_){}
 const privacySignal=()=>{try{return navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1'||navigator.msDoNotTrack==='1';}catch(_){return true;}};
 const engine=policyModule.create({origin:location.origin,protocol:location.protocol,topLevel:true,
  preferences:prefs,sessions,privacySignal,now:Date.now,
  randomId:()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')});
 let queue=[],sendTimer=0,heartbeat=0,inFlight=null,blockedUntil=0,active=false,observer=null,domObserver=null,observed=new Set(),shown=new Set();
 const canSend=()=>engine.consent()==='granted'&&!privacySignal()&&document.visibilityState==='visible'&&navigator.onLine!==false;
 const context=()=>({
  visible:document.visibilityState==='visible',online:navigator.onLine!==false,
  platform:policyModule.platform({apk:document.documentElement.classList.contains('mf-apk-webview')||
   (/\bAndroid\b/i.test(navigator.userAgent||'')&&/\bwv\b/i.test(navigator.userAgent||'')),
   standalone:navigator.standalone===true||matchMedia('(display-mode: standalone)').matches})
 });
 function clearTransport(abort){
  clearTimeout(sendTimer);sendTimer=0;queue=[];
  if(abort&&inFlight){inFlight.abort();inFlight=null;}
 }
 function enqueue(kind,feature,immediate=false){
  try{
   if(!canSend()||Date.now()<blockedUntil)return;
   const event=engine.prepare(kind,feature,context());
   if(!event)return;
   // At most eight unsent events, at most four per request. Drop on failure; never retry or store.
   if(queue.length>=8)return;
   queue.push(event);
   if(immediate||queue.length>=4){clearTimeout(sendTimer);sendTimer=0;void flush();}
   else if(!sendTimer)sendTimer=setTimeout(()=>{sendTimer=0;void flush();},180);
  }catch(_){}
 }
 async function flush(){
  if(!canSend()||Date.now()<blockedUntil){clearTransport(false);return;}
  if(inFlight||!queue.length)return;
  // Consent/visibility revalidated just before sending. No URL, referrer, payload from the UI.
  const first=queue[0];let count=1;
  while(count<Math.min(4,queue.length)&&queue[count].session===first.session&&queue[count].platform===first.platform)count++;
  const batch=queue.splice(0,count), controller=new AbortController();inFlight=controller;
  const timer=setTimeout(()=>controller.abort(),2500);
  try{
   const response=await fetch(endpoint.href,{method:'POST',mode:'cors',credentials:'omit',
    redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',keepalive:true,signal:controller.signal,
    headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(batch)});
   if(inFlight===controller&&response.status!==204){blockedUntil=Date.now()+10*60*1000;queue=[];}
  }catch(_){
   // A withdrawal explicitly aborts; do not extend the circuit breaker for user choices.
   if(inFlight===controller){blockedUntil=Date.now()+10*60*1000;queue=[];}
  }finally{
   clearTimeout(timer);
   if(inFlight===controller){inFlight=null;if(queue.length&&canSend()&&Date.now()>=blockedUntil)void flush();}
  }
 }
 const by=id=>document.getElementById(id);
 function shownElement(selector){
  const node=document.querySelector(selector);
  return !!node&&!node.hidden&&!node.closest('[hidden],dialog:not([open])');
 }
 const fixedRules=[
  ['#overview.active','overview'],['#precipGust.active','products'],['#models.active','comparator'],
  ['#aerodromes.active','aerodromes'],['#synop.active','synop'],['#spaceWeather.active','space_weather'],
  ['#aerodromes.active #tafColoursPanel:not([hidden])','taf_colours'],['#aviHistory[open]','aviation_history'],
  ['#skewDialog:not([hidden])','skew_t'],['#meteoDialog:not([hidden])','meteogram'],
  ['#mfWarningPreview[open]','warnings_cimfa'],['#waSummary[open]','warnings_auto'],['#waDialog[open]','warnings_auto'],
  ['#waBox:not([hidden])','warnings_auto'],['#fcBody:not([hidden])','products'],['#routeBox:not([hidden])','route'],
  ['dialog.mf-point-forecast[open]','meteogram'],['#satRadar.active #showRadar.active','radar'],['#satRadar.active #showSatellite.active','satellite']
 ];
 const observedIds=['overview','precipGust','models','aerodromes','synop','spaceWeather','satRadar','tafColoursPanel','aviHistory',
  'skewDialog','meteoDialog','mfWarningPreview','waSummary','waDialog','waBox','warningToggle','fcBody','routeBox','showRadar','showSatellite'];
 function currentFeatures(){
  const features=new Set();
  if(location.pathname==='/mapa.html')features.add('map');
  if(location.pathname==='/modelos-lab.html')features.add('products');
  for(const [selector,feature] of fixedRules)if(shownElement(selector))features.add(feature);
  if(location.pathname==='/mapa.html'&&by('warningToggle')?.getAttribute('aria-pressed')==='true'&&!shownElement('#waBox:not([hidden])'))features.add('warnings_cimfa');
  // Radar/satellite layers stay visible even when their controls are collapsed. The state,
  // not button text, translation, animation frame or generic click, is the signal.
  for(const node of document.querySelectorAll('#satTools [data-mf-analytics-layer][aria-pressed="true"]')){
   const name=node.getAttribute('data-mf-analytics-layer');
   if(name==='radar'||name==='satellite')features.add(name);
  }
  return features;
 }
 function syncFeatures(){
  try{
   if(!active||!canSend())return;
   const next=currentFeatures();
   for(const feature of next)if(!shown.has(feature))enqueue('feature',feature);
   shown=next;
  }catch(_){}
 }
 function watchTargets(){
  if(!observer)return;
  const nodes=[...observedIds.map(by),...document.querySelectorAll('dialog.mf-point-forecast,#satTools [data-mf-analytics-layer]')];
  for(const node of nodes)if(node&&!observed.has(node)){
   observed.add(node);observer.observe(node,{attributes:true,attributeFilter:['class','hidden','open','aria-pressed']});
  }
 }
 function watch(){
  observer=new MutationObserver(syncFeatures);watchTargets();
  // Only newly built direct dialogs and satellite controls. Never observe the map's
  // tiles, forecast frames, TAF rows, query inputs or arbitrary page mutations.
  domObserver=new MutationObserver(records=>{
   if(records.some(r=>Array.from(r.addedNodes).some(n=>n.nodeType===1&&(n.matches('dialog,.mf-observation-products,[data-mf-analytics-layer]')||n.querySelector?.('[data-mf-analytics-layer]'))))){
    watchTargets();syncFeatures();
   }
  });
  domObserver.observe(document.body,{childList:true});
  const satellite=by('satTools');if(satellite)domObserver.observe(satellite,{childList:true,subtree:true});
 }
 function pulse(){
  if(!canSend()){stop(false);return;}
  enqueue('presence',null);
 }
 function start(){
  if(active||!canSend())return;
  active=true;shown=new Set();watch();
  enqueue('visit',null);syncFeatures();pulse();
  heartbeat=setInterval(pulse,4*60*1000);
 }
 function stop(abort){
  active=false;clearInterval(heartbeat);heartbeat=0;observer?.disconnect();domObserver?.disconnect();
  observer=null;domObserver=null;observed.clear();shown.clear();clearTransport(abort);
 }
 function refresh(){
  try{if(canSend())start();else stop(engine.consent()!=='granted');}catch(_){stop(true);}
 }
 function selectedLanguage(){
  let saved='';try{saved=prefs?.getItem('meteofox.language')||'';}catch(_){}
  const selected=String(window.MeteoFoxLanguage?.locale||saved||document.documentElement.lang||'en').split('-')[0];
  return dictionary[selected]||dictionary.en;
 }
 let panel=null,settings=null,lastFocus=null;
 function appendText(parent,tag,text){const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;}
 function closePanel(){if(panel){panel.remove();panel=null;}if(lastFocus?.isConnected){lastFocus.focus({preventScroll:true});}lastFocus=null;}
 function openPanel(fromSettings=false){
  if(panel)return;
  const L=selectedLanguage();lastFocus=fromSettings?settings?.shadowRoot?.querySelector('button'):null;
  panel=document.createElement('div');panel.id='mfAnalyticsConsent';
  panel.style.cssText='position:fixed;inset:auto max(10px,env(safe-area-inset-right,0px)) max(12px,env(safe-area-inset-bottom,0px)) auto;width:min(420px,calc(100vw - 20px));z-index:100001;pointer-events:auto;';
  const root=panel.attachShadow({mode:'open'});
  const style=document.createElement('style');style.textContent=':host{font:14px/1.45 system-ui;color:#173652}section{box-sizing:border-box;background:#fff;border:1px solid #b8cfdf;border-radius:12px;padding:13px;box-shadow:0 6px 22px #122c4a45;max-height:min(65dvh,420px);overflow:auto}h2{font-size:16px;margin:0 0 7px}p{margin:0 0 9px}details{font-size:13px;margin:0 0 9px;overflow-wrap:anywhere}summary{cursor:pointer;color:#07518b;font-weight:650}details p{margin:8px 0}.actions{display:flex;flex-wrap:wrap;gap:8px}button{font:650 14px system-ui;min-height:44px;min-width:0;box-sizing:border-box;cursor:pointer}button.choice{flex:1;background:#07518b;color:white;border:1px solid #07518b;border-radius:7px;padding:7px 12px}button.choice:disabled{opacity:.5;cursor:default}button.close{background:#edf5fa;color:#17486b;border:1px solid #c5dce9;border-radius:7px;padding:7px 10px}:focus-visible{outline:2px solid #e08b26;outline-offset:2px}';root.append(style);
  const section=document.createElement('section');section.setAttribute('role','region');section.setAttribute('aria-labelledby','mfAnalyticsTitle');root.append(section);
  const h=appendText(section,'h2',L[0]);h.id='mfAnalyticsTitle';
  appendText(section,'p',L[1]);
  if(privacySignal())appendText(section,'p',L[8]);
  else if(fromSettings)appendText(section,'p',engine.consent()==='granted'?L[6]:L[7]);
  const details=document.createElement('details');appendText(details,'summary',L[5]);appendText(details,'p',L[10]);
  appendText(details,'p',L[9]+': '+config.controller+' · '+config.contact);section.append(details);
  const actions=document.createElement('div');actions.className='actions';section.append(actions);
  const accept=appendText(actions,'button',L[2]);accept.type='button';accept.className='choice';accept.dataset.choice='accept';accept.disabled=privacySignal();
  const decline=appendText(actions,'button',L[3]);decline.type='button';decline.className='choice';decline.dataset.choice='decline';
  const close=appendText(actions,'button',L[4]);close.type='button';close.className='close';close.dataset.choice='close';
  accept.addEventListener('click',()=>{try{if(engine.setConsent('granted')){closePanel();refresh();}else{accept.disabled=true;const status=appendText(section,'p',L[7]);status.setAttribute('role','status');}}catch(_){stop(true);closePanel();}});
  decline.addEventListener('click',()=>{stop(true);engine.setConsent('denied');closePanel();});
  close.addEventListener('click',closePanel);section.addEventListener('keydown',e=>{if(e.key==='Escape')closePanel();});
  document.body.append(panel);if(fromSettings)accept.focus({preventScroll:true});
 }
 function installSettings(){
  const target=location.pathname==='/mapa.html'?by('mapControlsPanel'):
   location.pathname==='/modelos-lab.html'?by('modelSettings'):document.querySelector('footer')||document.body;
  if(!target)return;
  settings=document.createElement('span');settings.id='mfAnalyticsSettings';settings.style.cssText='display:inline-block;pointer-events:auto;padding:3px;max-width:100%;';
  const root=settings.attachShadow({mode:'open'});
  const style=document.createElement('style');style.textContent='button{font:650 13px/1.4 system-ui;background:#f8fbff;color:#07518b;border:1px solid #bcd4e5;border-radius:7px;min-height:44px;padding:7px 10px;max-width:100%;cursor:pointer}button:focus-visible{outline:2px solid #e08b26}';root.append(style);
  const button=appendText(root,'button',selectedLanguage()[0]);button.type='button';button.addEventListener('click',()=>openPanel(true));
  target.append(settings);
 }
 function init(){
  try{
   installSettings();
   if(engine.consent()==='unset')openPanel();
   refresh();
   document.addEventListener('visibilitychange',refresh);
   addEventListener('online',refresh);addEventListener('offline',()=>stop(false));
   addEventListener('pagehide',()=>stop(false));addEventListener('pageshow',refresh);
   addEventListener('storage',e=>{if(e.key===policyModule.CONSENT_KEY||e.key===null){
    if(engine.consent()!=='granted'){stop(true);engine.clearSession();}refresh();
   }});
   // Only the actual official download button, not navigation to the instructions.
   by('download')?.addEventListener('click',()=>enqueue('feature','app_download',true));
   addEventListener('appinstalled',()=>enqueue('feature','pwa_install',true));
  }catch(_){stop(true);}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
