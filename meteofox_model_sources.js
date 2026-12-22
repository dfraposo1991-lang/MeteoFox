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
