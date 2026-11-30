/**
 * Run tokens for the tests that predate contract 4.0 (t8 of the D3 plan). A submit's response carries
 * the run's token once; the test request helpers (`call` in harness.ts, `send` in runs/support.ts)
 * remember it and add it to a later steer, cancel or answer of that run whose body names no
 * `run_token` and no `without_token` (the socket owner's cancel without the token). A test that means
 * to send no token, or a wrong one, says so in the body (or sends `rawBody`); the token tests
 * themselves (runs/run-token.test.ts) send from another process.
 */
const tokens = new Map<string, string>();

const CONTROL = /^\/v1\/(?:fleet\/)?runs\/([^/?]+)\/(?:steer|cancel|answer)$/;

/** Remember the token of a submit response (a local or a remote one). */
export function rememberToken(json: unknown): void {
  const reply = json as { run?: { id?: unknown }; run_token?: unknown } | null;
  if (typeof reply?.run?.id === "string" && typeof reply.run_token === "string") tokens.set(reply.run.id, reply.run_token);
}

/** The token remembered for a run, if any. */
export function tokenOf(runId: string): string | undefined {
  return tokens.get(runId);
}

/** `body` with the run's remembered token, when `path` is a control route and the body names none. */
export function withToken(method: string, path: string, body: unknown): unknown {
  const m = method === "POST" ? CONTROL.exec(path) : null;
  if (m === null || typeof body !== "object" || body === null || Array.isArray(body) || "run_token" in body || "without_token" in body) return body;
  const held = tokens.get(decodeURIComponent(m[1] ?? ""));
  return held === undefined ? body : { ...body, run_token: held };
}

/** `body` with the remembered token of `runId`, for a test that calls the run service in-process. */
export function tokened<T extends object>(runId: string, body: T): T & { run_token: string } {
  const token = tokens.get(runId);
  if (token === undefined) throw new Error(`no token remembered for run ${runId}`);
  return { ...body, run_token: token };
}
