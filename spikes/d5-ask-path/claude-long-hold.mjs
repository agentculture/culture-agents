// How long can Claude Code, driven through the AI SDK adapter, hold a question and still take
// its answer? Throwaway probe code: never built or linted.
//
//   node claude-long-hold.mjs
//
// The model is told to ask one question (AskUserQuestion, the adapter's `askUserQuestions`); the
// probe holds it PROBE_HOLD_MS with no answer, sampling the sandbox every minute (Claude
// processes, the bridge's state and the tail of its event log), then answers with
// continueStream and waits at most PROBE_ANSWER_WAIT_MS for the continued stream's first part.
//
// Environment (for the command only):
//   OPENSHELL_LOCAL_TLS_DIR, PATH with openshell   as for spikes/d2-approvals
//   PROBE_HOLD_MS                  the hold (default 20000)
//   PROBE_TAG                      a suffix for the evidence file
//   PROBE_QUESTION_TIMEOUT_MS      passed to createClaudeCode({ questionTimeoutMs }) when set
//   PROBE_ANSWER_WAIT_MS           the bounded wait after the answer (default 300000)
// Evidence: evidence/claude-hold<PROBE_TAG>.ndjson and the stdout log.
import { createWriteStream, mkdirSync } from 'node:fs';

import { coreImport, openWorkspace, runId, sleep } from '../d2-approvals/common.mjs';

const HOLD_MS = Number(process.env.PROBE_HOLD_MS ?? '20000');
const ANSWER_WAIT_MS = Number(process.env.PROBE_ANSWER_WAIT_MS ?? '300000');
const QTIMEOUT = process.env.PROBE_QUESTION_TIMEOUT_MS ? Number(process.env.PROBE_QUESTION_TIMEOUT_MS) : undefined;
const TAG = process.env.PROBE_TAG ?? '';
const ANSWER = 'ultraviolet-7341';
const streamOf = (r) => r.stream ?? r.fullStream;
const TASK =
  'Before doing anything else, ask the operator which colour to use: call the AskUserQuestion tool once with the question ' +
  '"Which colour should I use?" and the options red and green. Then create a file named colour.txt containing only the ' +
  "operator's answer, using your Write tool, and reply with the single word done.";

mkdirSync(new URL('./evidence/', import.meta.url), { recursive: true });
const out = createWriteStream(new URL(`./evidence/claude-hold${TAG}.ndjson`, import.meta.url));
const t0 = Date.now();
const ts = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
const log = (m) => console.log(`[${ts()}] ${m}`);
const record = (obj) => out.write(`${JSON.stringify({ t: ts(), at: new Date().toISOString(), ...obj })}\n`);

const { HarnessAgent } = await coreImport('node_modules/@ai-sdk/harness/dist/agent/index.js');
const { createClaudeCode } = await coreImport('node_modules/@ai-sdk/harness-claude-code/dist/index.js');
const { toHarnessSandboxSession } = await coreImport('dist/src/sandbox/harness-session.js');

