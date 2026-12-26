// Experimental V2c: direct retained IFS MUCAPE and GFS/ICON 3-hour
// convective precipitation. No new fields, no new cloud classes or renderer.
// Type 3 remains the existing weak, inferred signal; never a CB diagnosis.
import {PRESSURE_LEVELS,inferSurfacePressure} from './cloud_profile_v2_core.mjs';
import {reviseColumnV2b} from './cloud_profile_v2b_core.mjs';
const MASK=2047,valid=w=>(w&MASK)>0,height=w=>((w&MASK)-1)*32;
const kind=w=>(w>>11)&3,strong=w=>kind(w)===1||kind(w)===2;
const pct=v=>Number.isFinite(v)&&v>=0&&v<=100;
const above=w=>valid(w)&&height(w)>0&&height(w)<=45000;
const nonnegative=x=>Number.isFinite(x)&&x>=0;
function convective(total,conv){
 return nonnegative(total)&&nonnegative(conv)&&conv<=total+.11001&&total>=1&&conv>=1&&conv/total>=.30;
}
function moist(t,rh){
 if(!Number.isFinite(t)||t<=-110||t>=65||!pct(rh))return false;
 if(rh>=80)return true;
 if(t>=0||rh<65)return false;
 const water=6.112*Math.exp(17.67*t/(t+243.5)),ice=6.112*Math.exp(22.46*t/(t+272.62));
 // Weak sub-grid signal only: 85% relative to ice is not saturation.
 return rh*water/ice>=85;
}
function layerCover(s,cover){
 if(!Number.isFinite(s))return null;
 const bands=Math.abs(s-.8)<=.003?[0,1]:Math.abs(s-.45)<=.003?[1,2]:[s>.8?0:s>.45?1:2];
 return Math.min(...bands.map(i=>cover[i])); // at ambiguous boundaries require both
}
// Use exactly the V26 producer's run policy: 6-hour UTC cycles, newest
// reference run, maximum spread 6h, and +9..(+54-maxOffset) common prazos.
// A profile (and the MUCAPE field) must always belong to the IFS run.
const MODELS=['ifs','gfs','icon'],HOUR=3600000;
const time=x=>typeof x==='string'?Date.parse(x):NaN;
const sameTime=(a,b)=>Number.isFinite(time(a))&&time(a)===time(b);
export function alignV26Frame(pair,run,step){
 if(!pair||pair.version!==26||pair.models?.join(',')!==MODELS.join(',')||
    !Number.isInteger(step)||step%3||step<9||step>54)return null;
 const runs=MODELS.map(m=>time(pair.runs?.[m])),ref=time(pair.run_utc),ifs=time(run);
 if(runs.some(t=>!Number.isFinite(t)||t%(6*HOUR))||
    !Number.isFinite(ref)||ref!==Math.max(...runs)||ref-Math.min(...runs)>6*HOUR||
    ifs!==runs[0])return null;
 const valid=ifs+step*HOUR,refStep=(valid-ref)/HOUR,maxOffset=(ref-Math.min(...runs))/HOUR;
 if(refStep%3||refStep<9||refStep>54-maxOffset)return null;
 if(pair.frames!==undefined){
  if(!Array.isArray(pair.frames)||pair.frames.length!==(maxOffset?14:16)||
     pair.frames.some((f,i)=>f.step!==9+i*3||f.valid_utc!==undefined&&time(f.valid_utc)!==ref+f.step*HOUR)||
     !pair.frames.some(f=>f.step===refStep))return null;
 }
 const leads=Object.fromEntries(MODELS.map((m,i)=>[m,(valid-runs[i])/HOUR]));
 const previous_leads=Object.fromEntries(MODELS.map(m=>[m,leads[m]-3]));
 return {v26_step:refStep,valid_utc:new Date(valid).toISOString(),
  accum_start_utc:new Date(valid-3*HOUR).toISOString(),leads,previous_leads,mixed:maxOffset>0};
}
function recordedAlignmentMatches(a,b){
 return !!a&&a.v26_step===b.v26_step&&sameTime(a.valid_utc,b.valid_utc)&&
  sameTime(a.accum_start_utc,b.accum_start_utc)&&MODELS.every(m=>
   a.leads?.[m]===b.leads[m]&&a.previous_leads?.[m]===b.previous_leads[m]);
}
// Mixed-cycle evidence explicitly records every model run and both ends of
// the accumulation window. Array-only legacy handoffs are accepted solely
// for the previously validated unanimous-run case, never for mixed runs.
export function matchEvidence(meta,pair,run,step,row){
 const a=alignV26Frame(pair,run,step);
 if(!a||!meta||!sameTime(meta.run,run)||meta.grid!=='Area A 0.25 degrees'||
    !meta.valid_steps?.includes(step))return null;
 const provenance=!!(meta.runs||meta.reference_run||meta.alignment||meta.v26_blob);
 let values=row;
 if(a.mixed||provenance){
  if(!sameTime(meta.reference_run,pair.run_utc)||
     !MODELS.every(m=>sameTime(meta.runs?.[m],pair.runs[m]))||
     typeof pair.source_blob!=='string'||!pair.source_blob||meta.v26_blob!==pair.source_blob||
     !recordedAlignmentMatches(meta.alignment?.[step],a)||
     !row||!sameTime(row.valid_utc,a.valid_utc)||!sameTime(row.accum_start_utc,a.accum_start_utc))return null;
  values=row.values;
 }
 if(!Array.isArray(values)||values.length!==5||!values.every(nonnegative))return null;
 return {cape:values[0],gfsTotal:values[1],gfsConv:values[2],iconTotal:values[3],iconConv:values[4]};
}
export function reviseConvectiveContinuity(words,v2b,t,rh,cover,rain,risk,evidence){
 if([words,v2b,t,rh].some(a=>a.length!==13)||cover.length!==3)throw Error('Unsupported profile schema');
 if(v2b.some((w,i)=>(w&MASK)!==(words[i]&MASK)))throw Error('Unexpected baseline heights');
 const out=Array.from(v2b),e=evidence;
 if(!e||!risk||!pct(risk.convection)||!pct(risk.thunder)||risk.convection<70||risk.thunder<65||
    !nonnegative(e.cape)||e.cape<500||!convective(e.gfsTotal,e.gfsConv)||!convective(e.iconTotal,e.iconConv)||
    !Number.isFinite(rain)||rain<1||!cover.every(pct)||cover.every(v=>v===0))return out;
 const sp=inferSurfacePressure(words,t);if(sp===null)return out;
 const sigma=words.map((_,i)=>i===0?1:PRESSURE_LEVELS[i]/sp);
 const support=i=>i>0&&above(words[i])&&sigma[i]<=1.003&&moist(t[i],rh[i])&&layerCover(sigma[i],cover)>=25;
 const anchors=out.map((w,i)=>support(i)&&strong(w)?i:null).filter(i=>i!==null);
 // Require existing warm lower and cold higher anchors; indices alone
 // cannot supply either a base, a top or a vertical structure.
 const warm=anchors.find(i=>height(words[i])<=12000&&t[i]>=0);
 const cold=anchors.findLast(i=>height(words[i])>=16000&&t[i]<=-20);
 if(warm===undefined||cold===undefined||cold<=warm||height(words[cold])-height(words[warm])<8000)return out;
 let best=null;
 for(let a=0;a<anchors.length-1;a++){
  const lo=anchors[a],hi=anchors[a+1];
  if(lo<warm||hi>cold||hi-lo<2||hi-lo>6||height(words[hi])-height(words[lo])>30000)continue;
  const inner=Array.from({length:hi-lo-1},(_,i)=>lo+i+1);
  // Whole bracket must be moist and have non-negligible coverage;
  // no dry gaps, phase/height changes, or extension beyond the IFS anchors.
  if(inner.some(i=>!support(i)||kind(out[i])===1||kind(out[i])===2)||
     Array.from({length:hi-lo},(_,i)=>lo+i+1).some(i=>height(words[i])<=height(words[i-1])||height(words[i])-height(words[i-1])>7200)||
     !inner.some(i=>t[i]>=-20&&t[i]<=-10))continue;
  const add=inner.filter(i=>kind(out[i])===0);
  if(!add.length)continue;
  if(!best||add.length>best.length)best=add;
 }
 // Only one internally coherent bracket, at most five inferred samples.
 // Existing orange shade/opacity remains unchanged. No promotion to water/ice.
 if(best)for(const i of best)out[i]=(out[i]&MASK)|(3<<11)|(2<<13);
 return out;
}
export function reviseColumnV2c(words,t,rh,cover,rain,risk,evidence){
 const b=reviseColumnV2b(words,t,rh,cover,rain,risk);
 return reviseConvectiveContinuity(words,b,t,rh,cover,rain,risk,evidence);
}
// Same ECMWF point-tile 0–7 codes as mapa.html. Keep 0/null as unavailable.
export const pointVisibilityLabels=['','0–100 m','100–500 m','500–1 000 m','1–5 km','5–10 km','10–20 km','+20 km'];
export function visibilityCell(code){
 const interval=Number.isInteger(code)?pointVisibilityLabels[code]:null;
 if(!interval)return null;
 return {interval,severity:code<=3?'high':code===4?'moderate':null,width:code===3?'6.5':code===2?'5.5':null};
}
export function applyVisibilityCodes(chart,codes){
 const cells=chart.querySelectorAll('.mf-point-visibility-row td');
 codes.forEach((code,i)=>{
  const v=visibilityCell(code);if(!v||!cells[i])return;
  cells[i].textContent=v.interval;
  if(v.severity)cells[i].dataset.severity=v.severity;
  if(v.width)cells[i].style.setProperty('--point-visibility-width',v.width);
  cells[i].title='Classe da carta ECMWF OpenCharts';
 });
}
