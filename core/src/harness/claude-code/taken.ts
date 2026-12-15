/**
 * Whether Claude Code took an operator's answer, read from the start of the stream that
 * `continueStream` returned (docs/d5/ask-path-live.md, 2026-12-13).
 *
 * Claude Code holds a question in a hook with its own timeout. When that wait ends first, the tool
 * call fails inside the sandbox and the turn goes on without the host; `continueStream` still takes
 * the answer, and then the continued stream either yields nothing past the AI SDK's own `start`
 * (the turn went on to wait for something else), or replays the harness's own error result for the
 * asked call, or for a call it asked again while the host was away and the host never saw (the turn
 * ended meanwhile). Either way the answer did not reach the model.
 *
 * Read structurally: no AI SDK type is named here.
 */
import { stringify } from "../common/text.js";
import { ASK_TOOL } from "./ask.js";
import type { StreamPart } from "./map.js";

type Stream = AsyncIterable<StreamPart>;

/** Parts that do not say whether the harness took the answer: the AI SDK's own start, the bridge's raw events, a step's start. */
const UNDECIDED = new Set(["start", "raw", "start-step"]);

export type Taken =
  /** The harness took it: the stream, with the parts read so far replayed first. */
  | { kind: "taken"; stream: Stream }
  /** Nothing came from the bridge within the wait; `read` are the parts read (the AI SDK's own). */
  | { kind: "silent"; read: StreamPart[] }
  /** The harness reported the asked call failed on its own side (its wait ended): its reason, and the parts read up to it. */
  | { kind: "refused"; reason: string; read: StreamPart[] };

/** The question calls of one turn, as the host saw and answered them. */
export class AskedCalls {
  private readonly seen = new Set<string>();
  private readonly answered = new Set<string>();

  answer(ids: Iterable<string>): void {
    for (const id of ids) this.answered.add(id);
  }

  /**
   * Note one part for the rest of the turn; when it is the harness's own error for a question call
   * the host answered, the reason: the harness stopped waiting and the answer was lost. An unseen
   * question call's error here is the model's own failed call (Claude Code refused it before the
   * adapter's hook ran, a malformed call for one), before an answer or after one was taken.
   */
  lost(part: StreamPart): string | null {
    return this.check(part, false);
  }

  /**
   * Note one part of the stream that decides whether the answer just passed was taken
   * (`answerTaken`): there, an error for a question call the host never saw asked is lost too (the
   * model asked again while the host was away, and its turn ended meanwhile).
   */
  lostAnswer(part: StreamPart): string | null {
    return this.check(part, true);
  }

  private check(part: StreamPart, taking: boolean): string | null {
    const id = typeof part.toolCallId === "string" ? part.toolCallId : "";
    if (part.type === "tool-call" && id !== "") this.seen.add(id);
    if (part.type !== "tool-error" || id === "") return null;
    const unseenAsk = taking && part.toolName === ASK_TOOL && !this.seen.has(id);
    return this.answered.has(id) || unseenAsk ? stringify(part.error ?? "no reason given", 300) : null;
  }
}

interface Rest {
  it?: AsyncIterator<StreamPart>;
  /** A read still in flight when the wait ended: its part comes next. */
  pending?: Promise<IteratorResult<StreamPart>>;
  failure?: { err: unknown };
}

async function* replay(seen: readonly StreamPart[], rest: Rest): AsyncGenerator<StreamPart> {
  yield* seen;
  if (rest.failure) throw rest.failure.err;
  if (!rest.it) return;
  if (rest.pending) {
    const r = await rest.pending;
    if (r.done) return;
    yield r.value;
  }
  const it = rest.it;
  yield* { [Symbol.asyncIterator]: () => it };
}

const LATE = Symbol("late");

/** Let go of the stream the answer was lost on (the turn's abort ends it in the adapter as well). */
function close(it: AsyncIterator<StreamPart>, taken: Taken): Taken {
  void Promise.resolve(it.return?.()).catch(() => undefined);
  return taken;
}

/**
 * Read the continued stream until it shows whether the harness took the answer to the answered
 * calls, for at most `ms`. A stream that ends or breaks is taken (the turn's own reading of it
 * decides); a stream that showed a bridge part but nothing decisive within `ms` is taken too.
 */
export async function answerTaken(stream: Stream, calls: AskedCalls, ms: number): Promise<Taken> {
  const it = stream[Symbol.asyncIterator]();
  const seen: StreamPart[] = [];
  let alive = false;
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<typeof LATE>((resolve) => (timer = setTimeout(() => resolve(LATE), ms)));
  const step = async (): Promise<Taken> => {
    const next = it.next();
    const got = await Promise.race([next.then((r) => ({ r }), (err: unknown) => ({ err })), late]);
    if (got === LATE) return alive ? { kind: "taken", stream: replay(seen, { it, pending: next }) } : close(it, { kind: "silent", read: seen });
    if ("err" in got) return { kind: "taken", stream: replay(seen, { failure: { err: got.err } }) };
    if (got.r.done) return { kind: "taken", stream: replay(seen, {}) };
    const part = got.r.value;
    seen.push(part);
    const lost = calls.lostAnswer(part);
    if (lost !== null) return close(it, { kind: "refused", reason: lost, read: seen });
    if (!UNDECIDED.has(part.type)) return { kind: "taken", stream: replay(seen, { it }) };
    alive ||= part.type !== "start";
    return step();
  };
  try {
    return await step();
  } finally {
    clearTimeout(timer);
  }
}
