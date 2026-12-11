/**
 * The control socket's remote-run routes (contract 3.2): the local operator submits, shows, attaches
 * to, steers and cancels a run on another fleet member, and reads a member's aliases. Each request is
 * checked here against its schema, then sent to the member over the fleet transport (fleet/remote.ts),
 * which answers with the same shapes. The caller chooses the member: the node of the agent id for a
 * submit, the node of the run id afterwards, the `member` query for aliases. Nothing schedules, and
 * nothing about a remote run is stored on this core.
 *
 * 3.3 (t26, fleet/bundle.ts): a remote run's stored events, its result and its branch as a git
 * bundle, read from the member that executes it. Events and bundle arrive unredacted and leave with
 * the sensitivity header; only a member that announced 3.3 is asked.
 *
 * 4.1: an answer to a remote run's pending question, sent only to a member that announced 4.1, and
 * the run's `pending_questions` in its view, passed on only to a client of this socket whose version
 * header is 4.1 or later (a 4.0 client validates the 4.0 shape).
 *
 * 4.2: a remote run's result carries its `final_message` only to a client of this socket whose
 * version header is 4.2 or later (`resultFor`); the member left it out already for a calling core of 4.1.
 */
import type { IncomingMessage, ServerResponse } from "node:http";

import { parseMeshId, parseScopedId, validate, type RemoteRun, type RemoteSubmitRequest, type RemoteSubmitResponse, type RunResult } from "../contract/index.js";
import { markUnredacted, relayRunBundle, REMOTE_RESULTS_SINCE, REMOTE_RESULTS_WHAT } from "../fleet/bundle.js";
import { MAX_PAGE_BYTES, streamRemoteAttach } from "../fleet/remote-attach.js";
import { REMOTE_ANSWER_SINCE, remoteRunFor, requestVersion, Unreached, type Remote } from "../fleet/remote.js";
import { MAX_MEMBER_PAGE } from "../fleet/serve-runs.js";
import { resultFor } from "../runs/scan.js";
import { invalid, unsupported } from "./errors.js";
import { checkBody, readJsonBody, sendJson } from "./http.js";

export interface FleetRouteCall {
  remote: Remote | null;
  /** This core's node name. */
  node: string;
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  /** The run id of the path, already checked against `common#run_id`; empty for the others. */
  runId: string;
  keepaliveMs: number;
  shutdown: AbortSignal;
}

function remoteOf(c: FleetRouteCall): Remote {
  if (c.remote === null) throw unsupported("placement", "The fleet transport is off on this core (CULTURE_AGENTS_FLEET_LISTEN is not set), so it cannot reach another member.");
  return c.remote;
}

/** The member a run id names: its node, which must not be this core's. */
function memberOfRun(c: FleetRouteCall): string {
  const node = parseScopedId(c.runId)?.node ?? "";
  if (node === c.node) throw invalid(`Run ${c.runId} is on this core; use /v1/runs/${encodeURIComponent(c.runId)} for it.`, "run_id");
  return node;
}

const runPath = (runId: string, rest = ""): string => `/v1/fleet/runs/${encodeURIComponent(runId)}${rest}`;

/** A remote run as this socket's client may receive it (4.1: its pending questions only from 4.1). */
const forClient = (c: FleetRouteCall, run: unknown): RemoteRun => remoteRunFor(run as RemoteRun, requestVersion(c.req.headers));

export async function fleetRunsSubmit(c: FleetRouteCall): Promise<void> {
  const remote = remoteOf(c);
  const body = await readJsonBody(c.req);
  checkBody("remote#submit_request", body);
  const request = body as RemoteSubmitRequest;
  const node = parseMeshId(request.agent_id)?.node ?? "";
  if (node === c.node) throw invalid(`Agent ${request.agent_id} is on this core; submit to it with POST /v1/runs and a repository path.`, "/agent_id");
  const sent = (await remote.request(node, { method: "POST", path: "/v1/fleet/runs", body: request, status: 201, schema: "remote#submit_response" })) as RemoteSubmitResponse;
  return sendJson(c.res, 201, "remote#submit_response", { ...sent, run: forClient(c, sent.run) });
}

export async function fleetRunsShow(c: FleetRouteCall): Promise<void> {
  const remote = remoteOf(c);
  const run = await remote.request(memberOfRun(c), { method: "GET", path: runPath(c.runId), status: 200, schema: "remote" });
  return sendJson(c.res, 200, "remote", forClient(c, run));
}

/**
 * The unreachable view (3.3): the member's answer, or `unreachable` when it does not answer this
 * caller. Computed on each read from one GET; nothing is stored or written, here or on the member.
 * Any other failure (a refusal, a bad answer) is relayed as the error it is, not as unreachable.
 */
export async function fleetRunsView(c: FleetRouteCall): Promise<void> {
  const remote = remoteOf(c);
  const node = memberOfRun(c);
  try {
    const run = await remote.request(node, { method: "GET", path: runPath(c.runId), status: 200, schema: "remote" });
    return sendJson(c.res, 200, "reachability", { run_id: c.runId, node, view: "reachable", run: forClient(c, run) });
  } catch (e) {
    if (!(e instanceof Unreached)) throw e;
    return sendJson(c.res, 200, "reachability", { run_id: c.runId, node, view: "unreachable", unreachable: { reason: e.reason, detail: e.body.message } });
  }
}

