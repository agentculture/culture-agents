# D4: what a direct caller may rely on

D4 is the gate where a culture-rules workflow step hands its work to an agent through the control plane of
this repository. This page is the record of what any **direct caller** of the control API may rely on
in D4. A direct caller is a program that talks to the core's control socket itself: culture-rules'
new agent actor, embodiment (D5), and any other agent on the core's machine. It is not only for
culture-rules. The spec is `docs/specs/2026-12-09-d4-workflow-integration.md` and the plan is
`docs/plans/2026-12-09-d4-workflow-integration.md`. The contract is `contract/README.md`.

**State of the build.** In this repository the 4.2 contract, the core's handling of it, the `agents`
CLI at 4.2 and the reference client are built. The culture-rules side comes later, and each such item
is marked (planned) below. The acceptance of D4 on a
real machine is not run: it is NOT VERIFIED, and no statement here is a measured result of it.

## What D4 builds, and what it does not

- D4 adds control API 4.2 to this repository, a Python reference client in `reference/python-client/`,
  and the `--base-commit` flag and the final message in the `agents` CLI.
- Everything else of D4 is built in culture-rules, a sibling repository: a new agent actor that submits
  runs here, its node hooks and its guide (planned). Work there goes through the `communicate` skill
  and that repository's own pull requests.
- **D4 builds nothing inside embodiment.** Embodiment's use of the control API is D5 (planned). This page
  says what embodiment needs to call the API, so that D5 does not have to guess.

## The state this replaced

Each statement below is the D4 before state (claims `c25` and `c27`), read from the code on origin on
2026-12-09. The commits surveyed are culture-rules `08be157c` (its origin/main) and cultureagent
`4fefe69`. Line numbers were checked against those commits when this page was written.
Paths in the first column are relative to each repository's root.

| Before (2026-12-09) | Where it is shown | After D4 |
| --- | --- | --- |
| A culture-rules agent step reaches an agent through a cultureagent bridge: `BridgeAgentActor` posts to the bridge's `/v1/invocations`. | culture-rules `culture_rules/actors/agent.py` lines 849 to 850 (the class), 347 (`INVOCATIONS_PATH`), 433 to 441 (the request body) | A new agent actor submits to this core (planned). The bridge actor stays beside it until D6 |
| The step's deadline is never sent to the bridge. The step's deadline is now plus `timeout_s`, default 3600. The bridge waits for its own 3600 seconds. | culture-rules `culture_rules/engine/runs.py` lines 321 and 1550 to 1557; `actors/agent.py` lines 433 to 441 (no deadline in the body); cultureagent `cultureagent/bridges/core/config.py` line 71 and `runner.py` line 284 | A run's deadline is the step's deadline less a margin of 60 seconds. The core ends the run `timed_out` at it (planned) |
| The bridge makes its own worktree for each invocation, from a bare cache it keeps for each clone URL. | cultureagent `cultureagent/bridges/core/workspace.py` lines 224 to 236 and 283; `config.py` lines 104 to 105 | The run's repository is a checkout on the core's machine that the allow-list names. The core builds the sandbox from it |
| The result is a callback that the bridge posts to a URL the actor gives. The actor writes the invocation to its store (collection `bridge_invocations`) before the post, and redelivers from the store on each node cycle. | culture-rules `actors/agent.py` lines 433 to 441 (the callback in the body), 526 (the collection), 1093 (the record is written before the post); `node/daemon.py` lines 503 to 505 (`redeliver_bridge`); cultureagent `bridges/core/server.py` lines 437 to 447 (callback required for an async job) | The actor reads the run through the control socket and keeps the run id in its store (planned) |
| A caller cannot steer, answer or see the run from the control plane. The bridge's routes are start, cancel, read back and capabilities. | cultureagent `bridges/core/server.py` lines 12 to 22 | The run is a run of the control plane: `agents runs list`, `show`, `attach`, `steer`, `cancel` and `logs` reach it |
| The node cancels a bridge invocation whose attempt is over. | culture-rules `node/daemon.py` lines 510 to 516 and 443 (`cancel_orphans`, `_bridge_adapter`) | The new actor cancels with the run token (planned) |
| The agent factory picks the class from the stored actor: with `bridge_url` set it is `BridgeAgentActor`, otherwise `ColleagueActor`. | culture-rules `culture_rules/node/actors.py` lines 92 to 112 | A third kind, chosen by its own parameter, sits beside the two (planned) |
| No committed workflow has a bridge agent step. The PR fixer was removed in 0.43.0. The one documented consumer, the Jira conversation, is configured live. | culture-rules `CHANGELOG.md` line 133 (entry at line 129); `docs/operations/jira-conversations.md` lines 7, 23 and 124 to 133 | Unchanged: the Jira conversation stays on the bridge (decision G, below) |

