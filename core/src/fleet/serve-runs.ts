/**
 * Remote runs on the executing core (docs/d2/part-two-design.md, Decisions 4 and 5; contract 3.2):
 * the routes the fleet transport serves an authenticated member besides version, announce and the
 * member list. Each request comes from a member the transport authenticated against the trust list
 * before any request byte was read (transport.ts); `member` is that member's trust-list entry.
 *
 * - `POST /v1/fleet/runs`: a submit. The repository is an alias this host defines (aliases.ts),
 *   resolved to an allow-listed path; the allow-list applies to that path unchanged. A named
 *   `base_commit` the aliased checkout lacks is refused `invalid`, and nothing is fetched; without
 *   one the run starts from this host's HEAD at acceptance, which the response returns. The deadline
 *   arrives as a duration and becomes an absolute time on this core's clock (spec c42). The run's
 *   submitter is the member, `{ kind: "member", node }`, never a request field.
 * - `GET /v1/fleet/runs/{id}`, `GET .../events`, `POST .../steer`, `POST .../cancel`: only on a run
 *   that this member submitted (`denied` otherwise). A steer or cancel must also carry the run's
 *   token in its body (4.0), checked by the run service as for a local caller: the member check
 *   says who may ask, the token that the asker holds the run. Nothing here widens what a member may do:
 *   these calls never set `ownerSocket`, so a member's cancel without the token is `denied` (deviation d1).
 * - `GET /v1/fleet/runs/{id}/result` and `GET .../bundle` (3.3, bundle.ts): the outcome of a finished
 *   run this member submitted, and its branch as a git bundle holding only that run's ref. Events,
 *   result and bundle cross unredacted; events and bundle carry the sensitivity header.
 * - `POST /v1/fleet/runs/{id}/answer` (4.1): an answer to one pending question of a run this member
 *   submitted, carrying the run's token, checked by the run service exactly as a local answer is (a
 *   wrong token `denied`, a second answer `conflict`). An answer never goes without the token.
 * - `GET /v1/fleet/aliases`: this host's aliases and what the allow-list permits on each, no path.
 *
 * The run as another member sees it (`remoteView`) carries its `pending_questions` (4.1) only to a
 * caller whose version header is 4.1 or later (`remoteRunFor`); a 4.0 caller gets the 4.0 shape.
 * Its result carries its `final_message` (4.2) only to a caller of 4.2 or later (`resultFor`).
 *
 * Every one of these routes requires the `Agents-Api-Version` header and serves a caller of the same
 * MAJOR whatever its MINOR (contract/README.md, "Calls between cores"). Bodies are capped (1 MiB).
 */
import type { IncomingMessage, ServerResponse } from "node:http";

import {
  API_VERSION_HEADER,
  isPeerCompatible,
  parseApiVersion,
  parseMeshId,
  validate,
  type EventPage,
  type RemoteRun,
  type RemoteSubmitRequest,
  type Run,
  type SubmitRequest,
  type Submitter,
} from "../contract/index.js";
import { matchAllowlist, type AllowlistState } from "../daemon/allowlist.js";
import { ControlError, invalid, notFound, unsupported } from "../daemon/errors.js";
import { checkBody, readJsonBody, sendJson } from "../daemon/http.js";
import type { RunService } from "../daemon/ports.js";
import { resultFor } from "../runs/scan.js";
import { hostEnv, runCommand } from "../sandbox/host-command.js";
import { aliasList, resolveAlias, type AliasState } from "./aliases.js";
import { BUNDLE_TIMEOUT_MS, markUnredacted, serveRunBundle } from "./bundle.js";
import { MAX_PAGE_BYTES } from "./remote-attach.js";
import { remoteRunFor, requestVersion } from "./remote.js";
import { allowReplyFor, FLEET_TIMEOUT_MS } from "./transport.js";
import type { TrustEntry } from "./trust.js";

