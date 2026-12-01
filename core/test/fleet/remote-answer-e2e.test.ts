// Contract 4.1 across hosts with two real cores (two-cores.ts) and the real stub harness on thor: a
// run submitted from the caller asks a question on thor; the caller's view of the run lists it, the
// caller answers it with the run's token over the fleet transport, and the run ends `succeeded` with
// the answer delivered into the same turn. thor's run service refuses a wrong token (`denied`) and a
// second answer (`conflict`); the caller's core refuses a missing token and `without_token` (`invalid`).
import assert from "node:assert/strict";
import { test } from "node:test";

import type { ErrorBody, OutputData, RemoteRun, RemoteSubmitResponse, RunView } from "../../src/contract/index.js";
import { call } from "../daemon/harness.js";
import { events, waitFor, waitRun, type FakeHarness } from "../runs/support.js";
import { CALLER_NODE, submitBody } from "./remote-support.js";
import { twoCores } from "./two-cores.js";

const STUB: FakeHarness = { id: "stub-ask", steps: [], stub: true, ask: true };
const TASK = "ask: Which colour should the banner use?\nchoices: red, green\nfiles: banner.txt";
const CALLER = { kind: "operator", id: `${CALLER_NODE}-operator` } as const;
const errorOf = (json: unknown): ErrorBody => (json as { error: ErrorBody }).error;

test("two real cores: the caller sees a remote run's question and answers it once with the token; the run succeeds", async (t) => {
  const { thor, caller } = await twoCores(t, {}, [STUB]);
  const reply = await call(caller.socket, "POST", "/v1/fleet/runs", { body: { ...submitBody({ harness: STUB.id, task: TASK, deadline_ms: 600_000 }), caller: CALLER } });
  assert.equal(reply.status, 201, reply.text);
  const { run, run_token: token } = reply.json as RemoteSubmitResponse;
  assert.ok(token !== undefined);

  const view = async (): Promise<RemoteRun> => (await call(caller.socket, "GET", `/v1/fleet/runs/${run.id}`)).json as RemoteRun;
  await waitFor(async () => ((await view()).pending_questions ?? []).length === 1, 15_000, "the caller to see thor's question");
  const question = (await view()).pending_questions?.[0];
  assert.ok(question !== undefined);
  assert.deepEqual(question.choices.map((c) => c.label), ["red", "green"]);
  const seen = (await call(caller.socket, "GET", `/v1/fleet/runs/${run.id}/view`)).json as RunView;
  assert.deepEqual(seen.run?.pending_questions?.map((q) => q.id), [question.id], "the run view lists it as well");

  const path = `/v1/fleet/runs/${run.id}/answer`;
  const body = { caller: CALLER, question_id: question.id, answer: "ultraviolet" };
  const missing = await call(caller.socket, "POST", path, { rawBody: JSON.stringify(body) });
  assert.equal(errorOf(missing.json).code, "invalid", missing.text);
  const marker = await call(caller.socket, "POST", path, { body: { ...body, without_token: true } });
  assert.equal(errorOf(marker.json).code, "invalid", marker.text);
  const wrong = await call(caller.socket, "POST", path, { body: { ...body, run_token: "C".repeat(43) } });
  assert.equal(errorOf(wrong.json).code, "denied", wrong.text);
  assert.match(errorOf(wrong.json).message, /^thor: /, "thor's refusal, relayed");
  assert.ok(!(await events(thor, run.id)).some((e) => e.kind === "run.answer"), "no refused answer reached the run");

  const accepted = await call(caller.socket, "POST", path, { body: { ...body, run_token: token } });
  assert.equal(accepted.status, 202, accepted.text);
  const again = await call(caller.socket, "POST", path, { body: { ...body, answer: "again", run_token: token } });
  assert.equal(errorOf(again.json).code, "conflict", again.text);
  assert.equal(errorOf(again.json).question_id, question.id);

  const done = await waitRun(thor, run.id, (r) => r.terminal, "the run to end on thor", 20_000);
  assert.equal(done.state, "succeeded");
  const log = await events(thor, run.id);
  assert.equal(log.filter((e) => e.kind === "run.answer").length, 1, "exactly one answer recorded");
  assert.ok(log.some((e) => e.kind === "run.output" && (e.data as OutputData).text === "stub got the answer: ultraviolet\n"), "delivered into the same turn");
  const final = await view();
  assert.equal(final.state, "succeeded");
  assert.deepEqual(final.pending_questions, []);
  assert.equal(JSON.stringify(log).includes(token), false, "the token is in none of thor's events");
});