**What was not read.** The actors and the agent steps that are live in culture-rules' store were not
read. They are configured live and never committed, so which workflows would move in D4 is known only
from the documents above. This is an open park of the spec (unknown, not blocking). Do not read this
page as a list of the live workflows.

## What API 4.2 adds

API 4.2 is a MINOR addition to 4.1. A 4.1 client works with a 4.2 core. A 4.2 client refuses a 4.1
core on connect. The version rule is `contract/README.md`, "Changes in 4.2". Two things are added:

1. **A base commit on the local submit.** `base_commit` is optional on `POST /v1/runs`. It is the full
   commit id the run starts from, the same field the remote submit already has. With it, a branch that
   moves after the submit does not change the run. Without it, the run starts from the start ref the
   operator configured for the harness (the repository's HEAD unless another is configured), resolved
   at acceptance, as in 4.1. A caller that needs one exact commit names it. The core looks the commit up in the repository and
   fetches nothing: a commit the checkout lacks is `invalid` with `field: "/base_commit"`, and no run is
   created. The commit is part of the idempotency digest, so the same key with another commit is
   `conflict`. The core looks the commit up with `git cat-file -e`, so a commit that exists
   only as an unreachable object also passes.
2. **The agent's final message in a run's result.** `final_message` is the agent's text after the run's
   last tool output. It is beside `summary`, which is unchanged (all text output joined). A run with no
   such text has no `final_message` field: never an empty string, never null. The core sends the field
   only to a caller that announced 4.2 in its `Agents-Api-Version` header. A tool call does
   not end the text before it; only a tool output does. A run that used no tool has all its text as
   its final message. Text that is only white space counts as none.

Nothing else changes in 4.2. The bridge's other outputs (`head_before`, `head_after`, the worktree, the
changed files, `threads_addressed`) have no equivalent and are dropped (decision C).

## How a direct caller submits, reads and cancels a run

A caller connects to the core's Unix socket (`$CULTURE_AGENTS_SOCKET`, else the paths in `CLAUDE.md`).
The socket is mode 0600 in a 0700 directory, with no network transport, so a caller must be a process of
the core's own user on the core's machine. The caller checks the version on connect (`GET /v1/version`)
and sends its own in the `Agents-Api-Version` header.

