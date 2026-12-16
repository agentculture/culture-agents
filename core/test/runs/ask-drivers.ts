/**
 * Driver module for the D5 t4 restart tests: the real Claude Code and OpenCode drivers' code (their
 * backend, turn loop, question mapping and capability document) over the stub's host temp clone,
 * with the harness itself replaced by a fake. Claude Code: a fake agent that replays the parts of
 * the live probe run. OpenCode: the fake server in this worker process, raising the live run's form.
 * Either fake writes the answer it received to `colour.txt`, so the run's branch shows what was delivered.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";

import type { Capabilities } from "../../src/contract/index.js";
import { ClaudeCodeBackend, type AgentLike } from "../../src/harness/claude-code/backend.js";
import { claudeCodeAnswer, claudeCodeCore, CLAUDE_CODE_ASK_PATH, CLAUDE_CODE_TRANSPORT } from "../../src/harness/claude-code/capabilities.js";
import type { StreamPart } from "../../src/harness/claude-code/map.js";
import { capabilityDocument } from "../../src/harness/common/capabilities.js";
import { guardDriver } from "../../src/harness/common/guard.js";
import { RunDriver } from "../../src/harness/common/run-driver.js";
import type { HarnessBackend, HarnessSession, Sink, Workspace } from "../../src/harness/common/types.js";
import { OpenCodeClient, type FormInfo, type V2Event } from "../../src/harness/opencode/client.js";
import { openCodeAnswer, openCodeCore, OPENCODE_ASK_PATH, OPENCODE_TRANSPORT } from "../../src/harness/opencode/capabilities.js";
import { startOpenCodeTurn } from "../../src/harness/opencode/turn.js";
import { StubWorkspaceFactory } from "../../src/harness/stub/workspace.js";
import type { Driver, DriverContext } from "../../src/worker/driver.js";
import { FakeOpenCode } from "../harness/fake-opencode.js";

export type AskKind = "claude-code" | "opencode";

export interface AskDriverOptions {
  kind: AskKind;
  /**
   * Claude Code only, after the answer: `silent`, the harness stopped waiting (the AI SDK's own
   * `start`, then nothing, as seen live); `slow`, it takes the answer after `SLOW_MS`, inside the
   * driver's wait; `silent-two`, the model asks one call of two questions and the harness has
   * stopped waiting by the time both have their answers. Default: the live run's continuation at once.
   */
  continuation?: "silent" | "slow" | "silent-two";
  ref: string;
  identity: { name: string; email: string };
}

const FIXTURES = new URL("../../../test/harness/fixtures/", import.meta.url);
const fixture = <T>(name: string): T[] =>
  readFileSync(new URL(name, FIXTURES), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as T);

/** The capability document the real driver of `kind` reports (the same functions as its index.ts). */
export function askCapabilities(kind: AskKind, harness: string): Capabilities {
  const base = { harness, available: true, version: "test" };
  return kind === "claude-code"
    ? capabilityDocument({ ...base, transport: CLAUDE_CODE_TRANSPORT, core: claudeCodeCore(), answer: claudeCodeAnswer() })
    : capabilityDocument({ ...base, transport: OPENCODE_TRANSPORT, core: openCodeCore(), answer: openCodeAnswer() });
}

/** How long the `slow` harness stays undecided after an answer: inside CLAUDE_ANSWER_WAIT_MS (5 s). */
export const SLOW_MS = 3000;

/** A continued stream that says nothing past the AI SDK's own `start` until the turn is aborted. */
async function* silentStream(signal: AbortSignal): AsyncGenerator<StreamPart> {
  yield { type: "start" };
  await new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }));
  yield { type: "abort" };
}

/** The live run's question call with a second question after the first: one call of two questions. */
function withSecondQuestion(part: StreamPart): StreamPart {
  if (part.type !== "tool-call" || part.toolName !== "askUserQuestions") return part;
  const input = part.input as { questions: unknown[] };
  const second = { id: "question-2", question: "Which file should it go in?", header: "File", options: [] };
  return { ...part, input: { ...input, questions: [...input.questions, second] } };
}

/** A fake agent playing the live run's two streams; the continuation writes the answer it carries. */
function replayAgent(workdir: string, continuation?: AskDriverOptions["continuation"]): AgentLike {
  const two = continuation === "silent-two";
  const streams: StreamPart[][] = [];
  for (const { stream, raw } of fixture<{ stream: number; raw: StreamPart }>("claude-code-question.ndjson")) {
    const bucket = streams[stream - 1] ?? [];
    streams[stream - 1] = bucket;
    bucket.push(two ? withSecondQuestion(raw) : raw);
  }
  const play = (parts: StreamPart[], signal: AbortSignal) => ({
    fullStream: Readable.from((function* (): Generator<StreamPart> {
      for (const part of parts) {
        if (signal.aborted) {
          yield { type: "abort" };
          return;
        }
        yield part;
      }
    })()),
  });
  return {
    createSession: async () => ({ experimental_steerTurn: async () => undefined, destroy: async () => undefined }),
    stream: async ({ abortSignal }) => play(streams[0] ?? [], abortSignal),
    continueStream: async ({ toolResults, abortSignal }) => {
      if (continuation === "silent" || two) return { fullStream: silentStream(abortSignal) };
      if (continuation === "slow") await new Promise((r) => setTimeout(r, SLOW_MS));
      const answer = Object.values(toolResults[0]?.answers ?? {})[0];
      writeFileSync(join(workdir, "colour.txt"), `${answer?.freeform ?? answer?.optionIds.join(",") ?? ""}\n`);
      return play(streams[1] ?? [], abortSignal);
    },
  };
}

/** OpenCode's turn against the fake server, which raises the live run's form after the prompt. */
class FakeServerBackend implements HarnessBackend<Workspace> {
  async open(workspace: Workspace, _signal: AbortSignal, sink: Sink): Promise<HarnessSession> {
    const server = new FakeOpenCode();
    const client = new OpenCodeClient(await server.listen(), server.password);
    const created = fixture<{ raw: V2Event }>("opencode-v2-question.ndjson").find((l) => l.raw.type === "form.created");
    const form = { ...(created?.raw.data?.["form"] as FormInfo), sessionID: server.sessionId };
    server.onPrompt = () => setTimeout(() => server.addForm(form), 50);
    server.onReply = (_id, answer) => {
      writeFileSync(join(workspace.workdir, "colour.txt"), `${String(answer["q0"])}\n`);
      server.finish("succeeded");
    };
    const closer = new AbortController();
    return {
      startTurn: (task) => startOpenCodeTurn(client, server.sessionId, task, closer.signal, sink, { ask: OPENCODE_ASK_PATH, pollMs: 50 }),
      close: async () => {
        closer.abort();
        await server.close();
      },
    };
  }
}

export function createDriver(context: DriverContext): Driver {
  const options = context.options as AskDriverOptions;
  const run = context.run;
  const workspaces = new StubWorkspaceFactory(run.id, run.repo, { ref: run.base_commit ?? options.ref, identity: options.identity });
  const backend: HarnessBackend<Workspace> =
    options.kind === "claude-code"
      ? new ClaudeCodeBackend<Workspace>(run.id, "haiku", ({ workspace }) => replayAgent(workspace.workdir, options.continuation), undefined, 1000, CLAUDE_CODE_ASK_PATH)
      : new FakeServerBackend();
  const driver = new RunDriver(workspaces, backend, { task: run.task, commitMessage: `run ${run.id}: changes by ${options.kind}`, processSettleMs: 0 });
  return guardDriver(driver, askCapabilities(options.kind, run.harness));
}
