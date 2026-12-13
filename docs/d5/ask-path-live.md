# D5: the ask path, one live run per harness

Plan task `t4` of [`../plans/2026-12-12-d5-embodiment-integration.md`](../plans/2026-12-12-d5-embodiment-integration.md),
obligation `o6`. Run on 2026-12-13 on one machine (x86_64), once per harness.

**Result: both passed.** A run on Claude Code and a run on OpenCode each asked a question that
the worker stored; the run waited; the core was stopped and started while the question waited;
one answer through `agents runs answer` reached the harness; the same run went on and ended
`succeeded` with the answer in a committed file. A second answer was refused.

## What ran

- A core started from this change's build (`core/dist/src/daemon/main.js`), on a control socket,
  a store, a configuration directory and an allow-list of its own, for this test only. The
  machine's installed core and its service were not touched.
- Real harnesses in OpenShell sandboxes, as a run uses them: OpenShell 0.1.10, the run image
  `culture-agents-run:nocompat`, `@ai-sdk/harness` 1.0.192 with `@ai-sdk/harness-claude-code`
  1.0.196 (Claude Code 2.1.319, model `haiku`), OpenCode 2.3.2 (model `gateway/worker`, local).
- The `agents` CLI of this change: `runs submit`, `runs show`, `runs answer`, `runs logs`,
  `runs result`.
- A repository made for the test, with one commit.

The task given to Claude Code: ask the operator "Which colour should I use?" with the options
red and green through the AskUserQuestion tool, then write the answer to `colour.txt` and reply
`done`. The task given to OpenCode: the same, through its question tool.

## What was seen

| Step | Claude Code | OpenCode |
| --- | --- | --- |
| The capability report before the run | `answer` supported | `answer` supported |
| Submit to the question listed by `runs show` | 8 s | 6 s |
| The pending question | kind `question`, text "Which colour should I use?", choices `option-1` red and `option-2` green, free text accepted, an answer limit 12 hours later | the same text, choices `c1` red and `c2` green, free text accepted, the same limit |
| Held with no answer | 20 s; no commit on the run's branch | 20 s; no commit on the run's branch |
| The core stopped and started | `runs show` afterwards: state `running`, the same question id pending | the same |
| `runs answer` with the text `ultraviolet-7341` | accepted | accepted |
| The same answer command again | refused, `conflict`, exit 1 | refused, `conflict`, exit 1 |
| The end | `succeeded` 9 s after the answer; final message `done` | `succeeded` 12 s after the answer; final message `done` |
| The run's events | one `run.question`, one `run.answer`, one `run.refused` | the same |
| `colour.txt` on the run's branch | `ultraviolet-7341`, one commit | `ultraviolet-7341`, one commit |

Both sandboxes were gone after the runs (`openshell sandbox list` showed none).

## Claude Code repeated on the final code

After the Claude Code driver's loop was restructured (commit `0e8bb46`), the Claude Code live
run was repeated on 2026-12-13 on the final code, once. The question was listed 5 seconds after
the submit and held 20 seconds. The core was stopped and started with the same question still
pending. One answer was accepted, the same answer again was refused with `conflict`, and the run
ended `succeeded` with the answer in `colour.txt` on its branch. The OpenCode run was not
repeated: its driver did not change after its run.

## A question that waits long (2026-12-13)

### What was seen

One run on a private core built from 0.22.0 (Claude Code through the AI SDK adapter in an
OpenShell sandbox, model `haiku`). The run asked its question (event 4, `run.question`, 10:42:35
UTC). Nobody answered for 46 minutes, and the run wrote no event in that time. At 11:28:46 UTC
an answer was sent; the core accepted it (event 5, `run.answer`) and the question left the pending
list. Then nothing: no output, no error, no change of state, until the run was cancelled. Three
runs that day with a 20 second wait had worked, and the D2 probe had held 5 minutes.

### The cause

The adapter holds a question in a Claude Code `PreToolUse` hook (in
`@ai-sdk/harness-claude-code` 1.0.196, `src/bridge/index.ts`: the hook awaits
`turn.requestToolResult`, and its `timeout` is set only when `questionTimeoutMs` is given). Unset,
the hook's timeout is Claude Code's own default, which was measured here: **10 minutes**. When it
passes, inside the sandbox:

1. Claude Code fails the tool call: "Error: PreToolUse hook did not respond before its timeout
   (host client may be unreachable). The tool call was not executed".
2. The model goes on without the host. In every run here it asked the same question again under a
   new call id, which the host never saw (its stream had already ended), and waited 10 minutes
   more; after a few of these it ended its turn with a text saying it could not ask.
3. An answer sent after that goes to the first call. `continueStream` takes it; the bridge finds
   no question waiting for that call and keeps the answer, which nothing reads.

So the run stays `running` with its answer recorded, and the driver of 0.22.0 had no way to tell.
What the continued stream shows depends on the moment of the answer: while the model waits on a
question the host never saw, the stream yields the AI SDK's own `start` part and then nothing;
once the model's turn has ended, it replays the harness's own error for the latest question call
and the model's closing text, and then ends with finish reason `stop` (a run that 0.22.0 would
have ended `succeeded`).

