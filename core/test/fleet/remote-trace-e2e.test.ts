// Deviation d3 across hosts, with two real cores (two-cores.ts): a run on another member carries the
// trace context of the member that executes it, as that member's exporter sends it. thor exports
// traces and the caller does not, so a sampled traceparent read through the caller can only be thor's.
import assert from "node:assert/strict";
import { test } from "node:test";

import type { RemoteRun, RemoteSubmitResponse, Run, RunView } from "../../src/contract/index.js";
import { call } from "../daemon/harness.js";
import { HANG, ok, waitFor, waitRun } from "../runs/support.js";
import { parseTraceparent, startReceiver } from "../trace/receiver.js";
import { CALLER_NODE, submitBody } from "./remote-support.js";
import { twoCores } from "./two-cores.js";

const CALLER = { kind: "operator", id: `${CALLER_NODE}-operator` } as const;

test("two real cores: runs show on a remote run carries the executing member's traceparent, the one its exporter sends", async (t) => {
  const rx = await startReceiver(t);
  const { thor, caller } = await twoCores(t, { CULTURE_AGENTS_TRACE_ENDPOINT: rx.endpoint });
  const reply = await call(caller.socket, "POST", "/v1/fleet/runs", { body: { ...submitBody({ harness: HANG.id, deadline_ms: 600_000 }), caller: CALLER } });
  assert.equal(reply.status, 201, reply.text);
  const { run, run_token: token } = reply.json as RemoteSubmitResponse;
  const traceparent = run.trace?.traceparent;
  assert.ok(traceparent !== undefined, "the remote submit response carries the run's trace context");
  assert.equal(parseTraceparent(traceparent).flags, "01", "thor exports traces; the caller, which does not, did not make this value");
  assert.deepEqual((await ok<Run>(thor, "GET", `/v1/runs/${run.id}`, 200, "run")).trace, { traceparent }, "thor's own runs show agrees");

  const shown = await call(caller.socket, "GET", `/v1/fleet/runs/${run.id}`);
  assert.equal(shown.status, 200, shown.text);
  assert.deepEqual((shown.json as RemoteRun).trace, { traceparent }, "the remote run read through the caller");
  const view = await call(caller.socket, "GET", `/v1/fleet/runs/${run.id}/view`);
  assert.deepEqual((view.json as RunView).run?.trace, { traceparent }, "the run view the CLI's runs show reads");

  await waitRun(thor, run.id, (r) => r.state === "running", "the run to start on thor");
  const cancel = await call(caller.socket, "POST", `/v1/fleet/runs/${run.id}/cancel`, { body: { caller: CALLER, run_token: token } });
  assert.equal(cancel.status, 202, cancel.text);
  await waitRun(thor, run.id, (r) => r.terminal, "the run to end on thor");
  await waitFor(() => rx.spansOf(run.id).some((s) => s.name === "agents.run"), 10_000, "thor to export the root span");
  const spans = rx.spansOf(run.id);
  const { traceId, parentId } = parseTraceparent(traceparent);
  assert.deepEqual([...new Set(spans.map((s) => s.traceId))], [traceId], "every span thor exported carries the trace id the caller read");
  assert.equal(spans.find((s) => s.name === "agents.run")?.spanId, parentId, "and the parent id is thor's exported root span");
});
