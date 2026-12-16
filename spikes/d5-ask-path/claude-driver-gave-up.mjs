// Does the BUILT Claude Code driver report it honestly when the harness stopped waiting for an
// answer? Throwaway probe code: never built or linted.
//
//   node claude-driver-gave-up.mjs
//
// The driver's own turn (ClaudeCodeBackend -> startClaudeTurn) runs in a real sandbox, with an
// agent factory that is the driver's real one except for a SHORT question timeout
// (PROBE_QUESTION_TIMEOUT_MS, default 60000), so the harness gives up within minutes instead of
// 12 hours. The question is held PROBE_HOLD_MS (default 120000), then answered through
// `turn.answer`. Expected: the answer is refused with StoppedWaitingError within the driver's wait
// (20 s), and the turn's outcome is `failed` saying the harness stopped waiting.
//
// Environment (for the command only): OPENSHELL_LOCAL_TLS_DIR, PATH with openshell.
// Evidence: evidence/claude-driver-gave-up<PROBE_TAG>.ndjson, the raw stream parts in
// evidence/claude-driver-gave-up<PROBE_TAG>.tap.ndjson, and the stdout log.
import { createWriteStream, mkdirSync } from 'node:fs';

import { coreImport, openWorkspace, runId, sleep } from '../d2-approvals/common.mjs';

const HOLD_MS = Number(process.env.PROBE_HOLD_MS ?? '120000');
const QTIMEOUT = Number(process.env.PROBE_QUESTION_TIMEOUT_MS ?? '60000');
const TAG = process.env.PROBE_TAG ?? '';
// PROBE_EXPECT=taken checks the other direction: a hold inside the question timeout, the answer taken, the turn completed.
const EXPECT_TAKEN = process.env.PROBE_EXPECT === 'taken';
const TASK =
  'Before doing anything else, ask the operator which colour to use: call the AskUserQuestion tool once with the question ' +
  '"Which colour should I use?" and the options red and green. Then create a file named colour.txt containing only the ' +
  "operator's answer, using your Write tool, and reply with the single word done.";

mkdirSync(new URL('./evidence/', import.meta.url), { recursive: true });
const out = createWriteStream(new URL(`./evidence/claude-driver-gave-up${TAG}.ndjson`, import.meta.url));
const t0 = Date.now();
const ts = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
const log = (m) => console.log(`[${ts()}] ${m}`);
const record = (obj) => out.write(`${JSON.stringify({ t: ts(), at: new Date().toISOString(), ...obj })}\n`);

const { HarnessAgent } = await coreImport('node_modules/@ai-sdk/harness/dist/agent/index.js');
const { createClaudeCode } = await coreImport('node_modules/@ai-sdk/harness-claude-code/dist/index.js');
const { toHarnessSandboxSession } = await coreImport('dist/src/sandbox/harness-session.js');
const { toContinuations } = await coreImport('dist/src/harness/claude-code/agent.js');
const { ClaudeCodeBackend } = await coreImport('dist/src/harness/claude-code/backend.js');
const { isStoppedWaiting } = await coreImport('dist/src/worker/driver.js');

/** realAgentFactory (core/src/harness/claude-code/agent.ts) with a short question timeout. */
const factory = ({ workspace, model, onLog }) => {
  const agent = new HarnessAgent({
    harness: createClaudeCode({ auth: {}, questionTimeoutMs: QTIMEOUT }),
    model,
    permissionMode: 'allow-all',
    sandboxConfig: { workDir: workspace.relativeWorkdir },
    onLog: (d) => onLog(d.level, String(d.message)),
  });
  const sandboxSession = toHarnessSandboxSession(workspace.sandbox);
  const streamOf = (r) => r.stream ?? r.fullStream;
  return {
    createSession: ({ sessionId, abortSignal }) => agent.createSession({ sessionId, sandboxSession, ...(abortSignal ? { abortSignal } : {}) }),
    stream: async ({ session, prompt, abortSignal }) => ({ fullStream: streamOf(await agent.stream({ session, prompt, abortSignal })) }),
    continueStream: async ({ session, toolResults, abortSignal }) => ({
      fullStream: streamOf(await agent.continueStream({ session, toolResultContinuations: toContinuations(toolResults), abortSignal })),
    }),
  };
};

record({ probe: 'claude-driver-gave-up', holdMs: HOLD_MS, questionTimeoutMs: QTIMEOUT });
const id = runId('ccg');
const ws = await openWorkspace(id, (c) => c.claudeCode.providers, log);
let verdict = 'FAIL';
try {
  const backend = new ClaudeCodeBackend(id, ws.config.claudeCode.model, factory, new URL(`./evidence/claude-driver-gave-up${TAG}.tap.ndjson`, import.meta.url).pathname, 15000, true);
  const session = await backend.open(ws.workspace, new AbortController().signal, (e) => record({ sink: e }));
  const turn = await session.startTurn(TASK);
  const questions = [];
  const events = (async () => {
    for await (const e of turn.events) {
      if (e.type === 'output' && (e.data.channel === 'text' || e.data.channel === 'reasoning')) continue;
      record({ event: e });
      if (e.type === 'question') {
        questions.push(e.question);
        log(`question raised: ${e.question.ref} ${JSON.stringify(e.question.text)}`);
      } else log(`event ${e.type}: ${JSON.stringify(e).slice(0, 200)}`);
    }
  })();
  while (questions.length === 0) await sleep(200);
  log(`holding ${HOLD_MS} ms (Claude Code gives up after ${QTIMEOUT} ms)`);
  await sleep(HOLD_MS);
  const answeredAt = Date.now();
  let refused = null;
  try {
    await turn.answer(questions[0].ref, { answer: 'Green' });
    log('the driver took the answer');
  } catch (err) {
    refused = { stoppedWaiting: isStoppedWaiting(err), message: String(err?.message ?? err) };
    log(`the driver refused the answer after ${((Date.now() - answeredAt) / 1000).toFixed(1)} s: ${JSON.stringify(refused)}`);
  }
  record({ answer: 'Green', refused, refusedAfterS: (Date.now() - answeredAt) / 1000 });
  const outcome = await Promise.race([turn.outcome, sleep(60_000).then(() => ({ kind: 'still running after 60 s' }))]);
  log(`turn outcome: ${JSON.stringify(outcome)}`);
  record({ outcome });
  await Promise.race([events, sleep(5000)]);
  const gaveUpOk = refused?.stoppedWaiting === true && outcome.kind === 'failed' && /stopped waiting/.test(outcome.error?.message ?? '');
  const takenOk = refused === null && outcome.kind === 'completed';
  verdict = (EXPECT_TAKEN ? takenOk : gaveUpOk) ? 'PASS' : 'FAIL';
  await session.close();
} catch (e) {
  log(`probe threw ${e?.name}: ${String(e?.stack ?? e?.message ?? e).slice(0, 1500)}`);
  record({ thrown: e?.name, msg: String(e?.message ?? e).slice(0, 600) });
} finally {
  await ws.cleanup();
}
log(`RESULT driver gave-up check (hold ${HOLD_MS} ms, question timeout ${QTIMEOUT} ms): ${verdict}`);
record({ result: verdict });
await new Promise((r) => out.end(r));
process.exit(verdict === 'PASS' ? 0 : 1);
