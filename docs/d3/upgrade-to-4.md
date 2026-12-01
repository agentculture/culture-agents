# Upgrading to control API 4.0

Control API 4.0 is a MAJOR bump with no compatibility layer. It adds a per-run token that
`steer`, `cancel` and `answer` must carry, an optional caller reference on a submit, and the
run's trace context on every run the core serves (see `contract/README.md`, "Changes in 4.0"). This is the procedure for moving a core, the `agents`
CLI and every fleet member from 3.x to 4.0. Rolling back after a 4.0 core has written run records
is not planned and not tested.

## What is refused, and what that means

- **Versions cannot be mixed.** A 4.0 core refuses a 3.x client with `incompatible_version`
  (HTTP 412, exit 2) on every route except `GET /v1/version`. A 4.0 CLI refuses a 3.x core on
  connect (exit 2, naming both versions). Between cores the rule is the same MAJOR: a 4.0 core
  neither lists nor serves a 3.x fleet member, and a 3.x core does the same to a 4.0 member.
- **Every core, CLI and fleet member moves together.** There is no host-by-host upgrade across a
  MAJOR bump: while the fleet is split between 3.x and 4.0, the two halves cannot see each other,
  and a remote run between them cannot be submitted, shown, steered or cancelled.
- **Runs still active from before 4.0 cannot be controlled afterwards.** A run recorded by a 3.x
  core has no token. A 4.0 core answers `steer`, `cancel` and `answer` on it with `denied`, and
  there is no way to grant one. Such a run keeps running until it ends on its own; the only
  tested way to stop it is the operating system (stop its worker), after which it ends `unknown`
  (step 8 says what the socket owner's cancel without the token does and does not promise here). Finish or
  cancel every active run, on every host, before the upgrade. Reading (`show`, `list`, `attach`,
  `logs`, `result`) works as before.
- **A 3.x core cannot read a 4.0 run directory.** The store schema is 2 in 4.0. A 3.x core
  reports such a directory `newer_version` and reads nothing else of it. Do not start a 3.x core
  on a state directory a 4.0 core has used.

## Steps

1. **Drain.** On every host, list the runs (`agents runs list --state running`, and `queued`,
   `cancelling`) and let each finish or cancel it with the 3.x CLI. Wait until none is active.
   Runs that ended before the upgrade stay readable.
2. **Record the versions in use.** On each host, read the core's version from its socket:
   `curl --unix-socket "$CULTURE_AGENTS_SOCKET" http://localhost/v1/version` (the socket path is
   `$CULTURE_AGENTS_SOCKET`, else `$XDG_RUNTIME_DIR/culture-agents/core.sock`, else
   `${XDG_STATE_HOME:-$HOME/.local/state}/culture-agents/core.sock`). The answer carries
   `api_version`, `core_version` and `node`. The CLI's own API version is in
   `agents doctor --json` (the `api_version` check). Any 3.x answer means that side must move.
3. **Stop every core.** On every host stop the core, so no 3.x core is left to announce itself
   to a 4.0 one. Leave no run active (step 1).
4. **Upgrade every core and every CLI.** Install the 4.0 `@culture.dev/agents` core and the 4.0
   `culture-agents` CLI on every host, keeping the same state directory. In a fleet, upgrade all
   hosts before you start any core, or start them and accept that they will not list each other
   until the last one is on 4.0.
5. **Start the cores and check them.** On each host: `GET /v1/version` reports `api_version`
   4.0; `agents doctor --json` reports `control API 4.0`; `agents runs list` works and shows the
   finished runs from before the upgrade. With the fleet transport on, `agents agents list`
   shows each member again within 16 seconds. A member still listed as absent, or a CLI that
   exits 2 naming `3.x` and `4.0`, is the host that was missed.
6. **Submit as before, and know where the token goes.** `agents runs submit` stores the run's
   token for the submitting user in
   `${XDG_STATE_HOME:-$HOME/.local/state}/culture-agents/tokens` (directory mode 0700, file mode
   0600) and never prints it. `steer`, `cancel` and `answer` read it from there, so only the user
   who submitted a run, on that machine, can control it. A caller that must hold the token
   itself (another process or host) passes `--print-token`; treat that output as a secret. A
   different user, a different machine or a lost state directory means no token: the verb fails
   with a message saying only the submitter can control the run. A repeated submit with the same
   idempotency key and request (a replay) returns the run with `replayed: true` and **no**
   `run_token`: the core issues a token only to the first submit, and the first token keeps
   working. A client that lost the first response has no token; step 8 is how it stops the run.
7. **Scripts that parse `--json`.** The submit output is unchanged unless `--print-token` is
   given, which adds `run_token`. A caller reference is passed with `--caller-ref <scheme>
   <name>=<value> ...`; without it nothing changes.
   Every run now carries `trace`, an object holding `traceparent`, the run's W3C trace context
   (`00-<trace id>-<root span id>-<flags>`, flags `01` when the run's core exports traces, else
   `00`), in `runs show --json`, `runs list --json` and the submit output, local and remote; text
   mode shows a `trace id:` line. A script that marks its own records with a run's trace reads
   this value and never derives it from the run id. A tool that validates the core's answers
   against a copy of the 4.0 schemas taken before this field existed refuses them (the run is a
   closed object): update its copy.
8. **A lost token: cancel without it, on the run's own core.** The owner of a core's control
   socket (whoever can open it, by file permission) may cancel, and only cancel, a run of that
   core without its token: `agents runs cancel <run_id> --without-token` (owner-approved
   deviation d1). The core records the cancel in the run's events as made without the token, and
   `agents runs logs` shows `(without the run token)` on it. `steer` and `answer` still need the
   token. Without the flag, a cancel with no stored token fails as before, and its hint names the
   flag.
   - **A run on a remote member whose token is lost:** the caller cannot cancel it. Its core
     forwards the cancel to the member, and the member refuses a cancel without the token that
     comes over the fleet transport (`denied`); the operator of that member can cancel it on that
     member's own socket, with the same command run on that host. Nothing more is built for this
     case.
   - The cancel without the token does not read the run's stored token hash, so it is not refused
     for a run recorded before 4.0 either. Whether such a run's worker takes the cancel after the
     upgrade is not tested; treat those runs as the first section says.

## If a host was missed

A 3.x CLI against a 4.0 core exits 2 naming both versions; a 4.0 CLI against a 3.x core does the
same. Nothing is sent and nothing is changed, so the fix is to install the matching version.
A run started on a missed 3.x core before the upgrade is not visible to the 4.0 fleet.

## From 4.0 to 4.1

API 4.1 (culture-agents 0.19.0) is a MINOR addition: the answer to a question of a run on
another member, and that run's pending questions in `agents runs show` (`contract/README.md`,
"Changes in 4.1"). Hosts may be upgraded one at a time. A 4.0 CLI works with a 4.1 core; a 4.1
CLI refuses a 4.0 core (exit 2, naming both versions), so upgrade a host's core before or with
its CLI. A 4.1 core and a 4.0 member list each other and serve each other's 4.0 routes; the 4.1
core answers `unsupported` for an answer to a run on the 4.0 member and sends nothing, so a
question of a run on a member can be answered only once that member runs 4.1. culture-chat
0.12.0's run
bridge refuses a 4.1 core until it is updated.
