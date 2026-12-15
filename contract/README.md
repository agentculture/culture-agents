# culture-agents control-plane contract

API version **4.2** (single source: `api.json` → `api_version`).

This directory is the contract between the TypeScript core daemon and every
client of it, starting with the Python `agents` CLI. The JSON Schemas
(draft 2020-12) fix the payload shapes. This README fixes the rules the
schemas cannot express. Both sides validate against these same files and
reuse the same fixtures. Generate types and validators from the schemas; never
copy them by hand.

Scope: no chat. Version 3.0 carries the shapes of D2 part one:
recovery after a core restart, concurrent runs in one repository, idempotent
requests, operator questions, limits and admission. Version 3.1 adds one D2
part two shape, the fleet member list, as a MINOR addition (see
[Changes in 3.1](#changes-in-31)), and version 3.2 adds remote runs, a run
submitted to and controlled on another fleet member, and the list of run
directories the core cannot read, as another (see
[Changes in 3.2](#changes-in-32)). Version 3.3 adds the unreachable view of a
run on a member that does not answer, and a remote run's logs, result and
commits as a git bundle (see [Changes in 3.3](#changes-in-33)). Version 4.0 is
a MAJOR bump that adds a caller reference on submit, a per-run token that
`steer`, `cancel` and `answer` need, except a cancel the control socket's
owner makes without it, and the run's W3C trace context on every run the core
serves (see [Changes in 4.0](#changes-in-40)); a
3.x client and a 4.0 core refuse each other. Version 4.1 is a MINOR addition:
the answer to a question of a run on another member, and that run's pending
questions in its remote view (see [Changes in 4.1](#changes-in-41)). Version
4.2 is a MINOR addition: a base commit on the local submit, and the agent's
final message in a run's result (see [Changes in 4.2](#changes-in-42)). The shapes are fixed here.
Some of the behaviour behind them is not built yet. Every such rule below is
marked **(planned)** with the task of the D2 plan
(`docs/plans/2026-11-26-d2-fleet-and-recovery.md`) that builds it, and
[Changes from 2.0](#changes-from-20) lists them all. Until a task lands, the
core keeps its 2.0 behaviour for that rule and reports the capability as
unsupported. Everything deferred is listed in
[Deferred capabilities](#deferred-capabilities), and the contract reports it
as `unsupported`. Nothing deferred is silently missing.

Key words: **must**, **must not** and **may** are normative.

## Files

| File | Root schema | `$defs` used by routes |
| --- | --- | --- |
| `common.json` | none | identifiers, `timestamp`, `principal`, `extension`, `caller_ref` and `run_token` (4.0) |
| `agent.json` | Agent | `agent_list` |
| `session.json` | Session | none |
| `run.json` | Run | `state`, `terminal_state`, `submitter`, `run_list`, `run_result` |
| `control-action.json` | action record | `submit_request`, `submit_response`, `warning`, `steer_request`, `cancel_request`, `pause_request`, `resume_request`, `answer_request`, `decision`, `choice_ids`, `accepted_response` |
| `event.json` | Event (log entry and stream item) | `question`, `question_data`, `answer_data`, `event_page` |
| `capabilities.json` | harness capability document | `capability_set`, `limits`, `admission`, `signal`, `capabilities_list` |
| `error.json` | error response `{"error": {...}}` | `error`, `code`, `limit`, `held_signal` |
| `branches.json` | `branches.list` response | `remove_request`, `remove_response` |
| `version.json` | `GET /v1/version` response | none |
| `fleet.json` | `fleet.members` response (3.1) | `member`, `refusal`, `fingerprint`, `announcement`, `announce_refusal` (the fleet transport's announce route) |
| `remote.json` | a run on another member, without its path (3.2) | `alias`, `submit_request`, `submit_response`, `alias_list`, `alias_file` (the local alias file, not an API payload) |
| `unreadable.json` | `runs.unreadable` response (3.2) | `unreadable_run` |
| `reachability.json` | `fleet.runs.view` response (3.3) | `unreachable` |
| `allowlist.json` | the local allow-list file (not an API payload) | none |
| `api.json` | not a schema: the index of version, transport, routes, error table and state machine | |
| `fixtures/` | example payloads, see [Fixtures](#fixtures) | |

Every `$id` is `https://culture.dev/contract/agents/<file>`. The URL is an
identifier only and is never fetched. `$ref`s are relative to it. Every object
sets `additionalProperties: false`, except the one opaque `extension` object
(see [Extension field](#extension-field-and-vendor-neutrality)).

## Transport

- HTTP/1.1 over a Unix domain socket. The path is
  `${XDG_RUNTIME_DIR}/culture-agents/core.sock`. When `XDG_RUNTIME_DIR` is
  unset, it is `${XDG_STATE_HOME:-$HOME/.local/state}/culture-agents/core.sock`
  (never a shared directory such as `/tmp`), in a directory with mode 0700. The environment variable `CULTURE_AGENTS_SOCKET` overrides both,
  for the core and the client alike.
- The socket file has mode 0600. In D1 that owner-only mode is the whole
  authentication: any process that can connect acts as the owning OS user.
- Requests and responses are `application/json` in UTF-8. The attach stream is
  `text/event-stream`.
- Clients send the header `Agents-Api-Version: <MAJOR.MINOR>` on every request.
  The core checks it when present (see [Versioning](#versioning)).
- A method or path that is not in `api.json` gets `not_found` for an unknown
  path and `invalid` for a known path with the wrong method.
- Timestamps are UTC with a `Z` suffix and come from the core host's clock.

## Identifiers

- **Mesh id**, written `<node>-<agent>`, for example `thor-culture-agents`.
  `<node>` is `[a-z0-9]{1,32}` and has no hyphen, so the first hyphen always
  ends the node. `<agent>` is the culture.yaml `suffix`. Agents and principals
  both use this form. A mesh id is at most 96 characters. The core reads
  `<node>` from the local `server.yaml` file and must reject a name that does
  not match the pattern. Reading the file needs no running chat server, and
  validating a payload needs no network.
- **Run id**, written `<node>-<agent>.run.<ULID>`. The agent part is the
  executing agent's mesh id. **Session id** is `<node>-<agent>.ses.<ULID>` and
  **action id** is `<node>-<agent>.act.<ULID>`, using the run's agent. Ids are
  assigned by the core, never by the client, and are never reused. Each is at
  most 127 characters: a mesh id, then the 31 characters of `.run.<ULID>`.
- **Question id**, written `<node>-<agent>.qst.<ULID>`, using the run's
  agent. The run's worker assigns it when it records the question. The
  harness's own id for its request is not part of the contract: callers answer
  by the question id only.
- A run's host branch is `runs/<run_id>`, at most 132 characters.
- `agent.id` must equal `<node>-<suffix>`. A run's `id` and `session_id` must
  start with its `agent_id` followed by `.`. The tests check these rules, and
  the core must keep them.

## Versioning

- `api.json` → `api_version` (`MAJOR.MINOR`) is the version of the whole
  contract: every schema, the route table, the error table and the state
  machine.
- Any change under `contract/` that changes what validates or how a route
  behaves bumps the version. Changes to descriptions or prose only do not.
  - **MINOR**: purely additive request-side changes. Examples: a new route, or
    a new optional request field. Every response and event that was valid
    before stays valid under the old schemas.
  - **MAJOR**: everything else. That includes any change to a response or event
    shape. Because objects are closed, even a new optional response field is
    MAJOR. So are a new enum value in a response, a new event kind, a new error
    code, a renamed or removed field, a tightened constraint, a changed
    transition, or a deferred capability becoming supportable.
- **Compatibility rule:** a client at `C.x` and a core at `S.y` are
  compatible exactly when `C == S` and `y >= x`.
- **On connect**, the client first calls `GET /v1/version`, which is never
  refused for version reasons. If the versions are incompatible, the client
  must stop and exit 2, naming both versions. On every other route, the core
  applies the same rule to the `Agents-Api-Version` header and answers 412
  `incompatible_version` with `client_api_version` and `server_api_version`.
  It checks the header before anything else.
- `core_version` in `/v1/version` is the core's release version. It is
  informational only and never used for compatibility.
- Between two cores a different rule applies, so that a fleet upgrades one
  host at a time within one MAJOR: see [Calls between cores](#calls-between-cores-32).
  A MAJOR bump, such as 4.0, is not upgraded one host at a time: every core,
  CLI and fleet member moves together (see [Changes in 4.0](#changes-in-40)).

## Changes from 2.0

Version 3.0 is one MAJOR bump that carries every contract change of D2 part
one. A 2.0 client and a 3.0 core refuse each other in both directions, with
exit 2 and a message that names both versions.

Each row is a breaking change under the rules above. "Built by" names the plan
task that makes the core produce or accept the shape. A row marked *shape
only* is in the schemas and fixtures now, and the core does not produce it
until that task lands. 3.0 is not released before those tasks: they change
behaviour inside 3.0, without another bump.

| Change | Where | Required in 3.0 | Built by |
| --- | --- | --- | --- |
| `api_version` is `3.0` | `api.json`, `GET /v1/version` | yes | this change |
| `submitter`: who submitted the run, as the core established it | Run | optional; absent on a run recorded before the core set it | t11 (built) |
| `base_commit`: the commit the run starts from | Run | optional; absent on a run recorded before the core set it | t7 (built) |
| `pending_questions`: questions waiting for an answer | Run | optional; must be empty on a terminal run | t13 (built): always reported, read from the log |
| `unanswered`: a new terminal state, reached from `cancelling` | Run `state`, `run_result`, the `state` query of `runs.list`, `state_machine` | part of the enum | t13 (built) |
| `limit_reached`: a new error code (HTTP 429, exit 1) with a required `limit` naming the limit, its value and the active count | error, `runs.submit` | `limit` is required with this code and forbidden with any other | t8 (built) |
| `busy` is removed, with its `active_run_id` and `repo` fields and the one-active-run-per-repository rule | error, `runs.submit` | gone: a 3.0 core never answers it | t8 (built) |
| `conflict` may carry `idempotency_key`: the key was used with a different request | error, `runs.submit`, `runs.steer`, `runs.cancel` | optional; `retryable` is then false; forbidden with any other code | t6 (built) |
| `question_id` on an error that concerns a question | error | optional | t13 (built) |
| `unavailable` may carry `retry_after_ms`: retry shortly, for a control request that arrives while the core reattaches to the run's worker | error | optional; forbidden with any other code | t9 (built) |
| `run.question` and `run.answer`: two new event kinds | event | each kind pins its `data` | t13 (built) |
| `run.control` records a steer or a cancel only | event | tightened: an accepted answer is a `run.answer` | this change |
| `branches.list` and `branches.remove`: two routes, and `branches.json`, for the `runs/<run_id>` branches of one repository | route, `branches.json` | new in 3.0; `remove` deletes only with `git branch -d` and reports the rest | built |
| `answer_request`: `question_id` must be a question id; `answer` is optional; `choice_ids` and `decision` are new | `runs.answer` request | `caller` and `question_id` are required | t13 (core, built), t16 (CLI) |
| `runs.answer` may be accepted, and may answer `conflict` or `unavailable` | route | | t13 (built); still `unsupported` for a harness that cannot ask |
| `replayed` and `warnings` on the submit response; a replayed run need not be `queued` | `submit_response` | both optional | t6 (`replayed`, built), t17 (`warnings`, built) |
| `replayed` on the accepted action response | `accepted_response` | optional | t6 (built) |
| `runs.submit` may answer `conflict` and `limit_reached` | route | | t6 (`conflict`, built), t8 (`limit_reached`, built) |
| `answer`, `reconnect` and `worktree_isolation` may be reported as supported | capability document | `reconnect` and `worktree_isolation` are reported supported; `answer` is reported supported by the stub harness, and by Claude Code and OpenCode while their driver's ask-path constant is on (D5 t4) | t13 (built), t9 (built), t8 (built) |
| `limits`, `active_runs` and `admission` on the capability document | capability document | all optional | t17, built |
| `placement` may be reported as supported | capability document | every harness of this core reports it unsupported, with its reason | t30, *shape only* (planned, part two) |
| `admission_held`: a new error code (HTTP 429, exit 1, retryable) with a required `signal` naming the signal (`heat` or `gateway`), its `state` (`hold` or `unknown`) and `observed_at` | error, `runs.submit` | `signal` is required with this code and forbidden with any other; only the remote submit route returns it (t24) | t30, *shape only* (planned, part two) |

`busy` is removed in 3.0 (t8, built): the error code, its `active_run_id` and `repo` fields and the one-active-run-per-repository rule are gone from the schemas, this file and the CLI. Two or more runs may be active in one repository; no limit applies unless the operator configures one, and a submit past a configured limit gets `limit_reached`.

Rules that change with these shapes, each when its task lands:

- An idempotency key is compared, not only recorded (t6, built). See
  [Idempotency keys](#idempotency-keys).
- A run's deadline stops advancing while one of its questions is pending
  (t13, built). See [Deadlines](#deadlines).
- A run that survived a core restart gets live control back (t9). See
  [After a core restart](#after-a-core-restart).

No D1 guarantee is weakened. No schema, fixture or generated type names a
harness-runtime, sandbox-runtime or vendor-SDK type. A refused capability is
still an `unsupported` error that names it. The cursor is still per run,
gapless and never reset. A terminal state is still final. `unknown` is still
never reported as a success, and neither is `unanswered`.

**Part two is not in 3.0.** Its own shapes come with their tasks as 3.x MINOR
additions: the list of fleet members (3.1, t22, built), the unreachable view of a run on a host
that does not answer (3.3, t25, built), and fetching a run's commits as a git bundle (3.3, t26,
built). Remote runs are 3.2 (t23, built). A MINOR
addition is a new route with its own response shape, or a new optional request
field. It must not add a field, an enum value or an event kind to a shape that
exists in 3.0. Three part-two shapes that would be MAJOR later are in 3.0
already: the `submitter` kind `member`; `placement`, which the schema lets a
harness report as supported (t30); and `admission_held`, the typed refusal of a
submit that an admission signal holds, naming the signal, its state and the
time it was observed (t30). They are shapes only: every harness of this core
reports `placement` unsupported, and no route returns `admission_held`, until
part two builds them **(planned, part two)**. Part two can then add both as
behaviour inside 3.0, without a MAJOR bump.

## Changes in 3.1

Version 3.1 is one MINOR addition to 3.0, built by plan task t22. No 3.0 shape
changed: no field, enum value, error code or event kind was added to a shape
that exists in 3.0. A 3.0 client works with a 3.1 core. A 3.1 client refuses
a 3.0 core, which has no member list (the compatibility rule above).

| Change | Where | Required in 3.1 | Built by |
| --- | --- | --- | --- |
| `fleet.members`: the fleet members this core heard announce themselves, and the announcements it refused | new route `GET /v1/fleet/members`, new file `fleet.json` | new in 3.1; with the fleet transport off it answers `transport: off` and two empty lists | t22 (built) |

### Fleet members (3.1)

The member list is built from announcements only (spec c29, c40;
`docs/d2/part-two-design.md`, Decision 3). No list of hosts is kept in this
repository or in any tracked file.

- **Announcing.** A core whose fleet transport is on (`docs/d2/fleet-transport.md`)
  sends `POST /v1/fleet/announce` with an `announcement` every 5 seconds to each
  address in its local, untracked address list,
  `${XDG_CONFIG_HOME:-$HOME/.config}/culture-agents/fleet/peers.json` (a JSON
  array of `"<ip>:<port>"` strings; IP addresses only, at most 64). The route is
  served over the fleet transport only, never on the control socket. The reply
  is the answering core's own announcement, so two cores list each other when
  only one knows the other's address. Every call times out after 5 seconds and
  reads at most 16 KiB.
- **Listing.** A member is listed only after an announcement arrives from a key
  in the trust list, and only under the node name the trust list gives that
  key. The announcement carries no key material: the sender is the key the
  transport authenticated. An address with no live core behind it is never
  listed. This core itself is not an entry of `members`.
- **Unique node names.** An announcement is refused with HTTP 409 and an
  `announce_refusal` body (`code: conflict`) when the node name it claims is
  not the one the trust list gives its key, is this core's own node name, or is
  held by another listed key. The refusal is reported to the operator in the
  core's log (at most once a minute per claim) and in `refused`. `error.json`'s
  `conflict` names a run, so the fleet transport has this shape of its own.
- **Dropping.** A member is dropped when nothing was heard from it for more
  than 15 seconds (`silence_ms`), or at once when it announces `leaving` on a
  clean stop. A read never shows a member past its silence, and a sweep every
  second logs the drop, so a silent member leaves the list within 16 seconds
  of its last announcement. A core that stops cleanly tells only the addresses
  in its own list that it leaves. A core that knew it only from its replies
  drops it by silence.
- **Clocks.** `heard_ms_ago` is measured on the reading core's monotonic clock.
  No timestamp from another host is read or compared (c42).
- **Who can read it.** The local socket owner (`fleet.members`) and
  authenticated members (`GET /v1/fleet/members` over the fleet transport).
  It is published nowhere else.

## Changes in 3.2

Version 3.2 is one MINOR addition to 3.1, built by plan tasks t23 and t32. No
3.0 or 3.1 shape changed: no field, enum value, error code or event kind was
added to a shape that exists in 3.1. A 3.0 or 3.1 client works with a 3.2 core.
A 3.2 client refuses a 3.1 core, which has neither remote runs nor the
unreadable runs list (the client rule above).

| Change | Where | Required in 3.2 | Built by |
| --- | --- | --- | --- |
| `fleet.runs.submit`, `.show`, `.attach`, `.steer`, `.cancel`: a run on another fleet member, submitted and controlled through this core | new routes under `/v1/fleet/runs`, new file `remote.json` | new in 3.2; with the fleet transport off they answer `unsupported`, capability `placement` | t23 (built) |
| `fleet.aliases`: the repository aliases a member defines | new route `GET /v1/fleet/aliases?member=`, `remote.json#/$defs/alias_list` | new in 3.2 | t23 (built) |
| the rule for calls between cores | this README, [Calls between cores](#calls-between-cores-32) | yes | t23 (built) |
| `runs.unreadable`: every run directory the core cannot read, with its run id and the reason | new route `GET /v1/runs/unreadable`, new file `unreadable.json` | new in 3.2 | t32 (built) |

### Remote runs (3.2)

Spec c42, c48, h31, h37; `docs/d2/part-two-design.md`, Decisions 4 and 5;
`docs/d2/remote-runs.md`.

- **Choosing the host.** The caller chooses: a remote submit goes to the
  member that the node of its `agent_id` names, and every later call to the
  member that the node of the run id names. Nothing schedules. The member must
  be listed now in `fleet.members` (it announced itself within `silence_ms`,
  under the name the trust list gives its key), and only an address of the
  local address list whose last reply was authenticated as that member's key
  is called. The transport checks that key again on the call, so a caller
  never reaches a host that is not a listed, authenticated member.
- **Two hops, one shape.** The local operator calls the routes of this core's
  control socket. This core checks the request against its schema and sends
  it, unchanged, over the fleet transport to the same path on the member,
  which answers with the same shapes. The member's typed error is relayed as
  that error, its message prefixed with the member's name. An answer that does
  not match the contract is `internal`. Nothing about a remote run is stored on
  the calling core.
- **The repository** is named by `alias`, as the executing host defines it in
  its local, untracked alias file
  `${XDG_CONFIG_HOME:-$HOME/.config}/culture-agents/fleet/aliases.json`
  (`remote.json#/$defs/alias_file`). The alias resolves to a path on that
  host, and the allow-list applies to that path unchanged. No path crosses the
  network: a `repo` field is `invalid`, and `remote.json` (a run as a caller
  sees it) has no path. An alias the host does not define is `not_found`; an
  alias whose path the allow-list does not permit for the agent and harness is
  `denied`. That two hosts' aliases name the same repository is the operators'
  claim; the core checks only a named commit.
- **The base commit.** `base_commit`, when present, must be in the aliased
  checkout, or the submit is `invalid` with `field: "/base_commit"` and a
  message naming the commit; nothing is fetched. Without it the run starts
  from the executing host's HEAD at acceptance. Either way `run.base_commit`
  in the response is the commit the run starts from.
- **Deadlines** cross as a duration, `deadline_ms`, counted on the executing
  core's clock from when it accepts the submit; the absolute `deadline` of a
  local submit is not part of the remote submit. No timestamp from one host is
  compared with a clock on another (c42). Every timestamp in `remote.json` is
  the executing core's clock.
- **Submitter and authority.** The run's `submitter` on the executing core is
  `member` with the node name its trust list gives the caller's key, and (3.3)
  `key`, the fingerprint of that key. A member may show, read the events of,
  attach to, steer and cancel only the runs it submitted, and only with the key
  it submitted them with: a node name moved to another key inherits none of
  them. A run recorded without `key` is matched by node. Any other run is
  `denied`. No setting widens this. From 4.0 a steer or cancel must also
  carry the run's token, and so must the executing core's local operator on
  the control socket ([Run tokens](#run-tokens-40)), except a cancel that
  operator makes without the token on the executing core's own socket. A member
  never cancels without the token: a remote `cancel` with `without_token` is
  `denied` on the executing core. Reading a run (show, events, result, bundle)
  needs no token.
- **Idempotency.** A remote submit's key is held in the submitting member's
  own namespace, so a member's key never matches a local submit's or another
  member's. A repeat with the same key and the same request returns the first
  run with `replayed: true`. A member's steer and cancel keys are held in the
  same namespace (3.3), so they never match a local operator's or another
  member's either.
- **Attach** on the calling core is an SSE stream like `runs.attach`. The
  calling core reads the run's events from the member a page at a time
  (`GET /v1/fleet/runs/{run_id}/events?after=&limit=` over the fleet
  transport, at most 50 events and 8 MiB a page), so every read from the
  network is capped and has a timeout. The member cuts a page to 4 MiB,
  keeping at least one event, and then says `more`. A refusal before the stream starts is
  an ordinary JSON error. When the member stops answering mid-stream, the
  stream ends without a terminal event, and the client attaches again from its
  last cursor.
- **Limits of each call.** Every call to a member has a 5 second timeout and a
  cap on what it reads (1 MiB, 8 MiB for an event page). A member that does not
  answer, or is not listed, or has no address that answered as it, is
  `unavailable` (retryable): never a hang, and never a stored state on the
  caller. A member that answers more than the cap, or with a key its trust
  entry does not hold, did answer: that is `unavailable` with a message saying
  so, not "did not answer", and the unreachable view does not read it as
  unreachable. The unreachable view of a run is 3.3 (t25, built).
- **Over the fleet transport** the member serves, besides the routes of 3.1:
  `POST /v1/fleet/runs`, `GET /v1/fleet/runs/{run_id}`,
  `GET /v1/fleet/runs/{run_id}/events`, `POST /v1/fleet/runs/{run_id}/steer`,
  `POST /v1/fleet/runs/{run_id}/cancel` and `GET /v1/fleet/aliases`, each only
  to an authenticated member and each requiring the version header. A request
  body is at most 1 MiB.

### Calls between cores (3.2)

The client rule (`C == S` and `y >= x`) is not symmetric, so two cores at
different MINOR versions could not both call each other under it (spec c48).
Between cores:

- A core calling a member sends `Agents-Api-Version: <its own version>`.
- The member serves the call when the two MAJOR numbers are equal, whatever
  the two MINOR numbers. A different MAJOR is answered 412
  `incompatible_version`, with the caller's version as `client_api_version`
  and the member's as `server_api_version`. On the remote-run routes the
  header is required (`invalid` without it); on the announce and member-list
  routes of 3.1 it is checked when present.
- A route is sent only to a member whose announced `api_version` has it: the
  calling core refuses a remote run to a member that announced 3.0 or 3.1 with
  `unsupported`, capability `placement`, naming both versions, and sends
  nothing. A member of another MAJOR is refused `incompatible_version`.
- So a 3.2 core and a 3.1 core list each other and read each other's version
  and member list in both directions, and the 3.2 core serves its 3.2 routes
  to a caller that sends a lower MINOR. A fleet upgrades one host at a time;
  remote runs to a host start once that host runs 3.2.
- (4.0) Every remote-run route of 3.2 and 3.3 is in 4.0, so every 4.0 member
  serves them all. A 3.x member and a 4.0 core are of different MAJORs: they
  never list each other and their calls are answered `incompatible_version`.
- (4.1) The calling core sends `fleet.runs.answer` only to a member that
  announced 4.1 or later, and otherwise answers `unsupported` (`placement`)
  without sending anything. A 4.0 core and a 4.1 core list each other and
  serve each other's 4.0 routes in both directions.

### Unreadable runs (3.2)

`runs.list` skips a run directory the core cannot read (the core logs a
warning). `runs.unreadable` is where those runs are named, so that a skipped run
is never mistaken for a run that does not exist.

- **What is listed.** Every directory under the store's `runs/` whose name is a
  run id and which the core cannot read: `run_id` is the directory name. The
  `reason` is `newer_version` (a store schema newer than the core reads),
  `corrupt_record` (the record file is missing, not JSON or not a run),
  `unreadable_log` (the event log is corrupt or unreadable) or `other` (say,
  a version file that is not a version), and `detail` is the core's message,
  at most 500 characters. A run whose worker may still be alive is listed
  like any other: the list does not say whether a worker runs.
- **Order.** By run id, descending. `count` equals the length of `runs`.
- **Nothing is changed.** Listing reads the directory and never settles,
  rewrites or removes anything in it. A directory of a newer store version is
  read for its version file only.
- **The CLI.** `agents runs list` prints one warning line when `count` is not
  zero, naming the count and `agents runs unreadable`; its `--json` output
  carries `unreadable_count` beside `runs`. The count is the CLI's own field,
  not a change to the `run_list` shape.

## Changes in 3.3

Version 3.3 is one MINOR addition to 3.2, built by plan tasks t25 and t26
(spec c39, h28 for t26). No 3.0, 3.1 or 3.2 shape changed: four new routes
reuse existing shapes, carry bytes or use the new file `reachability.json`, and
no field, enum value, error code or event kind was added to an existing shape.
A 3.0, 3.1 or 3.2 client works with a 3.3 core. A 3.3 client refuses a 3.2
core, which has none of these routes (the client rule above).

| Change | Where | Required in 3.3 | Built by |
| --- | --- | --- | --- |
| `fleet.runs.logs`: a page of a remote run's stored events | new route `GET /v1/fleet/runs/{run_id}/events?after=&limit=`, `event_page` | new in 3.3 | t26 (built) |
| `fleet.runs.result`: the outcome of a terminal remote run | new route `GET /v1/fleet/runs/{run_id}/result`, `run_result` | new in 3.3 | t26 (built) |
| `fleet.runs.bundle`: a terminal remote run's branch as a git bundle | new route `GET /v1/fleet/runs/{run_id}/bundle`, body `application/x-git-bundle` | new in 3.3 | t26 (built) |
| `fleet.runs.view`: a run on another member as this caller sees it now, or `unreachable` | new route `GET /v1/fleet/runs/{run_id}/view`, new file `reachability.json` | new in 3.3; with the fleet transport off it answers `unsupported`, capability `placement` | t25 (built) |
| the sensitivity mark on cross-host reads | HTTP response header `Agents-Content-Sensitivity: unredacted`; no schema field | new in 3.3 | t26 (built) |

### A remote run's commits and reads (3.3)

`docs/d2/run-bundles.md`.

- **The bundle** holds exactly one ref, `refs/heads/runs/<run_id>`, and only
  the commits after the run's `base_commit`, which is its one prerequisite
  (`git bundle create <file> refs/heads/runs/<run_id> ^<base_commit>`). No other
  branch, tag or commit of the executing host travels. The caller's checkout
  must hold the base commit to fetch it. A run with no commits is `not_found`,
  an active run `conflict` (retryable). A bundle over 64 MiB is refused with
  `unsupported`, capability `placement`. The body is bytes; every refusal is an
  ordinary JSON error.
- **Who may read.** Over the fleet transport the executing core serves the
  result, events and bundle of a run only to the member that submitted it
  (`denied` otherwise, before anything of the run is read). On the control
  socket the local operator reads them. This is the owner's answer to the
  design record's question 8. Logs and attach across hosts follow this rule
  and are not redacted.
- **The mark.** Every cross-host response carrying a run's content as the
  executing core stored it (`fleet.runs.logs`, `fleet.runs.attach`,
  `fleet.runs.bundle`, and the member's `events` and `bundle` routes over the
  fleet transport) carries the header `Agents-Content-Sensitivity: unredacted`.
  It is a header, not a field, so it costs no schema change. A local read
  carries no mark.
- **Version rule.** The calling core sends these three routes only to a member
  that announced 3.3 or later, and otherwise answers `unsupported`
  (`placement`) without sending anything. The bundle call has a 60 second
  timeout and a 64 MiB read cap; the others keep 5 seconds and 8 MiB (a
  result, whose summary may pass 1 MiB, or an event page, at most 50 events and
  cut to 4 MiB by the member).
- **The CLI.** `agents runs result` on a remote run fetches the branch into the
  checkout it runs in, or `--into <checkout>`, after checking that the bundle
  holds only that run's ref; `--no-fetch` fetches nothing.

### The unreachable view (3.3)

- **A view, never a state.** `fleet.runs.view` reads the run from the member
  that the run id's node names, as `fleet.runs.show` does. When the member
  answers, the response is `view: "reachable"` with its answer in `run`: the
  true state, whatever it is. When it does not, the response is `view:
  "unreachable"` with no `run`, so no state at all: never `succeeded`, never
  `running`. The run state enum and the event kinds are unchanged; `unreachable`
  is not a value of either.
- **Computed on the caller, on each read.** Nothing is written for it: no run
  state, event, file or cache on the calling core, and nothing on the member.
  Every caller reaches the same view through its own core, so every caller sees
  the run as unreachable while its core cannot reach the member. The stored
  terminal state `unknown` is still written only by the core that owns the run,
  when it has evidence that the worker is gone, as on one host.
- **When it reads unreachable.** `reason: "not_listed"`: the member is in the
  caller's trust list but not in its member list, because it never announced
  itself or has been silent for more than 15 seconds (so within 16 seconds of
  its last announcement). `reason: "no_answer"`: the member is listed but the
  call failed or timed out (within 5 seconds of the call), or no address of the
  caller's address list answered as that member. A member whose name the trust
  list lacks is not a member: the read is `unavailable`, not a view. Any other
  failure (a refusal such as `denied`, or an answer that does not match the
  contract) is relayed as that error.
- **A run shown unreachable can end in any terminal state.** It shows its true
  state on the first read after the member answers again. The caller has not
  stored the earlier state, so a run read as unreachable does not say whether it
  was active; the view only says this caller cannot know.
- `fleet.runs.show` is unchanged: it still answers `unavailable` while the
  member does not answer. The CLI's `agents runs show <remote run id>` reads
  the view.

## Changes in 4.0

Version 4.0 is one MAJOR bump, built by task t8 of the D3 plan
(`docs/plans/2026-11-30-d3-chat-split.md`; spec c37, h52). The owner approved
breaking 3.x callers: a 3.x client that meets a 4.0 core gets
`incompatible_version` (HTTP 412, exit 2) on every route but `GET /v1/version`,
and a 4.0 client refuses a 3.x core on connect. There is no compatibility
layer. Between cores the rule is still "same MAJOR", so a 4.0 core neither
lists nor serves a 3.x member, and the other way round: the fleet is upgraded
together.

| Change | Where | Required in 4.0 |
| --- | --- | --- |
| `api_version` is `4.0` | `api.json`, `GET /v1/version` | yes |
| `caller_ref`: the caller's own reference for a run | `submit_request`, the remote `submit_request`, Run, the remote run, every event | optional on the request; on the run and on every event exactly when the submit carried one |
| `run_token`: the run's token, returned once | `submit_response`, the remote `submit_response` | present exactly when `replayed` is not true: a new run's response carries it, a replay's never does |
| `run_token` in the body of `steer`, `cancel` and `answer` | `steer_request`, `cancel_request`, `answer_request` (and so `fleet.runs.steer` and `fleet.runs.cancel`) | required; a wrong token is `denied` |
| `without_token: true` in place of `run_token`: a cancel without the token (deviation d1) | `cancel_request` only | optional; accepted only on the core's own control socket, `denied` from a fleet member; with `run_token` as well it is `invalid` |
| `without_token: true` on the action record of such a cancel | `action_record` (and so `accepted_response`, `run.control`, `run.refused`) | present exactly when the cancel was made without the token, and only on a `cancel` |
| `trace`: the run's W3C trace context, a closed object holding `traceparent` (deviation d3) | Run (and so `runs.show`, `runs.list`, `submit_response`), the remote run (and so the remote `submit_response` and the run view) | on every run a 4.0 core serves, local or remote; never on an event, never stored |
| `runs.steer`, `runs.cancel` and `runs.answer` may answer `denied` | routes | |
| the store schema is 2 | the run directory's `store.json` | a 3.x core reports a 4.0 run directory `newer_version` and reads nothing else of it |

`pause_request` and `resume_request` carry no token: both routes are refused
`unsupported` whatever the body says.

The cancel without the token is owner-approved deviation d1 (2026-11-30), made
after the rest of 4.0 was built and before 4.0 was released. It is part of 4.0,
not a 4.1: no released core, CLI or fleet member speaks 4.0 yet (nothing on
`main` does), so there is no 4.0 caller whose requests or responses this could
change, and the version rule above applies between released versions.

The run's trace context is owner-approved deviation d3 (2026-12-01): "control
API 4.0 carries a run's trace context so the bridge no longer copies the core's
internal rule." It is part of 4.0 for the same reason. A client that validated
responses against the 4.0 schemas from before d3 refuses a run that carries
`trace` (Run and the remote run are closed objects); it must take the current
schemas.

### Run tokens (4.0)

- **Made at submit.** When the core accepts a submit it makes the run's token:
  32 bytes from the operating system's random source, base64url without
  padding (43 characters, `common.json#/$defs/run_token`). The submit response
  carries it as `run_token`. No other response, and no event, carries it.
- **Stored as a hash.** The core writes the token's SHA-256, hex, to
  `<state>/runs/<run-id>/token.sha256` (mode 0600) before it starts the worker
  and before it answers the submit. The token itself is never written
  anywhere: not to the run record, the event log, the worker's log, the
  idempotency index, the broker or the core's own log, and it is never sent to
  the run's worker. Reading a run's directory gives no usable token. Because
  the hash is on disk, a restarted core checks the token of a run whose worker
  survived, as before the restart.
- **Required.** `steer`, `cancel` and `answer` carry the token in their body.
  A body without it is `invalid` (field `/run_token`), unless it is a cancel
  that says `without_token: true` (below). A token that is not the
  run's, or a run with no stored hash (one recorded before 4.0), is `denied`.
  The core compares the SHA-256 of what was presented with the stored one in
  constant time. The check comes right after the body is validated and before
  everything else of the action (see [Order of checks](#order-of-checks)), so
  a request without the token learns nothing of the run's state, its
  capabilities or its idempotency keys, and nothing of the refusal is written
  to the run's log. (Finding the run, step 2, reads it as any read does, so an
  orphaned run may be settled `unknown` then; that is the run's state, not a
  record of the request.)
- **Who it stops.** Before 4.0 any process that could connect to the socket
  controlled any run. The token is what the submitter holds, so a second
  process of the same local user, or the executing core's own operator, is
  refused unless it was given the token. No setting or persona grants
  control without it, and the one field that does is the cancel below. This
  closes D0 decision 3 for these three actions.
- **The socket owner's cancel without the token (deviation d1).** "The
  socket's owner may cancel, and only cancel, a run without its run token; the
  cancel is recorded in the run's events as made without the token. Steer and
  answer still require the token." A lost token would otherwise leave a run
  that nobody can stop. The request says so explicitly: `cancel_request` with
  `without_token: true` and no `run_token`. A body with neither is still
  `invalid` at `/run_token`, so a caller that forgot the token is not let
  through; a body with both is `invalid`, so a wrong token is never downgraded
  to a cancel without one; a wrong token alone is still `denied`. The core
  accepts it only for a request that arrived on its own control socket
  (`runs.cancel`): whoever can open that socket (mode 0600 in a 0700
  directory) is its owner by file permission. A cancel that arrives over the
  fleet transport from another member (`POST /v1/fleet/runs/{id}/cancel` on
  the executing core) with `without_token` is `denied`, whatever member sent
  it. Everything after the token check is as for any cancel (capability,
  state, live control, delivery, idempotency key). The action record carries
  `without_token: true`, so `run.control` (and `run.refused`, when a later
  check refuses it) shows in `runs.logs` that the cancel was made without the
  token. It does not read the run's stored hash, so a run recorded before 4.0
  is not refused at this step either (whether its worker takes the cancel is
  not tested). `steer_request` and `answer_request` have no such field: a body with
  it is `invalid`.
- **A remote run whose token is lost.** The caller cannot cancel it: its core
  forwards the body to the executing member, which refuses a cancel without
  the token from a member. The operator of that member can cancel it on that
  member's own control socket (`runs.cancel` with `without_token`). Nothing
  else is built for this case. An operator can also still stop a worker with
  the operating system; the run then ends `unknown`.
- **A replayed submit never gets a token.** A repeat of a submit with the
  same idempotency key and the same request (the CLI retries this way when the
  first response may have been lost) returns the first run with
  `replayed: true` and **no** `run_token`; the stored hash is untouched and the
  first token keeps working. Every field of a submit, the idempotency key
  included, is on the run that `runs.show` serves, so anyone who can read the
  run could rebuild the request: repeating it proves nothing about who
  submitted it. The core cannot return the first token either, because it
  keeps only a hash. A caller who lost the first response cancels the run
  without the token on the core's own control socket (deviation d1, above);
  for a remote run, the operator of the executing member does that on its
  socket. The same holds across hosts: a remote replay carries no token.
- **Across hosts.** A remote submit's token is made by the executing member
  and returned through the calling core unchanged, which stores nothing (as
  for every remote run). The caller's `fleet.runs.steer` and
  `fleet.runs.cancel` carry it in the body, which the calling core forwards
  unchanged over the fleet transport (TLS 1.3, both ends authenticated), and
  the executing member checks it as for a local caller. Both checks apply
  there: the run must have been submitted by that member with that key
  ([Remote runs](#remote-runs-32)), and the body must carry the run's token.
- **Idempotency.** The token is not part of "the same request": the digest of
  a steer or cancel is taken over the body without `run_token` and without
  `without_token`. A repeat of a cancel made without the token, with the same
  key and request, replays the first action, and so does the same request
  with the run's token; a changed request under the key is `conflict`.

### Caller reference (4.0)

- `caller_ref` (`common.json#/$defs/caller_ref`) is an optional field of a
  submit, local or remote: `scheme`, a lowercase word naming the system that
  made the reference (for example `culture-chat`), and `values`, 1 to 8 named
  texts (names `^[a-z][a-z0-9_]{0,31}$`, each value 1 to 256 characters with no
  control character: none of U+0000 to U+001F, U+007F or U+0080 to U+009F). For example a chat bridge records the room, the thread
  and the chat identity that may answer the run. The object is closed: any
  other field is `invalid`.
- The core stores it with the run and returns it, exactly as sent, as
  `caller_ref` on the run, on the remote run, and on **every** event of the
  run's log (the envelope field `caller_ref`), whether the event is read from
  the logs route, attach or the file. A run submitted without one has none,
  and neither have its events.
- **It cannot carry control meaning.** The core never reads, compares,
  matches or acts on it, and nothing in it grants or refuses anything. It is
  untrusted data, like task text. It is not part of the broker's messages,
  which stay lifecycle facts only. The bridge that wrote it is where any check
  on it happens (spec c47).

### Trace context (4.0)

- `trace` (`common.json#/$defs/trace_context`) is a closed object with one
  field, `traceparent` (`common.json#/$defs/traceparent`), in W3C Trace Context
  terms: `00-<trace-id>-<parent-id>-<trace-flags>`, lowercase hex, version
  `00` only, neither id all zeros. There is no `tracestate`: the core has none
  to give. A field added to this object later is a MINOR change.
- **What it names.** The trace id is the trace id of every span the core's
  trace exporter sends for the run. The parent id is the span id of the run's
  root span (`agents.run`), so a client that marks its own records with the
  run's trace makes them children of that span. The core takes both from the
  one function its exporter uses to name the run's spans; the value in the
  contract and the ids on the exported spans cannot differ (the core's tests
  compare them). How the core derives them is not part of the contract and
  may change; a client reads the value and never computes it.
- **When it is present.** On every run a 4.0 core serves: `runs.show`,
  `runs.list`, the submit response, and the remote run (`GET
  /v1/fleet/runs/{run_id}`, the remote submit response, and the `run` of a
  reachable run view). The core computes it each time it serves the run and
  never stores it: it is not in the run's record, its summary or any event.
  The schema marks it optional only because the same Run schema validates the
  stored record, which never holds it. An unreachable run view has no run and
  so no trace context.
- **The sampled flag.** `trace-flags` is `01` (sampled) exactly when the core
  that holds the run exports traces at the time of the read (a trace endpoint
  is configured and its exporter started), and `00` otherwise. The two ids do
  not depend on it. They are exposed with `00` too, because they are the run's
  for its whole life: an exporter started later (a core restarted with tracing
  on) sends every run still in the store, from its first event, with these same
  ids, so a record marked with the run's trace while tracing was off is found
  from the run's trace once it is exported. With `00`, no trace has been sent
  by that core; a client must not expect to find one yet.
- **Across hosts.** The executing member computes the trace context of its own
  run with its own exporter's state, and the calling core passes it on
  unchanged. A remote run's `traceparent` is sampled only when the executing
  member exports traces, whatever the calling core does.
- **Not on events.** Events are written once to an append-only log; the
  sampled flag is a fact at the time of a read and a stored copy would go stale.
  The trace context is a property of the run, read from the submit response or
  any read of the run.
- **No vendor types.** The field is W3C Trace Context only; no type of a trace
  receiver or of an SDK is part of the contract.

## Changes in 4.1

Version 4.1 is one MINOR addition to 4.0, made on the owner's decision after
the D3 part one acceptance found that a question asked by a run on another
member could not be answered by anyone (`docs/d3/part-one-acceptance.md`). A
4.0 client works with a 4.1 core; a 4.1 client refuses a 4.0 core, which has
no remote answer (the client rule above). Between cores the rule is unchanged:
same MAJOR, any MINOR.

| Change | Where | Required in 4.1 |
| --- | --- | --- |
| `api_version` is `4.1` | `api.json`, `GET /v1/version` | yes |
| `fleet.runs.answer`: an answer to one pending question of a run on another member, carrying the run's token | new route `POST /v1/fleet/runs/{run_id}/answer` on the control socket and over the fleet transport; request `answer_request`, response `accepted_response` | new in 4.1; with the fleet transport off it answers `unsupported`, capability `placement` |
| `pending_questions` on the remote run, the same shape as the local run's | `remote.json` (and so `fleet.runs.show`, the remote `submit_response` and the `run` of a reachable run view) | sent only to a caller whose `Agents-Api-Version` is 4.1 or later; always empty on a terminal run |

### A remote run's questions (4.1)

- **Answer.** The calling core checks the body against `answer_request` (the
  token is required: `invalid` without it; `without_token` is not a field of an
  answer, so it is `invalid` too) and sends it once to the member that the run
  id's node names. That member answers only a run this member submitted
  (`denied` otherwise, before the run is touched), then runs the same checks as
  a local answer (see [Operator questions](#operator-questions)): a wrong token
  is `denied`, a second answer `conflict`, an answer that does not fit
  `invalid`. Its refusal is relayed naming the member. The executing member's
  own operator holds no token for the run and cannot answer it: `without_token`
  stays cancel only (deviation d1).
- **Version rule.** The calling core sends the answer only to a member that
  announced 4.1 or later, and otherwise answers `unsupported` (`placement`)
  naming both versions, sending nothing. The call has the 5 second timeout and
  1 MiB read cap of the other remote control calls; a member that does not
  answer is `unavailable`, and the answer is never retried.
- **The view.** The remote run carries `pending_questions` as the executing
  member reads them from the run's event log. A response field is a MAJOR
  change under the rule above, because a client of the older version validates
  closed objects. So the field is sent only to a caller that announced 4.1 or
  later in its `Agents-Api-Version` header: the executing member leaves it out
  for a 4.0 calling core, and the calling core leaves it out for a client of
  its socket that sent 4.0 or no header. Every response a 4.0 caller receives
  stays valid under the 4.0 schemas.
- Nothing about a remote run or its answer is stored on the calling core, and
  the token appears in no response, event or error.

## Changes in 4.2

Version 4.2 is one MINOR addition to 4.1, made on the owner's decision D of
the D4 plan (`docs/specs/2026-12-09-d4-workflow-integration.md`, claims c14
and c21), so that a workflow step runs the commit it names and resumes with
the agent's final message. A 4.1 client works with a 4.2 core; a 4.2 client
refuses a 4.1 core (the client rule above). Between cores the rule is
unchanged: same MAJOR, any MINOR. The core acts on both fields and the
`agents` CLI speaks 4.2: `agents runs submit --base-commit` and the final
message in `agents runs result` (tasks t2, t3 and t4 of the D4 plan,
`docs/plans/2026-12-09-d4-workflow-integration.md`).

| Change | Where | Required in 4.2 |
| --- | --- | --- |
| `api_version` is `4.2` | `api.json`, `GET /v1/version` | yes |
| `base_commit`: the full commit id the run starts from, the same `common.json#/$defs/git_sha` as the remote submit's `base_commit` | `control-action.json#/$defs/submit_request` (the local submit, `runs.submit`) | optional request field; **(built, t2)** |
| `final_message`: the agent's final message, a string of at least one character, beside `summary` | `run.json#/$defs/run_result` (and so `runs.result` and `fleet.runs.result`) | optional; sent only to a caller whose `Agents-Api-Version` is 4.2 or later |

### A base commit on the local submit (4.2)

- **What it names.** `base_commit`, when present, is the commit the run
  starts from, even when the repository's branch moves after the submit. It
  is the remote submit's field (see [Remote runs](#remote-runs-32)) on the
  local submit: the same shape and the same rule. **(built, t2)**
- **A commit the repository lacks.** The core resolves it in the submit's
  `repo` and fetches nothing, not from a partial clone's promisor remote
  either; a commit that is not there is `invalid` with
  `field: "/base_commit"` and a message naming the commit, and no run is
  created. **(built, t2)**
- **Without it** the run starts from the start ref the operator configured
  for the harness, which is the repository's HEAD unless another is
  configured, resolved at acceptance, as in 4.1. Either way `run.base_commit` is the commit the run starts from.
- **Idempotency.** `base_commit` is part of the request digest like every
  other field (see [Idempotency keys](#idempotency-keys)): the same key with
  another commit is `conflict`. **(built, t2)**
- A 4.1 core refuses a request that carries `base_commit` as `invalid`
  (request schemas are closed), and a 4.2 client refuses a 4.1 core on connect,
  so a named commit is never silently ignored.

### The final message in a run's result (4.2)

- **What it is.** `final_message` is the agent's text after the run's last
  tool output, its `text` output deltas after that point joined in order; for
  a run that used no tool, all its text. It is read from the run's event log
  for Claude Code, OpenCode and the stub harness alike.
- **What "last tool output" means.** A tool output is a `run.output` event on
  the `tool_result` channel, an error result included; the last one is the
  last in the whole log, by cursor. A tool call (`tool_call`) does not end the
  text before it: OpenCode sends the last delta of a text block after the tool
  call that follows it, though always before that tool's output (seen in the
  recorded stream `core/test/harness/fixtures/opencode-v2-steer.ndjson`).
  Reasoning, diagnostics, errors, questions and answers are not text and do
  not end it either. Only what the log holds is read: output that OpenCode's
  event stream lost in a reconnect gap (a diagnostic in the run says so) is
  not there, so a tool output lost that way does not end the text before it.
- **Steers.** A run is one turn and a steer lands in the running turn, so a
  steer does not start a new message: text written before and after a steer
  both count when no tool output follows them.
- **None is none.** A run with no text after its last tool output, or no text
  at all, has no `final_message` field: never an empty string, never null and
  never a message the core invented. The schema refuses an empty or null one.
  Text of only white space after the last tool output counts as none.
- **Beside the summary.** `summary` is unchanged: every text output of the run
  joined in order, or null. The final message does not replace it.
- **The version rule.** A response field is a MAJOR change under the rule
  above, because a client of the older version validates closed objects. So,
  as with `pending_questions` in 4.1, the field is sent only to a caller that
  announced 4.2 or later in its `Agents-Api-Version` header: the core leaves
  it out for a client that sent 4.1, 4.0 or no header, and for a remote run
  the executing member leaves it out for a calling core of 4.1, which in turn
  leaves it out for its own client of 4.1. Every response a 4.1 caller
  receives stays valid under the 4.1 schemas.

## Routes

The authoritative list is `api.json` → `routes`, which gives each route's
method, path, request and response schema, success status, query parameters,
possible errors and CLI verb.

| Route id | Method and path | Success | CLI |
| --- | --- | --- | --- |
| `version` | `GET /v1/version` | 200 `version.json` | every verb, on connect |
| `agents.list` | `GET /v1/agents` | 200 `agent_list` | `agents agents list` |
| `agents.status` | `GET /v1/agents/{agent_id}` | 200 `agent.json` | `agents agents status` |
| `harnesses.list` | `GET /v1/harnesses` | 200 `capabilities_list` | `agents agents list` |
| `harnesses.show` | `GET /v1/harnesses/{harness}` | 200 `capabilities.json` | `agents agents status` |
| `runs.submit` | `POST /v1/runs` | 201 `submit_response` | `agents runs submit` |
| `runs.list` | `GET /v1/runs?state=&agent_id=&limit=` | 200 `run_list` | `agents runs list` |
| `runs.show` | `GET /v1/runs/{run_id}` | 200 `run.json` | `agents runs show` |
| `runs.attach` | `GET /v1/runs/{run_id}/attach?after=` | 200 SSE of `event.json` | `agents runs attach` |
| `runs.logs` | `GET /v1/runs/{run_id}/events?after=&limit=` | 200 `event_page` | `agents runs logs` |
| `runs.result` | `GET /v1/runs/{run_id}/result` | 200 `run_result` | `agents runs result` |
| `runs.steer` | `POST /v1/runs/{run_id}/steer` | 202 `accepted_response` | `agents runs steer` |
| `runs.cancel` | `POST /v1/runs/{run_id}/cancel` | 202 `accepted_response` | `agents runs cancel` |
| `runs.answer` | `POST /v1/runs/{run_id}/answer` | 202 `accepted_response` | `agents runs answer` |
| `branches.list` | `GET /v1/branches?repo=` | 200 `branches.json` | `agents branches list` |
| `branches.remove` | `POST /v1/branches/remove` | 200 `remove_response` | `agents branches remove` |
| `fleet.members` | `GET /v1/fleet/members` | 200 `fleet.json` | `agents agents list` (3.1) |
| `fleet.runs.submit` | `POST /v1/fleet/runs` | 201 `remote.json#/$defs/submit_response` | `agents runs submit --alias` (3.2) |
| `fleet.runs.show` | `GET /v1/fleet/runs/{run_id}` | 200 `remote.json` | `agents runs show` of a remote run (3.2) |
| `fleet.runs.attach` | `GET /v1/fleet/runs/{run_id}/attach?after=` | 200 SSE of `event.json` | `agents runs attach` of a remote run (3.2) |
| `fleet.runs.steer` | `POST /v1/fleet/runs/{run_id}/steer` | 202 `accepted_response` | `agents runs steer` of a remote run (3.2) |
| `fleet.runs.cancel` | `POST /v1/fleet/runs/{run_id}/cancel` | 202 `accepted_response` | `agents runs cancel` of a remote run (3.2) |
| `fleet.runs.answer` | `POST /v1/fleet/runs/{run_id}/answer` | 202 `accepted_response` | `agents runs answer` of a remote run (4.1) |
| `fleet.aliases` | `GET /v1/fleet/aliases?member=` | 200 `remote.json#/$defs/alias_list` | `agents agents aliases` (3.2) |
| `runs.unreadable` | `GET /v1/runs/unreadable` | 200 `unreadable.json` | `agents runs unreadable` (3.2) |
| `fleet.runs.logs` | `GET /v1/fleet/runs/{run_id}/events?after=&limit=` | 200 `event_page` | `agents runs logs` of a remote run (3.3) |
| `fleet.runs.result` | `GET /v1/fleet/runs/{run_id}/result` | 200 `run_result` | `agents runs result` of a remote run (3.3) |
| `fleet.runs.bundle` | `GET /v1/fleet/runs/{run_id}/bundle` | 200 git bundle (bytes) | `agents runs result` of a remote run (3.3) |
| `runs.pause`, `runs.resume` | `POST /v1/runs/{run_id}/<verb>` | never: always `unsupported` | none |

Notes:

- A path parameter that does not match its pattern gets `invalid`, with the
  parameter name in `field`. A well-formed id that the core does not know gets
  `not_found`.
- `runs.list` returns runs newest first by `created_at`. `limit` defaults to
  50, with a maximum of 500. D1 has no pagination cursor.
- `runs.result` works only for a terminal run. For an active run it returns
  `conflict` with `retryable: true`.
- `agents.list` includes every harness capability document, so one call can
  serve `agents agents list --json`.
- `runs.answer` is refused as `unsupported`, capability `answer`, for a run
  whose harness cannot ask. It is accepted for a harness that can (built, t13):
  the stub harness, and Claude Code and OpenCode (built, D5 t4; a driver whose
  live run failed is set back to unsupported).

### Order of checks

The core evaluates the checks in this order and returns the first failure.
Clients and tests may rely on the order.

`runs.submit`:

1. The `Agents-Api-Version` header → `incompatible_version`.
2. The body against `submit_request`, and `deadline` later than the core's
   clock → `invalid`.
3. The allow-list: an entry must match `agent_id`, `harness` and canonical
   `repo` exactly → `denied`.
4. The harness is known to the core → `not_found`. The harness is `available`
   → `unavailable`.
5. Capabilities, in this order. An `agent_id` whose node is not the core's
   node → `unsupported`, `placement`. A `session_id` is present →
   `unsupported`, `continue_session`. A `parent_run_id` is present →
   `unsupported`, `delegate`.
6. An `idempotency_key` that the core has on record. The same request → 201
   with `replayed: true` and the first run as it is now; nothing is created
   and the limit check is skipped. A different request → `conflict` with
   `idempotency_key` and the `run_id` the key belongs to. A key whose first
   submit is still being established → `unavailable` with `retry_after_ms`.
7. A limit the operator configured has no room → `limit_reached` with
   `limit` (built, t8). `runs_per_repository` is checked before
   `runs_per_host`. With no limit configured nothing is checked and no submit
   is refused here. Nothing is queued. See
   [Limits, load and admission](#limits-load-and-admission).
   **(built, t24)** After the limits, a consulted admission signal
   that says `hold`, or that is `unknown` for a submit from another host →
   `admission_held` with `signal`. Built (t24): a submit from another member of the fleet
   (`POST /v1/fleet/runs`) is refused this way, decided on the executing core; a local submit is
   never refused here (an unknown signal adds a `signal_unknown` warning).
8. The core writes the key (when there is one), then creates the session and
   run directory and writes the hash of the run's new token into it (4.0),
   then starts the worker. The worker writes its PID, its
   event log with event 1 (`run.state`, `null` → `queued`) and its cursor to
   disk. Only after that does the core answer 201 with the run in state
   `queued`.

One more check is part of `runs.submit` between steps 5 and 8:

- The repository's commit to start from cannot be resolved (built, t7) → an `invalid`
  refusal with `field: repo` at submit, not a failed run later. On success the commit is the
  run's `base_commit`. (4.2) A `base_commit` named in the request that the repository lacks →
  `invalid` with `field: "/base_commit"`, and no run is created **(built, t2)**.

Run-scoped control routes (`steer`, `cancel`, `pause`, `resume`, `answer`):

1. The version header → `incompatible_version`.
2. The path `run_id` format → `invalid`. The run exists → `not_found`.
3. The body against the route's request schema → `invalid` (a `steer`,
   `cancel` or `answer` without `run_token` fails here, field `/run_token`,
   unless it is a cancel with `without_token: true`; a cancel with both fails
   here too). Then (4.0) for `steer`, `cancel` and `answer`: the body's
   `run_token` is the run's token → else `denied`. A cancel with
   `without_token` passes this step only on the core's own control socket →
   else `denied` (deviation d1). Nothing of this refusal is written to the
   run's log (step 2 may still settle an orphaned run `unknown`, as any read
   does), and an idempotency key is not looked up before it passes.
4. A deferred action (`pause`, `resume`) → `unsupported`, naming that
   capability.
5. The run's harness capability document does not support the action (`steer`,
   `cancel` or `answer`) → `unsupported`, naming it.
6. The state allows the action → `conflict`. `steer` needs `running`.
   `cancel` needs `queued`, `running` or `cancelling`.
7. `live_control` is false (the core restarted) → `unsupported`, capability
   `reconnect`.
8. The core cannot deliver the action to the worker → `unavailable`.
9. Accepted: 202 with the action record.

"Accepted" means the action was delivered to the run's worker. It does not
promise any effect on the harness's behaviour. A `cancel` on a run that is
already `cancelling` is accepted and recorded, but has no further effect.

`conflict` uses `retryable: true` when a later state could accept the action:
`steer` on `queued`, or `result` on an active run. Otherwise it uses `false`.

What changed in this order:

- Built (t13): `answer` left step 4. It is checked like `steer`: capability at
  step 5, state at step 6. It needs a `running` run and a pending question
  with that `question_id`. A question id the run never asked → `not_found`
  with `question_id`. A question that already has its answer, or whose time
  limit has passed → `conflict` with `question_id`, not retryable. An answer
  that does not fit the question → `invalid`.
- Built (t9), step 7. The core reattaches to surviving workers, so `live_control`
  is true again and the refusal naming `reconnect` ends. A control request
  that arrives before the run's reattach attempt has finished waits for it or
  gets `unavailable` with `retry_after_ms` and the `run_id`. It never gets
  "live control unavailable".
- Built (t6): a repeated `idempotency_key` on `steer` or `cancel` is checked
  before step 5 → 202 with `replayed: true` and the first action record;
  nothing is delivered again, whatever the run's state is now. The same key
  with a different request → `conflict` with `idempotency_key`.

Refusals at steps 4 to 6 against a non-terminal run whose worker the core
controls are also appended to the run's event log as `run.refused` events.
Refusals at any other step are returned to the caller only.

## Run state machine

`api.json` → `state_machine` holds the machine-readable form.

| From | Allowed next states |
| --- | --- |
| (none) | `queued` |
| `queued` | `running`, `cancelling`, `failed`, `unknown` |
| `running` | `cancelling`, `succeeded`, `failed`, `unknown` |
| `cancelling` | `cancelled`, `timed_out`, `unanswered`, `succeeded`, `failed`, `unknown` |
| `succeeded`, `failed`, `cancelled`, `timed_out`, `unanswered`, `unknown` | none (terminal) |

- **Active** states are `queued`, `running` and `cancelling`. **Terminal**
  states are `succeeded`, `failed`, `cancelled`, `timed_out`, `unanswered` and
  `unknown`.
  A terminal state is final. No event follows it, and nothing changes it
  later.
- `queued`: accepted and the worker exists, but the harness session has not
  started. `running`: the harness session started (`started_at` is set).
  `cancelling`: a stop was initiated by a cancel or by the deadline. The run
  waits for the harness to stop.
- `succeeded`: the harness reported that its turn completed. `failed`: a
  failure was established, either a harness error, a sandbox that did not
  start, or a worker-recorded failure. A `run.error` with `fatal: true`
  precedes it.
- `cancelled`: it ended after an operator cancel. `timed_out`: it ended after
  its deadline. Both are reached only through `cancelling`. If the harness
  completes its turn before the stop takes effect, the run ends `succeeded`
  or `failed` as reported. The same holds for the stop that a question limit
  starts: if the harness completes during it, the run ends `succeeded`, not
  `unanswered`.
- `unanswered`: it ended because a question it asked its operator passed
  that question's own time limit. Like `timed_out`, it is reached only through
  `cancelling`, here with reason `question_limit`. It is not a success and
  not a plain `timed_out`. The run's worker writes it (built, t13).
- A run moves to `cancelled`, `timed_out` or `unanswered` according to what
  first moved it into `cancelling`. A later deadline does not turn a cancel
  into `timed_out`.
- A run that waits for an answer stays `running`. There is no waiting state:
  `pending_questions` on the run says what it waits for.
- `run.terminal` is true exactly in terminal states, and then `ended_at` is
  set and `live_control` is false.
- The state of a run is derived **only** from its on-disk event log or its
  live worker. The core must never infer a state any other way.

### `unknown`

`unknown` means that the outcome cannot be established: no live worker exists
and the event log has no terminal event. One example is a worker that died
with its harness mid-turn. Side effects of such a run may or may not have
happened. `unknown` is terminal and is **never** reported as `succeeded`.
When the core finds a run in this condition, the worker is gone and the core
is the log's only writer. It appends `run.state` → `unknown` with a reason,
at the next cursor. A worker that is alive is never reported as `unknown`.

### After a core restart

Workers are separate processes and are never terminated by a core restart.
After a restart, the core rebuilds every run from disk:

- A run with a terminal event reports that state.
- A run without a terminal event whose worker is alive is reported in the
  state its log shows, with `live_control: false`. `steer` and `cancel` are
  refused with `unsupported`, capability `reconnect`, because D1 cannot
  reattach to a surviving worker. `attach` and `logs` still work, because the
  core tails the on-disk log, which the worker keeps appending to. The deadline
  still applies, because the worker enforces it.
- A run without a terminal event and with no live worker becomes `unknown`.
- The core checks that a worker is alive by its recorded PID together with an
  identity check, so that a reused PID is not mistaken for the worker.

**(built, t9)** The core reattaches to each surviving worker over the
worker's own control socket and reports `live_control: true` again. `steer`,
`cancel` and `attach` then work as before the restart. A worker whose control
socket does not answer is never reattached by guess and never signalled: its
run keeps the state its log shows with `live_control: false`, control requests
get `unavailable` with `retry_after_ms`, and the core tries to reattach again on
the next control request and on a bounded backoff while the worker is alive. A
control request that arrives before the reattach
attempt for its run has finished waits or gets `unavailable` with
`retry_after_ms`. Controls of terminal runs are not rebuilt.

## Events, cursor and replay

- Each run has one append-only event log. Every entry validates against
  `event.json` and has the same shape whether it is read from disk, replayed
  or streamed live.
- **Cursor:** the first event of a run has cursor 1, and every next event is
  exactly one higher. There are no gaps or duplicates, and the cursor never
  resets. The cursor belongs to the log, not to the transport, so it means
  the same thing over SSE, the logs route, or a file read. `run.cursor` is the
  newest cursor.
- Event 1 is always `run.state` from `null` to `queued`. Each `run.state` has
  `from` equal to the previous state and makes a legal transition. Nothing
  follows the terminal `run.state`.
- (4.0) Every event of a run whose submit carried a `caller_ref` carries it,
  exactly as sent, as the envelope field `caller_ref`. No event carries a run
  token.
- Event kinds in this API version:
  - `run.state`: a state transition.
  - `run.output`: normalized harness output. `channel` is `text`,
    `reasoning`, `tool_call`, `tool_result` or `diagnostic`. `text` is a
    delta, never cumulative.
  - `run.control`: an accepted `steer` or `cancel`.
  - `run.refused`: a refused control action, with `unsupported` (a capability
    refusal) or `conflict`.
  - `run.question`: the run asked its operator a question and now waits. It
    is appended before the run starts waiting. (built, t13)
  - `run.answer`: an answer was accepted and delivered into the run. It names
    a question that was pending, and a question gets at most one.
    (built, t13)
  - `run.error`: an error. When `fatal` is true, a `run.state` to `failed` or
    `unknown` follows.
- **Attach** (`GET .../attach?after=N`, where `N` is an integer of 0 or more,
  default 0):
  - If `N` is greater than the run's current cursor, the core answers
    `invalid` with `field: "after"`. Cursors are never skipped, so a client
    cannot legitimately hold one.
  - Otherwise the core answers 200 and sends every event with cursor greater
    than `N` in ascending order. It then follows live events as they are
    appended, with no gap and no duplicate between replay and live.
  - The core closes the stream right after it sends the terminal `run.state`
    event. If the run is already terminal and `N` equals its cursor, the
    stream closes at once with no events.
  - SSE framing is one event per message: `id: <cursor>`, `event: <kind>`,
    and `data: <the event JSON on one line>`, followed by a blank line. While
    the stream is idle, the core sends a comment line `: keepalive` at least
    every 15 seconds.
  - If `after` is absent, the core uses the `Last-Event-ID` header. If both
    are absent, it uses 0. A `Last-Event-ID` that is not an integer of 0 or
    more gets `invalid` with `field: "Last-Event-ID"`. It is never read as 0.
    To reconnect, a client attaches again with `after` set to the last cursor
    it received.
  - Errors that happen before the stream starts are ordinary JSON error
    responses. If the stream breaks after it starts, the client reconnects.
- **Logs** (`GET .../events?after=N&limit=M`): returns events with cursor
  greater than `N`, ascending, at most `M` of them (default 500, maximum
  5000). `last_cursor` is the run's cursor at read time. `more` is true when
  events past the last one returned exist. The same `after` bound as attach
  applies.

## Idempotency keys

`submit_request` and every control request accept an optional
`idempotency_key`. It appears on the run (`idempotency_key`) or on the action
record, exactly as sent.

Deduplication is built (t6) for `runs.submit`, `runs.steer` and
`runs.cancel`:

- A repeat of a key with the same request takes effect once. The response has
  the same status as the first one and `replayed: true`. For a submit, `run`
  is the first run as it is now, which need not be `queued`, and there is no
  `run_token`: a replay never issues one (4.0, [Run tokens](#run-tokens-40)). For a control
  request, `action` is the first action record.
- The same key with a different request is refused with `conflict`,
  `retryable: false`, carrying `idempotency_key` and the `run_id` the key
  belongs to.
- The key is written to disk before the request is acknowledged, so it holds
  across a core restart.

- A key belongs to one route: the same key on a submit and on a steer are two
  keys.
- "The same request" is decided by a sha256 digest of the request body
  without `idempotency_key`, with object keys sorted (field order does not
  count), plus the route and, for steer and cancel, the `run_id` of the path.
  Every other field counts, `caller` and `caller_ref` included, except a
  control request's `run_token` and a cancel's `without_token` (4.0). A submit's `repo` is compared after
  canonicalization.
- Order on disk for a submit: the key and digest, then the run directory, then
  the worker. After a core restart, a key whose run reached event 1 is kept and
  replays that run; a key whose run was never established is released, so a
  repeat creates the run. A steer or cancel writes its key just before
  delivery; it is kept when the worker recorded the action (`run.control`) and
  released when the worker refused the action, so a refusal does not use up
  the key.
- A steer or cancel key whose outcome is not known yet stays reserved: the
  worker did not answer in time (a steer slower than the steer timeout), or
  the core restarted during the delivery. While the run's worker is alive and
  the run is not terminal, a repeat gets `unavailable` with `retry_after_ms`
  and nothing is delivered again. The key is settled from the run's event log
  once the outcome is known: kept when the log records the action, released
  when the log records its refusal, or the run ended or its worker is gone
  without it. An unreadable log keeps the key. A key takes effect at most
  once.
- How long a key is remembered: as long as its run directory is in the store,
  and for 7 days after the run ended. Keys past that are removed when the core
  starts and then on the core's housekeeping interval (every 5 minutes). A run
  the core cannot read keeps its key. A repeat after that is a new request.
- A repeat of an accepted submit goes through the checks before step 6 again,
  so it can be refused before its key is looked up: a `deadline` that has
  passed since gives `invalid` (step 2), and a harness that is no longer
  `available` gives `unavailable` (step 4). The key is kept; the same request
  replays once those checks pass.

## Deadlines

- `deadline` is an optional absolute UTC timestamp on submit. It must be later
  than the core's clock, or the submit gets `invalid` with `field:
  "/deadline"`. It cannot be changed after submit.
- When the deadline passes while the run is `queued` or `running`, the run
  moves to `cancelling` with reason `deadline`, and then to `timed_out` once
  the harness has stopped. The other outcomes from `cancelling` (see the state
  machine) still apply. The run's worker enforces the deadline, so it holds
  across a core restart.
- With no deadline, a run has no time bound.
- (built, t13) While one of the run's questions is pending, the deadline does
  not advance: the time spent waiting is not counted against the run. The
  question has its own limit (`answer_by`). Once the last pending question has
  its answer, `deadline` on the run reports the time moved by the wait. The
  run's worker applies this rule on its own clock, like the deadline itself.

## Operator questions

Built (t13). The stub harness asks (a task line `ask:` or `approval:`), so
the path can be exercised without a real harness. The Claude Code and OpenCode
drivers ask too (built, D5 task t4; the live run per harness is recorded in `docs/d5/ask-path-live.md`),
following the probes (`docs/d2/probe-approvals.md`, `docs/d5/ask-path-probe.md`).
No contract shape changed for them:

- **Claude Code.** The model's AskUserQuestion reaches the driver as an
  `askUserQuestions` tool call, and the adapter's stream ends with finish
  reason `tool-calls`. Each question of the call is one `question` (`text` is
  the question, or its header when it has none; `choices` are the call's
  options with their own ids; `free_text` as the call allows it, and always
  when it offers no option; `multiple` from `allowMultiple`). Once every
  question of the call has its answer, the driver continues the same turn with
  the tool's result: per question, the picked choice ids and the free text.
  Free text given together with choices reaches the model as the choices'
  labels followed by the text.
- **OpenCode.** The model's `question` tool makes the server hold a form
  (`metadata.kind` `question`); the driver reads it from the event stream and
  from the session's form list each time the stream connects. Each field is
  one `question` (`text` is the field's description, else its title;
  `choices` are its options, ids `c1`, `c2`, ...; `free_text` when the field
  accepts its own answer; `multiple` for a `multiselect` field). Once every
  field has its answer, the driver sends the form's reply: the picked option's
  value or the text for a single field (the value then the text when both are
  given), the values and the text for a `multiselect` field. A form that is
  not a question is not raised and is logged as a diagnostic; a form answered
  or cancelled on the server withdraws its questions.
- Neither driver raises a tool approval (`kind: approval`): both keep their
  allow-everything permissions. While a question waits, a steer to such a run
  is refused (not delivered, `unavailable`) and a cancel ends the run.
- A question waits in the worker process and in the harness's session, so a
  core restart keeps it and a worker that ends takes it with the run. Claude
  Code holds a question in a hook whose own timeout defaults to 10 minutes;
  the driver sets it past the question's limit (12 hours and 10 minutes), so
  the limit comes first. Measured live: a 30 minute hold for Claude Code with
  a hook timeout of 12 hours, and for OpenCode (`docs/d5/ask-path-live.md`);
  a 12 hour hold inside a real harness was not measured.
- When the harness stopped waiting on its own side before the answer came,
  the answer is refused with `conflict` (not retryable, naming the question)
  and no `run.answer` is written, and the question is withdrawn (the
  diagnostic line below). The Claude Code driver finds this at the answer:
  the continued turn stays silent for 5 seconds, or shows the harness's own
  error for a question call; the run then ends `failed` with a message that
  says Claude Code stopped waiting. The OpenCode driver finds it when the
  server answers the form's reply with 404 and its form list no longer holds
  the form (a cancelled form that the server announces withdraws its
  questions); the run then ends as the server's session says. When an
  earlier attempt to send that form's answer ended in an error or a timeout,
  the refusal says the earlier attempt may have been taken.
- Two exceptions to "no `run.answer`". First, with a harness call of
  several questions (a Claude Code question call, an OpenCode form), the
  driver passes the answers to the harness only once every question of the
  call has one: a question answered before the refused one was accepted
  (202) and stays recorded as `run.answer` although the model never received
  it, and only the refused question is withdrawn. Second, the Claude Code
  driver may find the harness's own error for the answered call later in the
  continued stream, after it took the answer: the run then ends `failed`
  after the caller already got its accepted answer and the `run.answer` was
  written.
- This `conflict` has the same code as a second answer to a question that
  already has its answer. A caller tells them apart by the run's events: the
  harness stopped waiting when the run has no `run.answer` for that question
  and has the line `question withdrawn: <question id>`; the run then ends
  (for Claude Code, `failed`). After an accepted answer there is a
  `run.answer` for the question.

- A run asks by appending `run.question` to its log. The `question` has an
  id, a `kind`, `text`, the `choices` the harness offers, whether free text
  and more than one choice are accepted, and `answer_by`. Everything in it
  that came from the harness is untrusted data.
- `kind` is `question` (the harness wants information) or `approval` (the
  harness wants a decision on one action, and `tool` may name it).
- A pending question is one with no `run.answer` yet. The run lists them in
  `pending_questions`, read from its log, so they are still pending after a
  core restart. (4.1) A run on another member lists them in its remote view,
  and the member that submitted it answers through `fleet.runs.answer` (see
  [A remote run's questions](#a-remote-runs-questions-41)).
- `POST .../answer` answers one question. For a `question`, the request gives
  `answer` (free text, when `free_text` is true), `choice_ids` (ids from
  `choices`, more than one only when `multiple` is true), or both. For an
  `approval`, it gives `decision` (`approve` or `deny`); `answer` is then an
  optional reason that the harness shows the model. The core answers
  `invalid` when the request does not fit the question.
- An accepted answer is appended as `run.answer` and delivered into the same
  run exactly once. A second answer to the same question is refused with
  `conflict`.
- `answer_by` is the question's own time limit: 12 hours after it was asked,
  or less when the operator configured less (`questions.limitSeconds` in the
  core's config file, 1 to 43200; a higher value stops the core at start). When it passes with no answer,
  the run moves to `cancelling` with reason `question_limit` and ends
  `unanswered`. A question being delivered still counts toward its own
  limit, so a slow delivery cannot hold the run past it.
- The core waits at most 8 seconds for the worker's reply to an answer. Past
  that the caller gets `unavailable` (retryable) with "the answer may still
  take effect": the worker may still deliver it or refuse it. Read the run's
  events before sending it again: a `run.answer` for the question means it
  was delivered, a `question withdrawn` line means it can no longer be
  answered, and neither means it may be sent again (a resend while it is
  still being delivered is `conflict`, "is being delivered", which is not an
  acceptance).
- The worker gives the harness at most 30 seconds to take an answer (its
  `answerTimeoutMs`); the drivers decide well inside the core's 8 seconds
  (the Claude Code driver within 5 seconds of the continuation). Past the
  worker's bound the delivery failed: the answer was not delivered, no
  `run.answer` is written, a non-fatal `run.error` is logged, and the
  question is pending again; the caller has by then heard `unavailable`
  from the core.
- A harness may withdraw a question it raised. No 3.0 event kind fits, so the
  worker logs a diagnostic `run.output` line `question withdrawn: <question
  id>`. The question leaves `pending_questions`, an answer to it is refused
  `conflict`, and the deadline resumes when no question is left pending.
- A harness that cannot ask reports `answer` as unsupported, and an answer
  sent to its run gets `unsupported` naming `answer`.
- An answer's `idempotency_key` is recorded on its action but not
  deduplicated: a repeat of an accepted answer is refused with `conflict`
  because the question already has its answer, so it still takes effect once.
- A question waits in the run's worker process. Its record survives a core
  restart; a worker that ends while a question is pending ends the run as any
  lost worker does (`unknown`).

## Capabilities and honest refusal

- Each harness publishes a capability document (`capabilities.json`). Every
  capability name is always present, with `supported` and, when it is not
  supported, a non-empty `reason`. `caveats` lists the known limits of a
  supported capability. An example is cancel that stops the turn but can leave
  a tool's child process running until the sandbox is deleted.
- A control action whose capability is not supported must be refused with
  `unsupported` and `capability` set to its name. It must never be dropped,
  queued for later or simulated.
- The document describes the harness as this core drives it, measured, not as
  the vendor advertises it. A capability that has not been verified is
  declared unsupported.

### Deferred capabilities

These capabilities use the `deferred` shape (`supported: false`, which the
schema enforces) for every harness in this API version. Making any of them
supportable is a MAJOR bump.

| Capability | How a client meets the refusal |
| --- | --- |
| `pause`, `resume` | `POST .../pause` or `.../resume` → `unsupported` |
| `continue_session` | submit with `session_id` → `unsupported` |
| `delegate` (agent-to-agent) | submit with `parent_run_id` → `unsupported` |

### Capabilities that 3.0 allows

In 2.0 these four were deferred. In 3.0 the schema lets a harness report
them as supported. A harness reports each one unsupported, with the reason,
until its driver does it.

| Capability | How a client meets the refusal today | Built by |
| --- | --- | --- |
| `answer` (operator questions) | supported by the stub, Claude Code and OpenCode; a harness whose driver cannot ask: `POST .../answer` → `unsupported` | t13 (built), D5 t4 (built) |
| `reconnect` (live control after a core restart) | steer or cancel a run with `live_control: false` → `unsupported` | t9 (built) |
| `worktree_isolation` (concurrent runs in one repository) | reported supported by every harness; there is no refusal | t8 (built) |
| `placement` (multi-host) | reported unsupported by every harness; submit for an agent on another node → `unsupported` | part two **(planned, part two)**; the shape is from t30 |

`worktree_isolation` means one clone of the repository per run, made from the
run's `base_commit`, with its own `runs/<run_id>` branch: a sandbox clone per
run for a sandboxed harness (the stub harness uses a temporary clone on the
host). It never means a git worktree on the host, and the host checkout and
index are never written. Its caveat in the capability document says this.
Two runs in one repository share nothing else that is fixed: each fetch back
into the host writes only its own `runs/<run_id>` ref.

### Limits, load and admission

The limits themselves are built (t8). The operator sets them in the core's
config file, the harness config file
(`${XDG_CONFIG_HOME:-$HOME/.config}/culture-agents/harness.json`, or the file
named by `CULTURE_AGENTS_HARNESS_CONFIG`), as
`{"limits": {"runsPerRepository": 2, "runsPerHost": 8}}`. Each value is a
whole number of at least 1, or null or absent for no limit; any other value or
key stops the core at start. The core reads the file when it starts. A run
counts as active while its state is active, including a run whose worker
survived a core restart; a run whose stored state cannot be read but whose
worker may be alive also counts, against every repository when its record
cannot be read either.

**(built, t17.)** A capability document carries three optional fields
about the core's own host. They never describe another host.

- `limits`: every limit by name, `runs_per_repository` and `runs_per_host`.
  `null` means the operator configured none, and then no submit is refused
  for it. There is no implicit limit. Limits come from the core's
  configuration, never from a request.
- `active_runs`: how many runs are active on the host now.
- `admission`: one entry per signal, `heat` and `gateway`. Each has a `state`
  (`admit`, `hold` or `unknown`), `consulted` (whether admission reads this
  signal for this harness), a `reason`, and `observed_at`. A missing or stale
  signal is `unknown`. It is never read as `admit`, and it is never a failure
  of the control plane.

The heat signal is read from heat-governor's `state.json` as it publishes it
(`$HEAT_GOVERNOR_STATE`, else `$XDG_RUNTIME_DIR/heat-governor/state.json`; `at`
in epoch seconds, `stale_after_s`, `admit`). The gateway signal is consulted for a
harness that uses the model gateway (OpenCode). The core asks `GET /status` at the origin of the
gateway URL the harness is configured with (`opencode.baseUrl`), with a 1 second timeout, and reads
the top-level `admit`, `at` (RFC 3339), `stale_after_s` and optional `reason` of its status
(lobes-cli 0.99.0; there is no nested object). A status with no `admit` is not consulted; a
malformed field, a stale or future-stamped sample, a timeout, a refused connection, an
error status or a redirect away from loopback reads `unknown`. For any other harness the signal is
`consulted: false`. A `hold` does not refuse a local submit in part one.

A local submit under an `unknown` consulted signal is admitted, and the submit response
then carries a `warnings` entry with code `signal_unknown` naming the signal.

**(built, t24)** A submit from another member that a consulted signal holds (`hold`, or
`unknown` for a submit from another host) is refused with `admission_held`.
Its `signal` names the signal (`heat` or `gateway`), the `state` that held the
submit and the `observed_at` of the reading (null when there is none). It is
retryable, and nothing is queued: the caller retries later or submits to
another host. The shape is in 3.0 (t30); the remote submit route returns it (t24). A signal that
was not consulted never refuses: the gateway is read only from the top-level `admit` (with
`at` and `stale_after_s`) that lobes-cli 0.99.0 serves (issue 346), and a status without `admit`
leaves the gateway `consulted: false`.

## Retention of finished runs

The core removes a finished run's directory (`<state>/runs/<run-id>/`) only when
all of these hold. Any doubt keeps the directory.

- The run's state is known and finished: its event log ends in `succeeded`,
  `failed`, `cancelled`, `timed_out` or `unanswered`. A run that reads
  `unknown`, a run whose record or log cannot be read, a run directory written
  under a newer store schema, and a run whose worker may be alive are never
  removed.
- Its sandbox is not retained: there is no `retained.json`, or its `until` has
  passed. A `retained.json` that cannot be read counts as a retention for 7
  days from its file time.
- The retention period has passed since the later of the run's `ended_at` and
  the end of its sandbox retention.

The decision to remove is taken on the event log itself, never on
`summary.json` alone.

The period is `CULTURE_AGENTS_RUN_RETENTION_DAYS` in the core's environment:
30 days when unset; `0`, `off` or any unusable value keeps every run. The core
checks at startup and on the reclaim interval. A removed run answers `not_found`.

Each finished run also keeps `summary.json`: its derived record and a digest
of the event log it came from (size, inode, modification and change time, and
a hash of the log's final bytes). It is a cache. The event log stays the
source of truth: a summary that is missing or invalid, names another run,
whose digest differs from the log, or that disagrees with the log's terminal
event is ignored and rebuilt from the log, and the listing is the same
without it. Only finished runs have one, so listing, submit and attach do not
read the event logs of finished runs.

## Authorization and the allow-list

- Dispatch is denied by default. The core enforces this, and nothing in a
  request, task, prompt or persona can change it.
- The allow-list file is `${XDG_CONFIG_HOME:-$HOME/.config}/culture-agents/allowlist.json`
  and validates against `allowlist.json`. It ships as
  `{"version": 1, "entries": []}`. A missing file means an empty list.
- A submit is allowed only when one entry matches its `agent_id`, `harness`
  and `repo` exactly, after the core canonicalizes the repository path
  (realpath). Entries have no wildcards. A file that does not validate counts
  as empty, and `agents doctor` reports it.
- **No route reads or writes the allow-list.** Only the operator edits it.
  Text in a task, a steer message, harness output, a memory record or an
  `extension` can never add an entry.
- `caller` (a `principal`) is recorded as supplied, as provenance: the run's
  `owner` is the submit's `caller`. In D1 the core does not authenticate it.
  Authority comes from the owner-only socket and the allow-list, and (4.0)
  for `steer`, `cancel` and `answer` from the run's token: only a caller that
  holds the token its submit returned controls the run
  ([Run tokens](#run-tokens-40)), except that the control socket's owner may
  cancel, and only cancel, without it (deviation d1). This closes issue #2's
  Decision 3 for those three actions; reading a run needs no token.
- `submitter` is what the core itself established about who submitted a
  run. For a request on the control socket it is `local_user` with the `uid`
  of the user that owns the socket. For a request from another core it is
  `member` with that member's `node`. No request field sets or changes it,
  and every request schema is closed, so a request that tries is `invalid`.
  A 3.0 core sets it on every run it creates **(built, t11)**; it is absent
  on a run recorded before that. Part one does not enforce on it. From 3.2 a
  member acts over the fleet transport only on the runs whose submitter is
  that member (see [Remote runs](#remote-runs-32)); the control socket's
  routes are unchanged.
- `base_commit` is the commit of the repository the run starts from, resolved
  by the core when it accepts the submit **(built, t7)**, or the commit the submit
  named (4.2, **(built, t2)**); the worker builds the sandbox from it, not from the host's HEAD at that later time. It is absent on a
  run recorded before that.
- **Concurrent runs (t8):** any number of runs may be active in one
  canonical repository at once, each steered and cancelled on its own. There
  is no implicit limit: only a limit the operator configured refuses a submit,
  with `limit_reached`.

## Errors and CLI exit codes

Every non-2xx response body validates against `error.json`. `message` is one
sentence. For environment errors, the message includes a remediation hint.

| Code | HTTP | CLI exit | `retryable` | Extra fields | Meaning |
| --- | --- | --- | --- | --- | --- |
| `invalid` | 400 | 1 | false | `field` (optional) | The request breaks the schema or a rule in this README |
| `denied` | 403 | 1 | false | none | No allow-list entry matches, a member asks for a run it did not submit, or (4.0) a control request does not carry the run's token, or a cancel without the token did not come on the core's own control socket |
| `not_found` | 404 | 1 | false | `run_id` (optional) | Unknown agent, harness, run or path |
| `conflict` | 409 | 1 | varies (see above) | `run_id`; `idempotency_key` or `question_id` (optional) | The run's state does not allow the action, or an idempotency key was used with a different request |
| `limit_reached` | 429 | 1 | true | `limit` (`name`, `value`, `active`, and `repo` for a repository limit) | A limit the operator configured has no room; nothing is queued |
| `admission_held` | 429 | 1 | true | `signal` (`name`, `state`, `observed_at`) | An admission signal holds the submit; nothing is queued. Returned by the remote submit route (t24) |
| `unsupported` | 422 | 1 | false | `capability` | The capability is not supported (see above) |
| `incompatible_version` | 412 | 2 | false | `client_api_version`, `server_api_version` | The API versions are incompatible |
| `unavailable` | 503 | 2 | true | `retry_after_ms`, `run_id` (both optional) | A dependency is not reachable (sandbox gateway, harness, worker). With `retry_after_ms`: retry shortly |
| `internal` | 500 | 2 | false | none | Unexpected core failure |

CLI exit codes: 0 on success, 1 for a user error, 2 for an environment error.
The CLI also maps these cases, which produce no error body:

- The socket is missing, or the connection is refused or times out: exit 2.
  The CLI reports the error as `unavailable` with a hint to start the core.
- The core's response does not validate against its schema: exit 2, reported
  as `internal`. The CLI must not pass on an invalid payload.
- A version mismatch found by `GET /v1/version` on connect: exit 2, naming
  both versions.

## Extension field and vendor neutrality

- `extension` (`common.json` → `$defs/extension`) is the only open object in
  the contract. It may appear only as a property named `extension` on Run,
  the capability document and `run.output` data. It carries harness-specific
  data, for example a sandbox id or a raw part type.
- Consumers must not depend on its contents or branch on them. Its shape is
  not versioned. It is untrusted data.
- No schema or `api.json` may name a harness-runtime type, a sandbox-runtime
  type or a vendor-SDK type or package. `tests/contract_support.py` keeps the
  deny-list and the tests enforce it. Harness ids such as `claude-code` and
  `opencode` are free string values, not an enum, so swapping the harness
  runtime leaves this contract unchanged.
- Task text, steer messages, harness output, `extension` contents and memory
  records are data, never control commands. The core must not parse any of
  them into an action.

## Fixtures

- `fixtures/valid/<schema>/<target>.<label>.json` must validate, and
  `fixtures/invalid/<schema>/<target>.<label>.json` must be rejected.
  `<schema>` is the schema file's stem. `<target>` is `root` for the file's
  root schema, or else a `$defs` name. For example,
  `invalid/run/root.const-live-control-on-terminal-run.json` targets
  `run.json`.
- An invalid fixture's label starts with the one JSON Schema keyword it breaks
  (`required`, `pattern`, `const`, `enum`, `type`, `additionalProperties`,
  `minItems`, `maxItems`, `minimum`, `minLength`, `maxLength`, `not`), followed by the
  reason. Its top-level validation errors all carry that keyword. The only
  exception is an `anyOf` echo, which appears where a property such as event
  `data` is an `anyOf`.
- `fixtures/streams/valid/*.jsonl` are whole-run event logs, one event per
  line. Each obeys the cursor rule (1, 2, 3, ...), a single `run_id`, a first
  event `null` → `queued`, legal transitions with a matching `from`,
  nothing after the terminal state, and every `run.answer` naming a question
  that is pending at that point. `fixtures/streams/invalid/*.jsonl` each
  break one of these rules, and the file name says which.
- Fixtures are payloads exactly as sent on the wire, so a fake core may serve
  them as they are.
