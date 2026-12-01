/**
 * The socket owner's cancel without the run token (owner-approved deviation d1 on contract 4.0):
 * "The socket's owner may cancel, and only cancel, a run without its run token; the cancel is
 * recorded in the run's events as made without the token. Steer and answer still require the token."
 *
 * Every control request here comes from token-child.js: a separate process of the same local user
 * that holds no token and opens the core's control socket on its own, as an operator who lost the
 * token would. Whoever can open that socket is its owner (file permission); the fleet half of the
 * rule (a member never cancels without the token) is in fleet/remote-token-e2e.test.ts.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { apiVersion, validate, type AcceptedResponse, type ErrorBody, type RunEvent, type SubmitResponse } from "../../src/contract/index.js";
import { runDir, runFile } from "../../src/store/files.js";
import { CALLER, HANG, events, makeEnv, ok, startDaemon, submitBody, waitRun, type Env, type FakeHarness } from "./support.js";

const CHILD = join(dirname(fileURLToPath(import.meta.url)), "token-child.js");
const STUB: FakeHarness = { id: "stub-ask", steps: [], stub: true, ask: true };

interface Reply {
  status: number;
  json: unknown;
}

/** One POST from a separate process of the same user, which holds no token. */
async function post(env: Env, path: string, body: object): Promise<Reply> {
  const { stdout } = await promisify(execFile)(process.execPath, [CHILD, env.socket, "POST", path, JSON.stringify(body), apiVersion]);
  return JSON.parse(stdout) as Reply;
}

function refusal(reply: Reply, code: ErrorBody["code"]): ErrorBody {
  assert.ok(validate("error", reply.json).ok, JSON.stringify(reply.json));
  const error = (reply.json as { error: ErrorBody }).error;
  assert.equal(error.code, code, JSON.stringify(error));
  return error;
}

function accepted(reply: Reply): AcceptedResponse {
  assert.equal(reply.status, 202, JSON.stringify(reply.json));
  assert.ok(validate("control-action#accepted_response", reply.json).ok, JSON.stringify(reply.json));
  return reply.json as AcceptedResponse;
}

async function running(env: Env, harness = "fake", extra: Record<string, unknown> = {}): Promise<SubmitResponse> {
  const sent = await ok<SubmitResponse>(env, "POST", "/v1/runs", 201, "control-action#submit_response", submitBody(harness, env.repoA, extra));
  await waitRun(env, sent.run.id, (r) => r.state === "running", "the run running");
  return sent;
}

const controls = (logged: RunEvent[]): RunEvent[] => logged.filter((e) => e.kind === "run.control" || e.kind === "run.refused" || e.kind === "run.answer");

test("the socket's owner cancels a run without its token by saying so; the run's events record the cancel as made without the token", async (t) => {
  const env = makeEnv(t, [HANG]);
  await startDaemon(t, env);
  const sent = await running(env);
  const path = `/v1/runs/${sent.run.id}/cancel`;
  const body = { caller: CALLER, reason: "the run token was lost", idempotency_key: "lost-token-1", without_token: true };
  const first = accepted(await post(env, path, body));
  assert.equal(first.action.kind, "cancel");
  assert.equal(first.action.without_token, true, "the accepted action says it was made without the token");
  assert.equal(first.replayed, undefined);
  // The same request under the same key takes effect once, as any cancel's key does.
  const again = accepted(await post(env, path, body));
  assert.equal(again.replayed, true);
  assert.equal(again.action.id, first.action.id);
  assert.equal((await waitRun(env, sent.run.id, (r) => r.terminal, "the run ends")).state, "cancelled");
  const logged = controls(await events(env, sent.run.id));
  assert.equal(logged.length, 1, "one cancel reached the run");
  const action = (logged[0]?.data as { action: AcceptedResponse["action"] }).action;
  assert.equal(logged[0]?.kind, "run.control");
  assert.equal(action.id, first.action.id);
  assert.equal(action.without_token, true, "run.control records the cancel as made without the token");
});

