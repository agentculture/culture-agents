/**
 * Contract 4.0 (t8 of the D3 plan; spec c37, h52): one MAJOR bump carrying the caller reference and the
 * per-run token. The schemas and fixtures are the source; these tests check that the validator and
 * the generated types carry them, and that the token has no place in anything the core stores or
 * shows about a run.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { apiVersion, isCompatible, validate, type CallerRef, type RemoteSubmitResponse, type Run, type RunEvent, type SchemaName, type SubmitResponse } from "../../src/contract/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const CONTRACT = join(here, "..", "..", "..", "..", "contract");
const read = <T>(path: string): T => JSON.parse(readFileSync(join(CONTRACT, path), "utf8")) as T;

function valid<T>(schema: SchemaName, path: string): T {
  const result = validate(schema, read<unknown>(`fixtures/valid/${path}.json`));
  assert.ok(result.ok, result.ok ? "" : JSON.stringify(result.issues));
  return result.value as T;
}

test("this core speaks API 4.0, and no 3.x client is compatible with it, in either direction", () => {
  assert.equal(apiVersion, "4.0");
  assert.equal(read<{ api_version: string }>("api.json").api_version, "4.0");
  for (const old of ["3.0", "3.1", "3.2", "3.3"]) {
    assert.equal(isCompatible(old, apiVersion), false, `a ${old} client is refused`);
    assert.equal(isCompatible(apiVersion, old), false, `a 4.0 client refuses a ${old} core`);
  }
  assert.equal(isCompatible("4.0", apiVersion), true);
});

test("a submit carries a caller reference, which the run and every event carry back", () => {
  const ref: CallerRef = { scheme: "culture-chat", values: { room: "#runs", thread: "t-0042" } };
  const request = { ...read<Record<string, unknown>>("fixtures/valid/control-action/submit_request.minimal.json"), caller_ref: ref };
  assert.ok(validate("control-action#submit_request", request).ok);
  assert.deepEqual(valid<Run>("run", "run/root.with-caller-ref").caller_ref?.scheme, "culture-chat");
  assert.ok(valid<RunEvent>("event", "event/root.with-caller-ref").caller_ref !== undefined);
  // A run and an event without one stay valid: a submit need not carry a reference.
  assert.equal(valid<Run>("run", "run/root.running").caller_ref, undefined);
});

test("the caller reference is closed and bounded: it holds names and short texts, never an object or a control character", () => {
  const ok = (ref: unknown): boolean => validate("common#caller_ref", ref).ok;
  assert.equal(ok({ scheme: "culture-chat", values: { room: "#runs" } }), true);
  assert.equal(ok({ scheme: "culture-chat", values: {} }), false, "at least one value");
  assert.equal(ok({ scheme: "culture-chat", values: { room: { nested: true } } }), false, "values are strings");
  assert.equal(ok({ scheme: "culture-chat", values: { room: "a\nb" } }), false, "no control characters");
  assert.equal(ok({ scheme: "culture-chat", values: { Room: "x" } }), false, "names are lowercase words");
  assert.equal(ok({ scheme: "culture-chat", values: { room: "x".repeat(257) } }), false, "a value is at most 256 characters");
  assert.equal(ok({ scheme: "culture-chat", values: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`k${i}`, "v"])) }), false, "at most 8 values");
  assert.equal(ok({ scheme: "culture-chat", values: { room: "x" }, action: "cancel" }), false, "no other field");
  assert.equal(ok({ values: { room: "x" } }), false, "a scheme is required");
});

test("a submit response returns the run's token; steer, cancel and answer require it", () => {
  const sent = valid<SubmitResponse>("control-action#submit_response", "control-action/submit_response.queued");
  assert.match(sent.run_token, /^[A-Za-z0-9_-]{43}$/);
  assert.match(valid<RemoteSubmitResponse>("remote#submit_response", "remote/submit_response.queued").run_token, /^[A-Za-z0-9_-]{43}$/);
  const without = read<Record<string, unknown>>("fixtures/valid/control-action/submit_response.queued.json");
  Reflect.deleteProperty(without, "run_token");
  assert.equal(validate("control-action#submit_response", without).ok, false, "a submit response always carries the token");
  for (const [schema, fixture] of [
    ["control-action#steer_request", "steer_request.minimal"],
    ["control-action#cancel_request", "cancel_request.minimal"],
    ["control-action#answer_request", "answer_request.minimal"],
  ] as const) {
    const body = read<Record<string, unknown>>(`fixtures/valid/control-action/${fixture}.json`);
    assert.ok(validate(schema, body).ok, fixture);
    const bare = { ...body };
    Reflect.deleteProperty(bare, "run_token");
    const result = validate(schema, bare);
    assert.equal(result.ok, false, `${fixture} without a token`);
    if (!result.ok) assert.equal(result.issues[0]?.keyword, "required");
  }
});

test("the token has no place in a run, an event, an action record, a remote run or a broker-facing shape", () => {
  const text = (file: string): string => readFileSync(join(CONTRACT, file), "utf8");
  for (const file of ["run.json", "event.json", "remote.json", "reachability.json", "session.json", "agent.json"]) {
    const schema = read<{ properties?: Record<string, unknown> }>(file);
    assert.equal(Object.keys(schema.properties ?? {}).includes("run_token"), false, file);
  }
  const actionRecord = read<{ $defs: { action_record: { properties: Record<string, unknown> } } }>("control-action.json").$defs.action_record;
  assert.equal("run_token" in actionRecord.properties, false, "an action record, written to the log, has no token");
  assert.equal(text("event.json").includes("run_token"), false);
  assert.equal(text("run.json").includes("run_token"), false);
});
