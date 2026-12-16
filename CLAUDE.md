# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this project is

`culture-agents` is the **agent control plane** for AgentCulture: direct
dispatch, persistent sessions and runs, and lifecycle control over harness
adapters, **independent of chat**. It ships as two packages from one repo: the
TypeScript core `@culture.dev/agents` (`core/`, Node 22 or newer) and the
Python CLI `agents` (package `culture_agents`, PyPI dist `culture-agents`),
which is a client of the core.

**Current state (be honest about this):** this is the D1 slice plus D2 (part one on a single
host, part two across hosts) and D3 part one (D3 part two is built in culture-chat, exercised on one real machine and accepted by the owner on 2026-12-09), a control plane without chat. On disk:

- a core daemon that serves the control API over a Unix socket, stores runs
  on disk (one detached worker process per run), and runs harnesses inside an
  NVIDIA OpenShell sandbox;
- a run whose turn completed but whose commits could not be collected keeps
  its sandbox for 7 days, and the failure message says how to fetch the work;
  the daemon reclaims the sandboxes of its other finished runs;
- two harnesses, Claude Code (through the Vercel AI SDK adapter) and OpenCode
  v2 (through its own server API), plus a stub driver for tests. Codex is not
  verified;
- the JSON Schemas in `contract/`, the source of truth for the control API,
  tested from both the core and the CLI against the same fixtures;
- the `agents` CLI: `agents agents list|status|aliases` and `agents runs
  submit|list|show|attach|steer|cancel|logs|result|answer`, `agents branches list|remove`, plus the agent-first
  baseline (`whoami`, `learn`, `explain`, `overview`, `doctor`, `cli
  overview`);
