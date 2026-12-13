/**
 * One Claude Code turn, with its questions. The adapter's stream ends early, with finish reason
 * `tool-calls`, when the model calls `askUserQuestions`; the turn is not over (the session waits
 * for the tool's result). The driver then raises each question, holds, and once every question of
 * the call has its answer, continues the SAME turn with `continueStream` and the tool's result. A
 * turn can ask more than once, so this loops until a stream ends without a question waiting.
 *
 * While a question waits: a steer is refused (not measured live, so nothing is sent into a turn that
 * waits for a tool's result); an interrupt ends the wait and the turn as interrupted.
 */
import type { AnswerReply } from "../../worker/driver.js";
import { AskBook, STEER_WHILE_ASKING, type CompleteRequest } from "../common/asks.js";
import { EventQueue, errorMessage } from "../common/queue.js";
import type { TurnEvent, TurnHandle, TurnOutcome } from "../common/types.js";
import { askParts, toolResultFor, type AskCall } from "./ask.js";
import type { AgentLike, AgentSessionLike } from "./backend.js";
import { ClaudePartMapper, type StreamPart } from "./map.js";

type Stream = AsyncIterable<StreamPart>;

export interface ClaudeTurnOptions {
  /** Whether the ask path is on (the driver's constant); off, a question ends the turn as before. */
  ask: boolean;
  tap?: ((raw: unknown) => void) | undefined;
}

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
  abort.signal.addEventListener("abort", () => resume?.(null), { once: true });

  const consume = async (stream: Stream): Promise<void> => {
    for await (const part of stream) {
      options.tap?.(part);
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
    book.clear();
    queue.end();
    return out;
  })();

  /** Take one part's answer; the last answer of the stream's calls continues the turn. */
  const answer = async (ref: string, reply: AnswerReply): Promise<void> => {
    if (abort.signal.aborted || queue.isEnded) throw new Error("The Claude Code turn has ended.");
    const complete = book.take(ref, reply);
    if (complete === null) return;
    ready.push(complete);
    if (book.waiting) return;
    const results = ready.map(toolResultFor);
    try {
      const continued = await agent.continueStream({ session, toolResults: results, abortSignal: abort.signal });
      ready = [];
      resume?.(continued.fullStream);
    } catch (err) {
      ready = ready.filter((c) => c !== complete);
      book.restore(ref, complete);
      throw new Error(`The answer could not be passed to Claude Code: ${errorMessage(err)}`);
    }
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
