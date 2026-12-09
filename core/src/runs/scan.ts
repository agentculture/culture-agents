/**
 * Store reads for the run service. Every run reported here is derived from its on-disk event log
 * and its worker's liveness (`deriveRun`); nothing is inferred another way. Reads settle an
 * orphaned run (no live worker, no terminal event) by appending `unknown`, because the core is
 * then the log's only writer (README: `unknown`).
 */
import { existsSync, readFileSync } from "node:fs";

import {
  isRunId,
  servesSince,
  type ErrorBody,
  type ErrorData,
  type OutputData,
  type Run,
  type RunEvent,
  type RunId,
  type RunResult,
  type TerminalState,
} from "../contract/index.js";
import { readLog } from "../store/event-log.js";
import { runDir, runFile } from "../store/files.js";
import { checkLiveness } from "../store/liveness.js";
import { listRunIds, newestFirst, showRunAt } from "../store/run-store.js";
import { traceparentOf } from "../trace/otlp.js";

export interface ScanOptions {
  stateDir: string;
  /** Whether this core holds live control of the run's worker. */
  controllable: (runId: RunId) => boolean;
  /** Where to report a run that cannot be read (corrupt log or record). */
  warn: (line: string) => void;
  /** How store files are read; tests inject a counting reader. Default `fs.readFileSync`. */
  readFile?: (path: string) => Buffer;
  /** Whether this core's trace exporter runs now: the sampled flag of each run's trace context. Default: it does not. */
  exporting?: () => boolean;
}

/**
 * The run as the core serves it: with its trace context (contract 4.0, deviation d3), from the same
 * functions the trace exporter names the run's spans with. Computed on each read, never stored.
 */
export function withTrace(run: Run, exporting: boolean): Run {
  return { ...run, trace: { traceparent: traceparentOf(run.id, exporting) } };
}

/** A run directory exists but its record or log cannot be read. The run is not "absent": it is unreadable. */
export class UnreadableRunError extends Error {
  override readonly name = "UnreadableRunError";
  constructor(
    readonly runId: string,
    readonly detail: string,
  ) {
    super(`run ${runId} cannot be read: ${detail}`);
  }
}

/**
 * One run as stored now, settling it when orphaned; null when unknown or not established. A run
 * whose stored state cannot be read is skipped with a warning, or thrown as `UnreadableRunError`
 * with `strict` (a caller asking for that one run must not be told it does not exist).
 */
export function readRun(options: ScanOptions, runId: string, strict = false): Run | null {
  if (!isRunId(runId)) return null;
  const dir = runDir(options.stateDir, runId);
  if (!existsSync(dir)) return null;
  try {
    // A live worker whose control socket does not answer keeps its logged state with `live_control: false`; it is never `unknown`.
    const run = showRunAt(dir, { controllable: options.controllable(runId), settle: true, ...(options.readFile && { readFile: options.readFile }) })?.run ?? null;
    return run && withTrace(run, options.exporting?.() ?? false);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    if (strict) throw new UnreadableRunError(runId, detail);
    options.warn(`culture-agents core: run ${runId} cannot be read: ${detail}`);
    return null;
  }
}

/** A run whose stored state cannot be read and whose worker may be alive, with the repository its record names (null when that cannot be read either). */
export interface UnreadableLiveRun {
  id: string;
  repo: string | null;
}

/**
 * Every unreadable run that may still be working: its worker is alive (or its liveness cannot be
 * read). A configured limit counts such a run as active, because treating it as absent could let
 * more runs start than the operator allowed. With no limit configured nothing reads this.
 */
export function unreadableLiveRuns(options: ScanOptions): UnreadableLiveRun[] {
  const out: UnreadableLiveRun[] = [];
  for (const id of listRunIds(options.stateDir)) {
    const dir = runDir(options.stateDir, id);
    try {
      showRunAt(dir, { controllable: false, settle: false, ...(options.readFile && { readFile: options.readFile }) });
      continue;
    } catch {
      // unreadable: decided below
    }
    let alive = true;
    try {
      alive = checkLiveness(dir).alive;
    } catch {
      // liveness unknown counts as alive
    }
    if (!alive) continue;
    let recorded: unknown;
    try {
      recorded = (JSON.parse(readFileSync(runFile(dir, "record"), "utf8")) as { repo?: unknown }).repo;
    } catch {
      recorded = null;
    }
    out.push({ id, repo: typeof recorded === "string" ? recorded : null });
  }
  return out;
}

