/**
 * What OpenCode v2 can do as this core drives it (its own server API, in an OpenShell sandbox),
 * measured live (core/test/harness/LIVE-RESULTS.md). A capability that has not passed live is
 * declared unsupported.
 */
import type { Capability, CapabilitySet } from "../../contract/index.js";
import { NO_ASK_PATH, supported, unsupported } from "../common/capabilities.js";

export const OPENCODE_TRANSPORT = "OpenCode v2 server API (opencode serve) in an OpenShell sandbox, over a forwarded port";

export function openCodeCore(): Pick<CapabilitySet, "submit" | "stream" | "steer" | "cancel"> {
  return {
    submit: supported(
      "One turn per run. Changes the harness leaves uncommitted are committed by the core at the end and fetched to runs/<id>.",
      "Turn completion is taken from the server's wait and session routes, not from the event stream.",
    ),
    stream: supported(
      "The server's event stream is volatile: output emitted while it is disconnected is lost (the gap is reported as a diagnostic).",
    ),
    steer: supported(
      "A steer is a prompt with delivery `steer` into the running execution; the model decides how to act on it.",
      "A steer that arrives before the turn has started or after it ended is rejected, not queued.",
    ),
    cancel: supported(
      "Cancel interrupts the execution, stops the server, force-kills any process left behind (OpenCode's interrupt does not always end a tool's child process), and deletes the sandbox.",
      "Work not yet committed when the run is cancelled is not collected.",
    ),
  };
}

/**
 * Whether this driver's ask path is on. It is reported supported only when a live run proved it
 * (docs/d5/ask-path-live.md); set it to false when that run fails. One constant decides both what
 * the capability report says and what the driver does: off, the driver raises no question from a
 * form, as before the ask path existed.
 */
export const OPENCODE_ASK_PATH = true;

/** The `answer` capability of the OpenCode driver, from its constant. */
export function openCodeAnswer(on: boolean = OPENCODE_ASK_PATH): Capability {
  if (!on) return unsupported(NO_ASK_PATH);
  return supported(
    "A question is the model's question tool, which the server holds as a form. Each question of one form is its own question here, with the form field's options as choices and free text accepted where the field accepts its own answer; the execution continues, the same turn, once every question of the form has its answer and the form's reply is sent. Picked choices given together with free text reach the model as the choices' labels followed by the text.",
    "Tool approvals are not raised: the driver runs OpenCode with the allow rule for every action, so only the model's own questions reach the operator. A form that is not a question is not raised and is reported as a diagnostic.",
    "Pending forms are read from the server whenever the event stream connects, not only from the volatile stream.",
    "While a question waits, a steer is refused and not delivered; a cancel ends the wait and the run.",
    "The question waits in the worker process and the OpenCode server: a core restart keeps it, but if the worker ends, the question ends with the run.",
    "A question has its own time limit of 12 hours, or less when the operator configured less; the run's deadline pauses while it is pending. Measured live: a hold of 30 minutes, with no timeout of OpenCode's own seen; a longer hold was not measured.",
    "An answer to a form the server no longer holds (its reply answered 404) is refused with conflict and not recorded, and the question is withdrawn; the run then ends as the server's session says. One exception: with a form of several questions, a question answered before the refused one stays accepted and recorded although the model never received it (the form's reply is sent only once every question has its answer).",
    "The live run of this path is recorded in docs/d5/ask-path-live.md.",
  );
}
