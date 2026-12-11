import assert from "node:assert/strict";
import { test } from "node:test";
import worker, { CRON, probe } from "./worker.mjs";

const tick = Date.parse("2026-12-11T15:07:00.000Z");
const base = {
  PROBE_DRY_RUN: "false",
  PROBE_START_UTC: "2026-12-11T15:00:00Z",
  PROBE_UNTIL_UTC: "2026-12-11T16:00:00Z",
  GITHUB_REPOSITORY: "dfraposo1991-lang/MeteoFox",
  GITHUB_DISPATCH_TOKEN: "fake-test-token",
};

function fixture(response, actualTime = tick + 1250) {
  const calls = [], logs = [];
  let noRetries = 0;
  let time = actualTime;
  const controller = { cron: CRON, scheduledTime: tick, noRetry() { noRetries++; } };
  return {
    calls, logs, controller, noRetries: () => noRetries,
    deps: {
      now: () => { const stamped = time; time += 5; return stamped; },
      log: (msg) => logs.push(JSON.parse(msg)),
      fetcher: async (...args) => { calls.push(args); return response(); },
    },
  };
}

test("dry-run não faz pedidos e impede repetição automática", async () => {
  const f = fixture(() => { throw new Error("rede proibida"); });
  assert.equal((await probe(f.controller, {}, f.deps)).outcome, "dry_run");
  assert.equal(f.calls.length, 0);
  assert.equal(f.noRetries(), 1);
});

test("produção antecipada ou atrasada não dispara fora da janela", async () => {
  for (const t of ["2026-12-11T14:59:00Z", "2026-12-11T16:00:00Z"]) {
    const f = fixture(() => null, Date.parse(t));
    assert.equal((await probe(f.controller, base, f.deps)).outcome, "outside_window");
    assert.equal(f.calls.length, 0);
  }
  const f = fixture(() => null, Date.parse("2026-12-11T15:08:00Z"));
  f.controller.scheduledTime = Date.parse("2026-12-11T14:57:00Z");
  assert.equal((await probe(f.controller, base, f.deps)).outcome, "outside_window");
  assert.equal(f.calls.length, 0);
});

test("configuração inválida, cron errado, sem segredo ou repo inválido impedem POST", async () => {
  for (const [overrides, cron, message] of [
    [{ PROBE_UNTIL_UTC: "2026-12-12T15:00:01Z" }, CRON, /invalid_window/],
    [{}, "* * * * *", /unexpected_schedule/],
    [{ GITHUB_DISPATCH_TOKEN: "" }, CRON, /missing_repository_or_secret/],
    [{ GITHUB_REPOSITORY: "user/proj/../other" }, CRON, /missing_repository_or_secret/],
  ]) {
    const f = fixture(() => null);
    f.controller.cron = cron;
    await assert.rejects(() => probe(f.controller, { ...base, ...overrides }, f.deps), message);
    assert.equal(f.calls.length, 0);
  }
});

test("POST único para ficheiro da sonda, mede os quatro instantes e associa o run", async () => {
  const f = fixture(() => new Response('{"workflow_run_id":24}', { status: 200 }));
  const r = await probe(f.controller, base, f.deps);
  assert.equal(f.calls.length, 1);
  const [[url, options]] = f.calls;
  assert.equal(url, "https://api.github.com/repos/dfraposo1991-lang/MeteoFox/actions/workflows/meteofox_oca_schedule_probe.yml/dispatches");
  assert.equal(options.method, "POST");
  assert.equal(options.redirect, "manual");
  assert.equal(options.headers.Authorization, "Bearer fake-test-token");
  assert.equal(options.headers["X-GitHub-Api-Version"], "2026-03-10");
  assert.deepEqual(JSON.parse(options.body), {
    ref: "main",
    inputs: {
      scheduled_at: "2026-12-11T15:07:00.000Z",
      worker_received_at: "2026-12-11T15:07:01.250Z",
      worker_sent_at: "2026-12-11T15:07:01.255Z",
    },
  });
  assert.equal(r.github_response_at, "2026-12-11T15:07:01.260Z");
  assert.equal(r.outcome, "accepted");
  assert.equal(r.run_id, 24);
  assert.equal(r.run_url, "https://github.com/dfraposo1991-lang/MeteoFox/actions/runs/24");
  assert.equal(JSON.stringify(f.logs).includes("fake-test-token"), false);
});

test("204 é aceitação sem ID, não sucesso do runner", async () => {
  const f = fixture(() => new Response(null, { status: 204 }));
  const r = await probe(f.controller, base, f.deps);
  assert.equal(r.outcome, "accepted_without_id");
  assert.equal(r.run_id, undefined);
});

test("API rejeitada ou resposta mal formada não expõem dados e não repetem", async () => {
  for (const [response, error] of [
    [() => new Response("fake-test-token", { status: 401 }), /github_rejected/],
    [() => new Response(null, { status: 307, headers: { Location: "https://example.invalid/" } }), /github_rejected/],
    [() => new Response("fake-test-token", { status: 429 }), /github_rejected/],
    [() => new Response("fake-test-token", { status: 200 }), /invalid_github_ack/],
    [() => new Response('{"workflow_run_id":0}', { status: 200 }), /invalid_github_ack/],
    [() => { throw new Error("fake-test-token"); }, /dispatch_unknown/],
  ]) {
    const f = fixture(response);
    await assert.rejects(() => probe(f.controller, base, f.deps), error);
    assert.equal(f.calls.length, 1);
    assert.equal(JSON.stringify(f.logs).includes("fake-test-token"), false);
    assert.equal(f.noRetries(), 1);
  }
});

test("entry point do Worker executa em dry-run, sem handler HTTP", async () => {
  // Em dry-run, nenhum segredo é passado e não é feito qualquer POST.
  assert.equal(worker.fetch, undefined);
  const f = fixture(() => null);
  await worker.scheduled(f.controller, {});
  assert.equal(f.noRetries(), 1);
});
