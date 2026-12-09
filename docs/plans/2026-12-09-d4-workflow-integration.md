# Build Plan — d4-workflow-integration

slug: `d4-workflow-integration` · status: `exported` · from frame: `d4-workflow-integration`

> D4 is built: a culture-rules workflow step dispatches an agent through culture-agents, waits for the run's terminal event, and resumes, without owning the agent's session

## Tasks

### t1 — culture-agents contract 4.2: a base commit on the local submit and the final message in a run's result

- instruction: Repository culture-agents. Owns contract/ and core/src/contract/generated/ only. Change the schemas first, then regenerate; never hand-copy shapes. Do not touch core/src/runs or the CLI.
- covers: c14, c21
- acceptance:
  - contract/control-action.json accepts an optional `base_commit` (40 hex) on the local submit; contract/run.json's result has an optional `final_message` beside summary; contract/api.json says 4.2
  - fixtures cover a submit with and without a base commit and a result with and without a final message; the 4.1 fixtures still validate
  - contract/README.md states both additions and that 4.2 is a minor addition; npm run check:contract-types passes after npm run gen:contract

### t2 — core: the local submit runs the base commit it is given

- instruction: Repository culture-agents. Owns core/src/runs/submit.ts, core/src/runs/base-commit.ts and their tests. The remote submit already takes `base_commit` (core/src/fleet/serve-runs.ts): reuse its check. Files stay under 400 lines.
- depends on: t1
- covers: c14
- acceptance:
  - a local submit with `base_commit` runs that commit even when the branch has moved, and run.`base_commit` reports it; without one it takes HEAD as in 4.1
  - a base commit that is not in the repository is refused invalid with the field named, and no run exists
  - the base commit is part of the idempotency digest: the same key with another commit is a conflict

### t3 — core: a run's result carries the agent's final message

