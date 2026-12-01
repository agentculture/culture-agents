// Contract 4.0 (t8 of the D3 plan) across hosts, with two real cores (two-cores.ts): a remote submit
// returns the run's token to the caller and carries its caller reference onto thor's run and events;
// a steer or cancel from the caller reaches thor with the token in its body, and thor refuses one
// without it, or with a wrong one, even from the member that submitted the run. thor's own operator
// needs the token too.
import assert from "node:assert/strict";
import { test } from "node:test";

import type { AcceptedResponse, ErrorBody, RemoteRun, RemoteSubmitResponse, Run } from "../../src/contract/index.js";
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
  assert.ok(token !== undefined, "a new run's response carries its token");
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

// Deviation d1: the socket's owner may cancel without the run token. A member is never a socket owner:
// a tokenless cancel that crosses the fleet transport is refused on the executing member, so a caller
// that lost a remote run's token cannot cancel it; thor's own operator can, on thor's control socket.
test("two real cores: a cancel without the token from another member is denied on thor; thor's operator may make one on thor's socket", async (t) => {
  const { thor, caller } = await twoCores(t);
  const reply = await call(caller.socket, "POST", "/v1/fleet/runs", { body: { ...submitBody({ harness: HANG.id, deadline_ms: 600_000 }), caller: CALLER } });
  assert.equal(reply.status, 201, reply.text);
  const { run } = reply.json as RemoteSubmitResponse;
  await waitRun(thor, run.id, (r) => r.state === "running", "the run to start on thor");

  const tokenless = { caller: CALLER, reason: "token lost", without_token: true };
  const remote = await call(caller.socket, "POST", `/v1/fleet/runs/${run.id}/cancel`, { body: tokenless });
  assert.equal(errorOf(remote.json).code, "denied", remote.text);
  assert.match(errorOf(remote.json).message, /^thor: /, "thor decided it, after the request crossed the transport");
  assert.match(errorOf(remote.json).message, /own control socket/, "the refusal says where a tokenless cancel is accepted");
  assert.ok(!(await events(thor, run.id)).some((e) => e.kind === "run.control" || e.kind === "run.refused"), "nothing reached the run");
  assert.equal((await ok<Run>(thor, "GET", `/v1/runs/${run.id}`, 200, "run")).state, "running");

  const local = await call(thor.socket, "POST", `/v1/runs/${run.id}/cancel`, { body: { ...tokenless, caller: { kind: "operator", id: "thor-operator" } } });
  assert.equal(local.status, 202, local.text);
  assert.equal((local.json as AcceptedResponse).action.without_token, true);
  assert.equal((await waitRun(thor, run.id, (r) => r.terminal, "the run to end on thor")).state, "cancelled");
  const control = (await events(thor, run.id)).find((e) => e.kind === "run.control");
  assert.equal((control?.data as { action: AcceptedResponse["action"] }).action.without_token, true, "thor's events record it as made without the token");
});

test("two real cores: a replayed remote submit returns the run with replayed and no token; the first token still works", async (t) => {
  const { thor, caller } = await twoCores(t);
  const body = { ...submitBody({ harness: HANG.id, deadline_ms: 600_000 }), caller: CALLER, idempotency_key: "remote-once" };
  const first = await call(caller.socket, "POST", "/v1/fleet/runs", { body });
  assert.equal(first.status, 201, first.text);
  const sent = first.json as RemoteSubmitResponse;
  const again = await call(caller.socket, "POST", "/v1/fleet/runs", { body });
  assert.equal(again.status, 201, again.text);
  const replay = again.json as RemoteSubmitResponse;
  assert.equal(replay.replayed, true);
  assert.equal(replay.run.id, sent.run.id, "one run");
  assert.equal("run_token" in replay, false, "a remote replay carries no token");
  await waitRun(thor, sent.run.id, (r) => r.state === "running", "the run to start on thor");
  const steer = await call(caller.socket, "POST", `/v1/fleet/runs/${sent.run.id}/steer`, { body: { caller: CALLER, message: "x", run_token: sent.run_token } });
  assert.equal(steer.status, 202, steer.text);
});
