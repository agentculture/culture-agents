/**
 * Contract 4.0 (t8 of the D3 plan; spec c37, h52) through the real daemon, real worker processes and
 * the real store: the per-run token a submit returns once, which `steer`, `cancel` and `answer`
 * need, and the caller reference a submit carries onto the run and every one of its events.
 *
 * "Another process" is token-child.js: a separate process of the same local user, connecting to
 * the core's control socket on its own, as a second client of the core would.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { apiVersion, exitCodeFor, validate, type ErrorBody, type Run, type RunEvent, type SubmitResponse } from "../../src/contract/index.js";
import { createPublisher } from "../../src/publish/index.js";
import { readLog } from "../../src/store/event-log.js";
import { runDir, runFile } from "../../src/store/files.js";
import { checkLiveness } from "../../src/store/liveness.js";
import { FakeTransport, SOURCE } from "../publish/support.js";
import { CALLER, HANG, attach, events, getRun, killDaemon, killWorkers, makeEnv, ok, startDaemon, submitBody, waitFor, waitRun, type Env, type FakeHarness } from "./support.js";

const CHILD = join(dirname(fileURLToPath(import.meta.url)), "token-child.js");
const STUB: FakeHarness = { id: "stub-ask", steps: [], stub: true, ask: true };
const ASK = "ask: Which colour should the banner use?\nchoices: red, green\nfiles: banner.txt";
const REF = { scheme: "culture-chat", values: { room: "#runs", thread: "t-0042", participant: "ori" } };
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

interface Remote {
  pid: number;
  uid: number | null;
  status: number;
  json: unknown;
}

/** One request from a separate process of the same user. */
async function fromAnotherProcess(env: Env, method: string, path: string, body: object | null, version = apiVersion): Promise<Remote> {
  const { stdout } = await promisify(execFile)(process.execPath, [CHILD, env.socket, method, path, body === null ? "" : JSON.stringify(body), version]);
  const reply = JSON.parse(stdout) as Remote;
  assert.notEqual(reply.pid, process.pid, "a second process");
  assert.equal(reply.uid, process.getuid?.() ?? null, "running as the same local user");
  return reply;
}

function refusal(reply: Remote, code: ErrorBody["code"]): ErrorBody {
  assert.ok(validate("error", reply.json).ok, JSON.stringify(reply.json));
  const error = (reply.json as { error: ErrorBody }).error;
  assert.equal(error.code, code, JSON.stringify(error));
  return error;
}

/** A submit's response; a new run's carries its token (the schema says so; a replay's carries none). */
type Issued = SubmitResponse & { run_token: string };

async function submitResponse(env: Env, harness: string, extra: Record<string, unknown> = {}): Promise<SubmitResponse> {
  return ok<SubmitResponse>(env, "POST", "/v1/runs", 201, "control-action#submit_response", submitBody(harness, env.repoA, extra));
}

async function submitted(env: Env, harness: string, extra: Record<string, unknown> = {}): Promise<Issued> {
  const sent = await submitResponse(env, harness, extra);
  assert.equal(typeof sent.run_token, "string", "a new run's response carries its token");
  return sent as Issued;
}

const controlBodies = (questionId: string) => ({
  steer: { caller: CALLER, message: "Use the other approach." },
  cancel: { caller: CALLER, reason: "enough" },
  answer: { caller: CALLER, question_id: questionId, answer: "red" },
});

test("a submit returns the run's token once; the caller reference is on the run and on every one of its events", async (t) => {
  const env = makeEnv(t, [HANG]);
  await startDaemon(t, env);
  const sent = await submitted(env, "fake", { caller_ref: REF });
  assert.match(sent.run_token, TOKEN);
  assert.deepEqual(sent.run.caller_ref, REF);
  const run = await waitRun(env, sent.run.id, (r) => r.state === "running", "running");
  assert.deepEqual(run.caller_ref, REF, "runs.show");
  const listed = await ok<{ runs: Run[] }>(env, "GET", "/v1/runs", 200, "run#run_list");
  assert.deepEqual(listed.runs.find((r) => r.id === run.id)?.caller_ref, REF, "runs.list");
  const logged = await events(env, run.id);
  assert.ok(logged.length >= 3);
  for (const event of logged) assert.deepEqual(event.caller_ref, REF, `logged event ${event.cursor} (${event.kind})`);
  const stream = await attach(env, run.id, 0);
  await waitFor(() => stream.events.length >= logged.length, 5000, "the attach replay");
  stream.close();
  for (const event of stream.events) assert.deepEqual(event.caller_ref, REF, `attached event ${event.cursor}`);
  for (const shown of [run, ...logged]) assert.equal(JSON.stringify(shown).includes(sent.run_token), false, "the token is in no run and no event");
  // The worker dies: the core, now the log's only writer, settles `unknown` with the reference too.
  await killWorkers(env);
  const settled = await waitRun(env, run.id, (r) => r.state === "unknown", "the orphan settled unknown");
  assert.deepEqual(settled.caller_ref, REF);
  assert.deepEqual((await events(env, run.id)).at(-1)?.caller_ref, REF, "the core's own `unknown` event carries it");

  // Without a caller reference, neither the run nor its events carry one.
  const bare = await submitted(env, "fake");
  assert.match(bare.run_token, TOKEN);
  assert.notEqual(bare.run_token, sent.run_token, "a token per run");
  assert.equal("caller_ref" in bare.run, false);
  assert.ok((await events(env, bare.run.id)).every((e) => !("caller_ref" in e)));
});

