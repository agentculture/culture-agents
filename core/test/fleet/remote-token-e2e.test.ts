// Contract 4.0 (t8 of the D3 plan) across hosts, with two real cores (two-cores.ts): a remote submit
// returns the run's token to the caller and carries its caller reference onto thor's run and events;
// a steer or cancel from the caller reaches thor with the token in its body, and thor refuses one
// without it, or with a wrong one, even from the member that submitted the run. thor's own operator
// needs the token too.
import assert from "node:assert/strict";
import { test } from "node:test";

import type { ErrorBody, RemoteRun, RemoteSubmitResponse, Run } from "../../src/contract/index.js";
import { call } from "../daemon/harness.js";
import { events, HANG, ok, waitRun } from "../runs/support.js";
import { CALLER_NODE, submitBody } from "./remote-support.js";
import { twoCores } from "./two-cores.js";

const CALLER = { kind: "operator", id: `${CALLER_NODE}-operator` } as const;
const REF = { scheme: "culture-chat", values: { room: "#fleet", thread: "t-7" } };
const errorOf = (json: unknown): ErrorBody => (json as { error: ErrorBody }).error;

test("two real cores: the token travels to the caller and back in the request body; thor refuses control without it", async (t) => {
  const { thor, caller } = await twoCores(t);
  const body = { ...submitBody({ harness: HANG.id, deadline_ms: 600_000 }), caller: CALLER, caller_ref: REF };
  const reply = await call(caller.socket, "POST", "/v1/fleet/runs", { body });
  assert.equal(reply.status, 201, reply.text);
  const { run, run_token: token } = reply.json as RemoteSubmitResponse;
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(run.caller_ref, REF, "the remote view carries the caller reference");
  const onThor = await ok<Run>(thor, "GET", `/v1/runs/${run.id}`, 200, "run");
  assert.deepEqual(onThor.caller_ref, REF);
  await waitRun(thor, run.id, (r) => r.state === "running", "the run to start on thor");
  assert.ok((await events(thor, run.id)).every((e) => JSON.stringify(e.caller_ref) === JSON.stringify(REF)), "every event on thor carries it");

  const path = (kind: string): string => `/v1/fleet/runs/${run.id}/${kind}`;
  // Without a token the caller's core refuses the body before anything crosses; a wrong token is refused by thor.
  const missing = await call(caller.socket, "POST", path("steer"), { rawBody: JSON.stringify({ caller: CALLER, message: "x" }) });
  assert.equal(errorOf(missing.json).code, "invalid", missing.text);
  const wrongSteer = await call(caller.socket, "POST", path("steer"), { body: { caller: CALLER, message: "x", run_token: "C".repeat(43) } });
  assert.equal(errorOf(wrongSteer.json).code, "denied", wrongSteer.text);
  assert.match(errorOf(wrongSteer.json).message, /^thor: /, "the member's refusal, relayed");
  const wrongCancel = await call(caller.socket, "POST", path("cancel"), { body: { caller: CALLER, run_token: "C".repeat(43) } });
  assert.equal(errorOf(wrongCancel.json).code, "denied", wrongCancel.text);
  // thor's own operator, on thor's control socket, without the token: refused as well.
  const local = await call(thor.socket, "POST", `/v1/runs/${run.id}/cancel`, { body: { caller: { kind: "operator", id: "thor-operator" }, run_token: "D".repeat(43) } });
  assert.equal(errorOf(local.json).code, "denied", local.text);
  assert.ok(!(await events(thor, run.id)).some((e) => e.kind === "run.control" || e.kind === "run.refused"), "nothing refused reached the run");

  const steer = await call(caller.socket, "POST", path("steer"), { body: { caller: CALLER, message: "Also cover the null case.", run_token: token } });
  assert.equal(steer.status, 202, steer.text);
  const cancel = await call(caller.socket, "POST", path("cancel"), { body: { caller: CALLER, reason: "enough", run_token: token } });
  assert.equal(cancel.status, 202, cancel.text);
  assert.equal((await waitRun(thor, run.id, (r) => r.terminal, "the run to end on thor")).state, "cancelled");
  const shown = await call(caller.socket, "GET", `/v1/fleet/runs/${run.id}`);
  assert.equal((shown.json as RemoteRun).state, "cancelled");
  assert.equal(JSON.stringify(await events(thor, run.id)).includes(token), false, "the token is in none of thor's events");
});
