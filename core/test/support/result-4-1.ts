/**
 * The run result as a 4.1 client validates it. Contract 4.2 added exactly one property to
 * `run.json#/$defs/run_result`, `final_message`, to a closed object (`additionalProperties: false`);
 * so the 4.1 schema is the 4.2 one without that property. A response a 4.1 client receives must pass
 * this, and a result that carries `final_message` must not.
 */
import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js";

import { SCHEMA_BASE, loadSchemaFiles } from "../../src/contract/index.js";

interface ObjectSchema {
  additionalProperties: boolean;
  properties: Record<string, unknown>;
}

let compiled: ValidateFunction | undefined;

function validator(): ValidateFunction {
  if (compiled) return compiled;
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, strictTypes: false });
  for (const [file, schema] of loadSchemaFiles()) {
    if (file !== "run.json") {
      ajv.addSchema(schema);
      continue;
    }
    const older = structuredClone(schema) as unknown as { $defs: Record<string, ObjectSchema> };
    const result = older.$defs["run_result"];
    if (!result || result.additionalProperties !== false || !("final_message" in result.properties)) throw new Error("run_result is not the 4.2 shape this helper expects");
    delete result.properties["final_message"];
    ajv.addSchema(older);
  }
  compiled = ajv.compile({ $ref: `${SCHEMA_BASE}run.json#/$defs/run_result` });
  return compiled;
}

/** Whether `value` is a valid run result for a client of API 4.1. */
export function validResult41(value: unknown): boolean {
  return validator()(value);
}
