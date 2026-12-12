/**
 * Claude Code's questions as this driver maps them (docs/d2/probe-approvals.md, docs/d5/ask-path-probe.md).
 *
 * The model's `AskUserQuestion` reaches the AI SDK as a `tool-call` part named `askUserQuestions`
 * that the host must answer (`providerExecuted` false). Its input is
 * `{ questions: [{ id, question, header?, options?: [{ id, label, description? }], allowMultiple?, allowFreeForm? }] }`.
 * Each question becomes one contract question: its text (the header when the question has none),
 * the options as choices with their own ids, free text when `allowFreeForm` is set (the adapter sets
 * it on every question), and several choices when `allowMultiple` is true. The answer goes back as
 * the tool's result `{ action: "answered", answers: { <question id>: { optionIds, freeform? } } }`.
 *
 * Read structurally: no AI SDK type is named here.
 */
import type { AnswerReply } from "../../worker/driver.js";
import { joinAnswer, type AskPart, type CompleteRequest } from "../common/asks.js";

/** The tool the adapter exposes for Claude Code's AskUserQuestion. */
export const ASK_TOOL = "askUserQuestions";

/** One question's answer as the adapter takes it. */
export interface QuestionAnswer {
  optionIds: string[];
  freeform?: string;
}

/** The result of one `askUserQuestions` call, as the backend hands it to the agent. */
export interface QuestionToolResult {
  toolCallId: string;
  toolName: string;
  answers: Record<string, QuestionAnswer>;
}

/** What the driver keeps of one call: each question's choice labels, to join them into free text. */
export interface AskCall {
  toolCallId: string;
  labels: Map<string, Map<string, string>>;
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** The tool input as an object: the adapter gives an object; a JSON string is read too. */
function inputObject(input: unknown): Record<string, unknown> {
  if (isObject(input)) return input;
  if (typeof input !== "string") return {};
  try {
    const parsed = JSON.parse(input) as unknown;
    return isObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** The questions of one `askUserQuestions` call as parts, and what the driver keeps of it. */
export function askParts(toolCallId: string, input: unknown): { parts: AskPart[]; call: AskCall } {
  const raw = inputObject(input)["questions"];
  const questions = Array.isArray(raw) ? raw.filter(isObject) : [];
  const call: AskCall = { toolCallId, labels: new Map() };
  const parts: AskPart[] = [];
  questions.forEach((q, index) => {
    const key = str(q["id"]) || `question-${index + 1}`;
    if (call.labels.has(key)) return; // a repeated id could not be answered apart
    const options = (Array.isArray(q["options"]) ? q["options"] : []).filter(isObject);
    const choices = options
      .map((o, i) => ({ id: str(o["id"]) || `option-${i + 1}`, label: str(o["label"]), description: str(o["description"]) }))
      .map((c) => ({ id: c.id, label: c.label, ...(c.description !== "" && { description: c.description }) }));
    call.labels.set(key, new Map(choices.map((c) => [c.id, c.label === "" ? c.id : c.label])));
    // With no option to pick, free text is the only answer, whatever the flag says.
    const freeText = Boolean(q["allowFreeForm"]) || choices.length === 0;
    parts.push({ key, text: str(q["question"]) || str(q["header"]), choices, free_text: freeText, multiple: q["allowMultiple"] === true });
  });
  return { parts, call };
}

/**
 * One question's answer for the adapter. Picked choices go as option ids. Given together with free
 * text, the adapter would use only the text (its bridge prefers `freeform`), so the picked labels
 * are put in front of the text instead of being lost.
 */
export function toQuestionAnswer(reply: AnswerReply, labels: Map<string, string> | undefined): QuestionAnswer {
  const optionIds = reply.choice_ids ?? [];
  if (reply.answer === undefined) return { optionIds };
  if (optionIds.length === 0) return { optionIds, freeform: reply.answer };
  return { optionIds, freeform: joinAnswer(optionIds.map((id) => labels?.get(id) ?? id), reply.answer) };
}

/** The tool result for a call whose questions all have their answer. */
export function toolResultFor(complete: CompleteRequest<AskCall>): QuestionToolResult {
  const answers: Record<string, QuestionAnswer> = {};
  for (const [key, reply] of complete.replies) answers[key] = toQuestionAnswer(reply, complete.data.labels.get(key));
  return { toolCallId: complete.data.toolCallId, toolName: ASK_TOOL, answers };
}
