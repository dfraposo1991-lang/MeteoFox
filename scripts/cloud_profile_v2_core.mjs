// MeteoFox: experimental cloud-profile interpretation, no new meteorological fields.
// Not called by the operational producer. Profile format 1 remains unchanged.
export const PRESSURE_LEVELS = [null,1000,925,850,700,600,500,400,300,250,200,150,100];
const G=9.80665, RD=287.05, FT_TO_M=.3048, HEIGHT_MASK=2047;
const valid=w=>(w&HEIGHT_MASK)>0;
const height=w=>((w&HEIGHT_MASK)-1)*32;
const kind=w=>(w>>11)&3;
const strength=w=>w>>13;
const setKind=(w,k,s=0)=>(w&HEIGHT_MASK)|(k<<11)|(s<<13);
const coverageOK=v=>typeof v==='number' && Number.isFinite(v) && v>=0 && v<=100;
const tOK=t=>Number.isFinite(t)&&t>-110&&t<65;
const rhOK=r=>Number.isFinite(r)&&r>=0&&r<=100;
const band=s=>s>.8?0:s>.45?1:2;

// The public format omits sp. Recover it approximately from the very same
// dry-hypsometric first valid pressure sample; never import a different run.
export function inferSurfacePressure(words,t) {
  if(!valid(words[0])||!tOK(t[0]))return null;
  const i=words.findIndex((w,j)=>j>0&&valid(w)&&tOK(t[j]));
  if(i<1||height(words[i])>6500)return null;
  const p=PRESSURE_LEVELS[i]*Math.exp(G*height(words[i])*FT_TO_M/(RD*((t[0]+t[i])/2+273.15)));
  return p>=500&&p<=1100?p:null;
}
function coverageFor(s,cover) {
  const b=band(s), nearby=Math.abs(s-.8)<=.003?[0,1]:Math.abs(s-.45)<=.003?[1,2]:[b];
  // At a boundary, avoid a false zero caused by 32 ft quantisation.
  const values=nearby.map(i=>cover[i]);
  return values.every(coverageOK)?Math.max(...values):null;
}
function moisture(t,rh) {
  if(!tOK(t)||!rhOK(rh))return -1;
  if(rh>=80)return rh/80;
  if(t>=0||rh<55)return -1;
  const water=6.112*Math.exp(17.67*t/(t+243.5));
  const ice=6.112*Math.exp(22.46*t/(t+272.62));
  const iceRH=rh*water/ice;
  return iceRH>=95?iceRH/95:-1;
}

export function reviseColumn(words,t,rh,cover) {
  if(words.length!==13||t.length!==13||rh.length!==13||cover.length!==3)throw Error('Unsupported profile schema');
  const before=Array.from(words),out=before.slice();
  const sp=inferSurfacePressure(before,t);
  const allClear=cover.every(v=>coverageOK(v)&&v===0);
  const sigma=before.map((w,i)=>i===0?1:sp===null?null:PRESSURE_LEVELS[i]/sp);
  const bands=sigma.map(s=>s===null?null:band(s));
  const effective=sigma.map(s=>s===null?null:coverageFor(s,cover));
  for(let i=0;i<13;i++){
    if(!valid(before[i])||!kind(before[i]))continue;
    const c=allClear?0:effective[i];
    if(c===0)out[i]=setKind(before[i],0);
    else if(c!==null)out[i]=setKind(before[i],kind(before[i]),Math.round(strength(before[i])*Math.sqrt(c/100)));
  }
  // Strong layer-cover evidence may support one sampled moist level, never
  // a complete cloud column. Keep existing kind 3 (low-opacity proxy).
  // Do not infer cloud at the surface or from CAPE alone.
  for(let b=0;b<3;b++){
    if(sp===null||!coverageOK(cover[b])||cover[b]<95)continue;
    if(out.some((w,i)=>valid(w)&&kind(w)&&bands[i]===b))continue;
    let best=-1,bestScore=-1;
    for(let i=1;i<13;i++){
      if(!valid(out[i])||bands[i]!==b||sigma[i]>1.003||height(out[i])<=0)continue;
      if(Math.abs(sigma[i]-.8)<=.003||Math.abs(sigma[i]-.45)<=.003)continue;
      const score=moisture(t[i],rh[i]);
      if(score>=1&&score>bestScore){best=i;bestScore=score;}
    }
    if(best>=0)out[best]=setKind(out[best],3,Math.min(1,Math.round((bestScore-1)*7)));
  }
  return out;
}

