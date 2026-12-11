// Contract 4.2: a remote run's result carries its final message on both hops only to a caller of 4.2
// or later. The executing member (thor) leaves `final_message` out for a calling core whose header is
// 4.1, and the calling core leaves it out for its own client of 4.1 or with no header, so every result a
// 4.1 caller receives is valid under the 4.1 schema (`run_result` is a closed object).
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";

import { validate, type RemoteSubmitResponse, type RunResult } from "../../src/contract/index.js";
import { MAX_RESULT_BYTES } from "../../src/daemon/fleet-routes.js";
import { MAX_PAGE_BYTES } from "../../src/fleet/remote-attach.js";
import { fleetCall } from "../../src/fleet/transport.js";
import { loadTrust } from "../../src/fleet/trust.js";
import { call } from "../daemon/harness.js";
import { validResult41 } from "../support/result-4-1.js";
import { eventsOf, pair, submitBody, type Core } from "./remote-support.js";
import { LOOPBACK } from "./support.js";

const FINAL = "The parser now has a test for empty input.";

/** A remote run on thor that finished, whose result on thor carries a final message. */
async function finishedRun(callerVersion?: string): Promise<{ exec: Core; caller: Core; runId: string }> {
  const { exec, caller } = await pair(callerVersion === undefined ? {} : { callerOptions: { apiVersion: callerVersion } });
  const reply = await call(caller.env.socket, "POST", "/v1/fleet/runs", { body: submitBody(), version: callerVersion ?? null });
  assert.equal(reply.status, 201, reply.text);
  const runId = (reply.json as RemoteSubmitResponse).run.id;
  for (const e of eventsOf("steered-then-succeeded.jsonl", runId).slice(1)) exec.service.append(e);
  exec.service.results.set(runId, { branch: null, commits: [], final_message: FINAL } as Pick<RunResult, "branch" | "commits">);
  return { exec, caller, runId };
}

async function clientResult(caller: Core, runId: string, version: string | null): Promise<RunResult> {
  const reply = await call(caller.env.socket, "GET", `/v1/fleet/runs/${runId}/result`, { version });
  assert.equal(reply.status, 200, reply.text);
  assert.ok(validate("run#run_result", reply.json).ok, reply.text);
  return reply.json as RunResult;
}

/** thor's answer to a calling core that sends `version`. */
async function memberResult(caller: Core, exec: Core, runId: string, version: string): Promise<RunResult> {
  const trust = loadTrust(join(caller.fleetDir, "trust.json"));
  const reply = await fleetCall({ key: caller.key, trust, host: LOOPBACK, port: exec.port(), method: "GET", path: `/v1/fleet/runs/${runId}/result`, headers: { "Agents-Api-Version": version }, expectNode: exec.node });
  assert.equal(reply.status, 200, reply.body.toString());
  return JSON.parse(reply.body.toString()) as RunResult;
}

test("both cores at 4.2: a 4.2 client gets the final message, a 4.1 or headerless client the 4.1 shape", async () => {
  const { exec, caller, runId } = await finishedRun();
  try {
    assert.equal((await clientResult(caller, runId, "4.2")).final_message, FINAL);
    for (const older of ["4.1", null]) {
      const sent = await clientResult(caller, runId, older);
      assert.equal("final_message" in sent, false, `nothing for ${String(older)}`);
      assert.ok(validResult41(sent), `valid under 4.1 for ${String(older)}`);
    }
  } finally {
    await Promise.all([caller.stop(), exec.stop()]);
  }
});

test("the executing member sends the final message only to a calling core that announced 4.2 or later", async () => {
  const { exec, caller, runId } = await finishedRun();
  try {
    assert.equal((await memberResult(caller, exec, runId, "4.2")).final_message, FINAL);
    const older = await memberResult(caller, exec, runId, "4.1");
    assert.equal("final_message" in older, false);
    assert.ok(validResult41(older));
  } finally {
    await Promise.all([caller.stop(), exec.stop()]);
  }
});

test("a calling core of 4.1: thor leaves the final message out, and its client of 4.1 reads a valid 4.1 result", async () => {
  const { exec, caller, runId } = await finishedRun("4.1");
  try {
    const sent = await clientResult(caller, runId, "4.1");
    assert.equal("final_message" in sent, false);
    assert.ok(validResult41(sent));
    // The calling core here is this build reporting 4.1, so its socket takes a 4.2 header too: the result
    // still has no final message, which shows thor left it out on the first hop.
    assert.equal("final_message" in (await clientResult(caller, runId, "4.2")), false, "thor sent none to a 4.1 core");
  } finally {
    await Promise.all([caller.stop(), exec.stop()]);
  }
});

test("a result that 4.1 could carry is still read when the final message repeats its text", async () => {
  const { exec, caller, runId } = await finishedRun();
  try {
    // Summary and final message of 5 MiB each: under 4.1's cap alone, over it together.
    const big = "x".repeat(5 * 1024 * 1024);
    assert.ok(big.length < MAX_PAGE_BYTES && 2 * big.length > MAX_PAGE_BYTES && 2 * big.length < MAX_RESULT_BYTES);
    exec.service.results.set(runId, { branch: null, commits: [], summary: big, final_message: big } as Pick<RunResult, "branch" | "commits">);
    assert.equal((await clientResult(caller, runId, "4.2")).final_message?.length, big.length);
    const older = await clientResult(caller, runId, "4.1");
    assert.equal("final_message" in older, false);
    assert.equal(older.summary?.length, big.length);
  } finally {
    await Promise.all([caller.stop(), exec.stop()]);
  }
});
