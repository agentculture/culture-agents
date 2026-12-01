/**
 * Contract 4.1: one MINOR addition to 4.0. The remote answer route reuses the local answer's shapes,
 * and the remote run may carry `pending_questions` (sent only to a 4.1 caller, fleet/remote.ts
 * `remoteRunFor`); a remote run without it is still valid, and a terminal one holds no question.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { apiVersion, servesSince, validate, type RemoteRun } from "../../src/contract/index.js";
import { REMOTE_ANSWER_SINCE, remoteRunFor } from "../../src/fleet/remote.js";

const here = dirname(fileURLToPath(import.meta.url));
const CONTRACT = join(here, "..", "..", "..", "..", "contract");
const read = <T>(path: string): T => JSON.parse(readFileSync(join(CONTRACT, path), "utf8")) as T;

interface Route {
  id: string;
  method: string;
  path: string;
  request: string;
  response: string;
  status: number;
  errors: string[];
}

test("fleet.runs.answer takes the local answer's request and response, and this core serves it", () => {
  const route = read<{ routes: Route[] }>("api.json").routes.find((r) => r.id === "fleet.runs.answer");
  assert.ok(route);
  assert.deepEqual([route.method, route.path, route.status], ["POST", "/v1/fleet/runs/{run_id}/answer", 202]);
  assert.equal(route.request, "control-action.json#/$defs/answer_request");
  assert.equal(route.response, "control-action.json#/$defs/accepted_response");
  for (const code of ["invalid", "denied", "conflict", "unsupported", "unavailable"]) assert.ok(route.errors.includes(code), code);
  assert.equal(servesSince(apiVersion, REMOTE_ANSWER_SINCE), true);
});

test("a remote run carries its pending questions to a 4.1 caller only; both shapes validate", () => {
  const waiting = read<RemoteRun>("fixtures/valid/remote/root.waiting-for-answer.json");
  assert.ok(validate("remote", waiting).ok);
  assert.equal((waiting.pending_questions ?? []).length, 1);
  assert.deepEqual(remoteRunFor(waiting, "4.1"), waiting);
  assert.deepEqual(remoteRunFor(waiting, "4.7"), waiting);
  for (const older of ["4.0", undefined, "garbage"]) {
    const sent = remoteRunFor(waiting, older);
    assert.equal("pending_questions" in sent, false, `nothing for ${String(older)}`);
    assert.ok(validate("remote", sent).ok);
  }
  const ended = { ...read<RemoteRun>("fixtures/valid/remote/root.cancelled-no-deadline.json"), pending_questions: waiting.pending_questions };
  assert.equal(validate("remote", ended).ok, false, "a terminal run holds no pending question");
});
