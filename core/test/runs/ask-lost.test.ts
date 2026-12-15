/**
 * A question whose harness stopped waiting (docs/d5/ask-path-live.md, "A question that waits
 * long"), through the real daemon, its 8 s wait for the worker (worker/spawn.ts), the real worker
 * and the real Claude Code driver over a fake harness (test/runs/ask-drivers.ts). The caller must
 * hear the worker's verdict, not the core's `unavailable`: `conflict` naming the question when the
 * harness went silent, accepted when it took the answer slowly but inside the driver's wait.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import type { AcceptedResponse, Run } from "../../src/contract/index.js";
import { WITHDRAWN_PREFIX } from "../../src/store/questions.js";
import { CALLER, events, makeEnv, ok, refused, startDaemon, submitBody, waitRun, type FakeHarness } from "./support.js";

const CLAUDE_CODE = "claude-code";
const RUN_ENDS = "the run ends";

async function askedRun(t: Parameters<typeof makeEnv>[0], harness: FakeHarness, count = 1) {
  const env = makeEnv(t, [harness]);
  await startDaemon(t, env);
  const run = (await ok<{ run: Run }>(env, "POST", "/v1/runs", 201, "control-action#submit_response", submitBody(harness.id, env.repoA, { task: "Ask which colour, then write it." }))).run;
  const waiting = await waitRun(env, run.id, (r) => (r.pending_questions ?? []).length === count, "the pending questions");
  const questions = waiting.pending_questions ?? [];
  const question = questions[0];
  assert.ok(question !== undefined);
  return { env, run, question, questions };
}

test("the harness stopped waiting: the caller gets conflict naming the question, no run.answer, the question withdrawn, the run failed", async (t) => {
  const { env, run, question } = await askedRun(t, { id: "claude-code-silent", steps: [], real: CLAUDE_CODE, continuation: "silent" });
  const started = Date.now();
  const error = await refused(env, "POST", `/v1/runs/${run.id}/answer`, "conflict", { caller: CALLER, question_id: question.id, answer: "Green" });
  assert.ok(Date.now() - started < 8000, "the worker's verdict came inside the core's wait");
  assert.equal(error.question_id, question.id);
  assert.equal(error.retryable, false);
  assert.match(error.message, /stopped waiting/);
  const done = await waitRun(env, run.id, (r) => r.terminal, RUN_ENDS, 15_000);
  assert.equal(done.state, "failed");
  assert.deepEqual(done.pending_questions, []);
  const log = await events(env, run.id);
  assert.equal(log.filter((e) => e.kind === "run.answer").length, 0, "the answer is not recorded as delivered");
  assert.ok(log.some((e) => e.kind === "run.output" && (e.data as { text?: string }).text === `${WITHDRAWN_PREFIX}${question.id}`), "the question is withdrawn");
  assert.ok(log.some((e) => e.kind === "run.error" && (e.data as { fatal: boolean }).fatal && /Claude Code stopped waiting/.test(JSON.stringify(e.data))));
});

test("the harness takes the answer slowly but inside the driver's wait: the caller's answer is accepted and the run succeeds", async (t) => {
  const { env, run, question } = await askedRun(t, { id: "claude-code-slow", steps: [], real: CLAUDE_CODE, continuation: "slow" });
  await ok<AcceptedResponse>(env, "POST", `/v1/runs/${run.id}/answer`, 202, "control-action#accepted_response", { caller: CALLER, question_id: question.id, answer: "Green" });
  const done = await waitRun(env, run.id, (r) => r.terminal, RUN_ENDS, 15_000);
  assert.equal(done.state, "succeeded");
  assert.equal((await events(env, run.id)).filter((e) => e.kind === "run.answer").length, 1);
});

test("a call of several questions whose harness stopped waiting: the part answered first is recorded as run.answer although the model never got it; only the refused last part is withdrawn", async (t) => {
  // Today's behaviour, pinned (docs/d5/ask-path-live.md): the driver passes the answers only once every part has one.
  const { env, run, questions } = await askedRun(t, { id: "claude-code-silent-two", steps: [], real: CLAUDE_CODE, continuation: "silent-two" }, 2);
  const [first, last] = questions;
  assert.ok(first !== undefined);
  assert.ok(last !== undefined);
  await ok<AcceptedResponse>(env, "POST", `/v1/runs/${run.id}/answer`, 202, "control-action#accepted_response", { caller: CALLER, question_id: first.id, answer: "Green" });
  const error = await refused(env, "POST", `/v1/runs/${run.id}/answer`, "conflict", { caller: CALLER, question_id: last.id, answer: "colour.txt" });
  assert.equal(error.question_id, last.id);
  assert.match(error.message, /stopped waiting/);
  const done = await waitRun(env, run.id, (r) => r.terminal, RUN_ENDS, 15_000);
  assert.equal(done.state, "failed");
  const log = await events(env, run.id);
  const answered = log.filter((e) => e.kind === "run.answer").map((e) => (e.data as { question_id: string }).question_id);
  assert.deepEqual(answered, [first.id], "the first part stays recorded as accepted");
  const withdrawn = log.filter((e) => e.kind === "run.output" && (e.data as { text?: string }).text?.startsWith(WITHDRAWN_PREFIX)).map((e) => (e.data as { text: string }).text);
  assert.deepEqual(withdrawn, [`${WITHDRAWN_PREFIX}${last.id}`], "only the refused part is withdrawn");
});