test("a second process of the same user without the run's token is refused steer, cancel and answer; the token is what lets it", async (t) => {
  const env = makeEnv(t, [HANG, STUB]);
  await startDaemon(t, env);
  const hang = await submitted(env, "fake");
  const asking = await submitted(env, "stub-ask", { task: ASK });
  await waitRun(env, hang.run.id, (r) => r.state === "running", "the steerable run running");
  const waiting = await waitRun(env, asking.run.id, (r) => (r.pending_questions ?? []).length === 1, "a pending question");
  const qid = waiting.pending_questions?.[0]?.id ?? "";
  const bodies = controlBodies(qid);
  const targets = { steer: hang.run.id, cancel: hang.run.id, answer: asking.run.id } as const;

  for (const kind of ["steer", "cancel", "answer"] as const) {
    const path = `/v1/runs/${targets[kind]}/${kind}`;
    const missing = refusal(await fromAnotherProcess(env, "POST", path, bodies[kind]), "invalid");
    assert.equal(missing.field, "/run_token", `${kind} without a token`);
    // Another run's token, and a token of the right shape that no run has, are both refused `denied`.
    const other = kind === "answer" ? hang.run_token : asking.run_token;
    for (const wrong of [other, "A".repeat(43)]) {
      const reply = await fromAnotherProcess(env, "POST", path, { ...bodies[kind], run_token: wrong });
      assert.equal(reply.status, 403);
      refusal(reply, "denied");
    }
  }
  // Nothing of the refused requests reached either run: no control, refusal or answer in their logs.
  for (const id of [hang.run.id, asking.run.id]) {
    const kinds = (await events(env, id)).map((e) => e.kind);
    assert.ok(!kinds.some((k) => k === "run.control" || k === "run.refused" || k === "run.answer"), `${id}: ${kinds.join(",")}`);
  }
  assert.equal((await getRun(env, asking.run.id)).pending_questions?.length, 1, "the question still waits");

  // The same second process with the token: each action is accepted.
  const withToken = (kind: keyof typeof bodies, token: string) => fromAnotherProcess(env, "POST", `/v1/runs/${targets[kind]}/${kind}`, { ...bodies[kind], run_token: token });
  assert.equal((await withToken("steer", hang.run_token)).status, 202);
  assert.equal((await withToken("answer", asking.run_token)).status, 202);
  assert.equal((await withToken("cancel", hang.run_token)).status, 202);
  assert.equal((await waitRun(env, hang.run.id, (r) => r.terminal, "cancelled")).state, "cancelled");
});

test("the run's token holds across a core restart: the restarted core refuses a request without it and accepts one with it", async (t) => {
  const env = makeEnv(t, [HANG]);
  const first = await startDaemon(t, env);
  const sent = await submitted(env, "fake");
  await waitRun(env, sent.run.id, (r) => r.state === "running", "running");
  await killDaemon(first);
  await startDaemon(t, env);
  await waitRun(env, sent.run.id, (r) => r.live_control, "live control back after the restart");
  const path = `/v1/runs/${sent.run.id}/steer`;
  refusal(await fromAnotherProcess(env, "POST", path, { caller: CALLER, message: "x", run_token: "B".repeat(43) }), "denied");
  assert.equal((await fromAnotherProcess(env, "POST", path, { caller: CALLER, message: "x", run_token: sent.run_token })).status, 202);
});

