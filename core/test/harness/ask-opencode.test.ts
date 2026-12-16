/**
 * D5 t4: the OpenCode driver's ask path against the fake server, replaying the form of the live
 * probe run (test/harness/fixtures/opencode-v2-question.ndjson, from
 * spikes/d5-ask-path/evidence/opencode-question-d5.ndjson). The form becomes questions; the last
 * answer posts the form's reply; the same execution then ends on the session authority.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, type TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { STEER_WHILE_ASKING } from "../../src/harness/common/asks.js";
import type { TurnEvent } from "../../src/harness/common/types.js";
import { OpenCodeClient, type FormInfo, type V2Event } from "../../src/harness/opencode/client.js";
import { openCodeAnswer, OPENCODE_ASK_PATH } from "../../src/harness/opencode/capabilities.js";
import { startOpenCodeTurn } from "../../src/harness/opencode/turn.js";
import { isStoppedWaiting, type AskedQuestion } from "../../src/worker/driver.js";
import { FakeOpenCode } from "./fake-opencode.js";

const FIXTURES = new URL("../../../test/harness/fixtures/", import.meta.url);
const ANSWER = "ultraviolet-7341";
const timing = { pollMs: 20, drainMs: 30, connectMs: 2000, maxFailures: 3, ask: true };

/** The form the live run's server raised, moved to the fake server's session. */
function recordedForm(sessionId: string): FormInfo {
  const events = readFileSync(new URL("opencode-v2-question.ndjson", FIXTURES), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => (JSON.parse(line) as { raw: V2Event }).raw);
  const created = events.find((e) => e.type === "form.created");
  return { ...(created?.data?.["form"] as FormInfo), sessionID: sessionId };
}

async function setup(t: TestContext, ask = true) {
  const server = new FakeOpenCode();
  const base = await server.listen();
  const closer = new AbortController();
  t.after(async () => {
    closer.abort();
    await server.close();
  });
  const client = new OpenCodeClient(base, server.password);
  const turn = await startOpenCodeTurn(client, server.sessionId, "ask me", closer.signal, () => undefined, { ...timing, ask });
  const events: TurnEvent[] = [];
  void (async () => {
    for await (const e of turn.events) events.push(e);
  })();
  const questions = async (count = 1): Promise<AskedQuestion[]> => {
    for (let i = 0; i < 100 && events.filter((e) => e.type === "question").length < count; i++) await delay(10);
    return events.flatMap((e) => (e.type === "question" ? [e.question] : []));
  };
  return { server, turn, events, questions };
}

const diagnostics = (events: TurnEvent[]) => events.flatMap((e) => (e.type === "output" && e.data.channel === "diagnostic" ? [e.data.text] : []));

test("the recorded form is raised in the contract's shape, answered once by its reply route, and the same execution completes", async (t) => {
  const { server, turn, questions } = await setup(t);
  const form = recordedForm(server.sessionId);
  server.onReply = () => server.finish("succeeded");
  server.addForm(form);
  const [question, ...more] = await questions();
  assert.equal(more.length, 0);
  assert.deepEqual(question, {
    ref: `${form.id}#q0`,
    kind: "question",
    text: "Which colour should I use?",
    choices: [
      { id: "c1", label: "red", description: "Use red" },
      { id: "c2", label: "green", description: "Use green" },
    ],
    free_text: true,
    multiple: false,
  });
  await delay(60);
  assert.equal(server.replies.length, 0, "the execution holds while nothing is answered");
  await turn.answer?.(question?.ref ?? "", { answer: ANSWER });
  // The reply the probe sent, which the live run proved.
  assert.deepEqual(server.replies, [{ formId: form.id, answer: { q0: ANSWER } }]);
  assert.equal((await turn.outcome).kind, "completed");
  await assert.rejects(Promise.resolve(turn.answer?.(question?.ref ?? "", { answer: "again" })), /has ended/);
});

test("a form the stream missed is read from the form list when the stream reconnects", async (t) => {
  const { server, turn, questions } = await setup(t);
  await delay(50);
  server.dropStreams();
  server.addForm(recordedForm(server.sessionId), false);
  const [question] = await questions();
  assert.equal(question?.text, "Which colour should I use?");
  await turn.answer?.(question?.ref ?? "", { choice_ids: ["c2"] });
  assert.deepEqual(server.replies[0]?.answer, { q0: "green" });
  server.finish("succeeded");
  assert.equal((await turn.outcome).kind, "completed");
});

