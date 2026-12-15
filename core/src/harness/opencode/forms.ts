/**
 * OpenCode's questions as this driver maps them (docs/d2/probe-approvals.md, docs/d5/ask-path-probe.md).
 *
 * The model's `question` tool makes the server hold a form (`form.created` on the event stream; the
 * pending forms are also listed at `GET /api/session/{id}/form`). A question form has
 * `metadata.kind: "question"` and one field per question, keyed `q0`, `q1`, ...: a `string` field
 * (one answer) or a `multiselect` field (several), with the question in `description`, its header
 * in `title`, `options: [{ value, label, description? }]`, and `custom: true` when an answer in the
 * operator's own words is accepted. Each field becomes one contract question, its options choices
 * `c1`, `c2`, ... The answer is `POST /api/session/{id}/form/{formID}/reply` with
 * `{ answer: { <field key>: <option value or text> | [<values and text>] } }`.
 *
 * A form that is not a question, or holds a field of another type, is not raised: the driver takes
 * no tool approvals and answers no other form; it is reported once as a diagnostic.
 *
 * A reply the server refuses with 404, for a form its form list no longer shows, means it stopped
 * waiting and the stream did not say so: the answer is refused (`StoppedWaitingError`; the worker
 * withdraws its question) instead of being offered again, and the execution ends as the session
 * authority says. A 404 for a form still listed is a failed delivery: the answer can be sent again.
 * After an earlier reply attempt for the form ended in an error or a timeout, the refusal says that
 * attempt may have been taken: the list cannot tell a form the server dropped from one it took.
 */
import { StoppedWaitingError, type AnswerReply } from "../../worker/driver.js";
import { AskBook, joinAnswer, type AskPart, type CompleteRequest } from "../common/asks.js";
import type { TurnEvent } from "../common/types.js";
import { OpenCodeApiError, type FormAnswer, type FormInfo, type V2Event } from "./client.js";

interface KeptField {
  multiple: boolean;
  /** Option value by choice id. */
  values: Map<string, string>;
}

/** What the driver keeps of one form: its fields by key. */
export type KeptForm = Map<string, KeptField>;

/** The field type of a question that takes several answers. */
const MULTISELECT = "multiselect";

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** One field as a question, or null when the field is of a type this driver does not answer. */
function fieldPart(field: Record<string, unknown>): { part: AskPart; kept: KeptField } | null {
  const type = field["type"];
  if (type !== "string" && type !== MULTISELECT) return null;
  const key = str(field["key"]);
  if (key === "") return null;
  const options = (Array.isArray(field["options"]) ? field["options"] : []).filter(isObject);
  const values = new Map<string, string>();
  const choices = options.map((o, i) => {
    const id = `c${i + 1}`;
    const value = str(o["value"]) || str(o["label"]);
    values.set(id, value);
    const description = str(o["description"]);
    return { id, label: str(o["label"]) || value, ...(description !== "" && { description }) };
  });
  // A string field without options takes text only; with options, text only when `custom` is set.
  const freeText = field["custom"] === true || (type === "string" && choices.length === 0);
  if (!freeText && choices.length === 0) return null;
  const text = str(field["description"]) || str(field["title"]) || key;
  return { part: { key, text, choices, free_text: freeText, multiple: type === MULTISELECT }, kept: { multiple: type === MULTISELECT, values } };
}

/** A question form's parts, or why it is not raised. */
export function formParts(form: FormInfo): { parts: AskPart[]; kept: KeptForm } | { skip: string } {
  if (form.metadata?.["kind"] !== "question") return { skip: `a form of kind ${JSON.stringify(str(form.metadata?.["kind"]) || "none").slice(0, 60)}, not a question` };
  const fields = (Array.isArray(form.fields) ? form.fields : []).filter(isObject);
  const parts: AskPart[] = [];
  const kept: KeptForm = new Map();
  for (const field of fields) {
    const mapped = fieldPart(field);
    if (mapped === null) return { skip: "a question form with a field this driver cannot answer" };
    if (kept.has(mapped.part.key)) continue;
    parts.push(mapped.part);
    kept.set(mapped.part.key, mapped.kept);
  }
  return parts.length === 0 ? { skip: "a question form with no field" } : { parts, kept };
}

/** The form's answer from every field's reply. */
export function formAnswer(complete: CompleteRequest<KeptForm>): FormAnswer {
  const answer: FormAnswer = {};
  for (const [key, reply] of complete.replies) {
    const field = complete.data.get(key);
    const picked = (reply.choice_ids ?? []).map((id) => field?.values.get(id) ?? id);
    if (field?.multiple === true) answer[key] = reply.answer === undefined ? picked : [...picked, reply.answer];
    else answer[key] = joinAnswer(picked, reply.answer);
  }
  return answer;
}