test("a retried submit with the same idempotency key returns the run with replayed and no token; the stored hash is untouched and the first token still works", async (t) => {
  const env = makeEnv(t, [HANG]);
  await startDaemon(t, env);
  const first = await submitted(env, "fake", { idempotency_key: "submit-once", caller_ref: REF });
  const stored = runFile(runDir(env.stateDir, first.run.id), "token");
  const before = readFileSync(stored, "utf8");
  const again = await submitResponse(env, "fake", { idempotency_key: "submit-once", caller_ref: REF });
  assert.equal(again.replayed, true);
  assert.equal(again.run.id, first.run.id, "one run");
  assert.equal("run_token" in again, false, "a replay never carries a token");
  assert.equal(readFileSync(stored, "utf8"), before, "the stored hash is untouched");
  await waitRun(env, first.run.id, (r) => r.state === "running", "running");
  const path = `/v1/runs/${first.run.id}/steer`;
  assert.equal((await fromAnotherProcess(env, "POST", path, { caller: CALLER, message: "x", run_token: first.run_token })).status, 202);
});

test("a reader who rebuilds the submit from the served run gets the run but no token, and the owner's token still works", async (t) => {
  const env = makeEnv(t, [HANG]);
  await startDaemon(t, env);
  const owner = await submitted(env, "fake", { idempotency_key: "cli-generated-key-1", caller_ref: REF });
  const served = await waitRun(env, owner.run.id, (r) => r.state === "running", "running");
  // Everything a submit carries is on the served run, the idempotency key included: a reader can rebuild the request.
  const rebuilt = {
    agent_id: served.agent_id,
    harness: served.harness,
    repo: served.repo,
    task: served.task,
    caller: served.owner,
    idempotency_key: served.idempotency_key,
    ...(served.deadline !== null && { deadline: served.deadline }),
    ...(served.caller_ref !== undefined && { caller_ref: served.caller_ref }),
  };
  const reply = await fromAnotherProcess(env, "POST", "/v1/runs", rebuilt);
  assert.equal(reply.status, 201, JSON.stringify(reply.json));
  assert.ok(validate("control-action#submit_response", reply.json).ok, JSON.stringify(reply.json));
  const stolen = reply.json as SubmitResponse;
  assert.equal(stolen.replayed, true, "the rebuilt request is the same request");
  assert.equal(stolen.run.id, owner.run.id);
  assert.equal("run_token" in stolen, false, "the reader gets no token");
  assert.equal(JSON.stringify(reply.json).includes(owner.run_token), false);
  const path = `/v1/runs/${owner.run.id}/steer`;
  assert.equal((await fromAnotherProcess(env, "POST", path, { caller: CALLER, message: "owner", run_token: owner.run_token })).status, 202, "the owner keeps control");
});

test("a refused control request records nothing of itself in the run's log; reading an orphaned run may still settle it unknown", async (t) => {
  const env = makeEnv(t, [HANG]);
  await startDaemon(t, env);
  const sent = await submitted(env, "fake");
  await waitRun(env, sent.run.id, (r) => r.state === "running", "running");
  const dir = runDir(env.stateDir, sent.run.id);
  await killWorkers(env);
  await waitFor(() => !checkLiveness(dir).alive, 5000, "the worker gone");
  const before = readLog(dir, sent.run.id).events.length;
  for (const kind of ["steer", "cancel"] as const) {
    const body = kind === "steer" ? { caller: CALLER, message: "x", run_token: "A".repeat(43) } : { caller: CALLER, run_token: "A".repeat(43) };
    refusal(await fromAnotherProcess(env, "POST", `/v1/runs/${sent.run.id}/${kind}`, body), "denied");
  }
  // The only thing a read of the run may append is the core's own settlement of the orphan, as any read does.
  const added = readLog(dir, sent.run.id).events.slice(before);
  assert.ok(added.length <= 1, JSON.stringify(added));
  for (const event of added) {
    assert.equal(event.kind, "run.state");
    assert.equal((event.data as { to: string }).to, "unknown");
  }
});

/** Every regular file under `dir`, recursively (sockets and other special files are skipped). */
function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    const stat = lstatSync(path);
    if (stat.isDirectory()) return filesUnder(path);
    return stat.isFile() ? [path] : [];
  });
}