- **Submit.** `POST /v1/runs` (`agents runs submit`). The body names the agent, the harness, the
  repository (an absolute path of a checkout on the core's machine), the task, an absolute deadline,
  a caller (`operator` or `agent` with an id), an idempotency key, and from 4.2 an optional
  `base_commit`. Dispatch needs an allow-list entry that matches the agent, the harness and the
  repository exactly. The caller reference is optional and is untrusted data: the core stores it and never
  acts on it. The answer carries the run id and, once, the run token. If the answer is lost, repeat the
  submit with the same key: it returns the run and no token (the key is remembered for 7 days).
- **Read.** `GET /v1/runs/{run_id}` for the state; `GET /v1/runs/{run_id}/attach?after=` for the event
  stream, which closes after the terminal event; `GET /v1/runs/{run_id}/events?after=&limit=` for a page
  of events from a cursor; `GET /v1/runs/{run_id}/result` for the result (state, summary, the branch
  `runs/<id>`, commit ids, the error, and from 4.2 the final message). There is no callback and no
  blocking read: a caller polls or follows the cursor. A list has no filter by caller reference.
  Terminal states are `succeeded`, `failed`, `cancelled`, `timed_out`, `unknown` and `unanswered`.
  `succeeded` means the turn ended cleanly, not that the task was done.
- **Cancel.** `POST /v1/runs/{run_id}/cancel` with the run token in the body (`agents runs cancel`). A
  cancel on a run that has already ended answers `conflict`.
- **Steer** also needs the token, and it lands in the running turn: it is not preemption. **Answer** is
  accepted only for the stub harness; Claude Code and OpenCode report `answer` unsupported. A run's
  question inside a workflow is follow-up E (below).

Control API 4.2 holds the same routes as 4.1; `contract/api.json` is the authoritative list.

## The run token

The rule, from `contract/README.md` ("Changes in 4.0") and `CLAUDE.md`:

> A submit returns the run's `run_token` once, never on a replay (the core keeps only its hash);
> `steer`, `cancel` and `answer` must carry it (missing is `invalid`, wrong or absent on the core is
> `denied`).

- One exception, owner-approved (deviation d1): the socket's owner may cancel, and only cancel, a run
  without the token by sending `without_token: true` in place of `run_token`. The core accepts it only on
  its own control socket, never over the fleet transport, and records in the run's events that the cancel
  was made without the token.
- A caller **must keep the token out of any replicated or shared store and out of logs**, and out of
  error messages. The token is control of the run. culture-rules keeps it in a file of mode 0600 on the
  pinned machine (planned), not in its replicated store, which every node reads.
- A caller that loses the token cannot steer or answer the run. If it runs on the core's own socket, it
  can still cancel with `without_token`.
- Never write a real token into a test, a fixture, a log, a document or a commit.

## Refusal codes

Every refusal is an `error.json` body with a code, a message and `retryable`. There are ten codes.
What a caller does with each:

| Code | HTTP | Retry | What a direct caller does |
| --- | --- | --- | --- |
| `invalid` | 400 | no | Fix the request. In 4.2, `field: "/base_commit"` means the commit is not in the checkout; a body without the token is `invalid` with `field: "/run_token"` |
| `denied` | 403 | no | No allow-list entry matches, or the token is wrong or absent. Ask the operator for an entry; never retry the same request |
| `not_found` | 404 | no | Unknown agent, harness, run or path |
| `conflict` | 409 | varies | The run's state does not allow the action (for example a cancel after the end), or the key was used with a different request (then `retryable` is false) |
| `limit_reached` | 429 | yes | A limit the operator set has no room; nothing is queued. Try again later |
| `admission_held` | 429 | yes | An admission signal holds the submit. Returned by the remote submit route only |
| `unsupported` | 422 | no | The harness cannot do it (steer, answer, pause, resume, delegation) |
| `incompatible_version` | 412 | no | Another MAJOR, or a 4.2 client on a 4.1 core. Upgrade together |
| `unavailable` | 503 | yes | The core, the sandbox, the harness or the worker cannot be reached. With `retry_after_ms`, retry shortly |
| `internal` | 500 | no | A failure of the core. Report it |

Two limits a caller should plan for: finished run directories are removed after 30 days, and an
idempotency key is remembered for 7 days. A run whose turn completed but whose commits could not be
collected keeps its sandbox for 7 days, and the failure message says how to fetch the work.

## What a direct caller such as embodiment needs

To submit, read and cancel a run, a local caller needs these and nothing from culture-rules:

1. The socket path and permission to use it (the core's own user, on the core's machine).
2. An allow-list entry for its agent, harness and repository, written by the core's operator.
3. A client that connects over the Unix socket, checks the version, sends an idempotency key on
   every submit, steer and cancel, and reads the event stream. The reference client in
   `reference/python-client/` is cited into a caller, not installed: it has no dependency
   beyond the standard library. The `agents` CLI's client cannot be cited unchanged, because it reaches
   `agentfront` and `jsonschema`.
4. A place to keep the run token that is not shared and not logged.

D4's acceptance starts one run from a direct caller that is not culture-rules (planned). That run is
NOT VERIFIED until `docs/d4/` carries its record.

## Decisions of the owner (2026-12-09)

- **A.** The core runs on one machine for D4, and the culture-rules agent actor is pinned to that
  machine. A core on each culture-rules node machine is not part of D4.
- **B.** A step names a repository by clone URL and a commit. The stored actor maps each clone URL to a
  checkout on the core's machine, and a URL with no mapping is refused. Nothing fetches a commit into the
  checkout: the commit must already be there, and the workflow's author keeps the checkout current.
- **C.** A step receives the run id, the state, the final message, the branch and the commit ids.
- **D.** Control API 4.2, the two additions above.
- **F.** The new actor sits beside the old ones. The unused mesh actor and its extra are removed in D4.
  The bridge actor and the colleague actor stay until D6.
- **H.** One agent principal for each culture-rules node. The core's allow-list is the authority for a
  workflow caller.

## What still holds cultureagent's bridges after D4

D4 does not say that cultureagent's bridges can be retired. They stay for two reasons:

- **The Jira conversation (decision G).** Its operate role is an unsandboxed path on the machine, and
  the control plane has no such role. That conversation stays on the cultureagent bridge. An unsandboxed
  role in culture-agents, or another answer, is follow-up G.
- **The bridge actor until D6.** `BridgeAgentActor` and the colleague actor stay in culture-rules until D6,
  so a step can go back by naming the bridge actor again. Removing the bridge actor is D6.

Nothing is archived: recovery is the condition for archiving `agent-lifecycle` and `cultureagent`, and
D4 supplies evidence, not that decision.

## Follow-ups, not in D4

- **E.** A run's question inside a workflow. For D4 a question is not shown as a culture-rules ask.
  Questions work end to end only with the stub harness, and Claude Code and OpenCode have no ask path.
  A person cannot yet own a run through the chat bridge either (`docs/d3/part-one.md`).
- **G.** The Jira conversation with the operate role, which stays on the cultureagent bridge (above).

## Not built

Automatic placement across hosts, `pause`, `resume`, delegation, `artifacts`, a core on each node
machine, a callback or a blocking read, a fetch of a commit into the checkout, and everything of D5
and D6 are not built (planned). A real harness on aarch64 is NOT VERIFIED.
