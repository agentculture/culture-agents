/**
 * The agent's final message (contract 4.2, README "The final message in a run's result"): the text
 * after the run's last tool output, read from the run's events. The rule over synthetic logs, then
 * over what the two real drivers emit for recorded live streams: the Claude Code mapper, and the
 * OpenCode turn fed the recorded v2 event stream through a fake server, which shows its text and
 * tool outputs reach the run in the order the agent produced them.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, type TestContext } from "node:test";

import type { OutputData, RunEvent } from "../../src/contract/index.js";
import { ClaudePartMapper, type StreamPart } from "../../src/harness/claude-code/map.js";
import type { TurnEvent } from "../../src/harness/common/types.js";
import { OpenCodeClient, type V2Event } from "../../src/harness/opencode/client.js";
import { startOpenCodeTurn } from "../../src/harness/opencode/turn.js";
import { finalMessageOf } from "../../src/runs/scan.js";
import { FakeOpenCode } from "../harness/fake-opencode.js";

const FIXTURES = new URL("../../../test/harness/fixtures/", import.meta.url);
const load = <T>(name: string): T[] =>
  readFileSync(new URL(name, FIXTURES), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => (JSON.parse(line) as { raw: T }).raw);

const RUN = "thor-culture-agents.run.01JDQ5V7M2K8X9Y0Z1A2B3C4D5";
let cursor = 0;
const event = (kind: RunEvent["kind"], data: unknown): RunEvent => ({ run_id: RUN, cursor: ++cursor, time: "2026-12-09T10:00:00Z", kind, data }) as RunEvent;
const text = (t: string) => event("run.output", { channel: "text", text: t });
const call = () => event("run.output", { channel: "tool_call", text: "{}", tool: "write" });
const result = (t = "ok") => event("run.output", { channel: "tool_result", text: t, tool: "write" });
const steer = () => event("run.control", { action: "steer", message: "go on" });
/** The run events the worker appends for a driver's turn events, in the same order. */
const asRunEvents = (events: TurnEvent[]): RunEvent[] => events.flatMap((e) => (e.type === "output" ? [event("run.output", e.data)] : []));

test("a run that used no tool: its final message is all its text, joined in order", () => {
  assert.equal(finalMessageOf([text("Hello, "), text("world.")]), "Hello, world.");
});

test("the final message is the text after the run's last tool output, joined in order", () => {
  const log = [text("I will write it.\n"), call(), result(), text("Wrote a.txt. "), call(), result(), text("All "), text("done.")];
  assert.equal(finalMessageOf(log), "All done.");
});

test("a run with no text after its last tool output has none", () => {
  assert.equal(finalMessageOf([text("I will write it."), call(), result()]), undefined);
});

test("a run with no text at all has none", () => {
  assert.equal(finalMessageOf([]), undefined);
  assert.equal(finalMessageOf([call(), result(), event("run.output", { channel: "diagnostic", text: "a notice" })]), undefined);
});

test("text of only white space after the last tool output is none, not a message", () => {
  assert.equal(finalMessageOf([text("Working."), call(), result(), text("\n"), text("  ")]), undefined);
});

test("reasoning and diagnostics are not text: they neither count nor end the final message", () => {
  const log = [call(), result(), text("Done"), event("run.output", { channel: "reasoning", text: "thinking" }), event("run.output", { channel: "diagnostic", text: "notice" }), text(".")];
  assert.equal(finalMessageOf(log), "Done.");
});

test("a tool call alone does not end the text before it: only a tool output does", () => {
  // OpenCode flushes the last delta of a text block after the tool call it preceded (see below).
  assert.equal(finalMessageOf([text("Running it"), call(), text("\n")]), "Running it\n");
  assert.equal(finalMessageOf([text("Running it"), call(), text("\n"), result(), text("done")]), "done");
});

test("a steer lands in the running turn: text on both sides of it counts when no tool output comes after", () => {
  assert.equal(finalMessageOf([call(), result(), text("First answer. "), steer(), text("Second answer.")]), "First answer. Second answer.");
  assert.equal(finalMessageOf([text("First answer. "), steer(), call(), result(), text("Second answer.")]), "Second answer.");
});

test("an error tool output is a tool output", () => {
  assert.equal(finalMessageOf([text("Trying"), call(), event("run.output", { channel: "tool_result", text: "error: denied", extension: { error: true } })]), undefined);
});

test("claude code (recorded steer stream): the final message is the text after its last tool result", () => {
  const parts = load<StreamPart>("claude-code-steer.ndjson");
  const mapper = new ClaudePartMapper();
  const events = asRunEvents(parts.flatMap((p) => mapper.map(p)));
  const lastResult = parts.map((p) => p.type).lastIndexOf("tool-result");
  assert.ok(lastResult > 0);
  const expected = parts.slice(lastResult).filter((p) => p.type === "text-delta").map((p) => p.text).join("");
  assert.match(expected, /created STEERED\.txt/);
  assert.equal(finalMessageOf(events), expected);
});

const CHANNEL_OF: Record<string, OutputData["channel"]> = {
  "session.text.delta": "text",
  "session.tool.called": "tool_call",
  "session.tool.success": "tool_result",
  "session.tool.failed": "tool_result",
};

/** Consecutive equal channels as one, so the sequence reads as text, call, result, ... */
const collapse = (channels: string[]): string[] => channels.filter((c, i) => c !== channels[i - 1]);

async function openCodeTurn(t: TestContext) {
  const server = new FakeOpenCode();
  const base = await server.listen();
  const closer = new AbortController();
  t.after(async () => {
    closer.abort();
    await server.close();
  });
  const timing = { pollMs: 20, drainMs: 30, connectMs: 2000, maxFailures: 3 };
  const turn = await startOpenCodeTurn(new OpenCodeClient(base, server.password), server.sessionId, "do it", closer.signal, () => undefined, timing);
  const events: TurnEvent[] = [];
  const pumped = (async () => {
    for await (const e of turn.events) events.push(e);
  })();
  return { server, turn, events, pumped };
}

test("opencode (recorded steer stream through the driver): text and tool outputs arrive in the order the server sent them", async (t) => {
  const recorded = load<V2Event>("opencode-v2-steer.ndjson");
  const { server, turn, events, pumped } = await openCodeTurn(t);
  for (const raw of recorded) {
    const data = { ...raw.data };
    delete data["sessionID"]; // the fake server names its own session
    server.emit(raw.type, data);
  }
  server.finish("succeeded");
  assert.equal((await turn.outcome).kind, "completed");
  await pumped;

  const run = asRunEvents(events);
  const stored = run.map((e) => (e.data as OutputData).channel).filter((c) => c === "text" || c === "tool_call" || c === "tool_result");
  const sent = recorded.flatMap((e) => (CHANNEL_OF[e.type] && (e.type !== "session.text.delta" || e.data?.["delta"]) ? [CHANNEL_OF[e.type] as string] : []));
  assert.deepEqual(stored, sent, "every text and tool event reaches the run in the server's order");
  // The server sends the last delta of a text block after the tool call that followed it, but always
  // before that tool's output: the tool output, not the call, is where the final message starts.
  assert.deepEqual(collapse(stored).slice(0, 4), ["text", "tool_call", "text", "tool_result"]);
  assert.equal(collapse(stored).at(-1), "text");
  assert.equal(finalMessageOf(run), "done");
});
