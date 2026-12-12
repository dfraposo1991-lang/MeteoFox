export const CRON = "7,17,27,37,47,57 * * * *";
const WORKFLOW = "meteofox_oca_schedule_probe.yml";
const PRODUCTION_WORKFLOW = "meteofox_oca_publicar.yml";
const DAY = 24 * 60 * 60 * 1000;
const utcPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const utc = (value) => utcPattern.test(value || "") ? Date.parse(value) : NaN;
const iso = (value) => new Date(value).toISOString();

export async function probe(controller, env, {
  fetcher = globalThis.fetch,
  now = Date.now,
  log = console.log,
} = {}) {
  const started = now();
  controller.noRetry?.();
  const scheduled = controller.scheduledTime;
  if (!Number.isSafeInteger(scheduled) || Math.abs(scheduled) > 8640000000000000) {
    throw new Error("OCA probe: invalid scheduledTime");
  }
  const stamps = { scheduled_at: iso(scheduled), worker_received_at: iso(started) };
  const emit = (outcome, fields = {}) => {
    const record = { probe: "oca-schedule", outcome, ...stamps, ...fields };
    log(JSON.stringify(record));
    return record;
  };
  const fail = (outcome, fields = {}) => {
    emit(outcome, fields);
    throw new Error("OCA probe: " + outcome);
  };

  if (env.PROBE_DRY_RUN !== "false") return emit("dry_run");
  if (controller.cron !== CRON) return fail("unexpected_schedule");

  const start = utc(env.PROBE_START_UTC);
  const end = utc(env.PROBE_UNTIL_UTC);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > DAY) {
    return fail("invalid_window");
  }
  if (scheduled < start || scheduled >= end || started < start || started >= end) {
    return emit("outside_window");
  }

  const repository = env.GITHUB_REPOSITORY || "";
  if (!/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9][a-z0-9_.-]{0,99}$/i.test(repository)
      || !env.GITHUB_DISPATCH_TOKEN) {
    return fail("missing_repository_or_secret");
  }

  stamps.worker_sent_at = iso(now());
  const url = "https://api.github.com/repos/" + repository
    + "/actions/workflows/" + (env.OCA_PRODUCTION === "true" ? PRODUCTION_WORKFLOW : WORKFLOW) + "/dispatches";
  let response;
  try {
    response = await fetcher(url, {
      method: "POST",
      // Workers can reject "error" before sending; never follow redirects.
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + env.GITHUB_DISPATCH_TOKEN,
        "Content-Type": "application/json",
        "User-Agent": "MeteoFox-OCA-Schedule-Probe",
        "X-GitHub-Api-Version": "2026-03-10",
      },
      body: JSON.stringify({ ref: "main", inputs: stamps }),
    });
  } catch {
    // O pedido pode ter sido aceite. Não reenviar.
    return fail("dispatch_unknown", { observed_at: iso(now()) });
  }
  const timing = { github_response_at: iso(now()), github_status: response.status };
  if (response.status === 204) return emit("accepted_without_id", timing);
  if (response.status !== 200) return fail("github_rejected", timing);
  let reply;
  try {
    reply = await response.json();
  } catch {
    return fail("invalid_github_ack", timing);
  }
  if (!Number.isSafeInteger(reply?.workflow_run_id) || reply.workflow_run_id <= 0) {
    return fail("invalid_github_ack", timing);
  }
  const id = reply.workflow_run_id;
  return emit("accepted", {
    ...timing, run_id: id,
    run_url: "https://github.com/" + repository + "/actions/runs/" + id,
  });
}

export default {
  async scheduled(controller, env) {
    await probe(controller, env);
  },
};
