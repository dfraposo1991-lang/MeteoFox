// MeteoFox experimental V2b. Uses only fields already available in V2a and
// the existing V26 fused indices, plus the same IFS 3h precipitation grid.
// V26 is not a vertical profile or calibrated probability. No CB diagnosis.
import {PRESSURE_LEVELS,inferSurfacePressure,reviseColumn,decode64,compareFrames} from './cloud_profile_v2_core.mjs';
const MASK=2047,valid=w=>(w&MASK)>0,height=w=>((w&MASK)-1)*32;
const kind=w=>(w>>11)&3,strength=w=>w>>13;
const setKind=(w,k,s)=>(w&MASK)|(k<<11)|(s<<13);
const pct=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=100;
const strong=w=>kind(w)===1||kind(w)===2;
const inView=w=>valid(w)&&height(w)>0&&height(w)<=45000;
const moisture=(t,rh)=>{
 if(!Number.isFinite(t)||t<=-110||t>=65||!pct(rh))return 0;
 if(rh>=80)return rh/80;
 if(t>=0||rh<55)return 0;
 const water=6.112*Math.exp(17.67*t/(t+243.5)),ice=6.112*Math.exp(22.46*t/(t+272.62));
 const iceRH=rh*water/ice;
 return iceRH>=95?iceRH/95:0;
};
function layerCover(s,cover){
 if(!Number.isFinite(s))return null;
 const bands=Math.abs(s-.8)<=.003?[0,1]:Math.abs(s-.45)<=.003?[1,2]:[s>.8?0:s>.45?1:2];
 const values=bands.map(b=>cover[b]);return values.every(pct)?Math.max(...values):null;
}
export function reviseConvectiveColumn(original,baseline,t,rh,cover,rain,risk){
 if([original,baseline,t,rh].some(a=>a.length!==13)||cover.length!==3)throw Error('Unsupported profile schema');
 if(baseline.some((w,i)=>(w&MASK)!==(original[i]&MASK)))throw Error('V2a height mismatch');
 const out=Array.from(baseline);
 // Unknown, low potential, absent IFS precipitation, or malformed scores:
 // strictly identical to V2a, never replace missing evidence by zero.
 if(!risk||!pct(risk.convection)||!pct(risk.thunder)||risk.convection<65||
    !Number.isFinite(rain)||rain<.2||!cover.every(pct)||cover.every(v=>v===0))return out;
 const sp=inferSurfacePressure(original,t);if(sp===null)return out;
 const sigma=original.map((_,i)=>i===0?1:PRESSURE_LEVELS[i]/sp);
 const covers=sigma.map(s=>layerCover(s,cover));
 const moist=t.map((v,i)=>moisture(v,rh[i]));
 // Require a resolved moist vertical structure from IFS itself. The indices
 // qualify the interpretation, but cannot provide a missing geometry.
 const supported=baseline.map((w,i)=>i>0&&inView(w)&&sigma[i]<=1.003&&strong(w)&&moist[i]>=1&&covers[i]>=25?i:null).filter(i=>i!==null);
 if(supported.length<3)return out;
 const bottom=height(baseline[supported[0]]),top=height(baseline[supported.at(-1)]);
 if(bottom>12000||top<16000||top-bottom<8000)return out;
 // Restore only one bin of intensity that V2a attenuated, capped by V1.
 // Never change a phase/class, or strengthen a weak inferred type 3.
 for(const i of supported){
  if(kind(original[i])===kind(baseline[i])&&strength(original[i])>strength(baseline[i]))
   out[i]=setKind(out[i],kind(out[i]),strength(out[i])+1);
 }
 // Very high thunder potential plus convection may support ONE intermediate
 // moist sample, bracketed by adjacent IFS-classified levels. No extrapolation.
 if(risk.thunder>=65){
  let best=-1,score=-1;
  for(let i=2;i<12;i++){
   const h=height(baseline[i]),lo=height(baseline[i-1]),hi=height(baseline[i+1]);
   if(!inView(baseline[i])||kind(baseline[i])||!supported.includes(i-1)||!supported.includes(i+1)||
      !(lo<h&&h<hi)||h-lo>6500||hi-h>6500||hi-lo>10000||sigma[i]>1.003||
      covers[i]===null||covers[i]<60||moist[i]<1||
      Math.abs(sigma[i]-.8)<=.003||Math.abs(sigma[i]-.45)<=.003)continue;
   if(moist[i]>score){best=i;score=moist[i];}
  }
  if(best>=0)out[best]=setKind(out[best],3,1);
 }
 return out;
}
export function reviseColumnV2b(words,t,rh,cover,rain,risk){
 return reviseConvectiveColumn(words,reviseColumn(words,t,rh,cover),t,rh,cover,rain,risk);
}
// V26 same constraints as mapa.html: atomic 3-model cohort at 6-hour cycles.
export function alignV26(pair,profile){
 if(!pair||pair.version!==26||pair.models?.join(',')!=='ifs,gfs,icon')return null;
 const ref=Date.parse(pair.run_utc),pRun=Date.parse(profile.run_utc);
 const runs=['ifs','gfs','icon'].map(m=>Date.parse(pair.runs?.[m]));
 if(!Number.isFinite(ref)||ref%21600000||!Number.isFinite(pRun)||runs[0]!==pRun||
    runs.some(x=>!Number.isFinite(x)||x%21600000)||
    Math.max(...runs)!==ref||ref-Math.min(...runs)>21600000||
    !Array.isArray(pair.frames)||pair.frames.length!==(ref===Math.min(...runs)?16:14)||
    pair.frames.some((f,i)=>f.step!==9+i*3))return null;
 const f=profile.frame;
 if(f?.resolution!==.25||f.x?.length!==273||f.y?.length!==113||
    f.x.some((x,i)=>x!==-49+i*.25)||f.y.some((y,i)=>y!==22.5+i*.25))return null;
 const stamp=Date.parse(f.valid_utc);
 if(!Number.isInteger(f.step)||stamp!==pRun+f.step*3600000)return null;
 const r=pair.frames.find(r=>ref+r.step*3600000===stamp);
 if(!r)return null;
 try{
  const c=decode64(r.k_index,273*113),t=decode64(r.tcucb,273*113);
  if(c.some(v=>v>100)||t.some(v=>v>100))return null;
  return {convection:c,thunder:t,step:r.step};
 }catch{return null;}
}
function matchRain(profile,rain){
 const p=profile.frame,r=rain?.frame;
 if(!r||Date.parse(rain.run_utc)!==Date.parse(profile.run_utc)||r.step!==p.step||
    Date.parse(r.valid_utc)!==Date.parse(p.valid_utc)||r.resolution!==p.resolution||
    r.x?.length!==p.x.length||r.y?.length!==p.y.length||r.x.some((x,i)=>x!==p.x[i])||
    r.y.some((y,i)=>y!==p.y[i])||!Array.isArray(r.rain)||r.rain.length!==p.y.length||
    r.rain.some(row=>!Array.isArray(row)||row.length!==p.x.length))return null;
 return r.rain;
}
export function compareV2bFrames(profile,coverage,rain,pair){
 const {output:base,metrics:v2a}=compareFrames(profile,coverage);
 const p=profile.frame,c=coverage.frame,n=p.x.length*p.y.length;
 const v1=decode64(p.profile,2*13*n),th=decode64(p.thermodynamics,3*13*n);
 const risk=alignV26(pair,profile),prec=matchRain(profile,rain),out=base.slice();
 const metrics={run:profile.run_utc,valid:p.valid_utc,step:p.step,cells:n,validCells:v2a.validCells,
  riskMatched:!!risk,rainMatched:!!prec,convection65:0,thunder65:0,
  changedCells:0,addedSamples:0,restoredSamples:0,changedWithoutRisk:0,clearWithKind:0,
  oldClassified:0,newClassified:0,thunderChanged:0,convectionChanged:0};
 for(let k=0;k<n;k++){
  const j=Math.floor(k/p.x.length),i=k%p.x.length,w=[],b=[],t=[],rh=[];
  const cover=[c.lcc[j][i],c.mcc[j][i],c.hcc[j][i]];
  for(let l=0;l<13;l++){const o=2*(l*n+k),z=3*(l*n+k);w.push(v1[o]|v1[o+1]<<8);b.push(base[o]|base[o+1]<<8);t.push(((th[z]|th[z+1]<<8)<<16>>16)/10);rh.push(th[z+2]);}
  const signal=risk&&{convection:risk.convection[k],thunder:risk.thunder[k]};
  const a=reviseConvectiveColumn(w,b,t,rh,cover,prec?.[j]?.[i],signal);
  let changed=false,had=false,has=false;
  for(let l=0;l<13;l++){
   if((a[l]&MASK)!==(w[l]&MASK))throw Error('Height changed');
   if(!valid(w[l])||height(w[l])>45000)continue;
   had||=!!kind(b[l]);has||=!!kind(a[l]);
   if(a[l]!==b[l]){
    changed=true;
    metrics.addedSamples+=!kind(b[l])&&!!kind(a[l]);
    metrics.restoredSamples+=!!kind(b[l])&&strength(a[l])>strength(b[l]);
   }
   const o=2*(l*n+k);out[o]=a[l]&255;out[o+1]=a[l]>>8;
  }
  metrics.oldClassified+=had;metrics.newClassified+=has;
  metrics.convection65+=signal?.convection>=65;metrics.thunder65+=signal?.thunder>=65;
  if(changed){metrics.changedCells++;metrics.changedWithoutRisk+=!(signal?.convection>=65);metrics.thunderChanged+=signal?.thunder>=65;metrics.convectionChanged+=signal?.convection>=65;}
  metrics.clearWithKind+=cover.every(x=>x===0)&&has;
 }
 return {output:out,metrics};
}
