/**
 * One Claude Code turn, with its questions. The adapter's stream ends early, with finish reason
 * `tool-calls`, when the model calls `askUserQuestions`; the turn is not over (the session waits
 * for the tool's result). The driver then raises each question, holds, and once every question of
 * the call has its answer, continues the SAME turn with `continueStream` and the tool's result. A
 * turn can ask more than once, so this loops until a stream ends without a question waiting.
 *
 * While a question waits: a steer is refused (not measured live, so nothing is sent into a turn that
 * waits for a tool's result); an interrupt ends the wait and the turn as interrupted.
 *
 * The harness may stop waiting on its own side (docs/d5/ask-path-live.md, 2026-12-13): the adapter
 * still takes `continueStream`, but the answer never reaches the model (taken.ts). So an answer is
 * taken only once the continued stream shows the harness took it, within `answerWaitMs`; when it
 * stays silent or replays the harness's own error for the call, the answer is refused
 * (`StoppedWaitingError`, the worker withdraws its question) and the turn ends failed, saying the
 * harness stopped waiting. A late error for an answered call seen further on fails the turn too.
 * It never stays running, and never ends `completed` on an answer the model did not get.
 */
import { StoppedWaitingError, type AnswerReply } from "../../worker/driver.js";
import { AskBook, STEER_WHILE_ASKING, type CompleteRequest } from "../common/asks.js";
import { EventQueue, errorMessage } from "../common/queue.js";
import type { TurnEvent, TurnHandle, TurnOutcome } from "../common/types.js";
import { askParts, toolResultFor, type AskCall } from "./ask.js";
import type { AgentLike, AgentSessionLike } from "./backend.js";
import { ClaudePartMapper, type StreamPart } from "./map.js";
import { AskedCalls, answerTaken } from "./taken.js";

type Stream = AsyncIterable<StreamPart>;

export interface ClaudeTurnOptions {
  /** Whether the ask path is on (the driver's constant); off, a question ends the turn as before. */
  ask: boolean;
  tap?: ((raw: unknown) => void) | undefined;
  /** Longest wait, after an answer, for the continued stream to show the harness took it. Default `CLAUDE_ANSWER_WAIT_MS`. */
  answerWaitMs?: number | undefined;
}

/**
 * How long the continued stream may stay undecided after an answer before the driver concludes the
 * harness stopped waiting (when nothing came from the bridge). Live, the first bridge part came
 * within 0.02 s and the model's first within 1 s (docs/d5/ask-path-live.md); it stays under the
 * worker's 30 s bound on delivering an answer (worker/answer.ts).
 */
export const CLAUDE_ANSWER_WAIT_MS = 20_000;

const silentMessage = (ms: number): string =>
  `Claude Code stopped waiting for the answer to its question: the continued turn showed no sign of life within ${Math.round(ms / 100) / 10} s of the answer, so the harness no longer takes it (its own wait for the question had ended).`;
const lostMessage = (reason: string): string =>
  `Claude Code stopped waiting for the answer to its question before it came: the harness ended the question on its own side (${reason}), so the model never got the answer.`;

const failed = (message: string): TurnOutcome => ({ kind: "failed", error: { code: "internal", message: message.slice(0, 2000), retryable: false } });

