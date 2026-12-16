/**
 * The fake Claude Code agent of the ask-path tests: it replays the stream parts of the live probe
 * run (test/harness/fixtures/claude-code-question.ndjson, from
 * spikes/d5-ask-path/evidence/claude-question-allow-all-d5.ndjson), and can fail a continuation,
 * break a stream, or go silent after an answer (what a harness that stopped waiting shows).
 */
import { readFileSync } from "node:fs";

import type { QuestionToolResult } from "../../src/harness/claude-code/ask.js";
import { ClaudeCodeBackend, type AgentLike, type AgentSessionLike } from "../../src/harness/claude-code/backend.js";
import type { StreamPart } from "../../src/harness/claude-code/map.js";
import type { TurnEvent, TurnHandle, Workspace } from "../../src/harness/common/types.js";
import type { AskedQuestion } from "../../src/worker/driver.js";

const FIXTURES = new URL("../../../test/harness/fixtures/", import.meta.url);
export const ANSWER = "ultraviolet-7341";
export const CALL_ID = "toolu_019z84NhmzUJbw4XyHqRbK3p";

/** The recorded parts, one list per stream (the first ends on the question). */
export function recorded(): StreamPart[][] {
  const lines = readFileSync(new URL("claude-code-question.ndjson", FIXTURES), "utf8").split("\n").filter(Boolean);
  const streams: StreamPart[][] = [];
  for (const line of lines) {
    const { stream, raw } = JSON.parse(line) as { stream: number; raw: StreamPart };
    const bucket = streams[stream - 1] ?? [];
    streams[stream - 1] = bucket;
    bucket.push(raw);
  }
  return streams;
}

export interface Fake {
  agent: AgentLike;
  continued: QuestionToolResult[][];
  steers: string[];
  /** continueStream calls to fail before one succeeds. */
  failContinue: number;
  /** The index of a stream (0 is the first) that throws once its parts are consumed; -1 for none. */
  throwingStream: number;
  /** The index of a stream that yields only the AI SDK's own `start` and then nothing until aborted (the harness stopped waiting); -1 for none. */
  silentStream: number;
}

export function fakeAgent(streams: StreamPart[][]): Fake {
  const fake: Fake = { agent: null as unknown as AgentLike, continued: [], steers: [], failContinue: 0, throwingStream: -1, silentStream: -1 };
  const session: AgentSessionLike = { experimental_steerTurn: (text) => {
      fake.steers.push(text);
      return Promise.resolve();
    },
    destroy: () => Promise.resolve(), };
  let next = 0;
  const play = (abortSignal: AbortSignal) => {
    const index = next++;
    const parts = streams[index] ?? [];
    if (index === fake.silentStream) return { fullStream: silent(abortSignal) };
    return {
      fullStream: (async function* (): AsyncGenerator<StreamPart> {
        await Promise.resolve(); // one turn of the event loop, as a real stream has before its first part
        for (const part of parts) {
          if (abortSignal.aborted) {
            yield { type: "abort" };
            return;
          }
          yield part;
        }
        if (index === fake.throwingStream) throw new Error("the stream broke");
      })(),
    };
  };
  fake.agent = {
    createSession: async () => session,
    stream: async ({ abortSignal }) => play(abortSignal),
    continueStream: async ({ toolResults, abortSignal }) => {
      if (fake.failContinue > 0) {
        fake.failContinue -= 1;
        throw new Error("the bridge refused the continuation");
      }
      fake.continued.push(toolResults);
      return play(abortSignal);
    },
  };
  return fake;
}

/** A continued stream as seen live after a 46-minute wait: the AI SDK's `start`, then nothing until the turn is aborted. */
export async function* silent(abortSignal: AbortSignal): AsyncGenerator<StreamPart> {
  yield { type: "start" };
  await new Promise((resolve) => abortSignal.addEventListener("abort", resolve, { once: true }));
  yield { type: "abort" };
}

const workspace = { workdir: "/sandbox/work" } as Workspace;

export async function start(streams: StreamPart[][], ask = true, answerWaitMs?: number): Promise<{ fake: Fake; turn: TurnHandle; events: TurnEvent[]; questions: () => Promise<AskedQuestion[]> }> {
  const fake = fakeAgent(streams);
  const backend = new ClaudeCodeBackend("thor-a.run.01ABC", "haiku", () => fake.agent, undefined, 1000, ask, answerWaitMs);
  const session = await backend.open(workspace, new AbortController().signal, () => undefined);
  const turn = await session.startTurn("ask me");
  const events: TurnEvent[] = [];
  let seen!: () => void;
  const raised = new Promise<void>((resolve) => (seen = resolve));
  void (async () => {
    for await (const e of turn.events) {
      events.push(e);
      if (e.type === "question") seen();
    }
  })();
  const questions = async () => {
    await raised;
    await new Promise((r) => setImmediate(r));
    return events.flatMap((e) => (e.type === "question" ? [e.question] : []));
  };
  return { fake, turn, events, questions };
}

export const twoQuestions: StreamPart = {
  type: "tool-call",
  toolName: "askUserQuestions",
  toolCallId: "toolu_two",
  providerExecuted: false,
  input: {
    allowPartialAnswers: true,
    questions: [
      { id: "question-1", question: "Which colour?", options: [{ id: "option-1", label: "red" }, { id: "option-2", label: "green" }], allowMultiple: true, allowFreeForm: true },
      { id: "question-2", question: "", header: "Name", options: [] },
    ],
  },
};


/** Wait, a turn of the event loop at a time, until the condition holds. */
export async function until(condition: () => boolean): Promise<void> {
  if (condition()) return;
  await new Promise((r) => setImmediate(r));
  return until(condition);
}

export function askOnce(id: string, question: string): StreamPart[] {
  const call: StreamPart = { ...twoQuestions, toolCallId: id, input: { questions: [{ id: "question-1", question, options: [] }] } };
  return [call, { type: "finish", finishReason: "tool-calls" }];
}
