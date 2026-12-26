// Disabled until explicitly configured in a separate analytics account.
// No public read endpoint and no logging of events/headers/IP.
import policy from './analytics_policy.cjs';
const ORIGIN='https://meteofox.pt', MAX_BYTES=1024, MAX_EVENTS=4, TOUCH_SEC=240, PRESENCE_TOUCH_SEC=180;
const ISO=new Set('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' '));
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const dayAt=ms=>new Date(ms).toISOString().slice(0,10);
export function countryCode(value){return ISO.has(value)?value:'XX';}
export async function digestFor(secret,day,token,feature=null){
 if(typeof secret!=='string'||!/^[a-f0-9]{64}$/i.test(secret))throw Error('disabled');
 const key=await crypto.subtle.importKey('raw',new Uint8Array(secret.match(/../g).map(x=>parseInt(x,16))),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(day+':'+(feature===null?'session:':'feature:'+feature+':')+token)));
}
function reply(status,cors=false){
 const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 if(cors)headers['Access-Control-Allow-Origin']=ORIGIN;
 return new Response(null,{status,headers});
}
async function smallBody(request){
 const advertised=request.headers.get('Content-Length');
 if(advertised!==null&&(!/^\d+$/.test(advertised)||Number(advertised)>MAX_BYTES))throw Error('size');
 if(!request.body)throw Error('empty');
 const reader=request.body.getReader(), chunks=[];
 let n=0;
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   n+=value.byteLength;
   if(n>MAX_BYTES){reader.cancel().catch(()=>{});throw Error('size');}
   chunks.push(value);
  }
  const bytes=new Uint8Array(n);let off=0;
  for(const chunk of chunks){bytes.set(chunk,off);off+=chunk.byteLength;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 }finally{reader.releaseLock();}
}
export function normalizeBatch(value){
 const batch=Array.isArray(value)?value:[value];
 if(batch.length<1||batch.length>MAX_EVENTS||!batch.every(policy.validateEvent))return null;
 const first=batch[0];
 if(!batch.every(e=>e.session===first.session&&e.platform===first.platform))return null;
 return {session:first.session,platform:first.platform,presence:batch.some(e=>e.kind==='presence'),features:[...new Set(batch.filter(e=>e.kind==='feature').map(e=>e.feature))]};
}
export async function persist(db,secret,batch,country,ms){
 const day=dayAt(ms),sec=Math.floor(ms/1000),digest=await digestFor(secret,day,batch.session);
 const statements=[
  db.prepare('INSERT INTO sessions_today(day,digest,country,platform,last_seen) VALUES(?,?,?,?,?) ON CONFLICT(day,digest) DO NOTHING').bind(day,digest,countryCode(country),batch.platform,sec),
  db.prepare('UPDATE sessions_today SET last_seen=? WHERE day=? AND digest=? AND last_seen<=?').bind(sec,day,digest,sec-(batch.presence?PRESENCE_TOUCH_SEC:TOUCH_SEC))
 ];
 for(const feature of batch.features){
  const featureDigest=await digestFor(secret,day,batch.session,feature);
  statements.push(db.prepare('INSERT INTO features_seen_today(day,digest,feature,platform) SELECT ?,?,?,platform FROM sessions_today WHERE day=? AND digest=? ON CONFLICT(day,digest) DO NOTHING').bind(day,featureDigest,feature,day,digest));
 }
 await db.batch(statements);
}
async function fetchEvent(request,env){
 const url=new URL(request.url);
 // Disabled default; no GET/stats/administrative endpoints exposed.
 if(env.ENABLE_METRICS!=='true'||url.pathname!=='/events'||url.search)return reply(404);
 // Synthetic fixture expires automatically even if its CI cleanup is interrupted.
 if(env.FIXTURE_ONLY==='true'&&(!/^\d+$/.test(env.FIXTURE_EXPIRES_AT||'')||Date.now()>=Number(env.FIXTURE_EXPIRES_AT)))return reply(404);
 if(request.headers.get('Origin')!==ORIGIN)return reply(403);
 if(request.method!=='POST')return reply(405,true);
 if(request.headers.get('DNT')==='1'||request.headers.get('Sec-GPC')==='1')return reply(204,true);
 if(!/^text\/plain(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||''))return reply(415,true);
 let batch;
 try{batch=normalizeBatch(await smallBody(request));}catch(_){return reply(400,true);}
 if(!batch)return reply(400,true);
 // Cloudflare only currently owns this value. Never read or persist IP/UA.
 // Use the secret only server-side. No response payload or sensitive errors.
 try{await persist(env.ANALYTICS,env.ANALYTICS_HMAC_KEY,batch,request.cf?.country,Date.now());}
 catch(_){return reply(503,true);}
 return reply(204,true);
}
export async function purge(db,ms){
 const yesterday=dayAt(ms-86400000), sixMonths=dayAt(ms-182*86400000);
 // Delete each independent ephemeral namespace; daily aggregates remain.
 await db.batch([
  db.prepare('DELETE FROM sessions_today WHERE day<?').bind(yesterday),
  db.prepare('DELETE FROM features_seen_today WHERE day<?').bind(yesterday),
  db.prepare('DELETE FROM daily_budget WHERE day<?').bind(yesterday),
  db.prepare('DELETE FROM daily_sessions WHERE day<?').bind(sixMonths),
  db.prepare('DELETE FROM daily_features WHERE day<?').bind(sixMonths)
 ]);
}
export default {
 fetch:fetchEvent,
 scheduled(event,env,ctx){
  // Keep retention cleanup running after a global collection kill switch.
  if(env.ANALYTICS)ctx.waitUntil(purge(env.ANALYTICS,event.scheduledTime));
 }
};
