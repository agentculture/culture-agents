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
 * - The one exception (owner-approved deviation d1): a cancel that says `without_token: true` instead
 *   of carrying a token is accepted from the owner of this core's control socket (whoever can open
 *   that socket, by file permission), and only from it: never over the fleet transport, and never a
 *   steer or an answer. The action records it (`without_token` on the action record). A request with
 *   both a token and the marker is refused by the schema, so a wrong token is never downgraded.
 * - A replayed submit (the same idempotency key and request) never gets a token, and the stored hash
 *   is never replaced: every field of the request is on the served run, so a reader could rebuild it.
 *   A caller who lost the first response cancels without the token on this core's own socket.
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

/** Store the token's SHA-256 in the run directory, durably. Written once, when the run is created. */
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

/** What a control request presents as its authority: the run's token, or (a cancel only) the marker that it has none. */
export interface Authority {
  run_token?: string;
  without_token?: true;
}

/**
 * Refuse with `denied` unless the request may act on run `runId`: it carries the run's token, or it is
 * a cancel without the token (`without_token`) that arrived on this core's own control socket.
 */
export function requireAuthority(dir: string, runId: string, request: Authority, ownerSocket: boolean): void {
  if (request.without_token !== true) return requireRunToken(dir, runId, request.run_token ?? "");
  if (ownerSocket) return;
  throw new ControlError("denied", `A cancel without the token of run ${runId} is accepted only on this core's own control socket, never from another fleet member: the operator of this core can make it there.`);
}

/**
 * A control request as it travels on and as its idempotency digest sees it: without the token, which is
 * never recorded or sent to the worker, and without the marker of a cancel made without it. Both say
 * who may act; neither is the request.
 */
export function withoutToken<T extends Authority>(request: T): Omit<T, "run_token" | "without_token"> {
  const rest: T = { ...request };
  Reflect.deleteProperty(rest, "run_token");
  Reflect.deleteProperty(rest, "without_token");
  return rest;
}