### What was measured

Probe `spikes/d5-ask-path/claude-long-hold.mjs`: a real sandbox per hold, the run image
`culture-agents-run:nocompat`, model `haiku`, one question, held with no answer, then one
free-text answer with `continueStream`; the continued stream is read for at most 5 minutes. The
sandbox was sampled every minute (Claude processes, the bridge's state and its event log).
Evidence in `spikes/d5-ask-path/evidence/claude-hold-*.ndjson`. All runs started at 11:32 to
11:33 UTC and ran side by side.

| Hold | Adapter `questionTimeoutMs` | Answer taken | After the answer | In the sandbox during the hold |
| --- | --- | --- | --- | --- |
| 20 s | unset | yes | first part from the bridge 0.02 s after; `colour.txt` written; finish `stop` 3 s after | event log unchanged |
| 6 min | unset | yes | the same, 3 s | unchanged |
| 9 min | unset | yes | the same, 3 s | unchanged |
| 11 min | unset | no | only `start`, then nothing for 5 minutes | at 10 min: the hook's timeout error for the call; the model asked again under a new call id |
| 15 min | unset | no | only `start`, then nothing for 5 minutes | the same |
| 20 min | unset | no | the harness's error for the second call, the model's closing text, finish `stop`; no `colour.txt` | the second question timed out at 20 min too |
| 30 min | unset | no | only `start`, then nothing for 5 minutes | the same pattern |
| 30 min | 43 200 000 (12 h) | yes | first part 0.01 s after; `colour.txt` written; finish `stop` 3 s after | event log unchanged for 30 minutes |

OpenCode, `spikes/d2-approvals/opencode-probe.mjs question` with a hold of 30 minutes (evidence
`spikes/d5-ask-path/evidence/opencode-question-30m.ndjson`): the form stayed pending for the whole
hold with the session active; the reply was taken at once (`form.replied`, the question tool's
success), the model wrote `colour.txt` with the answer and the execution ended `succeeded` 4 s
after the answer. No timeout of OpenCode's own was seen.

The driver's checks, run live with the built core (`spikes/d5-ask-path/claude-driver-gave-up.mjs`:
the driver's own turn code and agent factory, with only the question timeout shortened to 60 s so
that the harness gives up within minutes):

| Hold | Question timeout | What the driver did |
| --- | --- | --- |
| 90 s | 60 s | the answer refused 20.0 s after it (`StoppedWaitingError`: no sign of life); the turn `failed`, "Claude Code stopped waiting for the answer to its question" |
| 120 s | 60 s | the answer refused 1.6 s after it (the harness's own error for its second call replayed); the turn `failed` with that reason |
| 20 s | 43 800 s (the driver's setting) | the answer taken 0.7 s after it; `colour.txt` written; the turn `completed` |

Two earlier versions of the check, also run live, are kept as evidence
(`claude-driver-gave-up-first-fix` and `-second-fix`): counting any bridge part as a sign of life
took the answer and the turn ended `completed`, and looking only for an error on the answered call
missed the error on the second call. Both are what the final check corrects.

### What changed (0.22.0 to this change)

- The Claude Code driver sets the adapter's `questionTimeoutMs` to 12 hours and 10 minutes
  (`CLAUDE_QUESTION_TIMEOUT_MS` in `core/src/harness/claude-code/agent.ts`), past the longest
  question limit the worker gives, so the worker's limit comes first and the run ends
  `unanswered` as the contract says.
- If the harness has stopped waiting anyway, the driver finds it at the answer
  (`core/src/harness/claude-code/taken.ts`): it reads the continued stream for at most 20 seconds
  until it shows whether the harness took the answer. Silence past the AI SDK's own `start`, or
  the harness's own error for a question call the host answered or never saw, means it did not:
  the answer is refused, the worker withdraws the question and answers the caller `conflict` (no
  `run.answer`), and the run ends `failed` with a message that says Claude Code stopped waiting.
  Such an error seen later in the continued stream fails the run too, instead of `succeeded`.
- The OpenCode driver refuses an answer the same way when the server answers its reply with 404
  (it no longer holds the form); the run then ends as the server's session says. A form the
  server cancels and announces already withdrew its questions.

## Not verified

- One run per harness, one model each. Another model may not call its question tool.
- A wait longer than 30 minutes (Claude Code with the driver's question timeout, and OpenCode).
  The 12-hour limit was not reached; that Claude Code honours a hook timeout of 12 hours and 10
  minutes is inferred from the 30-minute hold with 12 hours, not measured to the end.
- The long holds were run with the probes, not through a core and the `agents` CLI; the driver's
  checks ran the driver's turn code directly, without a worker.
- An OpenCode server that drops a form without announcing it (the 404 path is tested with the
  fake server only); OpenCode gave no sign of a question timeout of its own in 30 minutes.
- A steer or a cancel while a question waits, on a real harness (tested with fakes).
- Several questions in one call, a multiple-choice question, and an answer by choice id
  (only free text was sent), on a real harness.
- The worker process ending while a question waits. Only the core was stopped; the worker
  stayed alive, as it does when the service restarts.
- The installed core: it runs the previous release until it is upgraded.
- aarch64.
