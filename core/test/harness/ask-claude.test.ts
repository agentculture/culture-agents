/**
 * D5 t4: the Claude Code driver's ask path, with a fake agent replaying the stream parts of the
 * live probe run (test/harness/fixtures/claude-code-question.ndjson, from
 * spikes/d5-ask-path/evidence/claude-question-allow-all-d5.ndjson). The stream ends with
 * `tool-calls` on the question; the answer continues the same turn with `continueStream`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CLAUDE_QUESTION_TIMEOUT_MS, toContinuations } from "../../src/harness/claude-code/agent.js";
import { askParts, type QuestionToolResult } from "../../src/harness/claude-code/ask.js";
import { ClaudeCodeBackend, type AgentLike, type AgentSessionLike } from "../../src/harness/claude-code/backend.js";
import { claudeCodeAnswer, CLAUDE_CODE_ASK_PATH } from "../../src/harness/claude-code/capabilities.js";
import type { StreamPart } from "../../src/harness/claude-code/map.js";
import { AskedCalls, answerTaken } from "../../src/harness/claude-code/taken.js";
import { STEER_WHILE_ASKING } from "../../src/harness/common/asks.js";
import type { TurnEvent, TurnHandle, Workspace } from "../../src/harness/common/types.js";
import { QUESTION_LIMIT_MS } from "../../src/store/questions.js";
import { isStoppedWaiting, type AskedQuestion } from "../../src/worker/driver.js";

const FIXTURES = new URL("../../../test/harness/fixtures/", import.meta.url);
const ANSWER = "ultraviolet-7341";
const CALL_ID = "toolu_019z84NhmzUJbw4XyHqRbK3p";

/** The recorded parts, one list per stream (the first ends on the question). */
function recorded(): StreamPart[][] {
  const lines = readFileSync(new URL("claude-code-question.ndjson", FIXTURES), "utf8").split("\n").filter(Boolean);
  const streams: StreamPart[][] = [];
  for (const line of lines) {
    const { stream, raw } = JSON.parse(line) as { stream: number; raw: StreamPart };
    (streams[stream - 1] ??= []).push(raw);
  }
  return streams;
}

