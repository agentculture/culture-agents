/**
 * Delivering an operator's answer inside the worker, like a steer: the answer goes into the turn
 * first, and `run.answer` is appended only once the driver took it, so `run.answer` means delivered.
 * The question is held while it is delivered (worker/questions.ts), so a second answer is refused
 * with `conflict` and a question gets exactly one. A failed delivery leaves the question pending and
 * is logged as a non-fatal `run.error`; a driver without an ask path answers `unsupported`. A driver
 * whose harness stopped waiting for the answer (`StoppedWaitingError`) gets the question withdrawn
 * and the answer refused with `conflict`: it is never recorded as delivered.
 */
import type { ActionRecord, ErrorBody, RunEvent, RunId, RunState } from "../contract/index.js";
import type { EventInput } from "../store/event-log.js";
import { answerFields } from "../store/questions.js";
import type { ControlReply, DeliveredAnswer } from "./control.js";
import { isStoppedWaiting, type Driver } from "./driver.js";
import type { QuestionDesk } from "./questions.js";

/** What delivery needs from the worker. */
export interface AnswerHost {
  runId: RunId;
  desk: QuestionDesk;
  driver: Driver | null;
  clock: () => number;
  /** How long the driver may take to take an answer before the delivery counts as failed. */
  timeoutMs: number;
  state: () => RunState | null;
  /** Append to the run's log; null when the run is already terminal. */
  append: (input: EventInput, durable?: boolean) => RunEvent | null;
  /** Withdraw the question the harness raised as `ref` (worker/asking.ts). */
  withdraw: (ref: string) => void;
}

const clip = (text: string) => (text.length > 2000 ? `${text.slice(0, 1997)}...` : text);
const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** The default bound on delivering one answer to the harness. */
export const ANSWER_TIMEOUT_MS = 30_000;

/** The driver's answer, or a rejection when it has not settled within `ms`. */
function withTimeout(work: Promise<void>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`the harness did not take it within ${ms} ms`)), ms);
    timer.unref(); // a delivery abandoned with the run must not keep the process alive
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export const UNSUPPORTED_ANSWER: ErrorBody = {
  code: "unsupported",
  message: "This run's harness driver cannot ask its operator, so it takes no answer.",
  retryable: false,
  capability: "answer",
};

/** Deliver and record one answer. Null when it was recorded; otherwise the refusal to reply with. */
export async function deliverAnswer(host: AnswerHost, action: ActionRecord, request: DeliveredAnswer): Promise<ControlReply | null> {
  const qid = request.question_id;
  const fields = answerFields(request);
  const refusal = host.desk.check(qid, fields, host.clock(), host.runId);
  if (refusal !== null) return { ok: false, error: refusal };
  const driver = host.driver;
  if (!driver?.answer) return { ok: false, error: UNSUPPORTED_ANSWER };
  const ref = host.desk.begin(qid);
  try {
    await withTimeout(Promise.resolve(driver.answer(ref, fields)), host.timeoutMs);
  } catch (err) {
    host.desk.abort(qid);
    if (isStoppedWaiting(err)) {
      host.withdraw(ref);
      const message = clip(`The answer ${action.id} was refused: ${messageOf(err)}`);
      return { ok: false, error: { code: "conflict", message, retryable: false, run_id: host.runId, question_id: qid } };
    }
    const body = (err as { body?: ErrorBody }).body;
    if (body?.code === "unsupported") return { ok: false, error: body };
    const error: ErrorBody = { code: "unavailable", message: clip(`The answer ${action.id} could not be delivered to the harness: ${messageOf(err)}`), retryable: true };
    host.append({ kind: "run.error", data: { error, fatal: false } });
    return { ok: false, error };
  }
  if (!host.desk.isPending(qid)) return { ok: false, error: { code: "conflict", message: `Question ${qid} was withdrawn by the harness while the answer was being delivered.`, retryable: false, run_id: host.runId, question_id: qid } };
  const recorded = host.append({ kind: "run.answer", data: { question_id: qid, action, ...fields } }, true);
  host.desk.close(qid, host.clock());
  if (recorded !== null) return null;
  const state = String(host.state());
  return { ok: false, error: { code: "conflict", message: `The run ended (${state}) while the answer was being delivered; it was not recorded.`, retryable: false, run_id: host.runId, question_id: qid } };
}