const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function decode64(s,expected){
  const pad=(3-expected%3)%3;
  if(typeof s!=='string'||s.length!==Math.ceil(expected/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(s)||(s.match(/=+$/)?.[0].length??0)!==pad)throw Error('Incomplete packed field');
  const out=new Uint8Array(expected);
  let o=0;
  for(let i=0;i<s.length;i+=4){
    const a=alphabet.indexOf(s[i]),b=alphabet.indexOf(s[i+1]),c=alphabet.indexOf(s[i+2]),d=alphabet.indexOf(s[i+3]);
    const v=(a<<18)|(b<<12)|(Math.max(0,c)<<6)|Math.max(0,d);
    out[o++]=v>>>16;if(o<expected)out[o++]=v>>>8;if(o<expected)out[o++]=v;
  }
  return out;
}
function sameAxis(a,b){return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>Number.isFinite(v)&&v===b[i]);}
function requireCohort(profile,coverage){
  const p=profile.frame,c=coverage.frame;
  const run=Date.parse(profile.run_utc),stamp=Date.parse(p?.valid_utc);
  if(!Number.isFinite(run)||!Number.isFinite(stamp)||run!==Date.parse(coverage.run_utc)||stamp!==Date.parse(c?.valid_utc)||
    !Number.isInteger(p?.step)||p.step!==c?.step||stamp!==run+p.step*3600000||
    p.profile_format!==1||p.levels!==13||p.resolution!==.25||c.resolution!==.25||
    !sameAxis(p.x,c.x)||!sameAxis(p.y,c.y)||!p.x.length||!p.y.length)throw Error('Incompatible profile / cloud coverage cycle, time, format or grid');
  for(const name of ['lcc','mcc','hcc']){
    if(!Array.isArray(c[name])||c[name].length!==p.y.length||c[name].some(r=>!Array.isArray(r)||r.length!==p.x.length))throw Error('Incomplete coverage grid');
  }
  return [p,c];
}
export function matchingRisk(pair,profile){
  if(!pair)return null;
  const f=profile.frame;
  if(pair.version!==26||!Array.isArray(pair.models)||pair.models.join(',')!=='ifs,gfs,icon'||Date.parse(pair.runs?.ifs)!==Date.parse(profile.run_utc))return null;
  if(f.x.length!==273||f.y.length!==113||f.x.some((x,i)=>x!==-49+i*.25)||f.y.some((y,i)=>y!==22.5+i*.25))return null;
  const ref=Date.parse(pair.run_utc),stamp=Date.parse(f.valid_utc);
  const row=pair.frames?.find(r=>ref+r.step*3600000===stamp);
  if(!row)return null;
  const convection=decode64(row.k_index,f.x.length*f.y.length),thunder=decode64(row.tcucb,f.x.length*f.y.length);
  if(convection.some(v=>v>100)||thunder.some(v=>v>100))throw Error('Invalid V26 scores');
  return {convection,thunder};
}
const group=()=>({cells:0,oldClassified:0,newClassified:0,changedCells:0,removedSamples:0,addedSamples:0,reducedSamples:0});
function addGroup(g,a,b,changed,removed,added,reduced){g.cells++;g.oldClassified+=a;g.newClassified+=b;g.changedCells+=changed;g.removedSamples+=removed;g.addedSamples+=added;g.reducedSamples+=reduced;}

export function compareFrames(profile,coverage,pair=null){
  const [p,c]=requireCohort(profile,coverage),n=p.x.length*p.y.length;
  const packed=decode64(p.profile,2*13*n),thermo=decode64(p.thermodynamics,3*13*n);
  const output=packed.slice(),risk=matchingRisk(pair,profile);
  const metrics={run:profile.run_utc,valid:p.valid_utc,step:p.step,cells:n,validCells:0,notInferred:0,
    clearCells:0,clearWithKindV1:0,clearWithKindV2:0,
    highCoverCells:0,highCoverWithoutKindV1:0,highCoverWithoutKindV2:0,
    totals:group(),riskMatched:!!risk,thunder65:group(),convection65:group()};
  const words=new Array(13),t=new Array(13),rh=new Array(13);
  for(let k=0;k<n;k++){
    const j=Math.floor(k/p.x.length),i=k%p.x.length;
    const cover=[c.lcc[j][i],c.mcc[j][i],c.hcc[j][i]];
    for(let l=0;l<13;l++){
      let o=l*n+k,b=3*o;o*=2;
      words[l]=packed[o]|packed[o+1]<<8;
      t[l]=((thermo[b]|thermo[b+1]<<8)<<16>>16)/10;rh[l]=thermo[b+2];
    }
    const candidate=reviseColumn(words,t,rh,cover);
    const displayed=words.map(w=>valid(w)&&height(w)<=45000);
    let a=false,b=false,removed=0,added=0,reduced=0,changed=false;
    for(let l=0;l<13;l++){
      if((candidate[l]&HEIGHT_MASK)!==(words[l]&HEIGHT_MASK))throw Error('Altitude altered');
      const o=2*(l*n+k);output[o]=candidate[l]&255;output[o+1]=candidate[l]>>8;
      if(!displayed[l])continue;
      a||=!!kind(words[l]);b||=!!kind(candidate[l]);
      if(words[l]!==candidate[l])changed=true;
      removed+=!!kind(words[l])&&!kind(candidate[l]);added+=!kind(words[l])&&!!kind(candidate[l]);
      reduced+=!!kind(words[l])&&!!kind(candidate[l])&&strength(candidate[l])<strength(words[l]);
    }
    if(displayed.filter(Boolean).length<2)continue;
    metrics.validCells++;
    metrics.notInferred+=inferSurfacePressure(words,t)===null;
    if(cover.every(v=>coverageOK(v)&&v===0)){metrics.clearCells++;metrics.clearWithKindV1+=a;metrics.clearWithKindV2+=b;}
    if(cover.some(v=>coverageOK(v)&&v>=95)){metrics.highCoverCells++;metrics.highCoverWithoutKindV1+=!a;metrics.highCoverWithoutKindV2+=!b;}
    addGroup(metrics.totals,a,b,changed,removed,added,reduced);
    if(risk?.thunder[k]>=65)addGroup(metrics.thunder65,a,b,changed,removed,added,reduced);
    if(risk?.convection[k]>=65)addGroup(metrics.convection65,a,b,changed,removed,added,reduced);
  }
  return {output,metrics};
}