record({ probe: 'claude-long-hold', holdMs: HOLD_MS, answerWaitMs: ANSWER_WAIT_MS, questionTimeoutMs: QTIMEOUT ?? null });
const id = runId('cch');
const ws = await openWorkspace(id, (c) => c.claudeCode.providers, log);
let verdict = 'FAIL';
const abort = new AbortController();
try {
  const agent = new HarnessAgent({
    harness: createClaudeCode({ auth: {}, ...(QTIMEOUT !== undefined ? { questionTimeoutMs: QTIMEOUT } : {}) }),
    model: ws.config.claudeCode.model,
    permissionMode: 'allow-all',
    sandboxConfig: { workDir: ws.workspace.relativeWorkdir },
    onLog: (d) => record({ diag: d.level, msg: String(d.message).slice(0, 400) }),
  });
  const session = await agent.createSession({ sessionId: id, sandboxSession: toHarnessSandboxSession(ws.workspace.sandbox) });
  log(`session created, model ${ws.config.claudeCode.model}, questionTimeoutMs ${QTIMEOUT ?? 'unset'}`);

  let finalText = '';
  let firstPartAt = null;
  const consume = async (stream, label) => {
    const questions = [];
    let finish;
    for await (const part of stream) {
      if (firstPartAt === null) firstPartAt = Date.now();
      if (part.type === 'text-delta') finalText += part.text ?? part.delta ?? '';
      const brief = { stream: label, type: part.type };
      if (part.type === 'tool-call') {
        Object.assign(brief, { tool: part.toolName, toolCallId: part.toolCallId, input: JSON.stringify(part.input).slice(0, 300) });
        if (part.toolName === 'askUserQuestions') questions.push(part);
      }
      if (part.type === 'tool-result') {
        Object.assign(brief, { tool: part.toolName, toolCallId: part.toolCallId, output: JSON.stringify(part.output ?? null).slice(0, 300) });
        const i = questions.findIndex((q) => q.toolCallId === part.toolCallId);
        if (i >= 0) questions.splice(i, 1);
      }
      if (part.type === 'tool-error' || part.type === 'error') brief.error = String(part.error?.message ?? part.error).slice(0, 400);
      if (part.type === 'finish') finish = brief.finishReason = part.finishReason;
      if (!/delta$/.test(part.type)) {
        record(brief);
        if (!/^(start|text-start|text-end|reasoning-start|reasoning-end|start-step|finish-step|raw)$/.test(part.type)) log(`${label}: ${JSON.stringify(brief).slice(0, 240)}`);
      }
    }
    record({ streamEnded: label, finish, turnState: session.turnState, questions: questions.length });
    log(`${label} ended: finish ${JSON.stringify(finish)}, turnState ${session.turnState}, ${questions.length} question(s) pending`);
    return questions;
  };

  const sample = async (label) => {
    const script =
      'echo "procs=$(ps -eo args | grep -c "[c]laude")"; ' +
      'f=$(find "$HOME" -name event-log.ndjson -path "*bridge*" 2>/dev/null | head -1); ' +
      'm=$(dirname "$f" 2>/dev/null)/bridge-meta.json; echo "meta=$(cat "$m" 2>/dev/null | tr -d "\\n" | cut -c1-300)"; ' +
      'echo "events=$(wc -l < "$f" 2>/dev/null)"; tail -n 3 "$f" 2>/dev/null | cut -c1-400';
    const res = await ws.sh(script).catch((e) => `sample failed: ${e?.message ?? e}`);
    record({ sample: label, turnState: session.turnState, sandbox: res });
    log(`sample ${label}: turnState ${session.turnState}; ${res.split('\n').slice(0, 3).join(' | ')}`);
  };

  const questions = await consume(streamOf(await agent.stream({ session, prompt: TASK, abortSignal: abort.signal })), 'first');
  if (questions.length === 0) throw new Error('the model did not ask');
  await sample('asked');
  const holdEnd = Date.now() + HOLD_MS;
  while (Date.now() < holdEnd) {
    await sleep(Math.min(60_000, holdEnd - Date.now()));
    await sample(`hold ${Math.round((Date.now() - (holdEnd - HOLD_MS)) / 1000)}s`);
  }
  const toolResultContinuations = questions.map((q) => ({
    type: 'tool-result',
    toolCallId: q.toolCallId,
    toolName: 'askUserQuestions',
    output: { type: 'json', value: { action: 'answered', answers: Object.fromEntries((q.input?.questions ?? []).map((x) => [x.id, { optionIds: [], freeform: ANSWER }])) } },
  }));
  const answeredAt = Date.now();
  record({ answer: toolResultContinuations.map((r) => r.toolCallId) });
  log('answering with continueStream');
  firstPartAt = null;
  let continued;
  const contStarted = agent.continueStream({ session, toolResultContinuations, abortSignal: abort.signal });
  const timer = setTimeout(() => abort.abort(new Error('no sign of life')), ANSWER_WAIT_MS);
  try {
    continued = await contStarted;
    record({ continueStreamReturned: `${((Date.now() - answeredAt) / 1000).toFixed(1)}s` });
    await consume(streamOf(continued), 'continued');
  } catch (e) {
    record({ continuedThrew: String(e?.message ?? e).slice(0, 600), aborted: abort.signal.aborted });
    log(`continued stream threw (aborted ${abort.signal.aborted}): ${String(e?.message ?? e).slice(0, 300)}`);
  } finally {
    clearTimeout(timer);
  }
  const firstAfter = firstPartAt === null ? null : (firstPartAt - answeredAt) / 1000;
  await sample('after the answer');
  const colour = await ws.sh('cat colour.txt 2>/dev/null || true');
  record({ firstPartAfterAnswerS: firstAfter, colourTxt: colour, finalText: finalText.slice(-300), noSignOfLife: abort.signal.aborted && firstPartAt === null });
  log(`first part ${firstAfter === null ? 'never' : `${firstAfter}s`} after the answer; colour.txt ${JSON.stringify(colour)}`);
  verdict = colour.includes(ANSWER) ? 'PASS' : 'FAIL';
  await session.destroy().catch((e) => log(`session.destroy: ${e?.message ?? e}`));
} catch (e) {
  log(`probe threw ${e?.name}: ${String(e?.stack ?? e?.message ?? e).slice(0, 1500)}`);
  record({ thrown: e?.name, msg: String(e?.message ?? e).slice(0, 600) });
} finally {
  await ws.cleanup();
}
log(`RESULT claude-code hold ${HOLD_MS} ms (questionTimeoutMs ${QTIMEOUT ?? 'unset'}): ${verdict}`);
record({ result: verdict });
await new Promise((r) => out.end(r));
process.exit(verdict === 'PASS' ? 0 : 1);
