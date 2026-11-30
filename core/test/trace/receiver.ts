/** A loopback trace receiver for end-to-end tests: it takes every posted OTLP JSON body and keeps its spans. */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { TestContext } from "node:test";

export interface WireSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  attributes: { key: string; value: { stringValue?: string } }[];
}

export interface Receiver {
  /** What `CULTURE_AGENTS_TRACE_ENDPOINT` is set to: the core posts to `<endpoint>/v1/traces`. */
  endpoint: string;
  spans(): WireSpan[];
  /** The spans of one run (its `culture.run_id` attribute). */
  spansOf(runId: string): WireSpan[];
}

export const spansIn = (body: string): WireSpan[] =>
  (JSON.parse(body) as { resourceSpans: { scopeSpans: { spans: WireSpan[] }[] }[] }).resourceSpans.flatMap((rs) => rs.scopeSpans.flatMap((s) => s.spans));

export const runIdOf = (span: WireSpan): string | undefined => span.attributes.find((a) => a.key === "culture.run_id")?.value.stringValue;

export async function startReceiver(t: TestContext): Promise<Receiver> {
  const bodies: string[] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      bodies.push(Buffer.concat(chunks).toString("utf8"));
      res.writeHead(200, { "content-type": "application/json" }).end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const spans = (): WireSpan[] => bodies.flatMap(spansIn);
  return {
    endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/public/otel`,
    spans,
    spansOf: (runId) => spans().filter((s) => runIdOf(s) === runId),
  };
}

/** The trace id, parent id and flags of a `traceparent`; throws on anything else. */
export function parseTraceparent(value: string): { traceId: string; parentId: string; flags: string } {
  const m = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/.exec(value);
  if (!m) throw new Error(`not a version 00 traceparent: ${value}`);
  return { traceId: m[1] as string, parentId: m[2] as string, flags: m[3] as string };
}