export async function startClaudeTurn(agent: AgentLike, session: AgentSessionLike, task: string, options: ClaudeTurnOptions): Promise<TurnHandle> {
  const abort = new AbortController();
  const first = await agent.stream({ session, prompt: task, abortSignal: abort.signal });
  const queue = new EventQueue<TurnEvent>();
  const mapper = new ClaudePartMapper(options.ask);
  const book = new AskBook<AskCall>();
  /** Answers of calls whose questions are all answered, waiting for the rest of the stream's calls. */
  let ready: CompleteRequest<AskCall>[] = [];
  /** Resolves with the continued stream, or null when the turn is interrupted while it waits. */
  let resume: ((stream: Stream | null) => void) | null = null;
  /** Why the turn failed because the harness stopped waiting for an answer; null while it did not. */
  let stopped: string | null = null;
  /** The question calls of this turn: the harness's own error for one means an answer was lost. */
  const calls = new AskedCalls();
  const answerWaitMs = options.answerWaitMs ?? CLAUDE_ANSWER_WAIT_MS;
  abort.signal.addEventListener("abort", () => resume?.(null), { once: true });

  const consume = async (stream: Stream): Promise<void> => {
    for await (const part of stream) {
      options.tap?.(part);
      const lost = calls.lost(part);
      if (lost !== null) stopped ??= lostMessage(lost);
      for (const event of mapper.map(part)) queue.push(event);
    }
  };

  /** Raise the questions the stream ended on and wait for the continued stream; null when there are none. */
  const waitForAnswers = (): Promise<Stream | null> | null => {
    const calls = mapper.takeAsked();
    if (calls.length === 0) return null;
    const waiting = new Promise<Stream | null>((resolve) => (resume = resolve));
    for (const call of calls) {
      const { parts, call: kept } = askParts(call.toolCallId, call.input);
      const asked = book.raise(call.toolCallId, parts, kept);
      if (asked.length === 0) queue.push({ type: "error", error: { code: "internal", message: `The harness asked with a question call (${call.toolCallId.slice(0, 100)}) that holds no question.`, retryable: false } });
      for (const question of asked) queue.push({ type: "question", question });
    }
    if (!book.waiting) return null; // nothing that can be answered: the turn ends as the stream did
    if (abort.signal.aborted) resume?.(null);
    return waiting;
  };

  /** Consume one stream, wait for the answers, then continue with the next stream; null when the turn ended as the stream did. */
  const runStreams = async (stream: Stream): Promise<TurnOutcome | null> => {
    await consume(stream);
    const waiting = waitForAnswers();
    if (waiting === null) return null;
    const continued = await waiting;
    resume = null;
    if (continued === null) return { kind: "interrupted" };
    mapper.continued();
    return runStreams(continued);
  };

  const outcome = (async (): Promise<TurnOutcome> => {
    let out: TurnOutcome | null = null;
    try {
      out = (await runStreams(first.fullStream)) ?? mapper.outcome();
    } catch (err) {
      out = abort.signal.aborted ? { kind: "interrupted" } : failed(`The Claude Code stream failed: ${errorMessage(err)}`);
    }
    if (abort.signal.aborted && out.kind !== "interrupted") out = { kind: "interrupted" };
    if (stopped !== null) out = failed(stopped);
    book.clear();
    queue.end();
    return out;
  })();

  /**
   * The harness no longer takes the answer: end the turn failed and refuse the answer (the worker
   * withdraws its question). Nothing else waits: the turn continues only once every question has its answer.
   */
  const stopWaiting = (message: string): never => {
    stopped = message;
    abort.abort(new Error(message));
    throw new StoppedWaitingError(message);
  };

  /** Take one part's answer; the last answer of the stream's calls continues the turn once the harness shows it took it. */
  const answer = async (ref: string, reply: AnswerReply): Promise<void> => {
    if (abort.signal.aborted || queue.isEnded) throw new Error("The Claude Code turn has ended.");
    const complete = book.take(ref, reply);
    if (complete === null) return;
    ready.push(complete);
    if (book.waiting) return;
    const results = ready.map(toolResultFor);
    let continued: Stream;
    try {
      continued = (await agent.continueStream({ session, toolResults: results, abortSignal: abort.signal })).fullStream;
    } catch (err) {
      ready = ready.filter((c) => c !== complete);
      book.restore(ref, complete);
      throw new Error(`The answer could not be passed to Claude Code: ${errorMessage(err)}`);
    }
    ready = [];
    calls.answer(results.map((r) => r.toolCallId));
    const taken = await answerTaken(continued, calls, answerWaitMs);
    if (abort.signal.aborted) return; // interrupted while it waited: the turn ends interrupted
    if (taken.kind === "taken") resume?.(taken.stream);
    else if (taken.kind === "refused") stopWaiting(lostMessage(taken.reason));
    else stopWaiting(silentMessage(answerWaitMs));
  };

  return {
    events: queue,
    outcome,
    steer: async (text) => {
      if (resume !== null) throw new Error(STEER_WHILE_ASKING);
      await session.experimental_steerTurn(text);
    },
    answer,
    interrupt: async () => abort.abort(new Error("cancelled by the operator")),
  };
}
