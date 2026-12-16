/**
 * The real agent factory: an AI SDK `HarnessAgent` running the Claude Code adapter in the run's
 * OpenShell sandbox. AI SDK types stay in this file.
 *
 * - `auth: {}`: the host forwards no credential. Without it the adapter looks for credentials
 *   on the host and forwards them into the sandbox (docs/d0/probe.md, "Credentials"). The bridge
 *   inherits the sandbox environment, where OpenShell's placeholder for
 *   CLAUDE_CODE_OAUTH_TOKEN is resolved by the proxy at egress.
 * - The sandbox session is passed to `createSession`, so the caller (the run driver) owns the
 *   sandbox's lifecycle; `session.destroy()` ends the bridge but never deletes the sandbox.
 * - `workDir` is the cloned repository, relative to the sandbox home.
 * - A question's answer goes back as the `askUserQuestions` tool's result through
 *   `continueStream`, which continues the same turn (docs/d2/probe-approvals.md).
 * - `questionTimeoutMs`: the adapter holds a question in a Claude Code PreToolUse hook. Unset, the
 *   hook's timeout is Claude Code's default, measured at 10 minutes: the tool call then fails inside
 *   the sandbox ("PreToolUse hook did not respond before its timeout"), the model goes on (live: it
 *   asked again under a new call id the host never saw), and an answer to the first call is taken
 *   by `continueStream` and goes nowhere (docs/d5/ask-path-live.md, 2026-12-13). It is set past the
 *   worker's longest question limit, so the worker's limit (the run ends `unanswered`) comes first.
 */
import { HarnessAgent, type HarnessAgentSession } from "@ai-sdk/harness/agent";
import { createClaudeCode } from "@ai-sdk/harness-claude-code";

import { toHarnessSandboxSession } from "../../sandbox/harness-session.js";
import { QUESTION_LIMIT_MS } from "../../store/questions.js";
import type { ClaudeModel } from "../config.js";
import type { SandboxWorkspace } from "../common/sandbox-workspace.js";
import type { QuestionToolResult } from "./ask.js";
import type { AgentFactory } from "./backend.js";
import type { StreamPart } from "./map.js";

/** How long Claude Code holds a question: the worker's longest question limit (12 hours) and ten minutes. */
export const CLAUDE_QUESTION_TIMEOUT_MS = QUESTION_LIMIT_MS + 10 * 60_000;

type ToolResultContinuations = NonNullable<Parameters<HarnessAgent["continueStream"]>[0]["toolResultContinuations"]>;

/** The adapter's tool result parts for answered questions (the shape the probe sent). */
export function toContinuations(results: readonly QuestionToolResult[]): ToolResultContinuations {
  return results.map((r) => ({
    type: "tool-result" as const,
    toolCallId: r.toolCallId,
    toolName: r.toolName,
    output: { type: "json" as const, value: { action: "answered", answers: { ...r.answers } } },
  })) as unknown as ToolResultContinuations;
}

/** The adapter's settings for a run: no host credential, and the question timeout above. */
export function claudeCodeSettings(): Parameters<typeof createClaudeCode>[0] & { questionTimeoutMs: number } {
  return { auth: {}, questionTimeoutMs: CLAUDE_QUESTION_TIMEOUT_MS };
}

export const realAgentFactory: AgentFactory<SandboxWorkspace> = ({ workspace, model, onLog }) => {
  const agent = new HarnessAgent({
    harness: createClaudeCode(claudeCodeSettings()),
    model: model as ClaudeModel,
    permissionMode: "allow-all",
    sandboxConfig: { workDir: workspace.relativeWorkdir },
    onLog: (d) => onLog(d.level, String(d.message)),
  });
  const sandboxSession = toHarnessSandboxSession(workspace.sandbox);
  return {
    createSession: ({ sessionId, abortSignal }) =>
      agent.createSession({ sessionId, sandboxSession, ...(abortSignal ? { abortSignal } : {}) }),
    stream: async ({ session, prompt, abortSignal }) => {
      const result = await agent.stream({ session: session as unknown as HarnessAgentSession, prompt, abortSignal });
      return { fullStream: result.stream as AsyncIterable<StreamPart> };
    },
    continueStream: async ({ session, toolResults, abortSignal }) => {
      const result = await agent.continueStream({
        session: session as unknown as HarnessAgentSession,
        toolResultContinuations: toContinuations(toolResults),
        abortSignal,
      });
      return { fullStream: result.stream as AsyncIterable<StreamPart> };
    },
  };
};

export type { AgentSessionLike } from "./backend.js";
