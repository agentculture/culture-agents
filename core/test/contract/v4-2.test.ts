/**
 * Contract 4.2 (D4, spec c14 and c21): one MINOR addition to 4.1. A local submit may name the commit
 * the run starts from, with the remote submit's shape, and a run's result may carry the agent's final
 * message beside its summary; a result without it is the 4.1 shape and stays valid. Only the schemas
 * are 4.2 here: the core's handling of both fields is planned (README, "Changes in 4.2").
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { apiVersion, isCompatible, validate, type RunResult, type SubmitRequest } from "../../src/contract/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const CONTRACT = join(here, "..", "..", "..", "..", "contract");
const read = <T>(path: string): T => JSON.parse(readFileSync(join(CONTRACT, path), "utf8")) as T;

interface PropertySchema {
  $ref?: string;
}
interface ObjectSchema {
  required: string[];
  properties: Record<string, PropertySchema>;
}
type Defs = { $defs: Record<string, ObjectSchema> };

const SUBMIT = "control-action#submit_request";
const RESULT = "run#run_result";

test("this core speaks API 4.2: a 4.1 client works with it, and a 4.2 client refuses a 4.1 core", () => {
  assert.equal(apiVersion, "4.2");
  assert.equal(read<{ api_version: string }>("api.json").api_version, "4.2");
  assert.equal(isCompatible("4.1", apiVersion), true);
  assert.equal(isCompatible(apiVersion, "4.1"), false);
});

test("the local submit's base_commit is the remote submit's shape, and optional", () => {
  const local = read<Defs>("control-action.json").$defs.submit_request;
  const remote = read<Defs>("remote.json").$defs.submit_request;
  assert.ok(local);
  assert.ok(remote);
  assert.equal(local.properties.base_commit?.$ref, remote.properties.base_commit?.$ref);
  assert.equal(local.required.includes("base_commit"), false);
});

test("a submit with and without a base commit validates", () => {
  const named = read<SubmitRequest>("fixtures/valid/control-action/submit_request.with-base-commit.json");
  assert.ok(validate(SUBMIT, named).ok);
  assert.equal(named.base_commit?.length, 40);
  assert.ok(validate(SUBMIT, read("fixtures/valid/control-action/submit_request.minimal.json")).ok);
});

test("a result carries its final message beside the summary, or no such field at all", () => {
  const withMessage = read<RunResult>("fixtures/valid/run/run_result.succeeded-with-final-message.json");
  assert.ok(validate(RESULT, withMessage).ok);
  assert.notEqual(withMessage.final_message, withMessage.summary);
  const without = read<RunResult>("fixtures/valid/run/run_result.succeeded.json");
  assert.equal("final_message" in without, false);
  assert.ok(validate(RESULT, without).ok);
  for (const bad of ["", null]) {
    assert.equal(validate(RESULT, { ...without, final_message: bad }).ok, false, JSON.stringify(bad));
  }
});
