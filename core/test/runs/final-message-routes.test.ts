/**
 * The final message on the control socket (contract 4.2): the real daemon and workers serve a run's
 * result with `final_message` beside the unchanged `summary`, to a client that sent API 4.2 or later
 * only. A client of 4.1, or one that sent no version header, gets a result without it, valid under
 * the 4.1 schema (closed object). A run with no text after its last tool output has no such field.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { validate, type Run, type RunResult } from "../../src/contract/index.js";
import { call } from "../daemon/harness.js";
import { validResult41 } from "../support/result-4-1.js";
import { makeEnv, ok, startDaemon, submitBody, waitRun, type Env, type FakeHarness } from "./support.js";

const FINAL: FakeHarness = {
  id: "fake-final",
  steps: [
    { op: "started" },
    { op: "output", data: { channel: "text", text: "Writing it.\n" } },
    { op: "output", data: { channel: "tool_call", text: "{}", tool: "write" } },
    { op: "output", data: { channel: "tool_result", text: "ok", tool: "write" } },
    { op: "output", data: { channel: "text", text: "All " } },
    { op: "output", data: { channel: "text", text: "done." } },
    { op: "completed" },
  ],
};
const NO_FINAL: FakeHarness = {
  id: "fake-nofinal",
  steps: [
    { op: "started" },
    { op: "output", data: { channel: "text", text: "Writing it." } },
    { op: "output", data: { channel: "tool_call", text: "{}", tool: "write" } },
    { op: "output", data: { channel: "tool_result", text: "ok", tool: "write" } },
    { op: "completed" },
  ],
};
const STUB: FakeHarness = { id: "stub", steps: [], stub: true };

async function finished(env: Env, harness: string, task = "do it"): Promise<string> {
  const { run } = await ok<{ run: Run }>(env, "POST", "/v1/runs", 201, "control-action#submit_response", submitBody(harness, env.repoA, { task }));
  await waitRun(env, run.id, (r) => r.terminal, "the run to finish", 20_000);
  return run.id;
}

/** GET the run's result as a client of `version` (null: no version header). */
async function resultAs(env: Env, runId: string, version: string | null): Promise<RunResult> {
  const reply = await call(env.socket, "GET", `/v1/runs/${runId}/result`, { version });
  assert.equal(reply.status, 200, reply.text);
  assert.ok(validate("run#run_result", reply.json).ok, reply.text);
  return reply.json as RunResult;
}

test("a 4.2 client reads the final message beside the summary; a 4.1 or headerless client gets the 4.1 shape", { timeout: 60_000 }, async (t) => {
  const env = makeEnv(t, [FINAL, NO_FINAL, STUB]);
  await startDaemon(t, env);

  const runId = await finished(env, FINAL.id);
  const current = await resultAs(env, runId, "4.2");
  assert.equal(current.final_message, "All done.");
  assert.equal(current.summary, "Writing it.\nAll done.", "the summary is unchanged: every text output joined");
  assert.equal(validResult41(current), false, "a 4.1 client would refuse it: the field must not reach one");
  for (const older of ["4.1", "4.0", null]) {
    const sent = await resultAs(env, runId, older);
    assert.equal("final_message" in sent, false, `nothing for ${String(older)}`);
    assert.ok(validResult41(sent), `valid under 4.1 for ${String(older)}`);
    const rest: Partial<RunResult> = { ...current };
    delete rest.final_message;
    assert.deepEqual(sent, rest, "otherwise the same result");
  }

  const none = await resultAs(env, await finished(env, NO_FINAL.id), "4.2");
  assert.equal("final_message" in none, false, "no text after the last tool output: no field, never an empty one");
  assert.equal(none.summary, "Writing it.");

  // The stub harness: its closing line after its writes, and all its text when it wrote nothing.
  const wrote = await resultAs(env, await finished(env, STUB.id, "files: a.txt"), "4.2");
  assert.equal(wrote.final_message, "stub wrote 1 file(s): a.txt\n");
  const quiet = await resultAs(env, await finished(env, STUB.id, "say hello"), "4.2");
  assert.equal(quiet.final_message, quiet.summary, "no tool used: the final message is all its text");
});
