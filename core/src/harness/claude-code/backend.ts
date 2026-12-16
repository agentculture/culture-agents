/**
 * Claude Code through the AI SDK `HarnessAgent`: one session per run, one turn per run. Steer is
 * the adapter's `submitUserMessage` (via `experimental_steerTurn`); interrupt aborts the turn's
 * signal; a question is answered into the same turn with `continueStream` (turn.ts). The agent is
 * created by an injectable factory so the sequencing can be tested without the AI SDK; the real
 * factory is in `agent.ts`.
 */
import { withTimeout } from "../../sandbox/timeout.js";
import { errorMessage } from "../common/queue.js";
import { tapWriter } from "../common/text.js";
import type { HarnessBackend, HarnessSession, Sink, Workspace } from "../common/types.js";
import type { QuestionToolResult } from "./ask.js";
import type { StreamPart } from "./map.js";
import { startClaudeTurn } from "./turn.js";

/** The slice of a `HarnessAgentSession` the backend uses. */
export interface AgentSessionLike {
  experimental_steerTurn(text: string): Promise<void>;
  destroy(): Promise<void>;
}

/** The slice of a `HarnessAgent` the backend uses. */
export interface AgentLike {
  createSession(options: { sessionId: string; abortSignal?: AbortSignal }): Promise<AgentSessionLike>;
  stream(options: { session: AgentSessionLike; prompt: string; abortSignal: AbortSignal }): Promise<{ fullStream: AsyncIterable<StreamPart> }>;
  /** Continue the turn that waits for these question results (the adapter's `continueStream`). */
  continueStream(options: { session: AgentSessionLike; toolResults: QuestionToolResult[]; abortSignal: AbortSignal }): Promise<{ fullStream: AsyncIterable<StreamPart> }>;
}

export interface AgentFactoryInput<W> {
  workspace: W;
  model: string;
  /** Diagnostics from the bridge (warnings and errors only reach the run log). */
  onLog(level: string, message: string): void;
}

export type AgentFactory<W> = (input: AgentFactoryInput<W>) => AgentLike;

/**
 * Longest closing the adapter's session (its bridge in the sandbox) may take, on the stop path
 * and after a completed turn alike. Past it the run moves on: the bridge is a process in the
 * sandbox, and the process check and the sandbox's deletion deal with what is left.
 */
export const SESSION_CLOSE_TIMEOUT_MS = 15_000;

/** A session id the adapter accepts, derived from the run id. */
export const sessionIdFor = (runId: string) => runId.replace(/[^A-Za-z0-9-]/g, "-").slice(0, 64);

export class ClaudeCodeBackend<W extends Workspace> implements HarnessBackend<W> {
  constructor(
    private readonly runId: string,
    private readonly model: string,
    private readonly agentFactory: AgentFactory<W>,
    /** Optional file that receives every raw stream part (live-test recording). */
    private readonly tap?: string,
    private readonly closeTimeoutMs: number = SESSION_CLOSE_TIMEOUT_MS,
    /** Whether the ask path is on (CLAUDE_CODE_ASK_PATH in capabilities.ts); off, a question ends the turn as failed. */
    private readonly ask: boolean = false,
    /** Longest wait after an answer for the continued turn's first sign of life (turn.ts). */
    private readonly answerWaitMs?: number,
  ) {}

  async open(workspace: W, signal: AbortSignal, sink: Sink): Promise<HarnessSession> {
    const onLog = (level: string, message: string) => {
      if (level === "warn" || level === "error") {
        sink({ type: "output", data: { channel: "diagnostic", text: `claude-code ${level}: ${message.slice(0, 1000)}` } });
      }
    };
    const agent = this.agentFactory({ workspace, model: this.model, onLog });
    const session = await agent.createSession({ sessionId: sessionIdFor(this.runId), abortSignal: signal });
    let closed: Promise<void> | null = null;
    return {
      startTurn: (task) => startClaudeTurn(agent, session, task, { ask: this.ask, tap: tapWriter(this.tap), answerWaitMs: this.answerWaitMs }),
      close: () =>
        (closed ??= withTimeout("closing the Claude Code session", this.closeTimeoutMs, () => session.destroy()).catch((err: unknown) => {
          sink({ type: "output", data: { channel: "diagnostic", text: `claude-code: ${errorMessage(err).slice(0, 500)}` } });
        })),
    };
  }
}
