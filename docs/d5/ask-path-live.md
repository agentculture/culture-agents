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

## Not verified

- One run per harness, one model each. Another model may not call its question tool.
- A wait longer than 20 seconds here (5 minutes in the D2 probe). The 12-hour limit was not
  reached, and the Claude Code adapter's own question timeout was not found.
- A steer or a cancel while a question waits, on a real harness (tested with fakes).
- Several questions in one call, a multiple-choice question, and an answer by choice id
  (only free text was sent), on a real harness.
- The worker process ending while a question waits. Only the core was stopped; the worker
  stayed alive, as it does when the service restarts.
- The installed core: it runs the previous release until it is upgraded.
- aarch64.