export async function fleetRunsControl(c: FleetRouteCall, kind: "steer" | "cancel"): Promise<void> {
  const remote = remoteOf(c);
  const node = memberOfRun(c);
  const body = await readJsonBody(c.req);
  checkBody(`control-action#${kind}_request`, body);
  const accepted = await remote.request(node, { method: "POST", path: runPath(c.runId, `/${kind}`), body, status: 202, schema: "control-action#accepted_response" });
  return sendJson(c.res, 202, "control-action#accepted_response", accepted);
}

/**
 * An answer to one pending question of a remote run (4.1): checked here against its schema (the token
 * is required, `without_token` is not a field of an answer), then sent once to the member, which runs
 * the same checks as a local answer. A member that announced 4.0 is never sent it: `unsupported`.
 */
export async function fleetRunsAnswer(c: FleetRouteCall): Promise<void> {
  const remote = remoteOf(c);
  const node = memberOfRun(c);
  const body = await readJsonBody(c.req);
  checkBody("control-action#answer_request", body);
  const what = "answers to a remote run's questions";
  const accepted = await remote.request(node, { method: "POST", path: runPath(c.runId, "/answer"), body, status: 202, schema: "control-action#accepted_response", since: REMOTE_ANSWER_SINCE, what });
  return sendJson(c.res, 202, "control-action#accepted_response", accepted);
}

export async function fleetRunsAttach(c: FleetRouteCall): Promise<void> {
  const remote = remoteOf(c);
  const node = memberOfRun(c);
  const raw = c.url.searchParams.get("after") ?? c.req.headers["last-event-id"] ?? "0";
  const after = Array.isArray(raw) ? raw.join(",") : raw;
  if (!/^\d{1,16}$/.test(after) || Number(after) > Number.MAX_SAFE_INTEGER) throw invalid("after must be an event cursor (an integer of 0 or more).", "after");
  return streamRemoteAttach({ remote, node, runId: c.runId, after: Number(after), res: c.res, keepaliveMs: c.keepaliveMs, shutdown: c.shutdown });
}

export async function fleetAliases(c: FleetRouteCall): Promise<void> {
  const remote = remoteOf(c);
  const member = c.url.searchParams.get("member");
  if (member === null || !validate("common#node", member).ok) throw invalid("Query parameter member must name a fleet member (a node name).", "member");
  if (member === c.node) throw invalid(`${member} is this core; its aliases are in its own fleet alias file.`, "member");
  const list = await remote.request(member, { method: "GET", path: "/v1/fleet/aliases", status: 200, schema: "remote#alias_list" });
  return sendJson(c.res, 200, "remote#alias_list", list);
}

/** An optional integer query parameter from 0 (or `min`) to `max`. */
function queryInt(c: FleetRouteCall, name: string, min: number, max: number, fallback: number): number {
  const raw = c.url.searchParams.get(name);
  if (raw === null) return fallback;
  if (!/^\d{1,16}$/.test(raw) || Number(raw) < min || Number(raw) > max) throw invalid(`Query parameter ${name} must be an integer from ${min} to ${max}.`, name);
  return Number(raw);
}

const since33 = { since: REMOTE_RESULTS_SINCE, what: REMOTE_RESULTS_WHAT } as const;

export async function fleetRunsLogs(c: FleetRouteCall): Promise<void> {
  const remote = remoteOf(c);
  const node = memberOfRun(c);
  const after = queryInt(c, "after", 0, Number.MAX_SAFE_INTEGER, 0);
  const limit = queryInt(c, "limit", 1, MAX_MEMBER_PAGE, MAX_MEMBER_PAGE);
  const path = runPath(c.runId, `/events?after=${after}&limit=${limit}`);
  const page = await remote.request(node, { method: "GET", path, status: 200, schema: "event#event_page", maxBytes: MAX_PAGE_BYTES, ...since33 });
  markUnredacted(c.res);
  return sendJson(c.res, 200, "event#event_page", page);
}

/** A result's read cap. 4.2 may repeat the summary's text as the final message, so the cap is twice 4.1's and room for the rest. */
export const MAX_RESULT_BYTES = 2 * MAX_PAGE_BYTES + 64 * 1024;

export async function fleetRunsResult(c: FleetRouteCall): Promise<void> {
  const remote = remoteOf(c);
  const result = await remote.request(memberOfRun(c), { method: "GET", path: runPath(c.runId, "/result"), status: 200, schema: "run#run_result", maxBytes: MAX_RESULT_BYTES, ...since33 });
  return sendJson(c.res, 200, "run#run_result", resultFor(result as RunResult, requestVersion(c.req.headers))); // 4.2: the final message only to a 4.2 client
}

export async function fleetRunsBundle(c: FleetRouteCall): Promise<void> {
  const remote = remoteOf(c);
  return relayRunBundle(remote, memberOfRun(c), c.runId, c.res);
}
