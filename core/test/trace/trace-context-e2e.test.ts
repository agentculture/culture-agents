/**
 * Deviation d3 through the real daemon, real worker processes and the real store: the trace context
 * a run carries in the control API is the one the core's trace exporter sends for that run. These
 * tests fail if the two ever differ: the contract's trace id must be every exported span's trace id,
 * and its parent id the exported root span (`agents.run`).
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import type { Run, RunList, SubmitResponse } from "../../src/contract/index.js";
import { runDir } from "../../src/store/files.js";
import { createTraceFollower } from "../../src/trace/index.js";
import { getRun, makeEnv, ok, startDaemon, submitBody, waitFor, waitRun, type FakeHarness } from "../runs/support.js";
import { parseTraceparent, spansIn, startReceiver, type WireSpan } from "./receiver.js";

const DONE: FakeHarness = { id: "fake-done", steps: [{ op: "started" }, { op: "output", data: { channel: "text", text: "done" } }, { op: "completed" }] };

/** The contract's trace context against the spans the exporter sent for the run. */
function assertSameTrace(traceparent: string, spans: readonly WireSpan[]): void {
  const { traceId, parentId } = parseTraceparent(traceparent);
  assert.ok(spans.length > 0, "the exporter sent spans for the run");
  assert.deepEqual([...new Set(spans.map((s) => s.traceId))], [traceId], "every exported span carries the contract's trace id");
  const root = spans.filter((s) => s.name === "agents.run");
  assert.equal(root.length, 1, "one root span");
  assert.equal(root[0]?.spanId, parentId, "the contract's parent id is the exported root span");
  for (const s of spans.filter((x) => x.name !== "agents.run")) assert.equal(s.parentSpanId, parentId, `${s.name} hangs off that root`);
}

test("with tracing on, a run's traceparent is sampled and names exactly the trace and root span the core exports", async (t) => {
  const rx = await startReceiver(t);
  const env = makeEnv(t, [DONE]);
  env.vars["CULTURE_AGENTS_TRACE_ENDPOINT"] = rx.endpoint;
  await startDaemon(t, env);
  const sent = await ok<SubmitResponse>(env, "POST", "/v1/runs", 201, "control-action#submit_response", submitBody(DONE.id, env.repoA));
  const traceparent = sent.run.trace?.traceparent;
  assert.ok(traceparent !== undefined, "the submit response carries the run's trace context");
  assert.equal(parseTraceparent(traceparent).flags, "01", "this core exports traces: sampled");
  await waitRun(env, sent.run.id, (r) => r.terminal, "the run to end");
  await waitFor(() => rx.spansOf(sent.run.id).some((s) => s.name === "agents.run"), 10_000, "the root span to be exported");
  assertSameTrace(traceparent, rx.spansOf(sent.run.id));
  assert.deepEqual((await getRun(env, sent.run.id)).trace, { traceparent }, "runs show carries the same value");
  const listed = await ok<RunList>(env, "GET", "/v1/runs", 200, "run#run_list");
  assert.deepEqual(listed.runs.find((r) => r.id === sent.run.id)?.trace, { traceparent }, "runs list carries the same value");
  const dir = runDir(env.stateDir, sent.run.id);
  for (const name of readdirSync(dir).filter((n) => statSync(join(dir, n)).isFile())) {
    assert.equal(readFileSync(join(dir, name), "utf8").includes(traceparent), false, `${name}: the trace context is computed per read, never stored`);
  }
});

test("with tracing off, the traceparent is not sampled and its ids are the ones the exporter sends once it runs", async (t) => {
  const env = makeEnv(t, [DONE]);
  await startDaemon(t, env);
  const sent = await ok<SubmitResponse>(env, "POST", "/v1/runs", 201, "control-action#submit_response", submitBody(DONE.id, env.repoA));
  const run: Run = await waitRun(env, sent.run.id, (r) => r.terminal, "the run to end");
  const traceparent = run.trace?.traceparent;
  assert.ok(traceparent !== undefined, "a run carries its trace context with tracing off too");
  assert.equal(parseTraceparent(traceparent).flags, "00", "nothing is exported: not sampled");
  assert.equal(sent.run.trace?.traceparent, traceparent, "the submit response and runs show agree");
  // The exporter, started later over the same store (as a core restarted with tracing on would), sends the run with these ids.
  const bodies: string[] = [];
  const follower = createTraceFollower({ stateDir: env.stateDir, node: "thor", url: "http://127.0.0.1:9/unused", authorization: null, content: false, modelOf: () => "m", warn: () => undefined, send: async (b) => void bodies.push(b) });
  await follower.pass();
  assertSameTrace(traceparent.replace(/-00$/, "-01"), bodies.flatMap(spansIn));
});

test("one rule: the run trace id is derived in src/trace/otlp.ts only, and the API takes it from there", () => {
  const src = fileURLToPath(new URL("../../../src", import.meta.url));
  const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : n.endsWith(".ts") ? [join(dir, n)] : []));
  const deriving = files(src).filter((f) => /["`']trace:/.test(readFileSync(f, "utf8")));
  assert.deepEqual(deriving.map((f) => f.slice(src.length + 1)), ["trace/otlp.ts"]);
  const users = files(src).filter((f) => readFileSync(f, "utf8").includes("traceparentOf("));
  assert.ok(users.some((f) => f.includes(`${join("src", "runs")}`)), "the run service fills the field with traceparentOf");
});
