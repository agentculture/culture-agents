/**
 * The commit a run starts from, resolved once when the submit is accepted (README, order of checks
 * for runs.submit). The worker builds the sandbox from this commit, not from whatever the host's
 * HEAD is by the time the sandbox is ready. The repository is only read.
 */
import { invalid } from "../daemon/errors.js";
import { hostEnv, runCommand, type CommandRunner } from "../sandbox/host-command.js";
import type { Run } from "../contract/index.js";

type Options = { sandbox?: { ref?: unknown }; ref?: unknown } | null | undefined;

/** The ref a driver was configured to start from (`HEAD` unless its options name another). */
export function startRef(options: unknown): string {
  const o = options as Options;
  const ref = o?.sandbox?.ref ?? o?.ref;
  return typeof ref === "string" && ref !== "" ? ref : "HEAD";
}

/** Resolve `ref` of `repo` to a full commit, or refuse the submit with `invalid` (field `repo`). */
export async function resolveBaseCommit(repo: string, ref: string, runner: CommandRunner = runCommand): Promise<NonNullable<Run["base_commit"]>> {
  const res = await runner("git", ["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`], { cwd: repo, env: hostEnv() });
  const sha = res.stdout.trim();
  if (res.code !== 0 || !/^[0-9a-f]{40}([0-9a-f]{24})?$/.test(sha)) {
    throw invalid(`Repository ${repo} has no commit to start from: ${ref} does not resolve to a commit (a repository with no commits, or a ref that does not exist); commit once, then submit again.`, "repo");
  }
  return sha;
}

/**
 * True when `sha` (a full commit id, checked by the schema) names a commit in `repo`; nothing is fetched.
 * `GIT_NO_LAZY_FETCH` keeps git from asking a partial clone's promisor remote for a missing commit.
 */
export async function hasCommit(repo: string, sha: string, runner: CommandRunner = runCommand): Promise<boolean> {
  // `sha` is a 40-hex commit id, never an option or a ref expression.
  const res = await runner("git", ["cat-file", "-e", "--end-of-options", `${sha}^{commit}`], { cwd: repo, env: { ...hostEnv(), GIT_NO_LAZY_FETCH: "1" } });
  return res.code === 0;
}

/** Refuse a submit that names a base commit the repository lacks: `invalid`, field `/base_commit`, nothing stored. */
export async function checkNamedBase(repo: string, sha: string, runner: CommandRunner = runCommand): Promise<void> {
  if (await hasCommit(repo, sha, runner)) return;
  throw invalid(`Repository ${repo} has no commit ${sha}; the core fetches nothing, so the commit must already be in the repository.`, "/base_commit");
}