- `agents service install|status|uninstall`: the core as the systemd user
  unit `culture-agents-core.service` (`docs/core-service.md`), so it starts
  with the machine (when the unit is enabled and lingering is on for the user)
  and a stop or restart of the unit leaves the workers of running runs alone
  (`KillMode=process`; seen on a real machine with a throwaway unit and a detached child; a real run's worker across a restart of the unit is NOT VERIFIED). A dry run unless `--apply`; `install --apply` writes the
  unit, enables and starts it and waits for the control socket; lingering off
  is reported with `loginctl enable-linger <user>`, which the CLI never runs.
  It installs and upgrades no core: the operator points `--core-main` at a
  built `dist/src/daemon/main.js`;
- the D0 record in `docs/d0/` (inventory, compatibility matrix, decisions,
  probe results, the D1 acceptance record), the confirmed spec in
  `docs/specs/` and plan in `docs/plans/`;
- the D1 acceptance suite in `tests/acceptance/d1/`: a mock stage that always
  runs (real CLI, real core, stub harness) and an opt-in live stage
  (`CULTURE_AGENTS_ACCEPTANCE_LIVE=1`) that reports NOT VERIFIED when a
  harness is unavailable.
- D2 part one (single host; `docs/d2/part-one.md` says what a calling agent may
  rely on): the core takes back live control of surviving workers after a
  restart; several runs may be active in one repository (no limit unless the
  operator configures one, then `limit_reached`); a repeated idempotency key on
  submit, steer or cancel takes effect once, and the CLI retries with the same
  key; a run's question waits on disk and `agents runs answer` answers it once;
  run branches can be listed and removed; the capability report carries limits,
  active runs and the heat signal; tracing to a local Langfuse. Gaps: questions
  work end to end with the stub harness, and the ask path of Claude Code and OpenCode is built in
  D5 (the live run per harness is recorded in `docs/d5/ask-path-live.md`); no hold of 12 hours was
  measured (longest 30 minutes; Claude Code's own question timeout, 10 minutes by default, is set past the 12 hour limit by the driver, and an answer the harness no longer waits for is refused with `conflict`; a Claude Code run then ends `failed`, an OpenCode run as its session says: `docs/d5/ask-path-live.md`, "A question that waits long"); the model gateway's admission is read for OpenCode
  (read once against a running gateway, which said hold; an admit NOT VERIFIED); a run directory the core cannot read is skipped by `runs list`, which warns once and counts it, and `agents runs unreadable` names it;
  `succeeded` means the turn ended cleanly, not that the task was done; enabling
  broker publishing on a store with history replays it (loopback URL only); the
  Langfuse endpoint path was not confirmed live. Steer is **not preemption**: it
  lands in the running turn.
- the D2 part one acceptance suite in `tests/acceptance/d2/` (mock stage always
  runs; opt-in live stage) and the record `docs/d2/part-one-acceptance.md`, whose
  live rows are NOT VERIFIED until filled in; part two's record is
  `docs/d2/part-two-acceptance.md`.
- D3 part one (the chat split; `docs/d3/part-one.md` says what a calling agent may
  rely on): control API 4.0 here (the caller reference, the run token and the run's
  trace context) and `tests/acceptance/d3/` (stopping a chat server changes no run);
  culture-chat 0.12.0 holds the chat node, links between nodes, agent accounts and
  their import, the run bridge and service units. Accepted on 3 real machines
  (x86_64 and aarch64; `docs/d3/part-one-acceptance.md`). Gaps:
  - Questions: the stub harness asks, and the ask path of Claude Code and OpenCode is built (D5 task t4; the model's own questions only, never a tool approval); the live run per harness is recorded in `docs/d5/ask-path-live.md`.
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

- D4 (culture-rules integration; `docs/d4/acceptance.md` is the record): control API 4.2 here (a base commit on the local submit, the final message in a run's result), the reference client in `reference/python-client/` and `tests/acceptance/d4/`; culture-rules 0.49.0 holds the run-agent actor, with which a workflow step dispatches a run through this control API, waits for its terminal state and resumes with five outputs, without owning the session. Run on one real machine (x86_64) on 2026-12-11 with the stub harness and with OpenCode; accepted by the owner on 2026-12-12, with the checks listed below still NOT VERIFIED. Gaps:
  - culture-rules 0.50.0 (rolled out 2026-12-12) closes what the review of 0.49.0 left: a submit answered outside the contract is a lost answer, a blocked attempt whose core was never reached gets a new attempt, an attempt keeps its first machine and socket, and a run's page in the web app shows a step's agent run id (seen on the live site).
  - Also run there the same evening: Claude Code through the actor, an agent step inside a loop, a lost answer to a submit, and the store stopped for a minute while a step waited.
  - NOT VERIFIED: a real harness on aarch64 (one aarch64 machine is prepared up to the Claude provider's token, which only the owner can put there), two nodes racing, the store's own member list.
  - A run's question inside a workflow is not built (planned).
  - `agents doctor` has a `sandbox` check that says when OpenShell is not set up; `docs/openshell-install.md` gives the install route (run in full on x86_64; on aarch64 up to the providers). The run image is built without the Claude bridge's compatibility copy unless `--claude-compat` is given: the repo's provider profile does not allow that copy's path.

- D5 (embodiment integration; spec `docs/specs/2026-12-12-d5-embodiment-integration.md`, plan beside it in `docs/plans/`) is being built since 2026-12-13. In this repository so far: the reference client in `reference/python-client/` has steer, answer, `list_runs` and an event read that resumes from a cursor (two files, cited together), `docs/d5/callers.md` says what Gwen and a relay author may rely on, Decision 5 is closed in `docs/d0/decisions.md`, and `docs/d5/ask-path-probe.md` records that Claude Code and OpenCode can each raise a question, hold it and take one answer (one run each, 20 seconds). The ask path in the two drivers is built (task t4: one constant per driver sets both the `answer` capability and what the driver does; tested with the probe runs' recordings and, through the real daemon and workers, a core restart between question and answer, with fakes standing in for the harness); the live run per harness is recorded in `docs/d5/ask-path-live.md` (both passed on 2026-12-13, once each, with the core stopped and started while the question waited). Nothing of D5 is accepted.

**Not built:** automatic placement across hosts (planned), what D3 part two's list marks as missing (planned), the rest of D5 (planned), D6, `pause`
and `resume` (both answer `unsupported`, as does delegation), `artifacts` (no
route or verb) (planned),
Codex, and any chat code in the core (chat reaches a run only through
culture-chat's run bridge, a client of the control API). Nothing is archived: recovery is the condition
for archiving `agent-lifecycle` and `cultureagent`, and D2 supplies
evidence, not the decision. Issue
[#2](https://github.com/agentculture/culture-agents/issues/2) remains the
authoritative plan; read it before designing anything. `docs/d0/decisions.md`
lists which decisions are closed and which are still open.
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

D0 decisions in force: a TypeScript core plus a Python CLI as two packages;
the first two harnesses are Claude Code and OpenCode v2; a run's repository
enters the sandbox as a git bundle and its commits return over SSH into a
`runs/<id>` branch (worktrees are not a security boundary).

## Commands

Python CLI (repo root):

```bash
uv sync                                   # install
uv run pytest -n auto                     # full suite (what culture.yaml's gate runs)
uv run pytest tests/test_cli.py -k whoami # single file / single test
bash .claude/skills/run-tests/scripts/test.sh --ci   # mimic CI: -n auto + coverage xml
uv run pytest tests/acceptance/d1         # D1 acceptance: the real CLI against the built core (build core/ first)
uv run agents whoami                      # the CLI entry point is `agents`
uv run agents doctor --json
```

TypeScript core (`core/`; run `npm ci` first, it installs from the lockfile):

```bash
cd core
npm ci
npm run build              # tsc + copy contract schemas into dist/
npm run typecheck
npm run lint               # eslint
npm test                   # builds, then node --test over dist/test
npm run check:contract-types   # generated types match contract/ (npm run gen:contract regenerates)
node dist/src/daemon/main.js   # start the core daemon (after build); socket path below
```

The daemon listens on `$CULTURE_AGENTS_SOCKET`, else
`$XDG_RUNTIME_DIR/culture-agents/core.sock`, else
`${XDG_STATE_HOME:-$HOME/.local/state}/culture-agents/core.sock` (never under `/tmp`);
the `agents` CLI uses the same resolution. The control API is version 4.2
(`contract/api.json`): it holds the D2 part one shapes plus the fleet member list, remote runs, the unreadable runs list and a remote run's logs, result and bundle, and (4.0) the caller reference, the run token and the run's trace context, and (4.1) the answer to a remote run's question and a remote run's pending questions, and `contract/README.md` marks
the behaviour that is not built yet as (planned). With no core running, every `agents agents` and
`agents runs` verb exits 2 with a hint.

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

Lint: the CI `lint` job runs all of these; run them before pushing:

```bash
uv run black --check culture_agents tests
uv run isort --check-only culture_agents tests
uv run flake8 culture_agents tests
uv run bandit -c pyproject.toml -r culture_agents
markdownlint-cli2 "**/*.md" "#**/node_modules" "#.local" "#.claude/skills" "#.teken" "#spikes"
uv run teken cli doctor . --strict        # agent-first rubric gate
python3 scripts/scan-secrets.py           # committed secrets / non-localhost endpoints
python3 scripts/check-file-length.py      # 400-line cap per tracked Python and TypeScript file
python3 scripts/check-example-node.py     # ids and node fields name only the example node, thor
uv run python scripts/harness-smoke.py --stage all --require config  # all five harness configs
```

CI's markdownlint step uses `#node_modules` only, because `core/node_modules`
does not exist there. Locally, after `npm ci` in `core/`, the
`#**/node_modules` form is required, and `#spikes` keeps probe notes out of
the check. Coverage floor for the Python suite is 60%
(`[tool.coverage.report] fail_under`). Line length is 100 (black, isort,
flake8).

## Target architecture (planned)

Product boundaries agreed in #1/#2. Respect them when deciding where a feature
belongs:

| Repo | Owns | Must not own |
| --- | --- | --- |
| **culture** | Workspace, operator CLI, composition | The agent runtime or chat protocol |
| **culture-agents** (this repo) | Agent registry; direct dispatch/delegation; sessions and runs; attach/steer/pause/resume/cancel/answer; operator handoff; supervision; harness adapter boundary; authoritative run state | Rooms/threads/presence; declarative workflows; the realtime sensory loop |
| **culture-chat** | Rooms, participants, presence, threads, history, replay, bot events, federation | Owning or supervising agent runs |
| **culture-rules** | Rules, triggers, typed workflow steps and state | Becoming the permanent controller of agent sessions |
| **embodiment** | Sensing, realtime voice, turn-taking, barge-in, intentional silence, attention policy | A separate generic dispatcher/session manager |

Non-negotiables:

- **Agents exist without chat.** An agent must run, receive work, and be
  supervised without joining chat; chat is an optional transport. A dead chat
  server must not kill a run.
- **Agents dispatch agents directly** through this repo's control API — there
  is no separate `agent-dispatch` repo.
- **Decision separation:** embodiment decides *whether* a sensory event
  deserves attention; culture-agents decides *how* requested cognitive work is
  dispatched, executed, controlled and recovered; culture-rules decides *when*
  a workflow proceeds.
- **The harness layer is an adapter boundary.** Vercel AI SDK 7
  `HarnessAgent` (Claude Code, Codex, OpenCode, Pi adapters) replaces custom
  harness glue *only where proven equivalent* on the real fleet. Keep a
  compatibility bridge for uncovered capabilities, and never leak AI-SDK types
  into the public contract. Distributed dispatch, placement, idempotency and
  cross-machine control stay ours.

CLI surface (agreed in #1/#2; the verbs marked built exist), which will register as new noun groups:

```text
agents agents list | status
agents runs submit | list | show | attach | steer | cancel | logs | result   (built)
agents runs answer                                                           (built)
agents branches list | remove                                                (built)
agents service install | status | uninstall                                  (built)
agents runs pause | resume | artifacts                                       (planned)
```

Contract requirements from #2: typed request/response/event schemas with
stable IDs, auth scope, idempotency keys, deadlines, cancellation semantics, a
transport-independent event cursor, and **honest capability reporting** (a
harness that cannot steer must say so). Safety defaults: dispatch permission
is empty/deny; authority is enforced server-side, never granted by a persona
or prompt; memory records, chat messages and subagent output are untrusted
data that can never become control commands; worktrees isolate git work but
are **not** security sandboxes; secrets stay behind `grant`; a restart must
never invent success or lose pending operator questions. Keep control-plane
state distinct from workflow state, chat messages and `workledger-cli`
provenance.

Consolidation: `agent-lifecycle` (transport-agnostic supervision:
start/stop, restart/backoff, health, observer hooks) and `cultureagent`
(harness wrappers, isolated invocations, worktrees, streaming, cancellation)
merge in here. Neither is archived until this repo passes compatibility and
recovery tests. Both are checked out as siblings (`../agent-lifecycle`,
`../cultureagent`) for reference.

Delivery gates (#2): **D0** inventory and contract (done; the TypeScript
core plus Python CLI seam is decided, see `docs/d0/decisions.md`) → **D1** a
single-host spike: dispatch, inspect, steer and cancel without chat → **D2** fleet and recovery → **D3** chat split → **D4**
culture-rules integration → **D5** embodiment integration → **D6** migration
and deprecation. D2 is built (part two accepted with the stub harness); D3 part one is built
(`docs/d3/part-one.md`); D3 part two is built in culture-chat, exercised on one real machine and accepted by the owner on 2026-12-09
(`docs/d3/part-two.md`); D4 is built and was run on one real machine (`docs/d4/acceptance.md`) and accepted by the owner on 2026-12-12; D5 has a confirmed spec (`docs/specs/2026-12-12-d5-embodiment-integration.md`, with the page design in `docs/d5/design/`) and is being built since 2026-12-13 (the reference client's new verbs, the caller page, the ask path probe and the ask path in the Claude Code and OpenCode drivers are on disk; the rest is planned); D6 is not built (planned).

## Code architecture (what exists today)

- **Core** — `core/src/` is ESM TypeScript, built to `core/dist/`. Modules:
  `contract/` (schema loader, validator, generated types), `daemon/` (Unix
  socket HTTP server, single-instance lock, allow-list), `store/` and
  `worker/` (on-disk run store; one detached worker process per run), `runs/`
  (orchestration: configured limits, control forwarding, restart reconciliation),
  `sandbox/` (OpenShell sandbox provider and git-bundle working-tree
  handoff), `harness/` (Claude Code driver over the Vercel AI SDK, OpenCode v2
  driver over its server API, a stub driver, the registry), `fleet/` (the
  transport between cores, the member list, remote runs, admission, the
  unreachable view and run bundles). `core/policy/`
  holds the sandbox policy and provider profiles, `core/image/` the run
  image. AI SDK types must not leak into the public contract. Every npm
  dependency is an exact pin, installed with `npm ci`.
- **Contract** — `contract/*.json` are JSON Schemas plus `fixtures/`; see
  `contract/README.md` for the rules the schemas cannot express. Change the
  schemas first, then regenerate (`npm run gen:contract`); never hand-copy
  shapes into either side.
- **CLI** — `culture_agents/cli/_app.py` builds the CLI on **agentfront**
  (one registry of verbs and docs, so `learn`, `explain` and `overview`
  describe exactly what is registered). Verbs live in `cli/_commands/<name>.py`
  (`agents.py`, `runs.py` are the control-plane groups); `cli/_client.py` is
  the stdlib HTTP-over-Unix-socket client of the core. The code was cited from
  teken's `python-cli` reference (cite-don't-import), so it is ours to modify.
  **Dependency rule:** `agentfront` and `jsonschema` are the approved runtime
  dependencies; any other needs the owner's approval. `teken` and `pyyaml` are
  dev-only.
- **Error/output contract** — handlers raise `CliError` (`cli/_errors.py`).
  agentfront's `App.run_cli` wraps any other exception so no traceback leaks,
  and argparse errors route through the same path. Every core response is
  validated against the contract schemas (`cli/_contract.py`); an invalid one
  is an `internal` error, exit 2. Text mode shows control characters in
  run-originated text as visible escapes (`cli/_text.py`). `cli/_output.py` writes results to
  stdout and diagnostics to stderr, never mixed. Every command supports
  `--json`. Exit codes: `0` ok, `1` user error, `2` environment error (for
  example the core is not running), `3+` reserved. `teken cli doctor .
  --strict` enforces this rubric in CI, and any new noun group must pass it.
- **`explain` catalog** — `culture_agents/explain/` holds the markdown for
  every noun/verb path (`catalog.py`, `catalog_control.py`). Give a new verb
  or noun a catalog entry so `agents explain <path>` resolves it.
- **Identity** — `whoami`/`doctor` read `culture.yaml` (`find_culture_yaml`,
  `read_agent_fields` in `cli/_commands/whoami.py`). `doctor` mirrors
  `steward doctor`'s **prompt-file-present** and **backend-consistency**
  invariants. Its `_PROMPT_FILE` table must match
  `.claude/skills/agent-config/data/backend-fingerprints.yaml`, and
  `tests/test_harness_registries.py` fails if they drift.
- **Harness smoke** — `scripts/harness-smoke.py` is the entry point. The
  stages live in `scripts/_harness_smoke/`: `config` (always runs; fails if
  any of the five harness configs is broken, e.g. a missing or empty prompt
  file, an unregistered prompt path, or a broken skills symlink), `toolchain`
  (a `guild create` dry-run per harness; OpenCode has no guild harness, so it
  is reported as SKIP), and `live` (skipped on stock runners and reported as
  NOT VERIFIED, never as a pass). The harness list and invocations come from
  `docs/harness-invocations.yaml`. Adding a harness means updating that file,
  `HARNESSES`/`HARNESS_BACKEND` in `scripts/_harness_smoke/common.py`, and
  the config stage's `SKILLS_WIRING`; the tests fail if these disagree.
- **`spikes/`** — throwaway D0/D1 probe code kept as evidence. It is never
  built, linted or held to the line cap.

## Prompt files by harness and identity

`culture.yaml` declares `suffix: culture-agents`, `backend: claude`, so
**this file is the mesh resident's prompt**. The other four harnesses are
still usable interactively over the same clone:

- **Claude Code** → `CLAUDE.md`
- **OpenCode** → `AGENTS.md`. OpenCode reads a directory's `AGENTS.md` in
  preference to its `CLAUDE.md` and falls back to `CLAUDE.md` only when
  `AGENTS.md` is absent. It discovers `.claude/skills` natively.
- **Pi / associate** → `AGENTS.override.md` (context) + `.pi/SYSTEM.md`
  (replaces Pi's system prompt with the read-only `associate` identity).
  `AGENTS.override.md` also keeps Pi from loading `AGENTS.md` or `CLAUDE.md`.
- **colleague** → `AGENTS.md` → `AGENTS.colleague.md` (its cascade)
- **Qwen Code** → `QWEN.md` + `AGENTS.md`

Because colleague and Qwen Code also load `AGENTS.md`, keep it
harness-neutral project context. Put OpenCode-only or Claude-only instructions
in that harness's own file. OpenCode rides the `acp` backend, under which the
fingerprint registry already lists `AGENTS.md`.

`.qwen/skills`, `.colleague/skills` and `.pi/skills` are symlinks onto
`.claude/skills`. "Which harness I run" and "which backend `culture.yaml`
declares" are two separate selections (`docs/harness-selection.md`). Forcing
a harness for automation is invocation-level only and must never rewrite
`culture.yaml` (`docs/automation-contract.md`). When you change what this repo
is or how it works, update all five prompt files so they don't drift.

## Conventions

- **Every PR bumps the version**, even docs/config/CI changes. Use the
  `version-bump` skill; CI's `version-check` job blocks merge otherwise.
- **PRs** go through the `cicd` skill (`devex pr` + SonarCloud gating). It
  signs posts as `- culture-agents (Claude)` automatically. Prerequisites on
  PATH: `devex` (cicd), `agtag` (communicate), and optionally `colleague`
  (ask-colleague).
- **File length** — every tracked Python and TypeScript file stays at or
  under **400 lines** (`scripts/check-file-length.py`, `MAX_LINES`; vendored
  skills and `spikes/` are exempt). Split into focused modules before crossing the cap;
  `scripts/_harness_smoke/` is the worked example.
- **Vendored skills** under `.claude/skills/` are cited verbatim from
  guildmaster (devague-origin and colleague-origin skills are noted in
  `docs/skill-sources.md`). Never edit their scripts; re-sync upstream.
- **Reach for `ask-colleague` reflexively.** Run `review` before presenting
  or opening a PR on a non-trivial diff, and `explore` for a fresh read of an
  unfamiliar area. Both are read-only, in throwaway worktrees. `write
  --apply` / `--pr` needs the user's go-ahead. Treat the output as a second
  opinion to verify, never as authority.
- **Cross-repo work** (culture-chat, culture-rules, embodiment, cultureagent,
  agent-lifecycle) goes through the `communicate` skill as tracked issues on
  the sibling repo, not edits made from here.
- **Dependencies** — Python runtime: only `agentfront` and `jsonschema`;
  anything else needs the owner's approval. npm: every dependency in `core/package.json` is an
  exact pin (no `^` or `~`), changed together with `package-lock.json`.
- **Secrets** — `scripts/scan-secrets.py` scans every tracked file (TypeScript
  included; lockfiles are excluded). Nothing credential-shaped or
  non-localhost goes in tracked files.
- **Deploy**: a push to `main` publishes npm with provenance, then PyPI via
  Trusted Publishing (`.github/workflows/publish.yml`). `core/package.json`
  carries the same version as `pyproject.toml`; the workflow fails when they
  differ. PRs do an npm dry-run; same-repo PRs also stage a development
  version on npm (`<version>-dev.<run>.<attempt>`, tag `dev`, not publicly
  installable, removed only by the owner with 2FA) and publish a dev build to
  TestPyPI.
- Keep docs grounded in what is on disk. Mark anything ahead of reality
  `(planned)`.

## Worktrees

Worktrees you create live in `../.worktrees.culture-agents/<name>/`, never in
a shared `../worktrees/`:

```bash
git worktree add ../.worktrees.culture-agents/<name> -b <scoped-prefix>/<name>
```

Use a work-scoped branch prefix (`runs/d1-spike`, not `agent/t2`). The
vendored `assign-to-workforce` skill's example uses `../worktrees/` and
`agent/<id>`; override both when you follow it. `ask-colleague`'s
self-cleaning temp worktrees under `${TMPDIR:-/tmp}` are exempt. Clean up with
`git worktree remove <path>`, and never `rm -rf` a worktree you didn't create.

## Memory (eidetic)

`/recall` before non-trivial work. `/remember` non-obvious decisions,
constraints and gotchas as they surface. Don't store what the repo or git
history already records. The wrappers default to this agent's **private**
`culture-agents` scope under `$HOME/.eidetic/memory`, which is not committed.
Passing `--visibility public` writes to the committed in-repo store
`.eidetic/memory/`, shared with the team and mesh peers. Claude and the
colleague backend resolve the same scope, so they share records.
