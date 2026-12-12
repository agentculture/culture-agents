/**
 * The driver side of a real harness's questions, shared by the Claude Code and OpenCode drivers.
 *
 * A harness raises one request (a Claude Code `askUserQuestions` tool call, an OpenCode question
 * form) that may hold several questions, and takes one reply for the whole request. The contract's
 * question is a single question. So each question of a request becomes its own contract question,
 * with the ref `<request id>#<part key>`, and the request is answered once every part has its
 * answer. A part's answer is kept here until then; the last one triggers the reply to the harness,
 * and a failed reply puts that last part back so it can be answered again.
 *
 * Contract and worker types only: nothing here names a vendor or AI SDK type.
 */
import type { AnswerReply, AskedQuestion } from "../../worker/driver.js";

/** One question of a request, before it gets its ref. */
export type AskPart = Omit<AskedQuestion, "ref" | "kind" | "tool"> & { key: string };

/** A request whose parts all have their answer. */
export interface CompleteRequest<D> {
  id: string;
  data: D;
  /** The answer of every part, by part key. */
  replies: Map<string, AnswerReply>;
}

interface Request<D> {
  data: D;
  keys: string[];
  replies: Map<string, AnswerReply>;
}

const SEPARATOR = "#";

/** The ref of one part of a request. */
export const partRef = (requestId: string, key: string): string => `${requestId}${SEPARATOR}${key}`;

function splitRef(ref: string): { requestId: string; key: string } | null {
  const at = ref.lastIndexOf(SEPARATOR);
  if (at <= 0) return null;
  return { requestId: ref.slice(0, at), key: ref.slice(at + 1) };
}

/** Thrown for an answer the driver cannot take (unknown ref, already answered). */
export class AskRefusedError extends Error {
  override readonly name = "AskRefusedError";
}

export class AskBook<D> {
  private readonly requests = new Map<string, Request<D>>();
  /** Requests ever raised, so a request seen twice (stream and list) is raised once. */
  private readonly seen = new Set<string>();

  /** True while a raised request still waits for at least one answer. */
  get waiting(): boolean {
    return this.requests.size > 0;
  }

  has(requestId: string): boolean {
    return this.seen.has(requestId);
  }

  /**
   * Record a request and return its parts as questions, in order. A request raised before (by id)
   * returns nothing, and so does a request with no parts.
   */
  raise(requestId: string, parts: readonly AskPart[], data: D): AskedQuestion[] {
    if (this.seen.has(requestId) || parts.length === 0) return [];
    this.seen.add(requestId);
    this.requests.set(requestId, { data, keys: parts.map((p) => p.key), replies: new Map() });
    return parts.map(({ key, ...question }) => ({ ...question, ref: partRef(requestId, key), kind: "question" }));
  }

  /**
   * Take the answer of one part. Returns the whole request when this was its last part (the caller
   * then replies to the harness), otherwise null. Throws `AskRefusedError` for a ref this book does
   * not hold or a part that already has its answer.
   */
  take(ref: string, reply: AnswerReply): CompleteRequest<D> | null {
    const at = splitRef(ref);
    const request = at === null ? undefined : this.requests.get(at.requestId);
    if (at === null || request === undefined || !request.keys.includes(at.key)) throw new AskRefusedError(`The harness has no pending question ${ref}.`);
    if (request.replies.has(at.key)) throw new AskRefusedError(`The question ${ref} already has its answer.`);
    request.replies.set(at.key, reply);
    if (request.replies.size < request.keys.length) return null;
    this.requests.delete(at.requestId);
    return { id: at.requestId, data: request.data, replies: request.replies };
  }

  /** The reply to the harness failed: the request waits again, without the answer of `ref`. */
  restore(ref: string, complete: CompleteRequest<D>): void {
    const at = splitRef(ref);
    if (at === null) return;
    const replies = new Map(complete.replies);
    replies.delete(at.key);
    this.requests.set(complete.id, { data: complete.data, keys: [...complete.replies.keys()], replies });
  }

  /** The harness dropped a request: the refs of its parts that had no answer yet (to withdraw). */
  drop(requestId: string): string[] {
    const request = this.requests.get(requestId);
    if (request === undefined) return [];
    this.requests.delete(requestId);
    return request.keys.filter((k) => !request.replies.has(k)).map((k) => partRef(requestId, k));
  }

  /** Forget every waiting request (the turn ended). */
  clear(): void {
    this.requests.clear();
  }
}

/** The text a free-text answer and picked choices become where the harness takes one string. */
export function joinAnswer(labels: readonly string[], text: string | undefined): string {
  const picked = labels.join(", ");
  if (text === undefined) return picked;
  return picked === "" ? text : `${picked}; ${text}`;
}

/** The message of a steer refused while a question waits. */
export const STEER_WHILE_ASKING =
  "The run is waiting for an answer to its question, so the steer was not delivered: answer the question first (agents runs answer), then steer.";
