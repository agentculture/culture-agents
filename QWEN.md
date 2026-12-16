# QWEN.md

This file provides guidance to Qwen Code when working with code in this
repository. Qwen Code's context loader reads both `QWEN.md` and `AGENTS.md`
in a directory, and this repo ships both. `AGENTS.md` is mainly OpenCode's
file and holds harness-neutral project context. This file adds what is
specific to Qwen Code, and where the two differ, this file wins.

## What this project is

`culture-agents` is the **agent control plane** for AgentCulture: direct
dispatch, persistent sessions and runs, and lifecycle control over harness
adapters, **independent of chat**. It ships as two packages from one repo: the
TypeScript core `@culture.dev/agents` (`core/`, Node 22 or newer) and the
Python CLI `agents` (package `culture_agents`, PyPI dist `culture-agents`),
which is a client of the core over a Unix socket.

**Current state:** the D1 slice plus D2 (part one on a single host, part two across hosts) and D3 part one (D3 part two is built in culture-chat, exercised on one real machine and accepted by the owner on 2026-12-09), a control plane
without chat.

- The core serves the control API on a Unix socket, stores runs on disk (one
  detached worker process per run), and runs harnesses inside an NVIDIA
  OpenShell sandbox. A run's repository enters the sandbox as a git bundle,
  and its commits return over SSH into a `runs/<id>` branch.
- Harnesses: Claude Code (through the Vercel AI SDK adapter) and OpenCode v2
  (through its own server API), plus a stub driver for tests. Codex is not
  verified.
- `contract/` holds the JSON Schemas that are the source of truth for the
  control API, with fixtures; the core and the CLI are both tested against
  them.
- CLI verbs: `agents agents list|status|aliases` and `agents runs
  submit|list|show|attach|steer|cancel|logs|result|answer`, `agents branches list|remove`, plus `whoami`, `learn`,
  `explain`, `overview`, `doctor`, `cli overview`. With no core running they
  exit 2 with a hint.
- `agents service install|status|uninstall` installs the core as the systemd
  user unit `culture-agents-core.service` (`docs/core-service.md`): a dry run
  unless `--apply`; it writes the unit, enables and starts it, waits for the
  control socket, and prints `loginctl enable-linger <user>` when lingering is
  off (never runs it). The unit starts with the machine when it is enabled and
  lingering is on; a stop or restart of it leaves the workers of running runs
  alone (`KillMode=process`; seen on a real machine with a throwaway unit and a detached child; a real run's worker across a restart of the unit is NOT VERIFIED). It installs and upgrades no core: the operator points
  `--core-main` at a built `dist/src/daemon/main.js`.
- D2 part one (single host, `docs/d2/part-one.md`): after a restart the core takes
  back live control of surviving workers; several runs may be active in one
  repository (no limit unless the operator configures one, then `limit_reached`);
  a repeated idempotency key on submit, steer or cancel takes effect once; a
  run's question waits on disk and is answered once with `agents runs answer`
  (the stub harness, and Claude Code and OpenCode since D5: built; the live run per harness is recorded in `docs/d5/ask-path-live.md`); run branches can be listed and removed; the capability
  report shows limits, active runs and the heat signal, and for OpenCode the
  model gateway's admission; tracing to a local Langfuse (endpoint path
  unconfirmed). Steer is **not preemption**: it lands in the running turn.
  `succeeded` means the turn ended cleanly, not that the task was done. No
  hold of 12 hours was measured (the longest was 30 minutes). Acceptance is
  `tests/acceptance/d2/` and `docs/d2/part-one-acceptance.md`; its live rows
  are NOT VERIFIED until filled in.