interface Fake {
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

function fakeAgent(streams: StreamPart[][]): Fake {
  const fake: Fake = { agent: null as unknown as AgentLike, continued: [], steers: [], failContinue: 0, throwingStream: -1, silentStream: -1 };
  const session: AgentSessionLike = { experimental_steerTurn: async (text) => void fake.steers.push(text), destroy: async () => undefined };
  let next = 0;
  const play = (abortSignal: AbortSignal) => {
    const index = next++;
    const parts = streams[index] ?? [];
    if (index === fake.silentStream) return { fullStream: silent(abortSignal) };
    return {
      fullStream: (async function* (): AsyncGenerator<StreamPart> {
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
async function* silent(abortSignal: AbortSignal): AsyncGenerator<StreamPart> {
  yield { type: "start" };
  await new Promise((resolve) => abortSignal.addEventListener("abort", resolve, { once: true }));
  yield { type: "abort" };
}

const workspace = { workdir: "/sandbox/work" } as Workspace;

async function start(streams: StreamPart[][], ask = true, answerWaitMs?: number): Promise<{ fake: Fake; turn: TurnHandle; events: TurnEvent[]; questions: () => Promise<AskedQuestion[]> }> {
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

test("the recorded question is raised in the contract's shape, answered once, and the same turn completes", async () => {
  const { fake, turn, questions } = await start(recorded());
  const [question, ...more] = await questions();
  assert.equal(more.length, 0);
  assert.deepEqual(question, {
    ref: `${CALL_ID}#question-1`,
    kind: "question",
    text: "Which colour should I use?",
    choices: [
      { id: "option-1", label: "red", description: 'Write "red" to colour.txt' },
      { id: "option-2", label: "green", description: 'Write "green" to colour.txt' },
    ],
    free_text: true,
    multiple: false,
  });
  assert.equal(fake.continued.length, 0, "nothing is sent before the answer");
  await turn.answer?.(question?.ref ?? "", { answer: ANSWER });
  // The tool result the probe sent, which the live run proved.
  assert.deepEqual(fake.continued, [[{ toolCallId: CALL_ID, toolName: "askUserQuestions", answers: { "question-1": { optionIds: [], freeform: ANSWER } } }]]);
  assert.deepEqual(await turn.outcome, { kind: "completed" });
  await assert.rejects(Promise.resolve(turn.answer?.(question?.ref ?? "", { answer: "again" })), /has ended/);
});

const twoQuestions: StreamPart = {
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

test("two questions in one call become two questions; the turn continues only once both have their answer", async () => {
  const { fake, turn, questions } = await start([[twoQuestions, { type: "finish", finishReason: "tool-calls" }], [{ type: "text-delta", text: "ok" }, { type: "finish", finishReason: "stop" }]]);
  const asked = await questions();
  assert.deepEqual(asked.map((q) => [q.ref, q.text, q.multiple, q.free_text]), [
    ["toolu_two#question-1", "Which colour?", true, true],
    ["toolu_two#question-2", "Name", false, true],
  ]);
  await turn.answer?.("toolu_two#question-2", { answer: "thor" });
  assert.equal(fake.continued.length, 0, "one of two answers does not continue the turn");
  await assert.rejects(turn.steer("hurry"), (err: Error) => err.message === STEER_WHILE_ASKING);
  assert.deepEqual(fake.steers, [], "a steer is not sent while a question waits");
  await turn.answer?.("toolu_two#question-1", { choice_ids: ["option-1", "option-2"], answer: "and blue" });
  assert.deepEqual(fake.continued[0]?.[0]?.answers, {
    "question-2": { optionIds: [], freeform: "thor" },
    "question-1": { optionIds: ["option-1", "option-2"], freeform: "red, green; and blue" },
  });
  assert.deepEqual(await turn.outcome, { kind: "completed", summary: "ok" });
});

test("a second answer to the same question, or an answer to a question never asked, is refused by the driver", async () => {
  const { fake, turn, questions } = await start([[twoQuestions, { type: "finish", finishReason: "tool-calls" }]]);
  await questions();
  await turn.answer?.("toolu_two#question-1", { choice_ids: ["option-2"] });
  await assert.rejects(Promise.resolve(turn.answer?.("toolu_two#question-1", { answer: "twice" })), /already has its answer/);
  await assert.rejects(Promise.resolve(turn.answer?.("toolu_unknown#question-1", { answer: "x" })), /no pending question/);
  assert.equal(fake.continued.length, 0);
  await turn.interrupt();
  assert.deepEqual(await turn.outcome, { kind: "interrupted" });
});

test("a failed continuation leaves the question answerable again, and the retry continues the turn", async () => {
  const { fake, turn, questions } = await start(recorded());
  const [question] = await questions();
  fake.failContinue = 1;
  await assert.rejects(Promise.resolve(turn.answer?.(question?.ref ?? "", { answer: ANSWER })), /could not be passed to Claude Code/);
  await turn.answer?.(question?.ref ?? "", { answer: ANSWER });
  assert.equal(fake.continued.length, 1);
  assert.equal((await turn.outcome).kind, "completed");
});

test("a cancel while a question waits ends the turn interrupted and sends nothing", async () => {
  const { fake, turn, questions } = await start(recorded());
  await questions();
  await turn.interrupt();
  assert.deepEqual(await turn.outcome, { kind: "interrupted" });
  assert.equal(fake.continued.length, 0);
});

test("with the ask path off, the question is only output and the turn fails as before", async () => {
  const { turn, events } = await start(recorded(), false);
  const outcome = await turn.outcome;
  assert.equal(outcome.kind, "failed");
  assert.match(outcome.kind === "failed" ? outcome.error.message : "", /finish reason tool-calls/);
  assert.equal(events.filter((e) => e.type === "question").length, 0);
});

test("a question call with no question fails the turn instead of waiting forever", async () => {
  const empty: StreamPart = { ...twoQuestions, toolCallId: "toolu_empty", input: { questions: [] } };
  const { turn, events } = await start([[empty, { type: "finish", finishReason: "tool-calls" }]]);
  assert.equal((await turn.outcome).kind, "failed");
  assert.ok(events.some((e) => e.type === "error" && /holds no question/.test(e.error.message)));
});

test("the capability follows the driver's constant: supported with its caveats, or unsupported", () => {
  assert.equal(CLAUDE_CODE_ASK_PATH, true);
  const on = claudeCodeAnswer();
  assert.equal(on.supported, true);
  assert.match(on.caveats.join(" "), /docs\/d5\/ask-path-live\.md/);
  assert.match(on.caveats.join(" "), /allow-all/);
  const off = claudeCodeAnswer(false);
  assert.equal(off.supported, false);
  assert.match(off.reason ?? "", /no ask path/);
});

test("the continuation the real agent sends is the tool result the live probe sent", () => {
  const probe = readFileSync(new URL("../../../../spikes/d5-ask-path/evidence/claude-question-allow-all-d5.ndjson", import.meta.url), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { answer?: { toolResultContinuations: unknown[] } })
    .find((line) => line.answer !== undefined);
  const sent = toContinuations([{ toolCallId: CALL_ID, toolName: "askUserQuestions", answers: { "question-1": { optionIds: [], freeform: ANSWER } } }]);
  assert.deepEqual(sent, probe?.answer?.toolResultContinuations);
});

test("a question input given as JSON text is read like an object; ids the model left out are filled in", () => {
  const { parts } = askParts("toolu_x", JSON.stringify({ questions: [{ question: "Why?", options: [{ label: "because" }] }, { question: "Repeated" }] }));
  assert.deepEqual(parts.map((p) => [p.key, p.text, p.choices.map((c) => c.id), p.free_text]), [
    ["question-1", "Why?", ["option-1"], false],
    ["question-2", "Repeated", [], true],
  ]);
  assert.deepEqual(askParts("toolu_y", "not json").parts, []);
  assert.deepEqual(askParts("toolu_z", 7).parts, []);
});

/** Wait, a turn of the event loop at a time, until the condition holds. */
async function until(condition: () => boolean): Promise<void> {
  if (condition()) return;
  await new Promise((r) => setImmediate(r));
  return until(condition);
}

function askOnce(id: string, question: string): StreamPart[] {
  const call: StreamPart = { ...twoQuestions, toolCallId: id, input: { questions: [{ id: "question-1", question, options: [] }] } };
  return [call, { type: "finish", finishReason: "tool-calls" }];
}

test("a continued stream that asks again raises the second question; each answer continues the turn once", async () => {
  const { fake, turn, events } = await start([askOnce("toolu_a", "First?"), askOnce("toolu_b", "Second?"), [{ type: "text-delta", text: "done" }, { type: "finish", finishReason: "stop" }]]);
  const asked = () => events.flatMap((e) => (e.type === "question" ? [e.question] : []));
  await until(() => asked().length === 1);
  assert.equal(asked()[0]?.text, "First?");
  await turn.answer?.("toolu_a#question-1", { answer: "one" });
  await until(() => asked().length === 2);
  assert.deepEqual(asked().map((q) => q.ref), ["toolu_a#question-1", "toolu_b#question-1"]);
  assert.equal(fake.continued.length, 1, "the second question waits for its own answer");
  await turn.answer?.("toolu_b#question-1", { answer: "two" });
  assert.equal(fake.continued.length, 2);
  assert.deepEqual(fake.continued.map((results) => results[0]?.toolCallId), ["toolu_a", "toolu_b"]);
  assert.deepEqual(await turn.outcome, { kind: "completed", summary: "done" });
});

test("a continued stream that throws while it is consumed fails the turn with the stream error and does not hang", async () => {
  const { fake, turn, questions } = await start(recorded());
  fake.throwingStream = 1;
  const [question] = await questions();
  await turn.answer?.(question?.ref ?? "", { answer: ANSWER });
  const outcome = await turn.outcome;
  assert.equal(outcome.kind, "failed");
  assert.match(outcome.kind === "failed" ? outcome.error.message : "", /The Claude Code stream failed: the stream broke/);
});

test("a continued stream that never yields after the answer: the answer is refused, the turn fails saying the harness stopped waiting", async () => {
  const { fake, turn, events, questions } = await start(recorded(), true, 50);
  fake.silentStream = 1;
  const [question] = await questions();
  await assert.rejects(Promise.resolve(turn.answer?.(question?.ref ?? "", { answer: ANSWER })), (err: Error) => isStoppedWaiting(err) && /stopped waiting/.test(err.message));
  assert.equal(fake.continued.length, 1, "the answer was passed once");
  const outcome = await turn.outcome;
  assert.equal(outcome.kind, "failed", "never left running, never reported as interrupted");
  assert.match(outcome.kind === "failed" ? outcome.error.message : "", /Claude Code stopped waiting for the answer to its question/);
  assert.equal(events.filter((e) => e.type === "withdraw").length, 0, "the answered question is withdrawn by the worker, not twice");
});

test("an answer that arrives after the harness gave up is refused, not taken", async () => {
  const { fake, turn, questions } = await start([[twoQuestions, { type: "finish", finishReason: "tool-calls" }]], true, 50);
  fake.silentStream = 1;
  await questions();
  await turn.answer?.("toolu_two#question-2", { answer: "thor" });
  await assert.rejects(Promise.resolve(turn.answer?.("toolu_two#question-1", { answer: "green" })), (err: Error) => isStoppedWaiting(err));
  await assert.rejects(Promise.resolve(turn.answer?.("toolu_two#question-1", { answer: "late" })), /has ended/);
  assert.equal(fake.continued.length, 1, "nothing more is passed to the harness");
});

test("a continued stream that only starts late still continues the turn when its first part comes within the wait", async () => {
  const late: StreamPart[] = [{ type: "start" }, { type: "start-step" }, { type: "text-delta", text: "done" }, { type: "finish", finishReason: "stop" }];
  const { turn, questions } = await start([recorded()[0] ?? [], late], true, 2000);
  const [question] = await questions();
  await turn.answer?.(question?.ref ?? "", { answer: ANSWER });
  assert.deepEqual(await turn.outcome, { kind: "completed", summary: "done" });
});

const HOOK_TIMEOUT = "Error: PreToolUse hook did not respond before its timeout (host client may be unreachable). The tool call was not executed; other configured hooks may not have completed.";
/**
 * What the live driver run saw after Claude Code's own wait had ended, the model had asked again
 * while the host was away and its turn had finished: the harness's error for that second call
 * (one the host never saw), then the model's closing text.
 */
const lostReplay: StreamPart[] = [
  { type: "start" },
  { type: "start-step" },
  { type: "tool-error", toolName: "askUserQuestions", toolCallId: "toolu_asked_again", error: HOOK_TIMEOUT },
  { type: "text-delta", text: "I couldn't ask which colour to use." },
  { type: "finish", finishReason: "stop" },
];

test("a continued stream that replays the harness's own error for the asked call: the answer is refused and the turn fails, never completed", async () => {
  const { turn, questions } = await start([recorded()[0] ?? [], lostReplay], true, 2000);
  const [question] = await questions();
  await assert.rejects(Promise.resolve(turn.answer?.(question?.ref ?? "", { answer: "Green" })), (err: Error) => isStoppedWaiting(err) && /ended the question on its own side \(Error: PreToolUse hook did not respond/.test(err.message));
  const outcome = await turn.outcome;
  assert.equal(outcome.kind, "failed");
  assert.match(outcome.kind === "failed" ? outcome.error.message : "", /never got the answer/);
});

test("an error for the answered call further on in the continued stream fails the turn even though it ends with stop", async () => {
  const later: StreamPart[] = [{ type: "start" }, { type: "start-step" }, { type: "text-delta", text: "thinking" }, ...lostReplay.slice(2)];
  const { turn, questions } = await start([recorded()[0] ?? [], later], true, 2000);
  const [question] = await questions();
  await turn.answer?.(question?.ref ?? "", { answer: "Green" });
  const outcome = await turn.outcome;
  assert.equal(outcome.kind, "failed");
  assert.match(outcome.kind === "failed" ? outcome.error.message : "", /stopped waiting/);
});

async function* parts(list: StreamPart[], end?: Error): AsyncGenerator<StreamPart> {
  yield* list;
  if (end) throw end;
}

async function drain(stream: AsyncIterable<StreamPart>): Promise<string[]> {
  const seen: string[] = [];
  for await (const part of stream) seen.push(part.type);
  return seen;
}

test("answerTaken: an empty stream is taken; a broken one is taken and replays its error; a bridge part with nothing decisive is taken after the wait", async () => {
  const calls = new AskedCalls();
  calls.answer([CALL_ID]);
  const empty = await answerTaken(parts([]), calls, 50);
  assert.equal(empty.kind, "taken");
  const broken = await answerTaken(parts([{ type: "start" }], new Error("the bridge closed")), calls, 50);
  assert.equal(broken.kind, "taken");
  const replayed = drain(broken.kind === "taken" ? broken.stream : parts([]));
  await assert.rejects(replayed, /the bridge closed/);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const slow = (async function* (): AsyncGenerator<StreamPart> {
    yield { type: "start" };
    yield { type: "raw" };
    await gate;
    yield { type: "text-delta", text: "late" };
  })();
  const taken = await answerTaken(slow, calls, 50);
  assert.equal(taken.kind, "taken", "the bridge spoke, so the harness is there");
  release();
  assert.deepEqual(await drain(taken.kind === "taken" ? taken.stream : parts([])), ["start", "raw", "text-delta"], "the part read across the wait is not lost");
  assert.deepEqual(await answerTaken(parts(lostReplay), calls, 50), { kind: "refused", reason: HOOK_TIMEOUT });
});

test("AskedCalls: an error for an answered call or for a question call never seen is lost; a seen, unanswered call's error or another tool's is not", () => {
  const calls = new AskedCalls();
  const error = (toolCallId: string, toolName = "askUserQuestions"): StreamPart => ({ type: "tool-error", toolCallId, toolName, error: "boom" });
  calls.answer(["toolu_answered"]);
  assert.equal(calls.lost(error("toolu_answered")), "boom");
  assert.equal(calls.lost(error("toolu_never_seen")), "boom");
  assert.equal(calls.lost({ type: "tool-call", toolCallId: "toolu_seen", toolName: "askUserQuestions" }), null);
  assert.equal(calls.lost(error("toolu_seen")), null, "a malformed question the host saw fails as the model's own tool error");
  assert.equal(calls.lost(error("toolu_bash", "bash")), null);
});

test("Claude Code holds a question longer than the worker's longest question limit, so the run's own limit comes first", () => {
  // Unset, Claude Code's hook gave up after 10 minutes live (docs/d5/ask-path-live.md, 2026-12-13).
  assert.ok(CLAUDE_QUESTION_TIMEOUT_MS > QUESTION_LIMIT_MS);
  assert.ok(Number.isInteger(CLAUDE_QUESTION_TIMEOUT_MS / 1000), "the adapter passes it to Claude Code in whole seconds");
});
