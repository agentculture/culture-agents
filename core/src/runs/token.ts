/**
 * The per-run token (contract 4.0, README: run tokens; spec c37, h52).
 *
 * - Made by the core when it accepts a submit: 32 bytes from the operating system's CSPRNG, base64url
 *   without padding (43 characters). It is returned only in that submit's response.
 * - Stored as its SHA-256, hex, in the run directory (`token.sha256`, owner-only, written before the
 *   submit is acknowledged), so reading the directory gives no usable token, and a restarted core
 *   still checks it. Never written to the run's record, events, logs or the idempotency index, and
 *   never sent to the run's worker.
 * - `steer`, `cancel` and `answer` present it in their body; the core hashes what was presented and
 *   compares the two digests in constant time. A wrong token, or a run without a stored one (a run
 *   recorded before 4.0), is `denied`.
 * - A replayed submit (the same idempotency key and request) gets a new token, whose hash replaces
 *   the stored one: the first response may have been lost, and only the latest token works.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";

import { ControlError } from "../daemon/errors.js";
import { atomicWrite, runFile } from "../store/files.js";

/** A new token: 32 random bytes, base64url without padding. */
export function newRunToken(): string {
  return randomBytes(32).toString("base64url");
}

function digest(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest();
}

/** Store the token's SHA-256 in the run directory, durably, replacing any earlier one. */
export function storeRunToken(dir: string, token: string): void {
  atomicWrite(runFile(dir, "token"), `${digest(token).toString("hex")}\n`, true);
}

/** The stored digest, or null when the run has none (recorded before 4.0) or it cannot be read. */
function storedDigest(dir: string): Buffer | null {
  let text: string;
  try {
    text = readFileSync(runFile(dir, "token"), "utf8").trim();
  } catch {
    return null;
  }
  return /^[0-9a-f]{64}$/.test(text) ? Buffer.from(text, "hex") : null;
}

/** Whether `presented` is the run's token. Constant time in the token's content. */
export function isRunToken(dir: string, presented: string): boolean {
  const stored = storedDigest(dir);
  return stored !== null && timingSafeEqual(stored, digest(presented));
}

/** Refuse with `denied` unless `presented` is the token of run `runId`. */
export function requireRunToken(dir: string, runId: string, presented: string): void {
  if (isRunToken(dir, presented)) return;
  throw new ControlError("denied", `The request does not carry the token of run ${runId}; only the holder of the token its submit returned may steer, cancel or answer it.`);
}

/** A control request as it travels on: without the token, which is never recorded or sent to the worker. */
export function withoutToken<T extends { run_token?: string }>(request: T): Omit<T, "run_token"> {
  const rest: T = { ...request };
  Reflect.deleteProperty(rest, "run_token");
  return rest;
}
