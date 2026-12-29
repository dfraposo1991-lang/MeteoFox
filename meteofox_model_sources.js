const REPOSITORY = "dfraposo1991-lang/MeteoFox";
const DATA_REF = "refs/heads/meteofox-model-data-";
const REFS_URL = `https://api.github.com/repos/${REPOSITORY}/git/matching-refs/${DATA_REF.slice(5)}`;
const PUBLIC_MODELS = ["aifs_single", "gfs", "icon_global"];
const IFS_PRODUCTS = ["rain", "gust", "cloud_rgb"];
const KNOTS_PER_MS = 1.9438444924406;
const cycleKey = date => new Date(date).toISOString().slice(0, 13) + "Z";
const validCycle = value => /^\d{4}-\d{2}-\d{2}T\d{2}Z$/.test(value);
const frameCache = new Map();

async function read(url, type = "json") {
  const response = await fetch(url, {cache: "no-cache", signal: AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response[type]();
}

async function loadSnapshot(model, refs) {
  const sha = refs.get(DATA_REF + model);
  if (!/^[\da-f]{40}$/.test(sha || "")) return null;
  const root = `https://raw.githubusercontent.com/${REPOSITORY}/${sha}/`;
  const [entry, status] = await Promise.all([
    read(root + "current/entry.json").catch(() => null),
    read(root + "status.json").catch(() => null)
  ]);
  if (entry?.status !== "success" || !validCycle(entry.cycle)) return {steps: {}, status};
  for (const step of Object.values(entry.steps)) {
    for (const field of Object.values(step.fields)) {
      if (field.status !== "success") continue;
      const name = field.file?.split("/").at(-1);
      if (!/^[a-z0-9_]+\.csv$/.test(name || "")) {
        field.status = "unavailable";
      } else {
        field.url = root + "current/" + name;
      }
    }
  }
  return {...entry, status};
}

async function loadIFS() {
  const [results, regional] = await Promise.all([
    Promise.allSettled(IFS_PRODUCTS.map(name => read(`./forecast_B_${name}_index.json`))),
    read("./produtos_area_b/manifest.json").catch(() => null)
  ]);
  const expectedSteps = Array.from({length: 16}, (_, i) => 9 + i * 3);
  const regionalRun = Date.parse(regional?.cycle_utc);
  const directory = Number.isFinite(regionalRun)
    ? new Date(regionalRun).toISOString().slice(0, 13).replace(/[-T]/g, "") : "";
  const archive = regional?.complete_products === true && regional.area === "B" && regional.resolution === 0.1
    && regional.directory === directory && /^\d{10}$/.test(directory)
    && JSON.stringify(regional.steps) === JSON.stringify(expectedSteps)
    ? `./produtos_area_b/${directory}/` : null;
  const candidates = [];
  function add(product, index, root, requiredRun = null) {
    const run = Date.parse(index?.run_utc);
    if (!Number.isFinite(run) || (requiredRun !== null && run !== requiredRun)
        || !Array.isArray(index.frames) || index.frames.length !== expectedSteps.length) return;
    const frames = new Map();
    for (const item of index.frames) {
      const expected = `forecast_B_${product}_${String(item.step).padStart(3, "0")}.json`;
      if (!expectedSteps.includes(item.step) || item.file !== expected
          || Date.parse(item.valid_utc) !== run + item.step * 3600000 || frames.has(item.step)) return;
      frames.set(item.step, {...item, root});
    }
    candidates.push({product, run, frames});
  }
  IFS_PRODUCTS.forEach((product, i) => add(product, results[i].value, "./"));
  // Root 0.1° indices only supplement the same Area A RUN. The independent
  // archive remains usable by the model comparator when Area A advances first.
  if (archive) {
    const archived = await Promise.allSettled(IFS_PRODUCTS.map(name => read(`${archive}forecast_B_${name}_index.json`)));
    IFS_PRODUCTS.forEach((product, i) => add(product, archived[i].value, archive, regionalRun));
  }
  if (!candidates.length) return null;
  const runs = [...new Set(candidates.map(candidate => candidate.run))];
  const complete = runs.filter(run => ["rain", "gust"].every(product =>
    candidates.some(candidate => candidate.run === run && candidate.product === product)));
  const run = Math.max(...(complete.length ? complete : runs));
  const cycle = cycleKey(run);
  const indexes = {};
  const steps = {};
  for (const candidate of candidates) {
    if (candidate.run !== run) continue;
    indexes[candidate.product] = candidate.frames;
    for (const item of candidate.frames.values()) {
      steps[cycleKey(item.valid_utc)] = {cycle, lead_hours: item.step};
    }
  }
  const regionalSteps = archive && regionalRun === run ? new Set(regional.steps) : new Set();
  return {cycle, run, indexes, steps, regionalSteps};
}

export async function loadModels(previous = {}) {
  const refs = read(REFS_URL).then(items => new Map(items.map(item => [item.ref, item.object.sha])));
  const results = await Promise.allSettled([
    loadIFS(),
    ...PUBLIC_MODELS.map(model => refs.then(data => loadSnapshot(model, data)))
  ]);
  return Object.fromEntries(["ifs", ...PUBLIC_MODELS].map((model, i) => {
    const next = results[i].value;
    const before = previous[model];
    // Preserve the last successfully read snapshot if a refresh is incomplete.
    const entry = before?.cycle && (!next?.cycle || next.cycle < before.cycle)
      ? {...before, status: next?.status ?? before.status}
      : next ?? {steps: {}};
    return [model, entry];
  }));
}

async function readFrame(ifs, dataset, lead) {
  // TCC is the native total from the main map. Load it only on demand.
  const total = dataset === "cloud_total";
  const item = total ? {
    file: `forecast_A_cloud_rgb_${String(lead).padStart(3, "0")}.json`,
    valid_utc: new Date(ifs.run + lead * 3600000).toISOString()
  } : ifs.indexes[dataset]?.get(lead);
  if (!item) throw new Error("Prazo IFS indisponível.");
  const key = `${ifs.cycle}/${item.file}`;
  if (!frameCache.has(key)) {
    const request = read(`${item.root || "./"}${item.file}?cycle=${ifs.run}`).then(payload => {
      if (Date.parse(payload.run_utc) !== ifs.run || payload.frame?.step !== lead || payload.frame?.resolution !== (total ? 0.25 : 0.1) ||
          Date.parse(payload.frame?.valid_utc) !== Date.parse(item.valid_utc)) {
        throw new Error("A carta IFS pertence a um ciclo diferente.");
      }
      return payload.frame;
    }).catch(error => {
      frameCache.delete(key);
      throw error;
    });
    frameCache.set(key, request);
  }
  return frameCache.get(key);
}

export function ifsField(ifs, product, valid, rainHours = 3) {
  const step = ifs?.steps?.[valid];
  if (!step) return null;
  const lead = step.lead_hours;
  const cloudKey = {cloud_low: "lcc", cloud_medium: "mcc", cloud_high: "hcc", cloud_total: "tcc"}[product];
  const rain = product === "precipitation_total";
  const gust = product === "wind_gust" || product === "wind_gust_combined";
  const needsEarlier = rain && rainHours === 6;
  const total = cloudKey === "tcc";
  const dataset = total ? "cloud_total" : cloudKey ? "cloud_rgb" : rain ? "rain" : "gust";
  if ((!total && !ifs.indexes[dataset]?.has(lead)) || needsEarlier && !ifs.indexes.rain?.has(lead - 3)) return null;
  const interval_label = rain ? `${lead - rainHours}–${lead} h acumulados`
    : gust ? "Rajada máxima na última hora" : "";
  return {
    status: "success",
    meta: {...step, interval_label},
    units: rain ? "mm" : cloudKey ? "%" : "m/s",
    rows: async () => {
      const [frame, earlier] = await Promise.all([
        readFrame(ifs, dataset, lead),
        needsEarlier ? readFrame(ifs, dataset, lead - 3) : null
      ]);
      if (earlier && (
        frame.x.length !== earlier.x.length || frame.y.length !== earlier.y.length ||
        frame.x.some((x, i) => x !== earlier.x[i]) || frame.y.some((y, i) => y !== earlier.y[i])
      )) throw new Error("Grelhas IFS incompatíveis para a precipitação de 6 h.");
      if (total && (!Array.isArray(frame.tcc) || frame.tcc.length !== frame.y.length ||
          !frame.tcc.every(row => row.length === frame.x.length && row.every(v => Number.isFinite(v) && v >= 0 && v <= 100)))) {
        throw new Error("Nebulosidade total indisponível neste prazo.");
      }
      const rows = [];
      for (const [y, latitude] of frame.y.entries()) {
        // Include one grid cell around Area B for interpolation along the edges.
        if (total && (latitude < 36.65 || latitude > 42.45)) continue;
        for (const [x, longitude] of frame.x.entries()) {
          if (total && (longitude < -10.25 || longitude > -5.75)) continue;
          const row = {latitude, longitude};
          if (cloudKey) row.value = frame[cloudKey][y][x];
          else if (rain) row.value = frame.rain[y][x] + (earlier ? earlier.rain[y][x] : 0);
          else {
            if (gust) row.value = Number.isFinite(frame.gust?.[y]?.[x]) ? frame.gust[y][x] / KNOTS_PER_MS : NaN;
            if (product !== "wind_gust") {
              row.u10_ms = frame.u?.[y]?.[x];
              row.v10_ms = frame.v?.[y]?.[x];
              row.wind_speed_10m_ms = Number.isFinite(row.u10_ms) && Number.isFinite(row.v10_ms)
                ? Math.hypot(row.u10_ms, row.v10_ms) : NaN;
            }
          }
          rows.push(row);
        }
      }
      return rows;
    }
  };
}

const csvCache = new Map();
export async function csvRows(url) {
  if (csvCache.has(url)) {
    const cached = csvCache.get(url);
    csvCache.delete(url);
    csvCache.set(url, cached);
    return cached;
  }
  const request = (async () => {
    const lines = (await read(url, "text")).trim().split(/\r?\n/);
    const headers = lines.shift().split(",");
    return lines.map(line => {
      const cells = line.split(",");
      return Object.fromEntries(headers.map((name, i) => [name, cells[i]?.trim() ? Number(cells[i]) : NaN]));
    });
  })().catch(error => {
    csvCache.delete(url);
    throw error;
  });
  csvCache.set(url, request);
  while (csvCache.size > 256) csvCache.delete(csvCache.keys().next().value);
  return request;
}

// Native point comparison: no requests to external model aggregators. Read the
// existing immutable snapshots/grids, using native deadlines and units only.
const CMP_HOUR=3600000, CMP_B=[-10,-6,36.9,42.2];
const CMP_A=[[-49,19,22.5,50.5],[-49,25,22.5,65],[-49,30,17,65]];
const cmpInside=(b,lat,lon)=>b&&lon>=b[0]&&lon<=b[1]&&lat>=b[2]&&lat<=b[3];
const cmpTime=t=>Date.parse(String(t).replace(/T(\d{2})Z$/,'T$1:00:00Z'));
const cmpNearest=(a,v)=>a.reduce((best,x,i)=>Math.abs(x-v)<Math.abs(a[best]-v)?i:best,0);
const cmpFinite=v=>typeof v==='number'&&Number.isFinite(v);
const cmpVector=(u,v)=>cmpFinite(u)&&cmpFinite(v)?{wind:Math.hypot(u,v)*KNOTS_PER_MS,direction:(Math.atan2(-u,-v)*180/Math.PI+360)%360}:{wind:null,direction:null};
const cmpEmpty=()=>({rain:null,wind:null,direction:null,gust:null,cloud:null});
function cmpPoint(rows,lat,lon){
 // Native nearest cell (not interpolated or extrapolated beyond coverage).
 let best=null,dist=Infinity;const factor=Math.cos(lat*Math.PI/180);
 for(const row of rows){const d=(row.latitude-lat)**2+((row.longitude-lon)*factor)**2;if(d<dist){best=row;dist=d}}
 return dist<=.25**2?best:null;
}
function cmpGrid(f,lat,lon,key){
 if(!Array.isArray(f?.x)||!Array.isArray(f?.y)||!cmpInside([f.x[0],f.x.at(-1),f.y[0],f.y.at(-1)],lat,lon))return null;
 const i=cmpNearest(f.x,lon),j=cmpNearest(f.y,lat),value=f[key]?.[j]?.[i];return cmpFinite(value)?value:null;
}
const cmpSnapshotCache=new Map();
function cmpCached(key,fn){
 const prev=cmpSnapshotCache.get(key);if(prev&&Date.now()-prev.at<300000)return prev.promise;
 const promise=Promise.resolve().then(fn).catch(e=>{cmpSnapshotCache.delete(key);throw e});
 cmpSnapshotCache.set(key,{at:Date.now(),promise});while(cmpSnapshotCache.size>8)cmpSnapshotCache.delete(cmpSnapshotCache.keys().next().value);return promise;
}
async function cmpIFS(lat,lon,times,regional,hours=6,rainOnly=false){
 const products=rainOnly?['rain']:['rain','gust','cloud_rgb'];
 const candidates=await Promise.all(products.map(p=>read(`./forecast_A_${p}_index.json`).catch(()=>null)));
 const runs=candidates.map(x=>cmpTime(x?.run_utc)).filter(Number.isFinite);const run=Math.max(...runs);
 if(!Number.isFinite(run))return null;
 const A=Object.fromEntries(products.map((p,i)=>[p,candidates[i]]));
 const B=regional?await loadIFS().catch(()=>null):null;
 async function frame(p,time,preferB){
  const lead=(time-run)/CMP_HOUR;if(!Number.isInteger(lead)||lead<9||lead>93)return null;
  if(preferB&&B?.run===run&&B.indexes[p]?.has(lead)){
   const item=B.indexes[p].get(lead);
   try{const d=await cmpCached(`${run}/${item.root}/${item.file}`,()=>read(item.root+item.file));if(cmpTime(d.run_utc)===run&&cmpTime(d.frame?.valid_utc)===time&&d.frame?.step===lead&&d.frame.resolution===.1)return d.frame}catch{}
  }
  const i=A[p],item=i?.frames?.find(x=>x.step===lead&&cmpTime(x.valid_utc)===time);
  if(cmpTime(i?.run_utc)!==run||item?.file!==`forecast_A_${p}_${String(lead).padStart(3,'0')}.json`)return null;
  try{const d=await cmpCached(`${run}/${item.file}`,()=>read('./'+item.file));return cmpTime(d.run_utc)===run&&cmpTime(d.frame?.valid_utc)===time&&d.frame?.step===lead&&d.frame.resolution===.25?d.frame:null}catch{return null}
 }
 const values={},rain3={};
 // At most a few frames at once, not every complete forecast product.
 async function sample(time){
  const r=cmpEmpty();const [rain,prev,wind,cloud]=await Promise.all([frame('rain',time,true),hours===6?frame('rain',time-3*CMP_HOUR,true):null,rainOnly?null:frame('gust',time,true),rainOnly?null:frame('cloud_rgb',time,false)]);
  // Accumulation must come from the same resolution for both three-hour periods.
  let a=rain,b=prev;if(a&&b&&a.resolution!==b.resolution)[a,b]=await Promise.all([frame('rain',time,false),frame('rain',time-3*CMP_HOUR,false)]);
  // The 3h selector must show the exact same pair used in the 6h total,
  // including a joint fallback to Area A when a regional frame is missing.
  if(hours===6){for(const [t,f] of [[time,a],[time-3*CMP_HOUR,b]]){const v=cmpGrid(f,lat,lon,'rain');rain3[t]={...cmpEmpty(),rain:cmpFinite(v)&&v>=0?v:null}}}
  const x=cmpGrid(a,lat,lon,'rain'),y=hours===3?0:cmpGrid(b,lat,lon,'rain');if(cmpFinite(x)&&cmpFinite(y)&&x>=0&&y>=0)r.rain=x+y;
  Object.assign(r,cmpVector(cmpGrid(wind,lat,lon,'u'),cmpGrid(wind,lat,lon,'v')));r.gust=cmpGrid(wind,lat,lon,'gust');r.cloud=cmpGrid(cloud,lat,lon,'tcc');values[time]=r;
 }
 for(let i=0;i<times.length;i+=3)await Promise.all(times.slice(i,i+3).map(sample));
 return {run,values,...(hours===6?{rain3}: {})};
}
async function cmpRegional(entry,model,lat,lon,times,hours=6,rainOnly=false){
 const run=cmpTime(entry?.cycle);if(!Number.isFinite(run))return null;
 const values={};
 async function sample(time){
  const r=cmpEmpty(),lead=(time-run)/CMP_HOUR,step=entry.steps?.[cycleKey(time)];values[time]=r;
  if(!step||cmpTime(step.valid_time)!==time||step.lead_hours!==lead)return;
  const fields=step.fields??{}, rain=hours===3?fields.precipitation_3h:fields.precipitation_total;
  const validRain=rain?.temporal?.step_type==='accum'&&rain.temporal.end_step===lead&&rain.temporal.start_step===lead-hours&&lead>=hours;
  async function point(field){if(field?.status!=='success'||!field.url)return null;try{return cmpPoint(await csvRows(field.url),lat,lon)}catch{return null}}
  const [p,w,g,c]=await Promise.all([validRain?point(rain):null,rainOnly?null:point(fields.wind_speed_10m_derived),rainOnly?null:point(fields[model==='icon_global'?'wind_max10':'wind_gust']),rainOnly?null:point(fields.cloud_total)]);
  r.rain=cmpFinite(p?.value)&&p.value>=0?p.value:null;Object.assign(r,cmpVector(w?.u10_ms,w?.v10_ms));r.gust=cmpFinite(g?.value)&&g.value>=0?g.value*KNOTS_PER_MS:null;r.cloud=cmpFinite(c?.value)&&c.value>=0&&c.value<=100?c.value:null;
 }
 for(let i=0;i<times.length;i+=3)await Promise.all(times.slice(i,i+3).map(sample));
 return {run,values};
}
const CMP_RAW=`https://raw.githubusercontent.com/${REPOSITORY}/`;
async function cmpGzip(url,json){const r=await fetch(url,{cache:'no-cache',signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('HTTP '+r.status);const data=new Response(r.body.pipeThrough(new DecompressionStream('gzip')));return json?data.json():data.arrayBuffer()}
async function cmpGfsWide(lat,lon,times,hours=6){
 const d=await cmpGzip(CMP_RAW+'meteofox-gfs-hourly/hourly.json.gz',true);
 const run=cmpTime(d.cycle),bounds=CMP_A.find(b=>d.grid?.length===(Math.round((b[1]-b[0])*4)+1)*(Math.round((b[3]-b[2])*4)+1));
 if(!Number.isFinite(run)||!cmpInside(bounds,lat,lon)||d.frames?.length!==120||d.frames.some(x=>x.length!==d.grid.length))return null;
 const nx=Math.round((bounds[1]-bounds[0])*4)+1,i=Math.round((bounds[3]-lat)*4)*nx+Math.round((lon-bounds[0])*4);
 if(!d.grid.every(([y,x],j)=>y===bounds[3]-Math.floor(j/nx)/4&&x===bounds[0]+(j%nx)/4))return null;
 const values={},rain3={};const sample=(t,period)=>{const r=cmpEmpty(),h=(t-run)/CMP_HOUR;if(Number.isInteger(h)&&h>=period&&h<=120){const a=d.frames.slice(h-period,h).map(x=>x[i]);if(a.every(v=>cmpFinite(v)&&v>=0))r.rain=a.reduce((s,v)=>s+v,0)}return r};for(const t of times){values[t]=sample(t,hours);if(hours===6){rain3[t]=sample(t,3);rain3[t-3*CMP_HOUR]=sample(t-3*CMP_HOUR,3)}}return {run,values,...(hours===6?{rain3}:{})};
}
async function cmpIconWide(lat,lon,times,hours=6){
 const buf=await cmpGzip(CMP_RAW+'meteofox-model-data-icon_global/icon-rain-3h.bin.gz',false);
 if(buf.byteLength<12)return null;const h=new DataView(buf),magic=h.getUint32(0),count=h.getUint32(8,true),run=h.getUint32(4,true)*1000;
 const bounds=CMP_A[magic===0x49433035?2:magic===0x49433034?1:magic===0x49433033?0:-1];
 if(!cmpInside(bounds,lat,lon)||!run||run%21600000||count<19040||buf.byteLength!==12+18*count*4)return null;
 const f=new Float32Array(buf,12);let i=-1,dist=Infinity;const factor=Math.cos(lat*Math.PI/180);
 const [w,e,s,n]=bounds,nx=Math.round(e-w),ny=Math.round(n-s),coverage=new Uint32Array(nx*ny);
 for(let j=0;j<count;j++){
  const y=f[j],x=f[count+j];if(!Number.isFinite(y)||!Number.isFinite(x)||y<s-.5||y>n+.5||x<w-.5||x>e+.5)return null;
  if(y>=s&&y<=n&&x>=w&&x<=e)coverage[Math.min(ny-1,Math.floor(y-s))*nx+Math.min(nx-1,Math.floor(x-w))]++;
  const d=(y-lat)**2+((x-lon)*factor)**2;if(d<dist){dist=d;i=j}
 }
 if(i<0||dist>.25**2||coverage.some(n=>n<10))return null;const values={},rain3={};
 const sample=(t,period)=>{const r=cmpEmpty(),j=(t-run-9*CMP_HOUR)/(3*CMP_HOUR);if(Number.isInteger(j)&&j>=(period===3?0:1)&&j<16){const a=f[(j+2)*count+i],b=period===3?0:f[(j+1)*count+i];if(cmpFinite(a)&&cmpFinite(b)&&a>=0&&b>=0)r.rain=a+b}return r};
 for(const t of times){values[t]=sample(t,hours);if(hours===6){rain3[t]=sample(t,3);rain3[t-3*CMP_HOUR]=sample(t-3*CMP_HOUR,3)}}
 return {run,values,...(hours===6?{rain3}:{})};
}
async function computePointComparison(lat,lon,now){
 const regional=cmpInside(CMP_B,lat,lon),inside=cmpInside(CMP_A.at(-1),lat,lon),first=Math.ceil(now/(6*CMP_HOUR))*6*CMP_HOUR;
 // A common UTC validity grid. Six-hour precipitation ends at each label.
 const times=Array.from({length:9},(_,i)=>first+i*6*CMP_HOUR);
 if(!inside)return {times,regional,inside,models:{}};
 const snap=regional?cmpCached('cmp-refs',()=>read(REFS_URL).then(items=>new Map(items.map(item=>[item.ref,item.object.sha])))):null;
 const tasks={ifs:cmpIFS(lat,lon,times,regional)};
 if(regional)for(const model of PUBLIC_MODELS)tasks[model]=snap.then(refs=>loadSnapshot(model,refs)).then(entry=>cmpRegional(entry,model,lat,lon,times));
 else {tasks.gfs=cmpGfsWide(lat,lon,times);tasks.icon_global=cmpIconWide(lat,lon,times)}
 const models=Object.fromEntries(await Promise.all(Object.entries(tasks).map(async([key,p])=>[key,await Promise.resolve(p).catch(()=>null)])));
 return {times,regional,inside,models};
}

const pointComparisonCache=new Map();
export function loadPointComparison(lat,lon,now=Date.now()){
 const key=[lat,lon,Math.ceil(now/(6*CMP_HOUR))].join('/'),previous=pointComparisonCache.get(key);
 if(previous&&Date.now()-previous.at<300000)return previous.promise;
 const promise=computePointComparison(lat,lon,now).catch(error=>{pointComparisonCache.delete(key);throw error});
 pointComparisonCache.set(key,{at:Date.now(),promise});while(pointComparisonCache.size>4)pointComparisonCache.delete(pointComparisonCache.keys().next().value);
 return promise;
}

// The selector affects precipitation only; the wind, gust, cloud and their
// four-model comparison retain their existing six-hour validity series.
async function computePointRain3h(lat,lon,now){
 const regional=cmpInside(CMP_B,lat,lon),inside=cmpInside(CMP_A.at(-1),lat,lon),first=Math.ceil(now/(3*CMP_HOUR))*3*CMP_HOUR;
 const times=Array.from({length:17},(_,i)=>first+i*3*CMP_HOUR);
 if(!inside)return {times,regional,inside,models:{}};
 const snap=regional?cmpCached('cmp-refs',()=>read(REFS_URL).then(items=>new Map(items.map(item=>[item.ref,item.object.sha])))):null;
 const cached=pointComparisonCache.get([lat,lon,Math.ceil(now/(6*CMP_HOUR))].join('/'));
 const base=cached&&Date.now()-cached.at<300000?await cached.promise.catch(()=>null):null;
 const reuse=model=>{const x=base?.models?.[model];return x?.rain3&&times.every(t=>Object.hasOwn(x.rain3,t))?{run:x.run,values:Object.fromEntries(times.map(t=>[t,x.rain3[t]]))}:null};
 const tasks={ifs:reuse('ifs')||cmpIFS(lat,lon,times,regional,3,true)};
 if(regional)for(const model of ['gfs','icon_global'])tasks[model]=snap.then(refs=>loadSnapshot(model,refs)).then(entry=>cmpRegional(entry,model,lat,lon,times,3,true));
 else {tasks.gfs=reuse('gfs')||cmpGfsWide(lat,lon,times,3);tasks.icon_global=reuse('icon_global')||cmpIconWide(lat,lon,times,3)}
 const models=Object.fromEntries(await Promise.all(Object.entries(tasks).map(async([key,p])=>[key,await Promise.resolve(p).catch(()=>null)])));
 return {times,regional,inside,models};
}
const pointRain3Cache=new Map();
export function loadPointRain3h(lat,lon,now=Date.now()){
 const key=[lat,lon,Math.ceil(now/(3*CMP_HOUR))].join('/'),previous=pointRain3Cache.get(key);
 if(previous&&Date.now()-previous.at<300000)return previous.promise;
 const promise=computePointRain3h(lat,lon,now).catch(error=>{pointRain3Cache.delete(key);throw error});
 pointRain3Cache.set(key,{at:Date.now(),promise});while(pointRain3Cache.size>4)pointRain3Cache.delete(pointRain3Cache.keys().next().value);
 return promise;
}
