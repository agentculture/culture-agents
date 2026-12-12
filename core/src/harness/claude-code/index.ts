/**
 * Claude Code driver module. The worker loads it by path and calls `createDriver`; the options
 * are `ClaudeCodeDriverOptions`, written by the registry into the run's `driver.json`.
 */
import type { Driver, DriverContext } from "../../worker/driver.js";
import { capabilityDocument } from "../common/capabilities.js";
import { guardDriver } from "../common/guard.js";
import { RunDriver } from "../common/run-driver.js";
import { SandboxWorkspaceFactory, type SandboxSettings } from "../common/sandbox-workspace.js";
import type { ClaudeModel } from "../config.js";
import { realAgentFactory } from "./agent.js";
import { ClaudeCodeBackend } from "./backend.js";
import { CLAUDE_CODE_ASK_PATH, claudeCodeAnswer, claudeCodeCore, CLAUDE_CODE_TRANSPORT } from "./capabilities.js";

export interface ClaudeCodeDriverOptions {
  sandbox: SandboxSettings;
  model: ClaudeModel;
  stopSettleMs?: number;
  /** Live-test recording: a file that receives every raw stream part. */
  tap?: string;
}

export function createDriver(context: DriverContext): Driver {
  const options = context.options as ClaudeCodeDriverOptions;
  const run = context.run;
  const driver = new RunDriver(
    new SandboxWorkspaceFactory(run.id, run.repo, options.sandbox, undefined, run.base_commit),
    new ClaudeCodeBackend(run.id, options.model, realAgentFactory, options.tap, undefined, CLAUDE_CODE_ASK_PATH),
    {
      task: run.task,
      commitMessage: `run ${run.id}: changes by claude-code`,
      ...(options.stopSettleMs === undefined ? {} : { stopSettleMs: options.stopSettleMs }),
      ...(options.sandbox.retainFailedSandboxDays === undefined ? {} : { retainFailedDays: options.sandbox.retainFailedSandboxDays }),
    },
  );
  const doc = capabilityDocument({ harness: "claude-code", available: true, version: null, transport: CLAUDE_CODE_TRANSPORT, core: claudeCodeCore(), answer: claudeCodeAnswer() });
  return guardDriver(driver, doc);
}
