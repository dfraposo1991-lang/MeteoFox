// Private dashboard prototype; separate Worker, no public API or static assets.
// Requires Worker-level Access for ALL routes plus verified ctx.access identity.
// D1 reads via strictly scoped D1 Read token (not a write-capable DB binding).
const PERIODS=new Map([['1','Hoje'],['7','7 dias'],['30','30 dias'],['182','6 meses']]);
const FEATURE={map:'Mapa interativo',overview:'Síntese',products:'Produtos',comparator:'Comparador',aerodromes:'Aeródromos',synop:'SYNOP',space_weather:'Space Weather',warnings_auto:'Avisos AUTO',warnings_official:'Avisos oficiais',warnings_cimfa:'Avisos CIMFA',radar:'Radar',satellite:'Satélite',meteogram:'Meteograma',skew_t:'Skew-T',taf_colours:'Tabela de cores TAF',aviation_history:'Histórico aeronáutico',route:'Rotas',app_download:'Descarga APK',pwa_install:'Instalação PWA'};
const PLATFORM={browser:'Navegador',android_apk:'APK Android',pwa:'PWA'};
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=n=>Number.isSafeInteger(Number(n))&&Number(n)>=0?Number(n):0;
const fmt=n=>number(n).toLocaleString('pt-PT');
const headers={'Content-Type':'text/html;charset=UTF-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Robots-Tag':'noindex,nofollow'};
function deny(status){return new Response('Indisponível.',{status,headers:{...headers,'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"}});}
export async function allowed(ctx,env){
 if(env.ENABLE_DASHBOARD!=='true'||!ctx?.access||!env.ACCESS_AUD||!env.OWNER_EMAIL)return false;
 if(ctx.access.aud!==env.ACCESS_AUD)return false;
 try{
  const verified=await ctx.access.getIdentity();
  return typeof verified?.email==='string'&&verified.email.toLowerCase()===env.OWNER_EMAIL.toLowerCase();
 }catch(_){return false;}
}
export function queries(period){
 if(!PERIODS.has(period))throw Error('period');
 const since="date('now','-"+(Number(period)-1)+" day')";
 return [
  "SELECT COALESCE(SUM(CASE WHEN day=date('now') THEN session_count ELSE 0 END),0) AS today, COALESCE(SUM(CASE WHEN day>=date('now','-6 day') THEN session_count ELSE 0 END),0) AS week, COALESCE(SUM(CASE WHEN day>=date('now','-29 day') THEN session_count ELSE 0 END),0) AS month, COALESCE(SUM(session_count),0) AS retained FROM daily_sessions",
  "WITH amounts AS (SELECT country,SUM(session_count) AS sessions FROM daily_sessions WHERE day>="+since+" GROUP BY country), rounded AS (SELECT CASE WHEN sessions<5 THEN 'OTHER' ELSE country END AS country,sessions FROM amounts) SELECT country,SUM(sessions) AS sessions FROM rounded GROUP BY country ORDER BY sessions DESC",
  "SELECT feature,SUM(session_count) AS sessions FROM daily_features WHERE day>="+since+" GROUP BY feature ORDER BY sessions DESC,feature ASC",
  "SELECT platform,SUM(session_count) AS sessions FROM daily_sessions WHERE day>="+since+" GROUP BY platform ORDER BY sessions DESC",
  "SELECT day,SUM(session_count) AS sessions FROM daily_sessions WHERE day>="+since+" GROUP BY day ORDER BY day DESC LIMIT 182",
  "SELECT platform,COUNT(*) AS active_sessions FROM sessions_today WHERE last_seen>=unixepoch('now')-300 GROUP BY platform",
  "SELECT mutations FROM daily_budget WHERE day=date('now')"
 ];
}
export async function getData(env,period,transport=fetch){
 if(!/^[a-f0-9]{32}$/i.test(env.ANALYTICS_ACCOUNT_ID||'')||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(env.ANALYTICS_DATABASE_ID||'')||!env.ANALYTICS_D1_READ_TOKEN)throw Error('config');
 const url='https://api.cloudflare.com/client/v4/accounts/'+env.ANALYTICS_ACCOUNT_ID+'/d1/database/'+env.ANALYTICS_DATABASE_ID+'/query';
 const sql=queries(period).join(';\n')+';';
 const r=await transport(url,{method:'POST',headers:{Authorization:'Bearer '+env.ANALYTICS_D1_READ_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({sql}),redirect:'error',signal:AbortSignal.timeout(6000)});
 if(!r.ok)throw Error('query');
 const result=await r.json();
 if(result?.success!==true||!Array.isArray(result.result)||result.result.length!==7||result.result.some(q=>q.success!==true||!Array.isArray(q.results)))throw Error('result');
 return result.result.map(q=>q.results);
}
function getCountry(code){
 if(code==='OTHER')return 'Outros (amostras pequenas)';
 if(code==='XX')return 'Desconhecido';
 if(!/^[A-Z]{2}$/.test(code))return 'Desconhecido';
 try{return new Intl.DisplayNames(['pt-PT'],{type:'region'}).of(code)||code;}catch(_){return code;}
}
function rank(rows,field,label,metric='sessions'){
 if(!rows.length)return '<p>Sem registos no período.</p>';
 const max=Math.max(1,...rows.map(r=>number(r[metric])));
 return rows.map(r=>'<div class="row"><span>'+safe(label(r[field]))+'</span><b>'+fmt(r[metric])+'</b><i style="--width:'+Math.min(100,Math.round(number(r[metric])*100/max))+'%"></i></div>').join('');
}
export function render(data,period,live=false,nonce=''){
 const [totals=[],countries=[],features=[],platforms=[],days=[],active=[],budget=[]]=data;
 const n=totals[0]||{}, activeTotal=active.reduce((a,r)=>a+number(r.active_sessions),0);
 const menu=[...PERIODS].map(([value,label])=>'<a class="'+(period===value?'selected':'')+'" href="/?period='+value+(live?'&amp;live=1':'')+'">'+label+'</a>').join('');
 const refreshUrl='/?period='+period+(live?'&amp;live=1':'');
 const script=live?'<script nonce="'+safe(nonce)+'">let timer;function schedule(){clearTimeout(timer);if(!document.hidden)timer=setTimeout(()=>{if(!document.hidden)location.reload()},60000)}document.addEventListener("visibilitychange",schedule);schedule()</script>':'';
 return '<!doctype html><html lang="pt-PT"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>MeteoFox · Estatísticas privadas</title>'+
 '<style>body{margin:0;background:#f2f6fa;color:#172d40;font:16px system-ui}main{max-width:1120px;padding:22px;margin:auto}h1{margin:0;color:#163c59;font-size:clamp(23px,3vw,34px)}p{color:#516579;line-height:1.55}.cards,.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px}.grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));margin-top:16px}.box{border:1px solid #d5e0e9;background:white;border-radius:12px;padding:16px}.box strong{display:block;font-size:30px;color:#0f5a78}.box h2{margin:0 0 15px;font-size:18px}.row{display:grid;grid-template-columns:1fr auto;gap:4px;align-items:center;margin-bottom:12px}.row i{grid-column:1/-1;background:linear-gradient(to right,#1c7d9e 0 var(--width),#dce7ef var(--width) 100%);height:7px;border-radius:4px}.controls{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0}.controls a{color:#145879;border:1px solid #bfd4e4;padding:8px 11px;background:white;border-radius:8px;text-decoration:none}.controls a.selected{background:#145879;color:white}.note{font-size:.88rem}</style></head><body><main>'+
 '<h1>MeteoFox · Estatísticas privadas</h1><p>Apenas sessões consentidas. Contagem aproximada, não pessoas únicas nem instalações.</p>'+
 '<div class="cards">'+[['Ativas (últimos 5 min)',activeTotal],['Hoje (UTC)',n.today],['Últimos 7 dias',n.week],['Últimos 30 dias',n.month],['Retenção (sessões-dia)',n.retained]].map(([l,v])=>'<div class="box"><span>'+l+'</span><strong>'+fmt(v)+'</strong></div>').join('')+'</div>'+
 '<nav aria-label="Período" class="controls">'+menu+'<a href="'+refreshUrl+'">Atualizar agora</a><a href="/?period='+period+(live?'':'&amp;live=1')+'">'+(live?'Pausar atualização automática':'Atualizar a cada minuto')+'</a></nav>'+
 '<div class="grid"><section class="box"><h2>Países · '+PERIODS.get(period)+'</h2>'+rank(countries,'country',getCountry)+'</section>'+
 '<section class="box"><h2>Funcionalidades · '+PERIODS.get(period)+'</h2>'+rank(features,'feature',f=>FEATURE[f]||'Outra')+'</section>'+
 '<section class="box"><h2>Plataformas · '+PERIODS.get(period)+'</h2>'+rank(platforms,'platform',p=>PLATFORM[p]||'Outra')+'</section>'+
 '<section class="box"><h2>Ativas por plataforma (5 min)</h2>'+rank(active,'platform',p=>PLATFORM[p]||'Outra','active_sessions')+'</section>'+
 '<section class="box"><h2>Sessões-dia · '+PERIODS.get(period)+'</h2>'+rank(days,'day',d=>d)+'</section>'+
 '<section class="box"><h2>Limite operativo de hoje</h2><strong>'+fmt(budget[0]?.mutations)+' / 6 000</strong><p class="note">Ao atingir limite, a recolha de estatísticas pausa; os serviços meteorológicos devem estar numa conta separada.</p></section></div>'+
 '<p class="note">País por ligação aproximada, sem GPS. Valores pequenos agrupados. Uma PWA e um APK podem representar a mesma pessoa. Atividade não é presença instantânea; sessões próximas da meia-noite podem contar duas vezes. Atualizado '+safe(new Date().toISOString().slice(0,19).replace('T',' '))+' UTC.</p></main>'+script+'</body></html>';
}
export async function handle(request,env,ctx,transport=fetch){
 // Authenticate before any D1 API request, even with spoofed headers.
 if(!await allowed(ctx,env))return deny(403);
 const url=new URL(request.url);
 if(request.method!=='GET'||url.pathname!=='/')return deny(404);
 const keys=[...url.searchParams.keys()];
 if(keys.some(k=>k!=='period'&&k!=='live')||keys.length!==new Set(keys).size)return deny(400);
 const period=url.searchParams.get('period')||'7', live=url.searchParams.get('live')==='1';
 if(!PERIODS.has(period)||(url.searchParams.has('live')&&!['0','1'].includes(url.searchParams.get('live'))))return deny(400);
 try{
  const data=await getData(env,period,transport),nonce=crypto.randomUUID().replace(/-/g,'');
  const csp="default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; script-src "+(live?"'nonce-"+nonce+"'":"'none'");
  return new Response(render(data,period,live,nonce),{headers:{...headers,'Content-Security-Policy':csp}});
 }catch(_){return deny(503);}
}
export default {fetch:handle};