test("the same key with a changed request is still conflict; with the token or without it is not part of the request", async (t) => {
  const env = makeEnv(t, [HANG]);
  await startDaemon(t, env);
  const sent = await running(env);
  const path = `/v1/runs/${sent.run.id}/cancel`;
  const first = accepted(await post(env, path, { caller: CALLER, idempotency_key: "k-1", without_token: true }));
  refusal(await post(env, path, { caller: CALLER, reason: "changed", idempotency_key: "k-1", without_token: true }), "conflict");
  const withToken = accepted(await post(env, path, { caller: CALLER, idempotency_key: "k-1", run_token: sent.run_token }));
  assert.equal(withToken.replayed, true, "the token authenticates; it is not the request");
  assert.equal(withToken.action.id, first.action.id);
});

test("without the marker nothing changes: a missing token is invalid, a wrong one denied, never a tokenless cancel; steer and answer have no tokenless form", async (t) => {
  const env = makeEnv(t, [HANG, STUB]);
  await startDaemon(t, env);
  const hang = await running(env);
  const asking = await ok<SubmitResponse>(env, "POST", "/v1/runs", 201, "control-action#submit_response", submitBody("stub-ask", env.repoA, { task: "ask: Which colour?\nchoices: red, green\nfiles: banner.txt" }));
  const waiting = await waitRun(env, asking.run.id, (r) => (r.pending_questions ?? []).length === 1, "a pending question");
  const qid = waiting.pending_questions?.[0]?.id ?? "";
  const cancel = `/v1/runs/${hang.run.id}/cancel`;

  assert.equal(refusal(await post(env, cancel, { caller: CALLER }), "invalid").field, "/run_token", "a caller that forgot the token is not let through");
  refusal(await post(env, cancel, { caller: CALLER, run_token: "A".repeat(43) }), "denied");
  for (const token of ["A".repeat(43), hang.run_token]) {
    refusal(await post(env, cancel, { caller: CALLER, run_token: token, without_token: true }), "invalid");
  }
  refusal(await post(env, cancel, { caller: CALLER, without_token: false }), "invalid");
  refusal(await post(env, `/v1/runs/${hang.run.id}/steer`, { caller: CALLER, message: "x", without_token: true }), "invalid");
  refusal(await post(env, `/v1/runs/${asking.run.id}/answer`, { caller: CALLER, question_id: qid, answer: "red", without_token: true }), "invalid");
  for (const id of [hang.run.id, asking.run.id]) assert.deepEqual(controls(await events(env, id)), [], `nothing refused reached ${id}`);

  // With the token, a cancel's action carries no marker.
  const made = accepted(await post(env, cancel, { caller: CALLER, run_token: hang.run_token }));
  assert.equal("without_token" in made.action, false);
  const logged = controls(await events(env, hang.run.id));
  assert.equal("without_token" in (logged[0]?.data as { action: object }).action, false);
});

test("a run whose stored token hash is gone is denied steer and answer, even with its token; the owner's cancel without the token still stops it", async (t) => {
  const env = makeEnv(t, [HANG, STUB]);
  await startDaemon(t, env);
  const hang = await running(env);
  const asking = await ok<SubmitResponse>(env, "POST", "/v1/runs", 201, "control-action#submit_response", submitBody("stub-ask", env.repoA, { task: "ask: Which colour?\nchoices: red, green\nfiles: banner.txt" }));
  const waiting = await waitRun(env, asking.run.id, (r) => (r.pending_questions ?? []).length === 1, "a pending question");
  const qid = waiting.pending_questions?.[0]?.id ?? "";
  for (const id of [hang.run.id, asking.run.id]) unlinkSync(runFile(runDir(env.stateDir, id), "token"));

  refusal(await post(env, `/v1/runs/${hang.run.id}/steer`, { caller: CALLER, message: "x", run_token: hang.run_token }), "denied");
  refusal(await post(env, `/v1/runs/${asking.run.id}/answer`, { caller: CALLER, question_id: qid, answer: "red", run_token: asking.run_token }), "denied");
  refusal(await post(env, `/v1/runs/${hang.run.id}/cancel`, { caller: CALLER, run_token: hang.run_token }), "denied");
  for (const id of [hang.run.id, asking.run.id]) assert.deepEqual(controls(await events(env, id)), [], `nothing refused reached ${id}`);

  const made = accepted(await post(env, `/v1/runs/${hang.run.id}/cancel`, { caller: CALLER, reason: "hash lost", without_token: true }));
  assert.equal(made.action.without_token, true);
  assert.equal((await waitRun(env, hang.run.id, (r) => r.terminal, "the run ends")).state, "cancelled");
});