/** The form id an event names: `form.created` carries the form, `form.replied` and `form.cancelled` its id. */
function formIdOf(data: Record<string, unknown>): string {
  const form = data["form"];
  return str(isObject(form) ? form["id"] : undefined) || str(data["id"]) || str(data["formID"]);
}

export interface FormDeskPorts {
  forms(sessionId: string): Promise<FormInfo[]>;
  reply(sessionId: string, formId: string, answer: FormAnswer): Promise<void>;
  push(event: TurnEvent): void;
}

/** The forms of one session: raised as questions, answered once every field has its answer. */
export class FormDesk {
  private readonly book = new AskBook<KeptForm>();
  private readonly skipped = new Set<string>();
  /** Forms whose earlier reply attempt ended in an error or a timeout: the server may have taken it. */
  private readonly attempted = new Set<string>();

  constructor(
    private readonly sessionId: string,
    private readonly ports: FormDeskPorts,
  ) {}

  get waiting(): boolean {
    return this.book.waiting;
  }

  /** Raise a form the session holds, once, however it was seen. */
  raise(form: FormInfo): void {
    if (form.sessionID !== undefined && form.sessionID !== this.sessionId) return;
    if (typeof form.id !== "string" || form.id === "" || this.book.has(form.id) || this.skipped.has(form.id)) return;
    const mapped = formParts(form);
    if ("skip" in mapped) {
      this.skipped.add(form.id);
      this.ports.push({ type: "output", data: { channel: "diagnostic", text: `OpenCode holds ${mapped.skip}; it is not raised as a question and the execution waits for it` } });
      return;
    }
    for (const question of this.book.raise(form.id, mapped.parts, mapped.kept)) this.ports.push({ type: "question", question });
  }

  /** Handle a form event of the stream; true when it was one. */
  onEvent(event: V2Event): boolean {
    const data = event.data ?? {};
    if (event.type === "form.created") {
      if (isObject(data["form"])) this.raise(data["form"] as unknown as FormInfo);
      return true;
    }
    if (event.type !== "form.replied" && event.type !== "form.cancelled") return false;
    if (str(data["sessionID"]) !== "" && data["sessionID"] !== this.sessionId) return true;
    // A form answered or cancelled by anyone but this driver: its questions are withdrawn.
    for (const ref of this.book.drop(formIdOf(data))) this.ports.push({ type: "withdraw", ref });
    return true;
  }

  /** Read the pending forms (the stream may have missed one while it was disconnected). */
  async sync(): Promise<void> {
    for (const form of await this.ports.forms(this.sessionId)) this.raise(form);
  }

  /** Take one field's answer; the form's last answer sends its reply. */
  async answer(ref: string, reply: AnswerReply): Promise<void> {
    const complete = this.book.take(ref, reply);
    if (complete === null) return;
    try {
      await this.ports.reply(this.sessionId, complete.id, formAnswer(complete));
    } catch (err) {
      if (await this.formGone(err, complete.id)) throw new StoppedWaitingError(this.goneMessage(complete.id));
      this.attempted.add(complete.id);
      this.book.restore(ref, complete);
      throw err;
    }
    this.attempted.delete(complete.id);
  }

  /** Why an answer to a form the server no longer holds is refused; never "not taken" after an earlier attempt failed. */
  private goneMessage(formId: string): string {
    const form = `OpenCode no longer holds the question form ${formId.slice(0, 100)}`;
    if (!this.attempted.delete(formId)) return `${form}: it stopped waiting for the answer, which was not taken.`;
    return `${form}, and an earlier attempt to send its answer ended in an error or timed out: that attempt may have been taken by the model; this answer is refused (see the run's events).`;
  }

  /**
   * Whether a failed reply means the server no longer holds the form: a 404, AND the form is
   * absent from the session's form list. A 404 alone is not enough (an unknown route); when the list
   * still has the form, or cannot be read, the delivery merely failed and the answer can be sent
   * again. The list cannot tell a form the server dropped from one an earlier reply already answered
   * (a first response lost, and the stream missed its `form.replied`): `goneMessage` words the
   * refusal for that case, it does not guard against it.
   */
  private async formGone(err: unknown, formId: string): Promise<boolean> {
    if (!(err instanceof OpenCodeApiError) || err.status !== 404) return false;
    try {
      return !(await this.ports.forms(this.sessionId)).some((f) => f.id === formId);
    } catch {
      return false;
    }
  }

  clear(): void {
    this.book.clear();
    this.attempted.clear();
  }
}
