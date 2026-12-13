/**
 * D5 t4, obligation o6, through the real daemon and real worker processes: a run on the Claude Code
 * driver and a run on the OpenCode driver (their real backend, turn loop and capability document,
 * over a fake harness replaying the live probe run; test/runs/ask-drivers.ts) each ask a question that
 * the worker stores, wait, survive a core restart, take one answer through runs.answer and continue
 * the same turn to success. The answer reached the harness: the fake wrote it into the run's branch.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

import type { AcceptedResponse, Capabilities, Run } from "../../src/contract/index.js";
import { hostEnv } from "../../src/sandbox/host-command.js";
import { GIT } from "../harness/helpers.js";
import { CALLER, events, getRun, killDaemon, makeEnv, ok, refused, startDaemon, submitBody, waitRun, type FakeHarness } from "./support.js";

const ANSWER = "ultraviolet-7341";
const CASES: { harness: FakeHarness; choices: string[] }[] = [
  { harness: { id: "claude-code-ask", steps: [], real: "claude-code" }, choices: ["red", "green"] },
  { harness: { id: "opencode-ask", steps: [], real: "opencode" }, choices: ["red", "green"] },
];

for (const { harness, choices } of CASES) {
  test(`${harness.real ?? ""}: a question waits on disk, survives a core restart, takes one answer and the same run succeeds`, async (t) => {
    const env = makeEnv(t, [harness]);
    const first = await startDaemon(t, env);
    const caps = await ok<Capabilities>(env, "GET", `/v1/harnesses/${harness.id}`, 200, "capabilities");
    assert.equal(caps.capabilities.answer.supported, true, "the driver's own report says answer is supported");
    const run = (await ok<{ run: Run }>(env, "POST", "/v1/runs", 201, "control-action#submit_response", submitBody(harness.id, env.repoA, { task: "Ask which colour, then write it." }))).run;
    const waiting = await waitRun(env, run.id, (r) => (r.pending_questions ?? []).length === 1, "a pending question");
    const question = (waiting.pending_questions ?? [])[0];
    assert.ok(question !== undefined);
    assert.equal(question.kind, "question");
    assert.equal(question.text, "Which colour should I use?");
    assert.deepEqual(question.choices.map((c) => c.label), choices);
    assert.equal(question.free_text, true);
    assert.equal((await events(env, run.id)).filter((e) => e.kind === "run.question").length, 1, "the question is on the run's log");

    await killDaemon(first);
    await startDaemon(t, env);
    const after = await getRun(env, run.id);
    assert.equal(after.state, "running");
    assert.deepEqual(after.pending_questions?.map((q) => q.id), [question.id], "still pending after the restart");

    const post = (body: object) => ({ caller: CALLER, question_id: question.id, ...body });
    await ok<AcceptedResponse>(env, "POST", `/v1/runs/${run.id}/answer`, 202, "control-action#accepted_response", post({ answer: ANSWER }));
    const second = await refused(env, "POST", `/v1/runs/${run.id}/answer`, "conflict", post({ answer: "again" }));
    assert.equal(second.question_id, question.id);

    const done = await waitRun(env, run.id, (r) => r.terminal, "the run ends", 15_000);
    assert.equal(done.state, "succeeded");
    assert.deepEqual(done.pending_questions, []);
    assert.equal((await events(env, run.id)).filter((e) => e.kind === "run.answer").length, 1, "exactly one answer recorded");
    const written = execFileSync(GIT, ["show", `runs/${run.id}:colour.txt`], { cwd: env.repoA, encoding: "utf8", env: hostEnv() });
    assert.equal(written.trim(), ANSWER, "the answer reached the harness in the same run");
  });
}
