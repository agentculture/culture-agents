// A second process for the run-token tests (contract 4.0): it runs as the same local user as the test
// and the core, connects to the core's control socket on its own, sends one request and prints
// `{ pid, uid, status, json }` on one line. Arguments: socket, method, path, body (JSON or ""), and the
// API version it claims.
import { request } from "node:http";

const [socket, method, path, body, version] = process.argv.slice(2);
if (socket === undefined || method === undefined || path === undefined || version === undefined) {
  process.stderr.write("usage: token-child <socket> <method> <path> <body> <version>\n");
  process.exit(2);
}
const headers: Record<string, string> = { "Agents-Api-Version": version };
if (body) headers["Content-Type"] = "application/json";
const req = request({ socketPath: socket, method, path, headers }, (res) => {
  const chunks: Buffer[] = [];
  res.on("data", (c: Buffer) => chunks.push(c));
  res.on("end", () => {
    const json = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
    process.stdout.write(`${JSON.stringify({ pid: process.pid, uid: process.getuid?.() ?? null, status: res.statusCode ?? 0, json })}\n`);
  });
});
req.on("error", (e) => {
  process.stderr.write(`${e.message}\n`);
  process.exit(1);
});
if (body) req.write(body);
req.end();
