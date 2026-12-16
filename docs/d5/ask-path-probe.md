# D5 probe: the ask path of the Claude Code and OpenCode drivers

Plan task `t1` of [`../plans/2026-12-12-d5-embodiment-integration.md`](../plans/2026-12-12-d5-embodiment-integration.md).
Run on 2026-12-13 on one machine (x86_64).

**Result: both harnesses can ask, hold and take one answer, through the path each driver
already uses.** No other path is needed: Claude Code does not need the compatibility bridge for
a question. Neither driver is wired to it yet; that is plan task `t4`.

## This was already measured in D2

`docs/d2/probe-approvals.md` (2026-11-26) records the same result for both harnesses, for a tool
approval (approved and denied) and for a free-text question, with holds of 20 seconds and of 5
minutes. Its probes are in `spikes/d2-approvals/`. The D5 spec's parked unknown `v1` says the
Claude Code driver's approvals "were never verified"; that was wrong when it was written: the D5
scope survey read `docs/d0/decisions.md` (decision 1, whose text is older) and did not read the
D2 record. Read the D2 record for the calls, the shapes of a request and of an answer, and what
each driver has to change.

## What was run today

The D2 probes, unchanged, once per harness, each in its own OpenShell sandbox created the way a
driver creates it (the built core's `SandboxWorkspaceFactory`). For these commands only, the
`openshell` binary was on `PATH` and `OPENSHELL_LOCAL_TLS_DIR` pointed at the gateway's client
TLS directory.

```bash
cd spikes/d2-approvals
PROBE_TAG=-d5 node claude-probe.mjs question allow-all
PROBE_TAG=-d5 node opencode-probe.mjs question
```

| Component | Version |
| --- | --- |
| OpenShell CLI | 0.1.10 |
| `@ai-sdk/harness` | 1.0.192 |
| `@ai-sdk/harness-claude-code` | 1.0.196 |
| OpenCode | 2.3.2 |
| Run image | `culture-agents-run:nocompat` (built without the Claude bridge's compatibility copy) |
| Models | Claude Code `haiku`, OpenCode `gateway/worker` (local model) |

The versions of the two adapters and of OpenCode are the ones the D2 probe ran. The run image is
a different one: D2 ran `culture-agents-run:dev`.

## What was seen

| Harness | Permissions | Hold | Result | Observed |
| --- | --- | --- | --- | --- |
| Claude Code, AI SDK adapter | `allow-all` (today's setting) | 20 s | pass | `askUserQuestions` tool call at 4.8 s; the stream ended with `finishReason "tool-calls"`, `turnState awaiting-tool-result`; files `README` before and after the hold; answered `ultraviolet-7341` with `continueStream` at 24.9 s; `colour.txt` contains `ultraviolet-7341`; final text `done` |
| OpenCode v2, server API | `allow` for everything (today's setting) | 20 s | pass | the model called `question`; `form.created` at 12.8 s; 1 pending form and the session active over the hold, files unchanged; reply posted to the form's reply route at 32.9 s; `form.replied`; `colour.txt` contains `ultraviolet-7341`; the execution ended `succeeded` |

Each probe passes only when a request was raised, nothing was written during the hold, and the
answer had the expected effect. The stream parts, server events and calls of both runs are in
`spikes/d5-ask-path/evidence/`. Both sandboxes were deleted by their probe.

## What this means for the ask path (task `t4`)

- **Can a question be caught?** Yes, for both. Claude Code: a `tool-call` part named
  `askUserQuestions`, after which the stream ends early. OpenCode: a `form.created` event, and
  the pending forms can also be read from the session's form route.
- **Can it be held?** Yes, for 20 seconds today and for 5 minutes in D2. The harness and its
  session stay alive in the sandbox while nothing is answered.
- **Can it be answered?** Yes, once, into the same turn: `continueStream` with a tool result for
  Claude Code, the form's reply route for OpenCode.
- **Does a question need a permission setting other than today's?** No. Both raised the question
  under the allow-everything setting the drivers use today. Only tool approvals need another
  setting (D2 record), and D5 does not ask for tool approvals.
- **What the drivers lack:** the Claude Code driver treats the end of the stream as the end of
  the turn, and its mapper turns an approval request into an error; the OpenCode driver does not
  read forms. The seam is there: a turn event of type `question` and `TurnHandle.answer`
  (`core/src/harness/common/types.ts`), used today by the stub driver only.

## Not measured

Nothing beyond the D2 record's own list was measured today. Still open from that list, and
relevant to `t4`:

- a wait longer than 5 minutes (the Claude Code adapter has a question timeout whose default was
  not found; measured later the same day at 10 minutes, see "A question that waits long" in
  `ask-path-live.md`);
- the worker process ending while a question is pending;
- steer or cancel while a question is pending;
- more than one pending question, and a second answer to the same question;
- an answer by option id (only free text was sent);
- repetition: one run per harness today; another model may decline to call the question tool;
- a run's deadline while a question waits.
