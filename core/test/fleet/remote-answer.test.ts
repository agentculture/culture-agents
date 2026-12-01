// Contract 4.1, in-process: a question asked by a run on another member is listed in the caller's
// view of the run and answered from the caller, with the run's token, over the fleet transport. Only a
// caller that speaks 4.1 sees `pending_questions` (a 4.0 caller validates the remote run as a closed
// 4.0 object); only the member that submitted the run may answer it; a member that announced 4.0 is
// never sent the answer; a member that does not answer is `unavailable` within one call timeout.
// The token and conflict checks of the real run service are in remote-answer-e2e.test.ts.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { validate, type ErrorBody, type Question, type RemoteRun, type RunView, type RemoteSubmitResponse, type Run } from "../../src/contract/index.js";
import { certificateFor, newFleetKey } from "../../src/fleet/cert.js";
import { ControlError } from "../../src/daemon/errors.js";
import type { Members } from "../../src/fleet/members.js";
import { createRemote, REMOTE_ANSWER_SINCE } from "../../src/fleet/remote.js";
import { fleetCall, type FleetResponse } from "../../src/fleet/transport.js";
import { loadTrust } from "../../src/fleet/trust.js";
import { FAKE_RUN_TOKEN, fixture } from "../daemon/fake-service.js";
import { call } from "../daemon/harness.js";
import { CALLER_NODE, OTHER_NODE, pair, startCore, submitBody, type Core } from "./remote-support.js";
import { LOOPBACK } from "./support.js";

const errorOf = (json: unknown): ErrorBody => (json as { error: ErrorBody }).error;
const CALLER = { kind: "operator", id: `${CALLER_NODE}-operator` } as const;
const QUESTION = (fixture<Run>("valid/run/root.waiting-for-answer.json").pending_questions ?? [])[0] as Question;
const answerBody = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({ caller: CALLER, question_id: QUESTION.id, answer: "blue", run_token: FAKE_RUN_TOKEN, ...extra });

/** A remote run on thor that holds one pending question in thor's run service. */
async function askingRun(exec: Core, caller: Core): Promise<string> {
  const reply = await call(caller.env.socket, "POST", "/v1/fleet/runs", { body: submitBody() });
  assert.equal(reply.status, 201, reply.text);
  const { run } = reply.json as RemoteSubmitResponse;
  const stored = await exec.service.getRun(run.id);
  assert.ok(stored);
  exec.service.seed({ ...stored, state: "running", pending_questions: [QUESTION] }, []);
  return run.id;
}

test("the caller's view of a remote run lists its pending question, and the caller's answer reaches thor with the token", async () => {
  const { exec, caller } = await pair();
  try {
    const runId = await askingRun(exec, caller);
    const shown = await call(caller.env.socket, "GET", `/v1/fleet/runs/${runId}`);
    assert.equal(shown.status, 200, shown.text);
    assert.ok(validate("remote", shown.json).ok, shown.text);
    assert.deepEqual((shown.json as RemoteRun).pending_questions, [QUESTION], "the caller sees the question");
    const view = await call(caller.env.socket, "GET", `/v1/fleet/runs/${runId}/view`);
    assert.deepEqual((view.json as RunView).run?.pending_questions, [QUESTION], "and so does the run view");

    const sent = await call(caller.env.socket, "POST", `/v1/fleet/runs/${runId}/answer`, { body: answerBody() });
    assert.equal(sent.status, 202, sent.text);
    assert.ok(validate("control-action#accepted_response", sent.json).ok, sent.text);
    assert.deepEqual(exec.service.answers, [answerBody()], "the body reached thor's run service unchanged, token included");
  } finally {
    await caller.stop();
    await exec.stop();
  }
});

test("a caller that speaks 4.0 gets the remote run without pending_questions, from the member and from its own core", async () => {
  const { exec, caller } = await pair();
  try {
    const runId = await askingRun(exec, caller);
    const old = await call(caller.env.socket, "GET", `/v1/fleet/runs/${runId}`, { version: "4.0" });
    assert.equal(old.status, 200, old.text);
    assert.equal("pending_questions" in (old.json as object), false, "a 4.0 client never gets the 4.1 field");
    const direct = (version: string) =>
      fleetCall({ key: caller.key, trust: loadTrust(join(caller.fleetDir, "trust.json")), host: LOOPBACK, port: exec.port(), method: "GET", path: `/v1/fleet/runs/${runId}`, headers: { "Agents-Api-Version": version }, expectNode: "thor" });
    const [asOld, asNew] = await Promise.all([direct("4.0"), direct("4.1")]);
    assert.equal("pending_questions" in JSON.parse(asOld.body.toString()), false, "thor sends a 4.0 caller the 4.0 shape");
    assert.deepEqual((JSON.parse(asNew.body.toString()) as RemoteRun).pending_questions, [QUESTION]);
  } finally {
    await caller.stop();
    await exec.stop();
  }
});

