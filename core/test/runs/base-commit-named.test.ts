/** t2 (contract 4.2): the local submit runs the base commit it names, refuses one the repository lacks, and digests it. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { checkNamedBase, hasCommit } from "../../src/runs/base-commit.js";

import { listRunIds } from "../../src/store/run-store.js";
import { hostEnv } from "../../src/sandbox/host-command.js";
import { HANG, getRun, makeEnv, ok, refused, startDaemon, submitBody, waitRun, type FakeHarness } from "./support.js";

const STUB: FakeHarness = { id: "stub", steps: [], stub: true };
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env: hostEnv() }).trim();
const commit = (cwd: string, msg: string) => git(cwd, "-c", "user.name=t", "-c", "user.email=t@t.invalid", "commit", "-q", "--allow-empty", "-m", msg);
const SUBMIT = "control-action#submit_response";

test("a named base commit is the commit the run builds on, although the branch moved after the submit", async (t) => {
  const env = makeEnv(t, [STUB]);
  const repo = env.repoA;
  const named = git(repo, "rev-parse", "HEAD");
  commit(repo, "the branch moves on");
  const head = git(repo, "rev-parse", "HEAD");
  assert.notEqual(head, named);
  await startDaemon(t, env);
  const body = submitBody("stub", repo, { task: "files: named.txt", base_commit: named });
  const sent = await ok<{ run: { id: string; base_commit?: string } }>(env, "POST", "/v1/runs", 201, SUBMIT, body);
  assert.equal(sent.run.base_commit, named);
  const done = await waitRun(env, sent.run.id, (r) => r.terminal, "terminal", 30_000);
  assert.equal(done.state, "succeeded");
  assert.equal(done.base_commit, named);
  const branch = `refs/heads/runs/${sent.run.id}`;
  assert.equal(git(repo, "merge-base", branch, head), named);
  assert.equal(git(repo, "rev-list", "--count", `${named}..${branch}`), "1");
  assert.equal(git(repo, "rev-list", "--count", `${branch}..${head}`), "1");
});

test("without a base commit the run takes the repository's HEAD, as in 4.1", async (t) => {
  const env = makeEnv(t, [HANG]);
  await startDaemon(t, env);
  const head = git(env.repoA, "rev-parse", "HEAD");
  const sent = await ok<{ run: { id: string } }>(env, "POST", "/v1/runs", 201, SUBMIT, submitBody("fake", env.repoA));
  assert.equal((await getRun(env, sent.run.id)).base_commit, head);
});

test("a base commit the repository lacks is refused invalid with the field named, and no run exists", async (t) => {
  const env = makeEnv(t, [HANG]);
  await startDaemon(t, env);
  const absent = "1".repeat(40);
  const error = await refused(env, "POST", "/v1/runs", "invalid", submitBody("fake", env.repoA, { base_commit: absent }));
  assert.equal(error.field, "/base_commit");
  assert.match(error.message, new RegExp(absent));
  const listed = await ok<{ runs: unknown[] }>(env, "GET", "/v1/runs", 200, "run#run_list");
  assert.deepEqual(listed.runs, []);
  assert.deepEqual(listRunIds(env.stateDir), []);
});

test("the base commit is part of the idempotency digest: the same key with another commit is a conflict", async (t) => {
  const env = makeEnv(t, [HANG]);
  const repo = env.repoA;
  const first = git(repo, "rev-parse", "HEAD");
  commit(repo, "second");
  const second = git(repo, "rev-parse", "HEAD");
  await startDaemon(t, env);
  const key = { idempotency_key: "t2-key-1" };
  const one = await ok<{ run: { id: string; base_commit?: string } }>(env, "POST", "/v1/runs", 201, SUBMIT, submitBody("fake", repo, { ...key, base_commit: first }));
  assert.equal(one.run.base_commit, first);
  const again = await ok<{ run: { id: string }; replayed?: boolean }>(env, "POST", "/v1/runs", 201, SUBMIT, submitBody("fake", repo, { ...key, base_commit: first }));
  assert.equal(again.run.id, one.run.id);
  assert.equal(again.replayed, true);
  const other = await refused(env, "POST", "/v1/runs", "conflict", submitBody("fake", repo, { ...key, base_commit: second }));
  assert.equal(other.idempotency_key, "t2-key-1");
});

test("a commit only a partial clone's promisor remote holds is not fetched: the check says absent", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "ca-promisor-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const origin = join(dir, "origin");
  const clone = join(dir, "clone");
  git(dir, "init", "-q", "-b", "main", origin);
  commit(origin, "a");
  git(origin, "checkout", "-q", "-b", "other");
  commit(origin, "b");
  const elsewhere = git(origin, "rev-parse", "HEAD");
  git(origin, "checkout", "-q", "main");
  git(origin, "config", "uploadpack.allowFilter", "true");
  git(origin, "config", "uploadpack.allowAnySHA1InWant", "true");
  git(dir, "clone", "-q", "--filter=blob:none", "--single-branch", "--branch", "main", `file://${origin}`, clone);
  assert.equal(await hasCommit(clone, elsewhere), false);
  await assert.rejects(checkNamedBase(clone, elsewhere), new RegExp(`has no commit ${elsewhere}`));
  // Still absent afterwards: the check did not bring it in. (Read with the same guard, or this read would fetch it.)
  assert.throws(() => execFileSync("git", ["cat-file", "-e", `${elsewhere}^{commit}`], { cwd: clone, env: { ...hostEnv(), GIT_NO_LAZY_FETCH: "1" }, stdio: "ignore" }));
  assert.equal(await hasCommit(clone, git(clone, "rev-parse", "HEAD")), true);
});