/** The most events one page over the fleet transport carries (the caller asks for fewer). */
export const MAX_MEMBER_PAGE = 50;

export interface RunsDeps {
  service: RunService;
  allowlist: () => AllowlistState;
  aliases: () => AliasState;
  /** This core's node name. */
  node: string;
  /** The API version this core reports (api.json; tests inject an older MINOR). */
  apiVersion: string;
  now: () => Date;
  /** Whether `repo` holds commit `sha`. Default: `git cat-file -e`. */
  hasCommit?: (repo: string, sha: string) => Promise<boolean>;
}

interface Call {
  d: RunsDeps;
  member: TrustEntry;
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  runId: string;
}

async function gitHasCommit(repo: string, sha: string): Promise<boolean> {
  // `sha` is a 40-hex commit id (checked by the schema), never an option or a ref expression.
  const res = await runCommand("git", ["cat-file", "-e", "--end-of-options", `${sha}^{commit}`], { cwd: repo, env: hostEnv() });
  return res.code === 0;
}

/** Same MAJOR, any MINOR. Required on the remote-run routes; checked when present on the 3.1 routes (announce, members). */
export function checkPeerVersion(req: IncomingMessage, own: string, required = true): void {
  const raw = req.headers[API_VERSION_HEADER.toLowerCase()];
  const caller = Array.isArray(raw) ? raw.join(",") : raw;
  if (caller === undefined && !required) return;
  if (caller === undefined || parseApiVersion(caller) === null) throw invalid(`A call between cores must carry the ${API_VERSION_HEADER} header as MAJOR.MINOR.`, API_VERSION_HEADER);
  if (isPeerCompatible(caller, own)) return;
  throw new ControlError("incompatible_version", `This core speaks API ${own} and the calling core ${caller}; cores call each other only within one MAJOR version.`, {
    client_api_version: caller,
    server_api_version: own,
  });
}

/** The run as another member of API `version` sees it: no repository path; its pending questions only from 4.1. */
export function remoteView(run: Run, version?: string): RemoteRun {
  if (run.submitter === undefined || run.base_commit === undefined) throw new ControlError("internal", `Run ${run.id} has no recorded submitter or base commit.`);
  const { id, agent_id, harness, state, terminal, cursor, submitter, base_commit, deadline, created_at, updated_at, caller_ref, trace, pending_questions } = run;
  // `trace` is this member's own (its exporter's ids and state); the calling core passes it on unchanged.
  const view = { id, agent_id, harness, state, terminal, cursor, submitter, base_commit, deadline, created_at, updated_at, ...(caller_ref !== undefined && { caller_ref }), ...(trace !== undefined && { trace }), ...(pending_questions !== undefined && { pending_questions }) };
  return remoteRunFor(view, version);
}

/** A run this member submitted, or `not_found` / `denied`. */
async function ownRun(c: Call): Promise<Run> {
  const run = await c.d.service.getRun(c.runId);
  if (!run) throw notFound(`No run ${c.runId} on ${c.d.node}.`, { run_id: c.runId });
  const by = run.submitter;
  // A member is its key: a run recorded with one is matched by it, so a node name moved to another key
  // inherits nothing. A run recorded before the key was kept is matched by node.
  const sameKey = by?.key === undefined || by.key === c.member.fingerprint;
  if (by?.kind !== "member" || by.node !== c.member.node || !sameKey) {
    throw new ControlError("denied", `Run ${c.runId} on ${c.d.node} was not submitted by ${c.member.node}; a member acts only on the runs it submitted, and the operator of ${c.d.node} keeps control of every run.`);
  }
  return run;
}