test("the caller's core refuses an answer without the token, or with without_token, before anything crosses", async () => {
  const { exec, caller } = await pair();
  try {
    const runId = await askingRun(exec, caller);
    const tokenless = answerBody();
    delete tokenless["run_token"];
    const missing = await call(caller.env.socket, "POST", `/v1/fleet/runs/${runId}/answer`, { rawBody: JSON.stringify(tokenless) });
    assert.equal(errorOf(missing.json).code, "invalid", missing.text);
    const marker = await call(caller.env.socket, "POST", `/v1/fleet/runs/${runId}/answer`, { body: { ...tokenless, without_token: true } });
    assert.equal(errorOf(marker.json).code, "invalid", "an answer never goes without the token (deviation d1 is cancel only)");
    assert.deepEqual(exec.service.answers, [], "nothing reached thor");
  } finally {
    await caller.stop();
    await exec.stop();
  }
});

test("a member that did not submit the run is denied its answer, and nothing reaches the run", async () => {
  const otherKey = newFleetKey();
  const { exec, caller } = await pair();
  const trusted = JSON.parse(readFileSync(join(exec.fleetDir, "trust.json"), "utf8")) as unknown[];
  writeFileSync(join(exec.fleetDir, "trust.json"), JSON.stringify([...trusted, { node: OTHER_NODE, cert: certificateFor(otherKey).text }]));
  const other = await startCore(OTHER_NODE, otherKey, [["thor", exec.key]]);
  try {
    const runId = await askingRun(exec, caller);
    const res = await fleetCall({
      key: otherKey,
      trust: loadTrust(join(other.fleetDir, "trust.json")),
      host: LOOPBACK,
      port: exec.port(),
      method: "POST",
      path: `/v1/fleet/runs/${runId}/answer`,
      body: JSON.stringify(answerBody({ caller: { kind: "operator", id: `${OTHER_NODE}-operator` } })),
      headers: { "Agents-Api-Version": REMOTE_ANSWER_SINCE },
      expectNode: "thor",
    });
    assert.equal(res.status, 403, res.body.toString());
    assert.equal(errorOf(JSON.parse(res.body.toString())).code, "denied");
    assert.deepEqual(exec.service.answers, [], "nothing reached the run");
  } finally {
    await other.stop();
    await caller.stop();
    await exec.stop();
  }
});

test("a member that announced 4.0 is refused an answer with unsupported, and nothing is sent to it", async () => {
  const { exec, caller } = await pair({ execOptions: { apiVersion: "4.0" } });
  try {
    const runId = await askingRun(exec, caller);
    const before = exec.service.calls.length;
    const sent = await call(caller.env.socket, "POST", `/v1/fleet/runs/${runId}/answer`, { body: answerBody() });
    assert.equal(sent.status, 422, sent.text);
    const error = errorOf(sent.json);
    assert.deepEqual([error.code, error.capability], ["unsupported", "placement"]);
    assert.match(error.message, /4\.0/);
    assert.match(error.message, /4\.1/);
    assert.deepEqual(exec.service.calls.slice(before), [], "thor was asked nothing: not even the run");
    assert.equal(JSON.stringify(sent.json).includes(FAKE_RUN_TOKEN), false, "the token is in no refusal");
  } finally {
    await caller.stop();
    await exec.stop();
  }
});

test("an answer to a member that does not answer is unavailable within one call timeout", async () => {
  const { exec, caller } = await pair();
  try {
    const runId = await askingRun(exec, caller);
    await exec.fleet.stop(); // the caller still lists thor until the silence passes
    const started = Date.now();
    const gone = await call(caller.env.socket, "POST", `/v1/fleet/runs/${runId}/answer`, { body: answerBody() });
    assert.equal(errorOf(gone.json).code, "unavailable", gone.text);
    assert.ok(Date.now() - started < 6000, "within one call timeout (5 s)");
    assert.equal(gone.text.includes(FAKE_RUN_TOKEN), false, "the token is in no refusal");
  } finally {
    await caller.stop();
    await exec.stop();
  }
});

test("the transport is never called for an answer to a member that announced 4.0", async () => {
  let calls = 0;
  const members = { view: () => ({ members: [{ node: "thor", api_version: "4.0" }] }) } as unknown as Members;
  const remote = createRemote({ key: newFleetKey(), trust: () => [], members, addressOf: () => ({ host: LOOPBACK, port: 1 }), call: (): Promise<FleetResponse> => Promise.reject(new Error(`sent (${(calls += 1)})`)) });
  const request = { method: "POST", path: "/v1/fleet/runs/x/answer", body: answerBody(), status: 202, schema: "control-action#accepted_response", since: REMOTE_ANSWER_SINCE, what: "answers" } as const;
  const e = await remote.request("thor", request).catch((x: unknown) => x);
  assert.ok(e instanceof ControlError, String(e));
  assert.deepEqual([e.body.code, e.body.capability], ["unsupported", "placement"]);
  assert.equal(calls, 0, "nothing was sent");
});
