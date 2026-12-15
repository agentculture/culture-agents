/**
 * The Claude Code driver when a question waits long (docs/d5/ask-path-live.md, "A question that
 * waits long"): Claude Code's own wait for the question may end before the answer comes, and then
 * the answer must be refused and the run fail, never stay running or end completed.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { claudeCodeSettings, CLAUDE_QUESTION_TIMEOUT_MS } from "../../src/harness/claude-code/agent.js";
import type { StreamPart } from "../../src/harness/claude-code/map.js";
import { AskedCalls, answerTaken } from "../../src/harness/claude-code/taken.js";
import { CLAUDE_ANSWER_WAIT_MS } from "../../src/harness/claude-code/turn.js";
import { QUESTION_LIMIT_MS } from "../../src/store/questions.js";
import { isStoppedWaiting } from "../../src/worker/driver.js";
import { STEER_TIMEOUT_MS } from "../../src/worker/spawn.js";
import { ANSWER, CALL_ID, recorded, start, twoQuestions } from "./fake-claude.js";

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

test("a call of two questions after the harness gave up: the first answer is accepted (passed on with the last), the last is refused, nothing more is passed", async () => {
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

test("a continued stream that replays the harness's own error for a question call: the answer is refused, the error line is logged, the turn fails, never completed", async () => {
  const { turn, events, questions } = await start([recorded()[0] ?? [], lostReplay], true, 2000);
  const [question] = await questions();
  await assert.rejects(Promise.resolve(turn.answer?.(question?.ref ?? "", { answer: "Green" })), (err: Error) => isStoppedWaiting(err) && /ended the question on its own side \(Error: PreToolUse hook did not respond/.test(err.message));
  const outcome = await turn.outcome;
  assert.equal(outcome.kind, "failed");
  assert.match(outcome.kind === "failed" ? outcome.error.message : "", /never got the answer/);
  assert.ok(events.some((e) => e.type === "output" && e.data.channel === "tool_result" && e.data.text.includes("PreToolUse hook did not respond")), "the harness's error reaches the run's log");
});

const laterError = (toolCallId: string): StreamPart[] => [
  { type: "start" },
  { type: "start-step" },
  { type: "text-delta", text: "thinking" },
  { type: "tool-error", toolName: "askUserQuestions", toolCallId, error: HOOK_TIMEOUT },
  { type: "finish", finishReason: "stop" },
];

test("an error for the answered call itself further on in the continued stream fails the turn even though it ends with stop", async () => {
  const { turn, questions } = await start([recorded()[0] ?? [], laterError(CALL_ID)], true, 2000);
  const [question] = await questions();
  await turn.answer?.(question?.ref ?? "", { answer: "Green" });
  const outcome = await turn.outcome;
  assert.equal(outcome.kind, "failed");
  assert.match(outcome.kind === "failed" ? outcome.error.message : "", /stopped waiting/);
});

test("after a taken answer, the model's own malformed question call (an error for a call the host never saw) is its failed call, not a lost answer", async () => {
  const malformed: StreamPart = { type: "tool-error", toolName: "askUserQuestions", toolCallId: "toolu_malformed", error: "InputValidationError: questions is required" };
  const goesOn: StreamPart[] = [{ type: "start" }, { type: "start-step" }, { type: "text-delta", text: "Green it is" }, malformed, { type: "text-start" }, { type: "text-delta", text: "asked differently" }, { type: "finish", finishReason: "stop" }];
  const { turn, questions } = await start([recorded()[0] ?? [], goesOn], true, 2000);
  const [question] = await questions();
  await turn.answer?.(question?.ref ?? "", { answer: "Green" });
  assert.deepEqual(await turn.outcome, { kind: "completed", summary: "asked differently" }, "handled as before any answer: the turn goes on as the stream says");
});

test("before any answer, a question call's error with an id the host never saw is the model's own failed call: the turn goes on as the stream says", async () => {
  // Claude Code may refuse an AskUserQuestion before the adapter's hook runs; the adapter then never emitted the call.
  const first: StreamPart[] = [{ type: "start" }, { type: "start-step" }, laterError("toolu_rejected")[3] as StreamPart, { type: "text-delta", text: "asked differently" }, { type: "finish", finishReason: "stop" }];
  const { turn } = await start([first], true, 2000);
  assert.deepEqual(await turn.outcome, { kind: "completed", summary: "asked differently" });
});

test("a cancel while the driver waits for the harness to take an answer: the answer is not taken and the turn ends interrupted", async () => {
  const { fake, turn, questions } = await start(recorded(), true, 10_000);
  fake.silentStream = 1;
  const [question] = await questions();
  const answering = Promise.resolve(turn.answer?.(question?.ref ?? "", { answer: ANSWER }));
  await new Promise((r) => setTimeout(r, 20));
  await turn.interrupt();
  await assert.rejects(answering, /has ended/);
  assert.deepEqual(await turn.outcome, { kind: "interrupted" });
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
  const refused = await answerTaken(parts(lostReplay), calls, 50);
  assert.equal(refused.kind, "refused");
  assert.equal(refused.kind === "refused" ? refused.reason : "", HOOK_TIMEOUT);
});

test("AskedCalls: an error for an answered call is lost; one for a question call never seen is lost only while deciding whether the answer was taken; a seen call's error or another tool's is not", () => {
  const calls = new AskedCalls();
  const error = (toolCallId: string, toolName = "askUserQuestions"): StreamPart => ({ type: "tool-error", toolCallId, toolName, error: "boom" });
  assert.equal(calls.lost(error("toolu_before_any_answer")), null, "no answer passed yet: nothing to lose");
  calls.answer(["toolu_answered"]);
  assert.equal(calls.lost(error("toolu_answered")), "boom");
  assert.equal(calls.lostAnswer(error("toolu_answered")), "boom");
  assert.equal(calls.lostAnswer(error("toolu_never_seen")), "boom", "while the answer is being taken: the model asked again while the host was away");
  assert.equal(calls.lost(error("toolu_never_seen")), null, "for the rest of the turn: the model's own failed call");
  assert.equal(calls.lost({ type: "tool-call", toolCallId: "toolu_seen", toolName: "askUserQuestions" }), null);
  assert.equal(calls.lostAnswer(error("toolu_seen")), null, "a malformed question the host saw fails as the model's own tool error");
  assert.equal(calls.lostAnswer(error("toolu_bash", "bash")), null);
});

test("the real factory's adapter settings hold a question longer than the worker's longest question limit, so the run's own limit comes first", () => {
  // Unset, Claude Code's hook gave up after 10 minutes live (docs/d5/ask-path-live.md, 2026-12-13).
  const settings = claudeCodeSettings();
  assert.equal(settings.questionTimeoutMs, CLAUDE_QUESTION_TIMEOUT_MS);
  assert.deepEqual(settings.auth, {}, "no host credential is forwarded");
  assert.ok(CLAUDE_QUESTION_TIMEOUT_MS > QUESTION_LIMIT_MS);
  assert.ok(Number.isInteger(CLAUDE_QUESTION_TIMEOUT_MS / 1000), "the adapter passes it to Claude Code in whole seconds");
});

test("the driver decides whether the harness took an answer well inside the core's wait for the worker's reply", () => {
  // Otherwise the caller hears the core's `unavailable` at 8 s and never the worker's `conflict`.
  assert.ok(CLAUDE_ANSWER_WAIT_MS + 3000 <= STEER_TIMEOUT_MS, `${CLAUDE_ANSWER_WAIT_MS} ms leaves 3 s of the core's ${STEER_TIMEOUT_MS} ms`);
});
