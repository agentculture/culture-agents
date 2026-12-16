/**
 * What Claude Code can do as this core drives it, measured live (core/test/harness/LIVE-RESULTS.md).
 * A capability that has not passed live is declared unsupported.
 */
import type { Capability, CapabilitySet } from "../../contract/index.js";
import { NO_ASK_PATH, supported, unsupported } from "../common/capabilities.js";

export const CLAUDE_CODE_TRANSPORT = "AI SDK HarnessAgent with the Claude Code adapter, bridged into an OpenShell sandbox";

export function claudeCodeCore(): Pick<CapabilitySet, "submit" | "stream" | "steer" | "cancel"> {
  return {
    submit: supported(
      "One turn per run. Changes the harness leaves uncommitted are committed by the core at the end and fetched to runs/<id>.",
    ),
    stream: supported("Text, reasoning and tool calls are streamed; tool results are clipped to 8000 characters."),
    steer: supported(
      "A steer is delivered as a user message into the running turn; the model decides how to act on it.",
      "A steer that arrives before the turn has started or after it ended is rejected, not queued.",
    ),
    cancel: supported(
      "Cancel aborts the turn, closes the bridge, force-kills any process the harness left, and deletes the sandbox.",
      "Work not yet committed when the run is cancelled is not collected.",
    ),
  };
}

/**
 * Whether this driver's ask path is on. It is reported supported only when a live run proved it
 * (docs/d5/ask-path-live.md); set it to false when that run fails. One constant decides both what
 * the capability report says and what the driver does: off, the driver raises no question and a
 * question from the model ends the turn as failed, as before the ask path existed.
 */
export const CLAUDE_CODE_ASK_PATH = true;

/** The `answer` capability of the Claude Code driver, from its constant. */
export function claudeCodeAnswer(on: boolean = CLAUDE_CODE_ASK_PATH): Capability {
  if (!on) return unsupported(NO_ASK_PATH);
  return supported(
    "A question is the model's AskUserQuestion tool (askUserQuestions in the AI SDK adapter). Each question of one call is its own question here, with the call's options as choices and free text accepted; the turn continues, the same turn, once every question of the call has its answer. Picked choices given together with free text reach the model as one text: the choices' labels, then the text.",
    "Tool approvals are not raised: the driver runs Claude Code with allow-all permissions, so only the model's own questions reach the operator.",
    "While a question waits, a steer is refused and not delivered; a cancel ends the wait and the run.",
    "The question waits in the worker process and the harness's session: a core restart keeps it, but if the worker ends, the question ends with the run.",
    "A question has its own time limit of 12 hours, or less when the operator configured less; the run's deadline pauses while it is pending. Claude Code holds a question in a hook whose own timeout defaults to 10 minutes; the driver sets it to 12 hours and 10 minutes, so the run's own limit comes first. Measured live: holds up to 9 minutes with the default, and 30 minutes with a hook timeout of 12 hours; a longer hold was not measured.",
    "If the harness has stopped waiting when the answer comes (its continued turn stays silent for 5 seconds, or shows the harness's own error for a question call), the answer is refused with conflict and not recorded, the question is withdrawn, and the run ends failed saying Claude Code stopped waiting.",
    "Two exceptions to an answer not recorded: with a call of several questions, a question answered before the refused one stays accepted and recorded although the model never received it (the answers reach Claude Code only once every question of the call has one); and the harness's own error for the answered call found later in the continued stream fails the run after the caller already got its accepted answer.",
    "The live run of this path is recorded in docs/d5/ask-path-live.md.",
  );
}
