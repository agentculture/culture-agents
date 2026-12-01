/**
 * Teardown for tests that start real processes: stop what the test started (daemons first, then
 * the run workers of each store) and wait until each has exited, and only then remove the files.
 *
 * Removing a tree while a process still writes into it fails in two ways on Node 24, both seen in
 * this suite. `rmSync` retries ENOTEMPTY without the delay it was given (`retryDelay` is turned into
 * whole seconds, so every retry runs at once), and it returns without an error, with the directory
 * still there, when an entry disappears under it (an atomic write renaming its temp file). So the
 * processes are stopped first, and `removeTree` checks that the tree is gone and tries again for a
 * while if it is not: a second line of defence, never a substitute for stopping the writers.
 */
import type { ChildProcess } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import { checkLiveness, readProcStat } from "../../src/store/liveness.js";
import { pollUntil } from "../../src/util/sequence.js";

/** A child process the test started, with a promise that settles when it has exited. */
export interface Started {
  proc: ChildProcess;
  exited: Promise<unknown>;
}

/** How long a SIGKILLed process gets to be gone before the teardown fails, saying which one. */
const EXIT_MS = 15_000;

/** True once no process with this pid runs: absent, or a zombie (it can no longer write anything). */
export function processGone(pid: number): boolean {
  try {
    const stat = readProcStat(pid);
    return stat === null || stat.state === "Z";
  } catch {
    return false; // unreadable: not known to be gone
  }
}

/**
 * In a coverage run, give these processes a moment to finish by themselves before they are killed.
 * A process writes its coverage file while it exits; SIGKILL in the middle of that write leaves a
 * cut-off file, and the coverage report of the whole run then fails. Outside a coverage run this
 * returns at once.
 */
export function letExitForCoverage(pids: readonly number[], graceMs = 400): void {
  if (process.env["NODE_V8_COVERAGE"] === undefined || pids.length === 0) return;
  const until = Date.now() + graceMs;
  const pause = new Int32Array(new SharedArrayBuffer(4));
  while (pids.some((pid) => !processGone(pid)) && Date.now() < until) Atomics.wait(pause, 0, 0, 20);
}

/** The pid of every live worker recorded in the store at `stateDir` (never this process). */
export function liveWorkerPids(stateDir: string): number[] {
  let ids: string[];
  try {
    ids = readdirSync(join(stateDir, "runs"));
  } catch {
    return []; // no runs directory: nothing was spawned
  }
  const pids: number[] = [];
  for (const id of ids) {
    try {
      const live = checkLiveness(join(stateDir, "runs", id));
      if (live.alive && live.pid !== null && live.pid !== process.pid) pids.push(live.pid); // a test may record itself as the worker
    } catch {
      // not a run directory, or one the test made unreadable
    }
  }
  return pids;
}

/**
 * SIGKILL these workers and wait until each is gone. A worker leads its own process group, so the
 * group is killed: what the worker started (git, a harness) goes with it.
 */
export async function killAndWait(pids: readonly number[], what = "worker"): Promise<void> {
  letExitForCoverage(pids);
  for (const pid of pids) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      try {
        process.kill(pid, "SIGKILL"); // not a group leader
      } catch {
        // already gone
      }
    }
  }
  if (!(await pollUntil(() => pids.every(processGone), { everyMs: 20, timeoutMs: EXIT_MS }))) {
    throw new Error(`${what} process(es) ${pids.filter((p) => !processGone(p)).join(", ")} still running ${EXIT_MS} ms after SIGKILL`);
  }
}

/** SIGKILL every live worker of the store at `stateDir` and wait until all are gone. */
export function killStoreWorkers(stateDir: string): Promise<void> {
  return killAndWait(liveWorkerPids(stateDir));
}

/** SIGKILL a child the test started (if it still runs) and wait for its exit. */
export async function stopChild(child: Started): Promise<void> {
  if (child.proc.exitCode === null && child.proc.signalCode === null) child.proc.kill("SIGKILL");
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<"late">((resolve) => (timer = setTimeout(() => resolve("late"), EXIT_MS)));
  const result = await Promise.race([child.exited.then(() => "exited" as const), late]);
  clearTimeout(timer);
  if (result === "late") throw new Error(`child process ${String(child.proc.pid)} did not exit ${EXIT_MS} ms after SIGKILL`);
}

/** Remove `dir` and check that it is gone; try again for a while if something left it behind. */
export async function removeTree(dir: string, timeoutMs = 10_000): Promise<void> {
  let last: unknown = null;
  const gone = (): boolean => {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch (err) {
      last = err;
    }
    return !existsSync(dir);
  };
  if (await pollUntil(gone, { everyMs: 50, timeoutMs })) return;
  let left: string[] = [];
  try {
    left = readdirSync(dir, { recursive: true }) as string[];
  } catch {
    // listing failed too
  }
  throw new Error(`could not remove ${dir} within ${timeoutMs} ms (${last instanceof Error ? last.message : "no error"}); left: ${left.join(", ")}`);
}

/** Stop the daemons, then the workers of each store, waiting for every exit; then remove `root`. */
export async function teardown(options: { daemons?: Iterable<Started>; stateDirs?: readonly string[]; root: string }): Promise<void> {
  // Daemons first: a live daemon spawns workers and writes into run directories (summaries, settled runs).
  // Each group is stopped together: the daemons are independent of each other, and so are the stores.
  await Promise.all([...(options.daemons ?? [])].map((daemon) => stopChild(daemon)));
  await Promise.all((options.stateDirs ?? []).map((stateDir) => killStoreWorkers(stateDir)));
  await removeTree(options.root);
}