/** The checks of a remote submit, in order, then the request the run service takes. */
async function localRequest(d: RunsDeps, r: RemoteSubmitRequest): Promise<SubmitRequest> {
  if (parseMeshId(r.agent_id)?.node !== d.node) throw unsupported("placement", `Agent ${r.agent_id} is not on ${d.node}; a core runs only its own agents and never forwards a submit.`);
  const aliased = resolveAlias(d.aliases(), r.alias);
  if (aliased === null) throw notFound(`${d.node} defines no alias ${r.alias}; its operator adds it to the fleet alias file (aliases.json).`);
  const repo = matchAllowlist(d.allowlist().entries, { agent_id: r.agent_id, harness: r.harness, repo: aliased });
  if (repo === null) throw new ControlError("denied", `No allow-list entry on ${d.node} permits agent ${r.agent_id} with harness ${r.harness} on alias ${r.alias}; that host's operator must add one.`);
  if (r.base_commit !== undefined && !(await (d.hasCommit ?? gitHasCommit)(repo, r.base_commit))) {
    throw invalid(`The checkout that alias ${r.alias} names on ${d.node} has no commit ${r.base_commit}; push or fetch it there first (nothing was fetched).`, "/base_commit");
  }
  return {
    agent_id: r.agent_id,
    harness: r.harness,
    repo,
    task: r.task,
    caller: r.caller,
    ...(r.idempotency_key !== undefined && { idempotency_key: r.idempotency_key }),
    ...(r.caller_ref !== undefined && { caller_ref: r.caller_ref }),
    // A duration, counted on this core's clock from acceptance: the caller's clock is never read (c42).
    ...(r.deadline_ms !== undefined && { deadline: new Date(d.now().getTime() + r.deadline_ms).toISOString() }),
  };
}

async function submit({ d, member, req, res }: Call): Promise<void> {
  const body = await readJsonBody(req);
  checkBody("remote#submit_request", body);
  const r = body as RemoteSubmitRequest;
  const request = await localRequest(d, r);
  const submitter: Submitter = { kind: "member", node: member.node, key: member.fingerprint };
  const sent = await d.service.submit(request, submitter, { keyNamespace: `member:${member.node}`, digestOf: r, remote: true, ...(r.base_commit !== undefined && { baseRef: r.base_commit }) });
  // The run's token goes back to the member that submitted it, once; that member's caller holds it (contract 4.0).
  // A replay carries none: the executing core never issues a token for a repeated submit.
  return sendJson(res, 201, "remote#submit_response", { run: remoteView(sent.run, requestVersion(req.headers)), ...(sent.run_token !== undefined && { run_token: sent.run_token }), ...(sent.replayed === true && { replayed: true }), ...(sent.warnings && { warnings: sent.warnings }) });
}

function intParam(url: URL, name: string, max: number, fallback: number): number {
  const raw = url.searchParams.get(name);
  if (raw === null) return fallback;
  if (!/^\d{1,16}$/.test(raw) || Number(raw) > max) throw invalid(`Query parameter ${name} must be an integer from 0 to ${max}.`, name);
  return Number(raw);
}

/** The most one events page may hold, well under the caller's `MAX_PAGE_BYTES` read cap. */
export const PAGE_BUDGET_BYTES = MAX_PAGE_BYTES / 2;

/**
 * `page` cut to the first events that fit `PAGE_BUDGET_BYTES`, with `more` set when any were left
 * out. At least one event stays: one event's text is at most 100 000 characters, far under it.
 */
export function fitPage(page: EventPage): EventPage {
  let bytes = Buffer.byteLength(JSON.stringify({ ...page, events: [] }));
  let kept = 0;
  for (const event of page.events) {
    const size = Buffer.byteLength(JSON.stringify(event)) + 1;
    if (kept > 0 && bytes + size > PAGE_BUDGET_BYTES) break;
    bytes += size;
    kept += 1;
  }
  return kept === page.events.length ? page : { ...page, events: page.events.slice(0, kept), more: true };
}

