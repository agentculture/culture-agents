/**
 * Contract 4.0, deviation d3: a run carries its W3C trace context (`trace.traceparent`), so a client
 * that marks its own records with the run's trace reads the value from the contract instead of
 * copying the core's rule. The schemas and fixtures are the source; these tests check that the
 * validator and the generated types carry the field, that it is closed and exactly W3C version 00,
 * and that events do not repeat it.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { validate, type RemoteRun, type RemoteSubmitResponse, type Run, type SchemaName, type SubmitResponse, type TraceContext } from "../../src/contract/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const CONTRACT = join(here, "..", "..", "..", "..", "contract");
const read = <T>(path: string): T => JSON.parse(readFileSync(join(CONTRACT, path), "utf8")) as T;
const TRACEPARENT = "00-13f428bef4102043dd0bf91c9bdbae35-3cc3009494a455a1-01";

function valid<T>(schema: SchemaName, path: string): T {
  const result = validate(schema, read<unknown>(`fixtures/valid/${path}.json`));
  assert.ok(result.ok, result.ok ? "" : JSON.stringify(result.issues));
  return result.value as T;
}

test("a run, a remote run and both submit responses carry the run's trace context", () => {
  const typed: TraceContext = { traceparent: TRACEPARENT };
  assert.deepEqual(valid<Run>("run", "run/root.with-trace").trace, typed);
  assert.deepEqual(valid<RemoteRun>("remote", "remote/root.with-trace").trace, typed);
  assert.deepEqual(valid<SubmitResponse>("control-action#submit_response", "control-action/submit_response.queued").run.trace, typed);
  assert.deepEqual(valid<RemoteSubmitResponse>("remote#submit_response", "remote/submit_response.queued").run.trace, typed);
});

test("the traceparent is exactly W3C Trace Context version 00, lowercase, with neither id all zeros", () => {
  const ok = (traceparent: string): boolean => validate("common#trace_context", { traceparent }).ok;
  assert.equal(ok(TRACEPARENT), true);
  assert.equal(ok(TRACEPARENT.replace(/-01$/, "-00")), true, "not sampled is a valid flag");
  assert.equal(ok(TRACEPARENT.toUpperCase()), false, "lowercase hex only");
  assert.equal(ok(TRACEPARENT.replace(/^00/, "01")), false, "version 00 only");
  assert.equal(ok(TRACEPARENT.replace(/-01$/, "")), false, "the flags are required");
  assert.equal(ok(`00-${"0".repeat(32)}-3cc3009494a455a1-01`), false, "an all-zero trace id is invalid");
  assert.equal(ok(`00-13f428bef4102043dd0bf91c9bdbae35-${"0".repeat(16)}-01`), false, "an all-zero parent id is invalid");
  assert.equal(ok(`${TRACEPARENT}-extra`), false, "nothing after the flags");
});

test("the trace context is closed: no tracestate (the core has none to give) and no other field", () => {
  assert.equal(validate("common#trace_context", { traceparent: TRACEPARENT, tracestate: "culture=thor" }).ok, false);
  assert.equal(validate("common#trace_context", {}).ok, false, "a trace context always holds its traceparent");
});

test("events do not repeat the trace context: it is a property of the run, read from the run", () => {
  const event = read<{ properties: Record<string, unknown> }>("event.json");
  assert.equal("trace" in event.properties, false);
  const run = read<{ properties: Record<string, unknown> }>("run.json");
  assert.ok("trace" in run.properties);
  assert.ok("trace" in read<{ properties: Record<string, unknown> }>("remote.json").properties);
});