test("the token is in none of the run's events, logs, stored files or broker messages; the store keeps only its hash", async (t) => {
  const env = makeEnv(t, [HANG, STUB]);
  const daemon = await startDaemon(t, env);
  const hang = await submitted(env, "fake", { idempotency_key: "leak-check", caller_ref: REF });
  const asking = await submitted(env, "stub-ask", { task: ASK });
  await waitRun(env, hang.run.id, (r) => r.state === "running", "running");
  const qid = (await waitRun(env, asking.run.id, (r) => (r.pending_questions ?? []).length === 1, "a question")).pending_questions?.[0]?.id ?? "";
  const bodies = controlBodies(qid);
  await ok(env, "POST", `/v1/runs/${hang.run.id}/steer`, 202, "control-action#accepted_response", { ...bodies.steer, run_token: hang.run_token, idempotency_key: "steer-1" });
  await ok(env, "POST", `/v1/runs/${asking.run.id}/answer`, 202, "control-action#accepted_response", { ...bodies.answer, run_token: asking.run_token });
  await ok(env, "POST", `/v1/runs/${hang.run.id}/cancel`, 202, "control-action#accepted_response", { ...bodies.cancel, run_token: hang.run_token, idempotency_key: "cancel-1" });
  await waitRun(env, hang.run.id, (r) => r.terminal, "the cancelled run ends");
  await waitRun(env, asking.run.id, (r) => r.terminal, "the answered run ends");
  const secrets = [hang.run_token, asking.run_token];
  const leaks = (what: string, text: string): void => {
    for (const token of secrets) assert.equal(text.includes(token), false, `a token is in ${what}`);
  };

  // The events, as the logs route, attach and the files serve them.
  for (const id of [hang.run.id, asking.run.id]) {
    const logged: RunEvent[] = await events(env, id);
    assert.ok(logged.some((e) => e.kind === "run.control" || e.kind === "run.answer"), "the controls were recorded");
    leaks(`the events of ${id}`, JSON.stringify(logged));
    leaks(`run ${id}`, JSON.stringify(await getRun(env, id)));
  }
  // Every file the core and the workers wrote: run directories (events, record, worker log, summary), keys, everything.
  const files = filesUnder(env.stateDir);
  assert.ok(files.some((f) => f.endsWith("worker.log")) && files.some((f) => f.endsWith("events.jsonl")));
  for (const file of files) leaks(file, readFileSync(file, "latin1"));
  leaks("the core's own log", daemon.stderr());
  // The stored form is the token's SHA-256, owner-only.
  for (const [id, token] of [[hang.run.id, hang.run_token], [asking.run.id, asking.run_token]] as const) {
    const stored = runFile(runDir(env.stateDir, id), "token");
    assert.equal(lstatSync(stored).mode & 0o777, 0o600);
    assert.equal(readFileSync(stored, "utf8").trim(), createHash("sha256").update(token).digest("hex"));
  }
  // Broker messages: the publisher over this store, with a transport that records each message.
  const transport = new FakeTransport();
  const publisher = createPublisher({ stateDir: env.stateDir, source: SOURCE, transport, warn: () => undefined });
  while ((await publisher.pass()) > 0);
  await publisher.stop();
  assert.ok(transport.sent.length >= 8, "the lifecycle of both runs was published");
  for (const message of transport.sent) leaks(`broker message ${message.topic}`, `${message.topic}\n${message.payload}`);
});

test("a 3.3 client meeting this 4.2 core gets the version error on every route but the version route", async (t) => {
  const env = makeEnv(t, [HANG]);
  await startDaemon(t, env);
  assert.equal(apiVersion, "4.2");
  const sent = await submitted(env, "fake");
  const requests: [string, string, object | null][] = [
    ["GET", "/v1/runs", null],
    ["POST", "/v1/runs", submitBody("fake", env.repoA)],
    ["POST", `/v1/runs/${sent.run.id}/steer`, { caller: CALLER, message: "x" }],
    ["POST", `/v1/runs/${sent.run.id}/cancel`, { caller: CALLER }],
    ["POST", `/v1/runs/${sent.run.id}/answer`, { caller: CALLER, question_id: `${sent.run.agent_id}.qst.01JDQ5X0000000000000000001` }],
    ["POST", "/v1/fleet/runs", {}],
  ];
  for (const [method, path, body] of requests) {
    const reply = await fromAnotherProcess(env, method, path, body, "3.3");
    assert.equal(reply.status, 412, `${method} ${path}`);
    const error = refusal(reply, "incompatible_version");
    assert.deepEqual([error.client_api_version, error.server_api_version], ["3.3", "4.2"]);
    assert.match(error.message, /3\.3/);
    assert.match(error.message, /4\.2/);
    assert.equal(exitCodeFor(error.code), 2);
  }
  const version = await fromAnotherProcess(env, "GET", "/v1/version", null, "3.3");
  assert.equal(version.status, 200);
  assert.equal((version.json as { api_version: string }).api_version, "4.2", "the 3.3 client can read which version the core speaks");
  assert.equal((await ok<{ runs: Run[] }>(env, "GET", "/v1/runs", 200, "run#run_list")).runs.length, 1, "nothing was submitted by the 3.3 client");
});