async function events(c: Call): Promise<void> {
  const run = await ownRun(c);
  const after = intParam(c.url, "after", Number.MAX_SAFE_INTEGER, 0);
  const limit = Math.max(1, intParam(c.url, "limit", MAX_MEMBER_PAGE, MAX_MEMBER_PAGE));
  if (after > run.cursor) throw invalid(`after (${after}) is beyond the run's newest cursor (${run.cursor}).`, "after");
  const page = await c.d.service.readEvents(run.id, after, limit);
  if (!page) throw notFound(`No run ${run.id} on ${c.d.node}.`, { run_id: run.id });
  markUnredacted(c.res);
  return sendJson(c.res, 200, "event#event_page", fitPage(page));
}

async function control(c: Call, kind: "steer" | "cancel"): Promise<void> {
  await ownRun(c);
  const body = await readJsonBody(c.req);
  checkBody(`control-action#${kind}_request`, body);
  const options = { keyNamespace: `member:${c.member.node}` }; // as a remote submit's key: one namespace per member
  const accepted = kind === "steer" ? await c.d.service.steer(c.runId, body as never, options) : await c.d.service.cancel(c.runId, body as never, options);
  return sendJson(c.res, 202, "control-action#accepted_response", accepted);
}

/** An answer to one pending question (4.1); the run service checks the token, the question and the answer. */
async function answer(c: Call): Promise<void> {
  await ownRun(c);
  const body = await readJsonBody(c.req);
  checkBody("control-action#answer_request", body);
  return sendJson(c.res, 202, "control-action#accepted_response", await c.d.service.answer(c.runId, body as never));
}

type Handler = (c: Call) => Promise<void>;

const RUN_ROUTES: Record<string, Handler> = {
  "GET ": async (c) => sendJson(c.res, 200, "remote", remoteView(await ownRun(c), requestVersion(c.req.headers))),
  "GET events": events,
  "GET result": async (c) => sendJson(c.res, 200, "run#run_result", resultFor(await c.d.service.getResult((await ownRun(c)).id), requestVersion(c.req.headers))),
  "GET bundle": async (c) => {
    allowReplyFor(c.req, BUNDLE_TIMEOUT_MS + FLEET_TIMEOUT_MS); // git may take up to BUNDLE_TIMEOUT_MS
    const run = await ownRun(c);
    return serveRunBundle(run, await c.d.service.getResult(run.id), c.d.node, c.res);
  },
  "POST steer": (c) => control(c, "steer"),
  "POST cancel": (c) => control(c, "cancel"),
  "POST answer": answer,
};

/** The handler for `method path`, with the run id of the path as sent; null when it is none of these routes. */
function route(method: string, path: string): { handler: Handler; rawId: string } | null {
  if (method === "POST" && path === "/v1/fleet/runs") return { handler: submit, rawId: "" };
  if (method === "GET" && path === "/v1/fleet/aliases") return { handler: async (c) => sendJson(c.res, 200, "remote#alias_list", aliasList(c.d.node, c.d.aliases(), c.d.allowlist().entries)), rawId: "" };
  const m = /^\/v1\/fleet\/runs\/([^/]+)(?:\/(events|result|bundle|steer|cancel|answer))?$/.exec(path);
  const handler = m ? RUN_ROUTES[`${method} ${m[2] ?? ""}`] : undefined;
  return m && handler ? { handler, rawId: m[1] ?? "" } : null;
}

function runIdOf(raw: string): string {
  let runId: string;
  try {
    runId = decodeURIComponent(raw);
  } catch {
    throw invalid("The request path holds a malformed percent-encoding.");
  }
  if (!validate("common#run_id", runId).ok) throw invalid("Path parameter run_id is malformed.", "run_id");
  return runId;
}

/** Serve one remote-run route; false when `method path` is not one (the caller answers `not_found`). The version is checked first. */
export async function serveRuns(d: RunsDeps, member: TrustEntry, req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  const found = route(req.method ?? "", url.pathname);
  if (!found) return false;
  checkPeerVersion(req, d.apiVersion);
  const runId = found.rawId === "" ? "" : runIdOf(found.rawId);
  await found.handler({ d, member, req, res, url, runId });
  return true;
}