- D3 part one (the chat split; `docs/d3/part-one.md` says what a calling agent may
  rely on): control API 4.0 here (the caller reference, the run token and the run's
  trace context) and `tests/acceptance/d3/` (stopping a chat server changes no run);
  culture-chat 0.12.0 holds the chat node, links between nodes, agent accounts and
  their import, the run bridge and service units. Accepted on 3 real machines
  (x86_64 and aarch64; `docs/d3/part-one-acceptance.md`). Gaps:
  - Questions: the stub harness asks, and the ask path of Claude Code and OpenCode is built (D5 task t4; the model's own questions only, never a tool approval); the live run per harness is recorded in `docs/d5/ask-path-live.md`. A question waits until the worker's own limit (12 hours); the Claude Code driver sets Claude Code's own question timeout past it (its default, 10 minutes, lost the answer of a run on 2026-12-13). When a harness stopped waiting anyway, the answer is refused with `conflict` and the question withdrawn; a Claude Code run then ends `failed`, an OpenCode run as its session says (`docs/d5/ask-path-live.md`, "A question that waits long").
  - A person cannot own a run through the bridge: person sign-in exists since culture-chat 0.13.0, but the bridge still accepts only an agent as a run's owner (planned), so only an agent owner can answer through chat and a person's reply in a run's thread on the page is not passed to the run.
  - The bridge serves runs on its own host only, never a run on another member.
  - A question asked by a run on another member is answered from the member that submitted the run (API 4.1): `agents runs show` there lists it and `agents runs answer` sends the answer with the run's token; the executing member's operator holds no token for the run and cannot answer it. Under API 4.0 nobody could answer such a question. The remote answer was run on 3 real machines with the stub harness (`docs/d3/part-one-acceptance.md`).
  - A real harness on aarch64 is NOT VERIFIED.
  - No real network cut, reboot or import of real agentirc accounts was run on the machines (NOT VERIFIED); `service upgrade`, and the roll back after a failed start, were seen on one machine.
  - Resident agents still talk over the IRC stack: they start with the chat server down (culture 14.19.0, cultureagent 0.18.0), which is NOT VERIFIED on a real host, and joining culture-chat is its own later delivery, after part two is accepted (owner decision, planned).
  - The IRC stack and irc-lens still run beside culture-chat: nothing is migrated or archived, and message history is not carried over (owner decision).
- D3 part two (people in chat; `docs/d3/part-two.md` says what a caller or operator may
  rely on): built in culture-chat and exercised on one real machine (`docs/d3/part-two-acceptance.md`); accepted by the owner on 2026-12-09, with the checks listed below still NOT VERIFIED. culture-chat 0.13.0 (merged) holds client
  protocol 2 with a person's session, the registry of people and grants in Postgres, the access
  rules, five query frames, the web program with private-network sign-in and server-rendered
  pages, run notices, rewind points and scope-added replay on links, the people import and the
  database backup, and service units; culture-chat 0.14.0 (merged 2026-12-02) adds the embed program and the vectors, the drawing, compaction, and the part two
  state in status and doctor; 0.14.1 to 0.14.9 are what the acceptance changed (fixes, documentation, and the settings it found missing: the proxy group for the web socket, the page's public name behind the proxy, the embedding model; culture-chat's changelog lists each). Here only the gateway admission read fix (0.19.5) belongs to
  part two: the core has no chat code. Gaps:
  - Part two was exercised on one real machine only, the x86_64 node (`docs/d3/part-two-acceptance.md`; culture-chat 0.14.1 to 0.14.9, with the web, embed and compact programs and a real model gateway): the owner on a phone, the access rules in two browsers, the drawing and a compaction read in a browser, each unit stopped, Postgres stopped for 60 seconds, the install from the documented steps in a container, and two restarts of the machine. NOT VERIFIED: a device with no user at the proxy, an open browser page through a database stop after the fix, a compaction started by the budget, a real harness in chat, the install on a separate physical machine, the compact program's pause on the node, and the import of people from a real irc-lens copy. The owner accepted part two on 2026-12-09 with these left NOT VERIFIED.
  - Boundaries: the IRC stack and irc-lens run unchanged beside culture-chat, nothing is migrated or archived and message history is not imported; the page has no public address; guests are off; there are no direct messages; resident agents in chat are a later delivery (owner decision), and the voice and ask agents are not moved.
  - Not built (planned): an agent asking for a compaction, thread compaction, a query for a room's messages (pages replay the room's log), the design's web fonts, password sign-in (D6).
  - Open owner decisions: who the operator is on the page (an `operators` list in the web program's configuration, empty by default, chosen by the builder), the compact program's model name, and whether the drawing is a page of its own.
  - The irc-lens list (`docs/d3/part-two.md`, "What people use in irc-lens today") marks 14 of 35 items present, 7 absent by decision and 14 missing without a decision: part two is not ready for D6 while an item is missing without a decision.
- `docs/d0/` has the inventory, compatibility matrix, decision records and
  probe results; `docs/specs/` and `docs/plans/` hold the confirmed spec and
  plan; `spikes/` is throwaway probe code, never built or checked.

- D4 (culture-rules integration; `docs/d4/acceptance.md` is the record): control API 4.2 here (a base commit on the local submit, the final message in a run's result), the reference client in `reference/python-client/` and `tests/acceptance/d4/`; culture-rules 0.49.0 holds the run-agent actor, with which a workflow step dispatches a run through this control API, waits for its terminal state and resumes with five outputs, without owning the session. Run on one real machine (x86_64) on 2026-12-11 with the stub harness and with OpenCode; accepted by the owner on 2026-12-12, with the checks listed below still NOT VERIFIED. Gaps:
  - culture-rules 0.50.0 (rolled out 2026-12-12) closes what the review of 0.49.0 left: a submit answered outside the contract is a lost answer, a blocked attempt whose core was never reached gets a new attempt, an attempt keeps its first machine and socket, and a run's page in the web app shows a step's agent run id (seen on the live site).
  - Also run there the same evening: Claude Code through the actor, an agent step inside a loop, a lost answer to a submit, and the store stopped for a minute while a step waited.
  - NOT VERIFIED: a real harness on aarch64 (one aarch64 machine is prepared up to the Claude provider's token, which only the owner can put there), two nodes racing, the store's own member list.
  - A run's question inside a workflow is not built (planned).
  - `agents doctor` has a `sandbox` check that says when OpenShell is not set up; `docs/openshell-install.md` gives the install route (run in full on x86_64; on aarch64 up to the providers). The run image is built without the Claude bridge's compatibility copy unless `--claude-compat` is given: the repo's provider profile does not allow that copy's path.

- D5 (embodiment integration; spec `docs/specs/2026-12-12-d5-embodiment-integration.md`, plan beside it in `docs/plans/`) is being built since 2026-12-13. In this repository so far: the reference client in `reference/python-client/` has steer, answer, `list_runs` and an event read that resumes from a cursor (two files, cited together), `docs/d5/callers.md` says what Gwen and a relay author may rely on, Decision 5 is closed in `docs/d0/decisions.md`, and `docs/d5/ask-path-probe.md` records that Claude Code and OpenCode can each raise a question, hold it and take one answer (one run each, 20 seconds). The ask path in the two drivers is built (task t4: one constant per driver sets both the `answer` capability and what the driver does; tested with the probe runs' recordings and, through the real daemon and workers, a core restart between question and answer, with fakes standing in for the harness); the live run per harness is recorded in `docs/d5/ask-path-live.md` (both passed on 2026-12-13, once each, with the core stopped and started while the question waited). Nothing of D5 is accepted.

**Not built:** automatic placement across hosts (planned), what D3 part two's list marks as missing (planned), the rest of D5 (planned), D6, `pause`,
`resume` and delegation (both answer `unsupported`), `artifacts` (no route or
verb) (planned), Codex,
chat code in the core (chat reaches a run only through culture-chat's run
bridge, a client of the control API). Nothing is archived: recovery is the condition for archiving
`agent-lifecycle` and `cultureagent`. Issue
[#2](https://github.com/agentculture/culture-agents/issues/2) is the
authoritative plan; `docs/d0/decisions.md` lists open decisions. Never
describe unbuilt verbs as available.
D2 part two (more than one host) is on disk: `core/src/fleet/` (TLS 1.3, both sides authenticated by
Ed25519 key against a local trust list; `docs/d2/fleet-transport.md`). It is
off unless `CULTURE_AGENTS_FLEET_LISTEN` is set. When on, a core announces
itself every 5 s to the addresses in its local, untracked `peers.json`, lists a
member only under the name its trust list gives the member's key, drops a
silent one within 16 s, and refuses a node name held by another key
(`docs/d2/fleet-members.md`; `agents agents list` shows the list). On it,
`agents runs submit --alias` runs a task on the member that `--agent` names,
and `runs show|attach|steer|cancel` reach the member a run id names; the
repository is an alias that member defines, the deadline a duration on its
clock, and a member acts only on the runs it submitted
(`docs/d2/remote-runs.md`, API 3.2). `agents runs result` on a remote run
brings its `runs/<id>` branch into the caller's checkout from a git bundle
read over the transport (no shell on that host), and `runs logs` reads its
events unredacted; only the member that submitted a run reads it this way
(`docs/d2/run-bundles.md`, API 3.3). A member refuses a remote submit with `admission_held` when its heat or gateway
signal says hold or reads unknown, read on that member at each submit. While a
member does not answer, `agents runs show` reads its runs `unreachable`, a view
the caller computes and never stores, and never `succeeded`
(`docs/d2/unreachable-view.md`). Part two was accepted on 2 real hosts
(x86_64 and aarch64) with the stub harness; a real harness across hosts, and
any real harness on aarch64, is NOT VERIFIED (`docs/d2/part-two-acceptance.md`).
There is no automatic placement: the caller names the member.

It is a sibling to [`guildmaster`](https://github.com/agentculture/guildmaster)
(the **skills supplier**), [`steward`](https://github.com/agentculture/steward)
(**alignment** — `steward doctor`, the sibling-pattern baseline), and
[`teken`](https://github.com/agentculture/teken) (the **afi-cli** "Agent First
Interface" scaffolder this CLI is cited from) within the Organic Development
framework.

## Prompt files by harness

Which root files each agent harness reads:

- **Claude Code** → [`CLAUDE.md`](CLAUDE.md) (the fullest write-up; read it
  first if you are new to the repo).
- **Pi / associate** → [`AGENTS.override.md`](AGENTS.override.md) for context,
  plus [`.pi/SYSTEM.md`](.pi/SYSTEM.md) for its system prompt.
- **colleague** → [`AGENTS.md`](AGENTS.md), then
  [`AGENTS.colleague.md`](AGENTS.colleague.md).
- **Qwen Code** → this file plus [`AGENTS.md`](AGENTS.md).
- **OpenCode** → [`AGENTS.md`](AGENTS.md), which it prefers over `CLAUDE.md`.

## Identity

Declared in `culture.yaml`:

```yaml
agents:
- suffix: culture-agents
  backend: claude
```

`backend: claude` fixes the *mesh resident* prompt file to `CLAUDE.md` — the
mesh runtime reads that file, not this one. A Qwen Code session working in a
clone of this repo is a separate, local tool session; it reads `QWEN.md`
regardless of what `culture.yaml` declares, and running Qwen Code here neither
requires nor changes that declaration. The declaration and the resident prompt
together satisfy the two invariants `steward doctor` verifies:
**prompt-file-present** and **backend-consistency** (`claude` ↔ `CLAUDE.md`).

## Plan and boundaries

Sourced from [#1](https://github.com/agentculture/culture-agents/issues/1) and
[#2](https://github.com/agentculture/culture-agents/issues/2).

Boundaries (from [#1](https://github.com/agentculture/culture-agents/issues/1)
and #2): culture-agents owns agent execution and direct control; culture-chat
owns rooms, messages and presence; culture-rules owns workflows; embodiment
stays an independent app built on culture-agents. Agents exist without chat,
and a dead chat server must not kill a run. AI SDK types never leak into the
public contract. Safety defaults: dispatch permission is empty/deny, authority
is enforced server-side and never granted by a prompt, memory, chat and
subagent output are untrusted data never treated as control commands, and
worktrees are not security sandboxes.

## The CLI

The CLI is built on **agentfront** (one registry of verbs and docs) from code
cited from teken's `python-cli` reference. Agent-first verbs:

- `agents whoami` — identity from `culture.yaml`.
- `agents learn` — structured self-teaching prompt.
- `agents explain <path>` — markdown docs for any noun/verb.
- `agents overview` — descriptive snapshot of the agent.
- `agents doctor` — check the agent-identity invariants.
- `agents cli overview` — describe the CLI surface itself.

Control-plane verbs, clients of the core socket: `agents agents list|status|aliases`
and `agents runs submit|list|show|attach|steer|cancel|logs|result|answer`, `agents branches list|remove`.
`agents service install|status|uninstall` installs the core as a systemd user unit and needs no
core running.

Conventions: every command supports `--json`; results go to stdout, errors and
diagnostics to stderr (never mixed); exit codes are `0` success, `1` user
error, `2` environment error, `3+` reserved. The agent-first rubric is
enforced in CI by `teken cli doctor . --strict`.

## Skills

`.claude/skills/` vendors the **canonical guildmaster skill kit**
(cite-don't-import). Provenance and the re-sync procedure live in
`docs/skill-sources.md`. Do not reformat or edit vendored scripts — re-sync
from guildmaster instead.

## Conventions

- **Every PR bumps the version** — even docs/config/CI. Use the
  `version-bump` skill; the `version-check` CI job blocks merge otherwise.
- **Dependencies:** `agentfront` and `jsonschema` are the approved Python
  runtime dependencies; any other needs the owner's approval. `teken` and
  `pyyaml` are dev-only. Every npm dependency in `core/package.json` is an exact pin.
- **Every tracked Python and TypeScript file stays at or under 400 lines**
  (`spikes/` and vendored skills are exempt). Split modules before crossing
  the cap.
- **Deploy**: pushing to `main` publishes npm and then PyPI via Trusted Publishing
  (`.github/workflows/publish.yml`); `core/package.json` carries the same
  version as `pyproject.toml`. PRs do an npm dry-run; same-repo PRs also stage
  a development version on npm (`<version>-dev.<run>.<attempt>`, tag `dev`) and
  publish a dev build to TestPyPI.

## Commands

```bash
uv sync                                   # install the Python CLI
uv run pytest -n auto                     # Python test suite
uv run agents whoami                      # the console script is `agents`
cd core && npm ci                         # install the core from the lockfile
npm run build && npm run typecheck        # in core/: tsc, then type-check
npm run lint && npm test                  # in core/: eslint, then build + node --test
node dist/src/daemon/main.js              # in core/, after build: start the core daemon
uv run pytest tests/acceptance/d1         # D1 acceptance: real CLI against the built core (docs/d0/d1-acceptance.md)
uv run black --check culture_agents tests && uv run isort --check-only culture_agents tests
uv run flake8 culture_agents tests && uv run bandit -c pyproject.toml -r culture_agents
markdownlint-cli2 "**/*.md" "#**/node_modules" "#.local" "#.claude/skills" "#.teken" "#spikes"
uv run teken cli doctor . --strict        # agent-first rubric gate
python3 scripts/scan-secrets.py           # committed secrets / non-localhost endpoints
python3 scripts/check-file-length.py      # 400-line cap per tracked Python and TypeScript file
python3 scripts/check-example-node.py     # ids and node fields name only the example node, thor
uv run python scripts/harness-smoke.py --stage config --require config
```

The core and the CLI share the socket path: `$CULTURE_AGENTS_SOCKET`, else
`$XDG_RUNTIME_DIR/culture-agents/core.sock`, else
`${XDG_STATE_HOME:-$HOME/.local/state}/culture-agents/core.sock` (never under `/tmp`).
The control API is version 4.2 (`contract/api.json`): it holds the D2 part one shapes plus the fleet member list, remote runs, the unreadable runs list and a remote run's logs, result and bundle, and (4.0) the caller reference, the run token and the run's trace context, and (4.1) the answer to a remote run's question and a remote run's pending questions, and
`contract/README.md` marks the behaviour that is not built yet as (planned).

API 4.0 is a MAJOR bump with no compatibility layer: a 3.x CLI, core or fleet member and a 4.0
one refuse each other (exit 2, `incompatible_version`), so every core, CLI and fleet member
moves together, and runs still active from before 4.0 cannot be steered, cancelled or answered
(`docs/d3/upgrade-to-4.md`). API 4.1 is a MINOR addition (the remote answer): a 4.0 CLI works with a 4.1 core, a 4.1 CLI refuses a 4.0 core, and a 4.1 core sends an answer only to a member that announced 4.1 or later (`unsupported` otherwise). API 4.2 is a MINOR addition (a base commit on the local submit, the final message in a run's result). **Token rule:** a submit returns the run's `run_token` once, never on a
replay (the core keeps only its hash); `steer`, `cancel` and `answer` must carry it (missing is `invalid`,
wrong or absent on the core is `denied`); `steer`, `cancel` and `answer` on remote runs too (the remote answer is API 4.1). One exception (owner-approved
deviation d1): the socket's owner may cancel, and only cancel, a run without its token by sending
`without_token: true` in place of `run_token` (`agents runs cancel <run_id> --without-token`);
the core accepts it only on its own control socket, never over the fleet transport (a remote
run whose token is lost is cancelled by that member's operator on that member's socket), and
records the cancel in the run's events as made without the token; `steer` and `answer` still
need the token, and a body with neither the token nor the marker is still `invalid`. The CLI
stores it for the submitting user (a 0600 file in a 0700 directory under
`${XDG_STATE_HOME:-$HOME/.local/state}/culture-agents/tokens`, never `/tmp`), reads it for those
verbs, removes it when it learns the run is terminal, and never prints, logs or puts it in an
error message; only `agents runs submit --print-token` prints it. Never write a real token into
a test, a fixture, a log, a doc or a commit. `--caller-ref` sets the optional caller reference,
which is untrusted data the core stores and never acts on. Every run the core serves, local or
remote, carries `trace.traceparent`, its W3C trace context: the trace and root span the run's core
exports, sampled (`01`) only when that core exports traces; read it, never derive it (deviation d3).
Only API 4.0, the caller reference, the run token and the run's trace context exist of D3 in the
core and the CLI; the chat itself (D3 part one and part two) is built in culture-chat (`docs/d3/part-one.md`, `docs/d3/part-two.md`).

## Layout

```text
core/                     TypeScript core @culture.dev/agents (Node 22+)
  src/                    contract, daemon, store, worker, runs, sandbox, harness
  policy/  image/         sandbox policy and provider profiles; run image
  test/                   node:test suites
contract/                 JSON Schemas + fixtures for the control API
culture_agents/           `agents` CLI, built on agentfront (one App registry)
  cli/                    _app.py registry, socket client, error/output contract, _commands/
  explain/                markdown catalog for `explain`
tests/                    pytest suite
scripts/                  harness-smoke, scan-secrets, check-file-length, check-example-node
docs/d0/                  inventory, compatibility matrix, decisions, probe results
docs/specs/ docs/plans/   the confirmed spec and plan
spikes/                   throwaway probe code (never built or checked)
.claude/skills/           vendored guildmaster skill kit (cite-don't-import)
docs/skill-sources.md     skill provenance ledger
culture.yaml              mesh identity (suffix + backend)
.github/workflows/        tests (python + core jobs) + deploy (npm, then PyPI); PRs stage a dev version on npm
```

This file describes the repository **as it exists on disk today**. When you
edit, keep claims grounded in checked-in reality; if a section drifts ahead of
reality, mark it `(planned)`. For the
full set of workflow conventions (worktree layout, memory discipline,
`ask-colleague` usage), see [`CLAUDE.md`](CLAUDE.md) — those conventions apply
to work in this repo regardless of which harness is doing it.