const twoFields: FormInfo = {
  id: "frm_two",
  title: "Questions",
  metadata: { kind: "question" },
  fields: [
    { key: "q0", title: "Checks", description: "Pick previews", type: "multiselect", options: [{ value: "Diff", label: "Diff" }, { value: "Card", label: "Card" }], custom: true },
    { key: "q1", title: "Name", type: "string" },
    { key: "q2", title: "Size", type: "string", options: [{ value: "s", label: "small" }] },
  ],
};

test("several fields become several questions; the reply is sent once every field has its answer", async (t) => {
  const { server, turn, questions } = await setup(t);
  server.addForm({ ...twoFields, sessionID: server.sessionId });
  const asked = await questions(3);
  assert.deepEqual(asked.map((q) => [q.ref, q.text, q.multiple, q.free_text]), [
    ["frm_two#q0", "Pick previews", true, true],
    ["frm_two#q1", "Name", false, true],
    ["frm_two#q2", "Size", false, false],
  ]);
  await turn.answer?.("frm_two#q1", { answer: "thor" });
  await turn.answer?.("frm_two#q2", { choice_ids: ["c1"] });
  assert.equal(server.replies.length, 0, "two of three answers send nothing");
  await assert.rejects(turn.steer("hurry"), (err: Error) => err.message === STEER_WHILE_ASKING);
  assert.equal(server.prompts.length, 1, "the steer was not posted");
  await assert.rejects(Promise.resolve(turn.answer?.("frm_two#q1", { answer: "twice" })), /already has its answer/);
  await turn.answer?.("frm_two#q0", { choice_ids: ["c1", "c2"], answer: "Table" });
  assert.deepEqual(server.replies[0]?.answer, { q0: ["Diff", "Card", "Table"], q1: "thor", q2: "s" });
  server.finish("succeeded");
  await turn.outcome;
});

test("a form cancelled on the server withdraws its unanswered questions", async (t) => {
  const { server, turn, events, questions } = await setup(t);
  server.addForm({ ...twoFields, sessionID: server.sessionId });
  await questions(3);
  await turn.answer?.("frm_two#q1", { answer: "thor" });
  server.emit("form.cancelled", { id: "frm_two" });
  for (let i = 0; i < 50 && !events.some((e) => e.type === "withdraw"); i++) await delay(10);
  assert.deepEqual(events.flatMap((e) => (e.type === "withdraw" ? [e.ref] : [])), ["frm_two#q0", "frm_two#q2"]);
  await assert.rejects(Promise.resolve(turn.answer?.("frm_two#q0", { answer: "late" })), /no pending question/);
  server.finish("succeeded");
  await turn.outcome;
});

test("a failed reply leaves the question answerable again", async (t) => {
  const { server, turn, questions } = await setup(t);
  server.addForm(recordedForm(server.sessionId));
  const [question] = await questions();
  server.failReplies = 1;
  await assert.rejects(Promise.resolve(turn.answer?.(question?.ref ?? "", { answer: ANSWER })), /returned 500/);
  await turn.answer?.(question?.ref ?? "", { answer: ANSWER });
  assert.equal(server.replies.length, 1);
  server.finish("succeeded");
  await turn.outcome;
});

test("a form the server no longer holds (it stopped waiting, unannounced): the answer is refused, not offered again", async (t) => {
  const { server, turn, questions } = await setup(t);
  const form = recordedForm(server.sessionId);
  server.addForm(form);
  const [question] = await questions();
  server.forms.splice(0, server.forms.length); // gone on the server, with no form.cancelled on the stream
  await assert.rejects(Promise.resolve(turn.answer?.(question?.ref ?? "", { answer: ANSWER })), (err: Error) => isStoppedWaiting(err) && /no longer holds/.test(err.message));
  await assert.rejects(Promise.resolve(turn.answer?.(question?.ref ?? "", { answer: "late" })), /no pending question/);
  assert.equal(server.replies.length, 0);
  server.finish("failed");
  assert.equal((await turn.outcome).kind, "failed", "the execution ends as the session authority says");
});

test("a 404 for a form the server still lists is a failed delivery: the answer can be sent again", async (t) => {
  const { server, turn, questions } = await setup(t);
  server.addForm(recordedForm(server.sessionId));
  const [question] = await questions();
  server.notFoundReplies = 1;
  await assert.rejects(Promise.resolve(turn.answer?.(question?.ref ?? "", { answer: ANSWER })), (err: Error) => !isStoppedWaiting(err) && /returned 404/.test(err.message));
  server.onReply = () => server.finish("succeeded");
  await turn.answer?.(question?.ref ?? "", { answer: ANSWER });
  assert.equal(server.replies.length, 1);
  assert.equal((await turn.outcome).kind, "completed");
});