/** Every established run in the store, newest first by `created_at` (README: runs.list). */
export function scanRuns(options: ScanOptions): Run[] {
  const runs: Run[] = [];
  for (const id of listRunIds(options.stateDir)) {
    const run = readRun(options, id);
    if (run !== null) runs.push(run);
  }
  return runs.sort(newestFirst);
}

const SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/** The commits the worker recorded for a run's branch, oldest first; empty when none were recorded or the file is unusable. */
function collectedCommits(dir: string, branch: string | null): string[] {
  if (branch === null) return [];
  try {
    const value = JSON.parse(readFileSync(runFile(dir, "collected"), "utf8")) as { branch?: unknown; commits?: unknown };
    if (value.branch !== branch || !Array.isArray(value.commits)) return [];
    return value.commits.every((c) => typeof c === "string" && SHA.test(c)) ? (value.commits as string[]) : [];
  } catch {
    return [];
  }
}

/**
 * The version from which a caller receives a result's `final_message` (4.2, contract/README.md "Changes
 * in 4.2"). `run_result` is a closed object, so a caller of 4.1 or older would refuse a result that
 * carries it: like `pending_questions` in 4.1, it goes only to a caller whose header names 4.2 or later.
 */
export const FINAL_MESSAGE_SINCE = "4.2";

/**
 * `result` as a caller of API `version` may receive it: without `final_message` unless that caller
 * speaks 4.2 or later. A request with no version header gets the older shape. The local socket, the
 * executing member (for a calling core's version) and the calling core (for its own client) all apply it.
 */
export function resultFor(result: RunResult, version: string | undefined): RunResult {
  if (version !== undefined && servesSince(version, FINAL_MESSAGE_SINCE)) return result;
  const older = { ...result };
  delete older.final_message;
  return older;
}

/** A text output's text, or null for every other event. */
function textOf(event: RunEvent): string | null {
  if (event.kind !== "run.output") return null;
  const data = event.data as OutputData;
  return data.channel === "text" && typeof data.text === "string" ? data.text : null;
}

const isToolOutput = (event: RunEvent): boolean => event.kind === "run.output" && (event.data as OutputData).channel === "tool_result";

/**
 * The agent's final message (4.2): its `text` outputs after the run's last tool output (a
 * `tool_result`, an error one included), joined in order; all its text when it used no tool. A run
 * is one turn and a steer lands in it, so "last" is the last tool output of the whole log, whatever
 * steers or answers came before or after it. A tool call alone does not end the text before it:
 * OpenCode sends the last delta of a text block after the tool call that follows it, but before that
 * tool's output. Undefined when there is no such text, or only white space: never invented.
 */
export function finalMessageOf(events: readonly RunEvent[]): string | undefined {
  let tail = "";
  for (const event of events) {
    if (isToolOutput(event)) tail = "";
    else tail += textOf(event) ?? "";
  }
  return tail.trim() === "" ? undefined : tail;
}

/**
 * The outcome of a terminal run, from its log. `summary` is the concatenation of the harness's
 * `text` output deltas (null when there were none); `final_message` is the agent's final message
 * (`finalMessageOf`, absent when there is none); `error` is the last fatal `run.error`, and a
 * `failed` run without one reports its state reason as `internal`. `branch` and `commits` are what
 * the worker recorded when it collected the run's commits; a run that collected none has neither.
 * The result is the 4.2 shape: a route passes it through `resultFor` for its caller's version.
 */
export function resultOf(options: ScanOptions, run: Run): RunResult {
  const dir = runDir(options.stateDir, run.id);
  const log = readLog(dir, run.id);
  let text: string | null = null;
  let fatal: ErrorBody | null = null;
  for (const event of log.events) {
    const delta = textOf(event);
    if (delta !== null) text = (text ?? "") + delta;
    else if (event.kind === "run.error" && (event.data as ErrorData).fatal) fatal = (event.data as ErrorData).error;
  }
  const finalMessage = finalMessageOf(log.events);
  const state = run.state as TerminalState;
  let error: ErrorBody | null = state === "succeeded" ? null : fatal;
  if (state === "failed" && error === null) {
    error = { code: "internal", message: run.state_reason ?? "The run failed without a recorded error.", retryable: false };
  }
  return {
    run_id: run.id,
    state,
    summary: text,
    ...(finalMessage !== undefined && { final_message: finalMessage }),
    branch: run.branch,
    commits: collectedCommits(dir, run.branch),
    ended_at: run.ended_at ?? run.updated_at,
    error,
  } as RunResult; // `state` is a union value here; TS cannot correlate it with the `error` variants
}