- instruction: Repository culture-agents. Owns core/src/runs/scan.ts and its tests; read core/src/harness/opencode/ first (the frame's park v6: not checked yet). Do not change a driver unless the order is wrong, and say so if it is.
- depends on: t1
- covers: c21, h13
- acceptance:
  - the result of a run has `final_message`: the text after the run's last tool output, for Claude Code, OpenCode and the stub; a run with no text after it, or no text at all, has none, never an invented one
  - summary is unchanged; a 4.1 client reads a 4.2 result (test with the 4.1 fixture schema)
  - OpenCode's driver output was read and a test shows its text and tool outputs arrive in order; if they do not, the task stops and reports instead of guessing

### t4 — agents CLI speaks 4.2: submit --base-commit and the final message in runs result

- instruction: Repository culture-agents. Owns `culture_agents`/cli/`_commands`/runs.py (and its helpers), `culture_agents`/cli/`_client.py`'s version, `culture_agents`/explain/ and their tests. No new runtime dependency.
- depends on: t1
- covers: c21
- acceptance:
  - agents runs submit --base-commit sends it; agents runs result prints the final message in text mode and carries it in --json; `CLIENT_API_VERSION` is 4.2 and the version test passes
  - agents explain resolves the changed verbs; teken cli doctor . --strict passes

### t5 — a reference client of the control API from the standard library only, kept and tested in culture-agents

- instruction: Repository culture-agents. Owns a new directory reference/python-client/ (module, tests, README) and the CI line that runs its tests. Cite the connection, version check and `post_keyed` logic from `culture_agents`/cli/`_client.py` without agentfront or jsonschema. Under 400 lines per file.
- depends on: t1
- covers: c34, h26
- acceptance:
  - one module with no import outside the standard library: socket path resolution, version check that refuses another major, submit (with base commit, deadline, idempotency key, caller reference), show, result, cancel with a token and without, and a keyed retry that resends the same body and key
  - its tests run in this repository's CI against the contract fixtures and against the built core with the stub harness
  - the module's header gives the contract version and says it is to be cited, not imported; it never prints or logs a token

### t6 — culture-agents record: what a direct caller may rely on in D4

- instruction: Repository culture-agents. Owns docs/d4/callers.md only. Plain words; mark anything not built as (planned). Do not edit the prompt files here (the closing task does).
- depends on: t1
- covers: c24, h16, c25, h17, c27, h19
- acceptance:
  - docs/d4/callers.md is written for any direct caller (culture-rules, embodiment, other local agents): what 4.2 adds, how to submit, read and cancel, the token rule, the refusal codes, and that D4 builds nothing inside embodiment
  - the before state cites file and lines in culture-rules and cultureagent at the surveyed commits and says the live actors and steps were not read
  - it says what still holds cultureagent's bridges after D4 (the Jira conversation, decision G; the bridge actor until D6) and lists the follow-ups E and G

### t7 — culture-rules: the cited client and its contract fixtures

- instruction: Repository culture-rules, in a worktree under ../.worktrees.culture-rules/ (the checkout has other uncommitted work). Owns `culture_rules`/actors/`agents_client.py`, tests/actors/`test_agents_client.py` and tests/fixtures/`culture_agents_contract`/. No third-party import, no import of `culture_agents`.
- depends on: t5
- covers: c7, h7, h26
- acceptance:
  - `culture_rules`/actors/`agents_client.py` is the reference client, with the source commit it was cited from in its header; tests/`test_zero_deps.py` and tests/`test_boundaries.py` pass unchanged
  - a test validates the client's requests and a fake core's answers against fixture files copied from culture-agents' contract, with the contract version in the file
  - a test fails when the cited parts differ from the recorded source digest

### t8 — culture-rules: the record of a submitted run and the token file

- instruction: Repository culture-rules, in a worktree under ../.worktrees.culture-rules/ (the checkout has other uncommitted work). Owns two new modules, `culture_rules`/actors/`run_records.py` and `culture_rules`/actors/`run_tokens.py`, with tests. Model the record on `bridge_invocations` (actors/agent.py 526 to 562) but in its own collection. Never write a real token into a test or fixture.
- covers: c3, c28, h20, h5
- acceptance:
  - a record names the workflow run, step, attempt, actor, machine and, once known, the run id; it is written before a submit and never holds the token (a test reads every collection after a submit and finds none)
  - the token is kept in a file of mode 0600 in a 0700 directory under the node's state directory, never under /tmp, and is removed when the run is terminal
  - a test searches the run document, the events, the audit log and captured log output for the token and finds it in none

### t9 — culture-rules: pure mapping rules for the new actor (task text, repository, refused settings, deadline, outcomes)

- instruction: Repository culture-rules, in a worktree under ../.worktrees.culture-rules/ (the checkout has other uncommitted work). Owns one new module `culture_rules`/actors/`run_mapping.py` and its tests: functions only, no store and no socket. The table is claim c31 of docs/specs/2026-12-09-d4-workflow-integration.md in culture-agents.
- covers: c36, h28, c15, h14, c12, h10, c31
- acceptance:
  - the task is the instruction followed by the other inputs as one JSON block in the bridge's layout; one character over 100000 is refused, never cut
  - a clone URL maps to a checkout through the stored actor's map and a URL with no entry is refused; model, sandbox, mode and `working_path` on a step are each refused with the field named
  - the run's deadline is the step's less 60 seconds (one named constant) and a step with less than that left is refused
  - each terminal state gives its step result: succeeded completes with run id, state, final message, branch and commit ids; the others fail; unknown is not retried unless the step is idempotent; `require_commit` fails a run with no commit
  - each refusal code of the contract gives the outcome the spec's table names, tested with the core's real error bodies from the fixtures

### t10 — culture-rules: the new agent actor's invoke

- instruction: Repository culture-rules, in a worktree under ../.worktrees.culture-rules/ (the checkout has other uncommitted work). Owns a new module `culture_rules`/actors/`run_agent.py` and tests/actors/`test_run_agent.py`. Do not edit actors/agent.py. Test against a fake core that answers from the contract fixtures. The caller is one agent principal for the node.
- depends on: t7, t8, t9
- covers: c2, h2, c4, h4, c13, h11, c30, h22, c32, h24
- acceptance:
  - invoke writes the record, submits with an idempotency key from workflow run, step and attempt, a caller reference naming them, the deadline and the base commit, stores the token, and returns accepted; it never returns completed
  - a submit whose answer was lost and is repeated gives one run in a fake core and one step advance; `supports_idempotency_key` is true only with that test passing for unknown outcomes
  - a commit that is not in the checkout fails the step once with the commit and the checkout in the message; a deadline already passed is refused before a submit; a short timeout ends with the run's `timed_out` state and commits
  - the diff adds no step status and no outcome to ActorPort, and touches nothing under `culture_rules`/engine

### t11 — culture-rules: choosing the new actor and refusing an unpinned one

- instruction: Repository culture-rules, in a worktree under ../.worktrees.culture-rules/ (the checkout has other uncommitted work). Owns `culture_rules`/node/actors.py, the actor save validation and their tests. Keep the bridge and colleague branches as they are.
- depends on: t10
- covers: c10, h8, c29, h21
- acceptance:
  - a stored actor with the new parameters builds the new actor and one with `bridge_url` builds the bridge actor, both in one router; one with both sets is refused
  - an actor of the new kind with no machine is refused at save with the field named, and at dispatch the step fails with no submit

### t12 — culture-rules: the node's two hooks for the new actor

- instruction: Repository culture-rules, in a worktree under ../.worktrees.culture-rules/ (the checkout has other uncommitted work). Owns a new module `culture_rules`/actors/`run_agent_hooks.py`, the two call sites in `culture_rules`/node/daemon.py and their tests. Follow `redeliver_bridge` and `cancel_orphans` (daemon.py 503 to 526) as the pattern.
- depends on: t10
- covers: c11, h9, c33, h25, c5, c6, h6, h3, h30, h23
- acceptance:
  - each cycle every open record on this machine is read once; a terminal state is delivered to the step exactly once; a record on another machine is left alone
  - stopping the node between record and submit, between submit and answer, and the core while a step waits, each end with the step finished once with the run's real state; the same after the store was unreachable and came back
  - a core or a store that does not answer changes nothing before the step's deadline; a run the core no longer knows fails the step
  - the cancel hook cancels only runs in this node's records: a run started beside it from another caller is still running after the cycle; with no token it cancels as the socket's owner
  - the client used here has no steer and no answer call, and a stop of the node leaves an active run running in the fake core

### t13 — culture-rules: the waiting step shows its run id

- instruction: Repository culture-rules, in a worktree under ../.worktrees.culture-rules/ (the checkout has other uncommitted work). Owns the read model in `culture_rules`/server/ and api/openapi.json. Read only; no new write route.
- depends on: t10
- covers: c35, h27
- acceptance:
  - a read of the waiting step through culture-rules' API returns the run id before the run ends; api/openapi.json is updated and its contract test passes

### t14 — culture-rules: remove the unused mesh actor and the agent extra (decision F)

- instruction: Repository culture-rules, in a worktree under ../.worktrees.culture-rules/ (the checkout has other uncommitted work). Owns the removal in `culture_rules`/actors/agent.py, pyproject.toml, README.md and the tests and prompt files that name the extra. Its own pull request, so it can be reverted alone.
- acceptance:
  - MeshAgentActor, `load_agentirc_client` and the agent extra are gone; no file names them but the changelog; the tests that listed the extra are changed in the same pull request
  - the bridge and colleague actors and their tests are unchanged

### t15 — culture-rules: the actor guide, the operations page and the release

- instruction: Repository culture-rules, in a worktree under ../.worktrees.culture-rules/ (the checkout has other uncommitted work). Owns docs/, the prompt files and the release files. Mark what is not built as (planned).
- depends on: t11, t12, t13
- covers: c37, h29
- acceptance:
  - docs/actors/ has a guide for the new actor: its parameters, the machine pin, the clone URL map, the allow-list entry on the core, what a step receives, the 60 second margin, and that run branches stay until agents branches remove
  - the five prompt files agree; version, changelog and deploy/release.json are bumped; every CI gate of that repository passes, SonarCloud and the secrets scan included
  - the OpenCode worker follows the guide unaided to configure one actor against a stub core

### t16 — the D4 acceptance suite: the real core with the stub harness and the real culture-rules node code

- instruction: Repository culture-agents. Owns tests/acceptance/d4/ only. Follow tests/acceptance/d3 for the stages. It needs culture-rules' code and a store, so it is opt-in where they are missing.
- depends on: t2, t3, t11, t12
- covers: h12, c18
- acceptance:
  - tests/acceptance/d4 runs a workflow step through the new actor against the built core: the step resumes with run id, state, final message, branch and commits
  - a lost acknowledgement retried with the same key gives 1 run and 1 step advance; a branch moved after the submit still runs the named commit and 0 changes reach the remote branch
  - a direct caller starts a run beside the workflow's through the same API, and the workflow run id, the step and the agent run id stay distinct
  - a stage that cannot run (no culture-rules checkout, no store) reports NOT VERIFIED, never a pass

### t17 — acceptance on the real machine, and its record

- instruction: Nothing is installed or changed on a machine without the owner's go. The core's 4.2 is installed before culture-rules' release. No host name, address or token in the record. Then update the five prompt files of culture-agents, the status page, culture-rules issue 154, and bump the version.
- depends on: t15, t16, t4, t6, t14
- covers: c1, h1, h15, c26, h18
- acceptance:
  - docs/d4/acceptance.md gives for each result the command, the machine by role and what was seen or measured: a step with the stub harness and with one real harness, the run in agents runs list, an operator's cancel, a run ended by the step's deadline, the commits on the branch, the five outputs, one restart each of the node and of the core
  - the four results of the success signal are each run or marked NOT VERIFIED; the branches left after the runs are listed; D4 is not called done if the real harness run was not made
  - before the runs, every member of the store reports MongoDB 8.0.37 or later or the record says which were not checked

## Risks

- [unknown_nonblocking] The acceptance suite needs culture-rules' code and a MongoDB store, which culture-agents' CI does not have: in CI it reports NOT VERIFIED and each side is tested against a fake of the other from the shared fixtures
- [unknown_nonblocking] Nodes of mixed versions during the rollout: one node is upgraded from a wheelhouse and is often offline; the machine pin (t11) is what keeps an old node from running the new actor
- [follow_up] What a sandboxed run can reach was not compared with what bridge steps used on the host; a workflow moved to the new actor may miss something
- [unknown_nonblocking] OpenCode's final message: if its driver does not give text and tool outputs in order, t3 stops and the owner decides (task t3)