const refusal = async (answering: Promise<void> | undefined): Promise<Error> => {
  try {
    await answering;
  } catch (err) {
    return err as Error;
  }
  throw new Error("the answer was taken");
};

test("a plain 404 for a form no longer listed, with no earlier attempt: the answer is refused as not taken", async (t) => {
  const { server, turn, questions } = await setup(t);
  server.addForm(recordedForm(server.sessionId));
  const [question] = await questions();
  server.forms.splice(0, server.forms.length);
  const err = await refusal(turn.answer?.(question?.ref ?? "", { answer: ANSWER }));
  assert.ok(isStoppedWaiting(err));
  assert.match(err.message, /stopped waiting for the answer, which was not taken/);
  server.finish("failed");
  await turn.outcome;
});

test("an earlier reply attempt that failed, then a 404 for a form no longer listed: refused, saying the earlier attempt may have been taken, never that it was not", async (t) => {
  const { server, turn, questions } = await setup(t);
  server.addForm(recordedForm(server.sessionId));
  const [question] = await questions();
  server.failReplies = 1;
  await assert.rejects(Promise.resolve(turn.answer?.(question?.ref ?? "", { answer: ANSWER })), /returned 500/);
  server.forms.splice(0, server.forms.length); // gone: perhaps the first reply was taken, and the stream missed its form.replied
  const err = await refusal(turn.answer?.(question?.ref ?? "", { answer: ANSWER }));
  assert.ok(isStoppedWaiting(err), "the question is withdrawn all the same");
  assert.match(err.message, /may have been taken/);
  assert.doesNotMatch(err.message, /not taken/);
  server.finish("failed");
  await turn.outcome;
});

test("a 404 whose form list then cannot be read: the question stays pending and the caller hears a retryable delivery error", async (t) => {
  const { server, turn, questions } = await setup(t);
  server.addForm(recordedForm(server.sessionId));
  const [question] = await questions();
  server.notFoundReplies = 1;
  server.failFormLists = 1;
  const err = await refusal(turn.answer?.(question?.ref ?? "", { answer: ANSWER }));
  assert.equal(isStoppedWaiting(err), false, "not withdrawn: the worker answers unavailable, retryable");
  assert.match(err.message, /returned 404/);
  server.onReply = () => server.finish("succeeded");
  await turn.answer?.(question?.ref ?? "", { answer: ANSWER });
  assert.equal(server.replies.length, 1, "the question was still pending, and the answer sent again is taken");
  assert.equal((await turn.outcome).kind, "completed");
});

test("a cancel while a question waits interrupts the execution and sends no reply", async (t) => {
  const { server, turn, questions } = await setup(t);
  server.addForm(recordedForm(server.sessionId));
  await questions();
  await turn.interrupt();
  assert.deepEqual(await turn.outcome, { kind: "interrupted" });
  assert.equal(server.replies.length, 0);
});

test("a form that is not a question is reported, not raised", async (t) => {
  const { server, turn, events } = await setup(t);
  server.addForm({ id: "frm_mcp", sessionID: server.sessionId, title: "MCP", metadata: { kind: "mcp" }, fields: [{ key: "authorization", type: "external", url: "http://127.0.0.1/x" }] });
  for (let i = 0; i < 50 && diagnostics(events).length === 0; i++) await delay(10);
  assert.match(diagnostics(events).join(" "), /not a question/);
  assert.equal(events.filter((e) => e.type === "question").length, 0);
  server.finish("succeeded");
  await turn.outcome;
});

test("with the ask path off, a form is not raised and the turn has no answer", async (t) => {
  const { server, turn, events } = await setup(t, false);
  assert.equal(turn.answer, undefined);
  server.addForm(recordedForm(server.sessionId));
  await delay(80);
  assert.equal(events.filter((e) => e.type === "question").length, 0);
  server.finish("succeeded");
  await turn.outcome;
});

test("the capability follows the driver's constant: supported with its caveats, or unsupported", () => {
  assert.equal(OPENCODE_ASK_PATH, true);
  const on = openCodeAnswer();
  assert.equal(on.supported, true);
  assert.match(on.caveats.join(" "), /docs\/d5\/ask-path-live\.md/);
  const off = openCodeAnswer(false);
  assert.equal(off.supported, false);
  assert.match(off.reason ?? "", /no ask path/);
});
