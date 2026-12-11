# d4-workflow-integration

> D4 is built: a culture-rules workflow step dispatches an agent through culture-agents, waits for the run's terminal event, and resumes, without owning the agent's session

## Audience

- The authors and operators of culture-rules workflows that hand a step to an agent; embodiment and the other local agents that call the same control API directly; and the agents that build and maintain culture-rules and culture-agents
  - instruction: docs/d4/ in culture-agents and the actor guide in culture-rules each name who the page is for

## Before → After

- Before: A culture-rules agent step reaches an agent only through a cultureagent bridge: an HTTP service per backend with its own worktrees, its own one-hour limit that ignores the step's deadline, a callback kept in the store, and no way to steer, answer or see the run from the control plane. No committed workflow uses it; the Jira conversation is configured live
  - instruction: cite `culture_rules`/actors/agent.py and docs/d0/inventory.md, Bridge HTTP API, in the spec
- After: A workflow author points a step at an agent actor that dispatches through culture-agents. The step's work is a run of the one control plane: it is listed by agents runs list, can be watched or cancelled by its operator there, lives in a sandbox, ends by the step's own deadline, and its commits return on a `runs/<id>` branch. The step resumes with the run id, state, final message, branch and commits, and a restart of the node or of the core loses nothing
  - instruction: the D4 acceptance record shows one workflow run end to end on a real machine with each of these seen

## Why it matters

- Issue 2 wants one agent control plane and no duplicated dispatch managers. Until a workflow dispatches through culture-agents, cultureagent's bridges cannot be retired and a workflow's agent work is invisible to the control plane

## Requirements

- culture-rules gains an agent actor that submits a run to culture-agents and resumes the step from the run's terminal state; it plugs into the existing ActorPort seam (invoke returns accepted, the result is delivered later), beside BridgeAgentActor
  - honesty: The executor and the run state machine in `culture_rules`/engine are unchanged: the diff of the delivery touches no step status and adds no outcome to ActorPort
- The wait is driven from culture-rules' store: a record of the submitted run is written before the submit, and the node reads the run's state each cycle until it is terminal; nothing is held only in memory, so a restart of the node or of the core loses no step
  - honesty: A test stops the node between the record and the submit, and between the submit and the answer, and after each restart the step ends once with the run's real state; the same with the core restarted while the step waits
  - honesty: A test makes the store unreachable while a step waits on a run (as in culture-rules issue 155), lets the run end, brings the store back, and the step ends once with the run's real state
- The submit carries an idempotency key derived from the workflow run, the step and the attempt, and a caller reference that names them; a repeated submit after an unknown outcome takes effect once, so the adapter may declare that it supports an idempotency key
  - honesty: A test repeats a submit whose answer was lost and finds exactly one run in the core and one step advance; the actor declares `supports_idempotency_key` only if that test passes for unknown outcomes too
- The run token returned by the submit is kept where only the culture-rules node can read it and never in run state, events or logs; the node uses it to cancel the run when the step's attempt is over. When the submit's answer was lost and the repeat returns no token, the node cancels as the socket's owner without the token, which works for a run on its own core only
  - honesty: A test searches the run document, the events, the audit log and the node's log output for the token of a submitted run and finds it in none; the token's store is readable by the node's user only
- The new actor is selected per stored actor by its parameters, as `bridge_url` selects the bridge actor today, so it runs beside the bridge actors and a workflow moves to it by naming another actor id; no switch-over of all workflows at once
  - honesty: A test builds a bridge actor and the new actor from two stored actors in one router and runs a step on each; an actor with both parameter sets is refused, not guessed
- The node's cycle gains two hooks for the new actor, beside the bridge-only ones: read each open run and deliver its terminal state to the step, and cancel a run whose step attempt is over
  - honesty: The two hooks act only on a node whose machine matches the actor's, as the bridge hooks do, and a test shows a node on another machine leaves the run alone
- A step's outputs from a run are: the run id, the terminal state, the final message, the branch `runs/<id>` and the commit ids; the bridge's other outputs are dropped. succeeded completes the step; failed, `timed_out`, cancelled, unknown and unanswered fail it, and unknown is never retried unless the step is declared idempotent. `require_commit` fails a succeeded run that has no commit
  - honesty: Each terminal state has a test for the step result it gives, including unknown with and without the idempotent mark, and `require_commit` on a run with no commit
- The step's deadline is sent as the run's deadline (the bridge never received it), so the core stops the run when the step's time is over
  - honesty: A test gives a step a short timeout and sees the run end `timed_out` by the core's clock, not only the step failed by culture-rules' clock; a deadline already passed is refused before a submit
- culture-agents' local submit accepts a base commit, as the remote submit already does, so the commit a step names is the commit that runs even if the branch moves after the submit (API minor addition)
  - honesty: The acceptance moves the branch after a submit and the run's `base_commit` is the commit the step named; a local submit with no base commit behaves as it does in 4.1
- A run's result carries the agent's final message as its own field, beside the joined text it has today (API 4.2); a run with no final message gives none, never an invented one
  - honesty: The contract defines the final message for both real harnesses and the stub, the fixtures cover a run with none, and a 4.1 client still reads a 4.2 result
- The run token is never written to culture-rules' store, which is replicated to every member of the replica set: it is kept in a file readable by the node's user only, on the machine the actor is pinned to (challenge, security lens: docs/operations/replica-set.md, culture-rules issue 155)
  - honesty: A test submits a run and then reads every collection of the store and finds no token; the token file has mode 0600 in a 0700 directory outside /tmp and is removed when the run is terminal
- A stored actor of the new kind is refused at save and at dispatch unless it is pinned to a machine: an actor with no machine runs on any node (node/daemon.py 518 to 523), and a node without the new code builds ColleagueActor for it (node/actors.py 106 to 111) (challenge, adjacent systems lens)
  - honesty: A test saves an actor of the new kind with no machine and is refused with a message that names the field; a second test gives an unpinned document to dispatch and the step fails without any submit
- The commit a step names must already be in the mapped checkout: the core resolves it there (core/src/runs/base-commit.ts 21) and nothing fetches it. The actor fetches nothing; a commit that is not there fails the step, not retried, with a message that names the commit and the checkout (challenge, hidden dependency lens: the bridge fetched the branch and the commit itself)
  - honesty: A test names a commit that is not in the checkout and the step fails once, with the commit and the checkout in the message, and no run exists in the core
- Refusals and outages map to step outcomes by a fixed table. At submit: `limit_reached`, unavailable and a core that does not answer leave the step blocked without using an attempt; denied, invalid, unsupported, `not_found` and `incompatible_version` fail it, not retried, with the code in the message. While a step waits: a core or a store that does not answer changes nothing until the step's own deadline, and no state is invented; a run the core no longer knows (its directory is removed after 30 days) fails the step (challenge, failure modes lens: contract/README.md 1237 to 1330)
  - honesty: Each row of the table has a test with the core's real error body from the contract fixtures; a test stops the core while a step waits and the step is still waiting until its deadline
- The run's deadline is the step's deadline less a margin, so the run's terminal state can reach the step before the step times out; a step whose remaining time is shorter than the margin is refused before a submit (challenge, concurrency lens: two clocks, the core's 30 second grace in core/src/worker/run-loop.ts 240 to 260 and one node cycle)
  - honesty: A test with a short step timeout sees the step end with the run's `timed_out` state and its commits, not with culture-rules' own timeout; the margin is one named constant and the documents give its value
- The node cancels only runs named in its own records. As the socket's owner it could cancel any run on the core without a token, so the cancel hook takes run ids from the store's records for this node's actor and from nowhere else (challenge, security lens: deviation d1)
  - honesty: A test starts a run from the agents CLI beside a workflow's run, ends the workflow step, and the CLI's run is still running after the node's cycle
- The standard library client is a reference implementation kept and tested in culture-agents against the contract, and cited from there into culture-rules, and later into embodiment and other local callers, so two callers do not each write one (challenge, overlooked actors lens: the owner's audience, c24; cite, do not import)
  - honesty: The client's tests run in culture-agents' CI against the same contract fixtures the core uses; culture-rules' copy carries the source commit it was cited from and a test fails when the two differ in the cited parts
- The step's record shows the run id as soon as the submit answers, not only at the end, so the operator can watch or cancel the run from the agents CLI while the step waits (challenge, observability lens)
  - honesty: A test reads the waiting step through culture-rules' API and finds the run id before the run ends
- The run's task is the step's instruction followed by the step's other inputs as one JSON block, as the bridge appended them; a task over the contract's 100000 characters is refused before a submit, never cut (challenge, data flow lens: contract/common.json text, cultureagent bridges/core/server.py 414 to 434)
  - honesty: A test builds a task one character over the limit and the step fails with no submit; a test compares the built task with the bridge's layout for the same inputs

## Honesty conditions

- A workflow on a real machine runs a step through the new actor with the stub harness and with one real harness, and the step resumes with the run's outputs; if the real harness run was not made, the record says NOT VERIFIED and D4 is not called done
- The client in culture-rules has no steer and no answer call at all, and a test stops the node while a run is active and finds the run still running in the core
- tests/`test_zero_deps.py` and tests/`test_boundaries.py` pass unchanged, and a test in culture-rules validates the client's requests and the core's answers against fixture files copied from culture-agents' contract, with the contract version in the file
- After the removal no file in culture-rules names MeshAgentActor or the agent extra except the changelog, and the tests that listed the extra are changed in the same pull request
- A test sets each of model, sandbox, mode and `working_path` on a step of the new actor and each is refused with a message that names the field
- The acceptance record gives, for each of the four results, the command run, the machine by role and what was seen or measured; a result not run is marked NOT VERIFIED. Pass means 1 run and 1 step advance for the repeated submit, and 0 changes to the remote branch
- The record of what a caller may rely on (docs/d4/ in culture-agents) is written for any direct caller of the control API and not only for culture-rules: it names what API 4.2 adds and what a local caller such as embodiment needs to submit, read and cancel a run, and the acceptance starts one run from a direct caller that is not culture-rules. D4 builds nothing inside embodiment; that is D5
- Each statement of the before state cites a file and lines in culture-rules or cultureagent at the commits surveyed on 2026-12-09, and the spec says that the live actors and steps in culture-rules' store were not read
- The acceptance record shows each part of the after state on a real machine or marks it NOT VERIFIED: the run in agents runs list, a cancel by the operator, the run ending by the step's deadline, the commits on the `runs/<id>` branch, the step's five outputs, and one restart each of the node and of the core with the step still ending once
- D4 does not claim that cultureagent's bridges can be retired: the Jira conversation stays on them (decision G) and removing the bridge actor is D6; the spec says what still holds the bridges after D4
- The documents say the branches stay and give the command that removes them; the acceptance lists the branches left after its runs

## Success signals

- Issue 2's test 4 passes on a real machine: a culture-rules workflow and a direct caller each start a run through the same control API, and the workflow run id, the step and the agent run id stay distinct. culture-rules issue 154's three results pass: a lost acknowledgement retried with the same key gives one run and one step advance; a branch moved after the submit still runs the requested commit and leaves the remote branch alone; the step waits on the run's terminal state without owning the session

## Scope / boundaries

- culture-rules does not become the session owner: it does not steer, answer or supervise the run, and a run outlives a stop of the culture-rules node; culture-agents holds no workflow state
- culture-rules keeps zero third-party runtime dependencies and imports nothing from culture-agents: its client is written from the standard library only (HTTP over a Unix socket), citing the connection, version check and keyed retry of culture-agents' CLI client without its agentfront and jsonschema parts; the contract version it speaks is pinned by fixtures cited from culture-agents' contract and checked in culture-rules' tests
- A step cannot choose the model, the sandbox role, the mode or a working path for a run: these are the core's operator configuration. A step that sets one on the new actor is refused, not ignored. The bridge's operate role (work on a real path of the machine) has no equivalent in culture-agents, whose runs work on a bundle inside a sandbox
- D4 removes no run branch: the `runs/<id>` branches of finished steps, also of a run that ended after its step was over, stay in the checkout until the operator removes them with agents branches remove (challenge, lifecycle lens)

## Non-goals

- The new actor is added beside the old ones. The unused MeshAgentActor and the agentirc-cli extra are removed in D4; BridgeAgentActor and ColleagueActor are not removed in D4, removing them is D6
- A run's question is not shown as a culture-rules ask in D4: ActorPort delivers only a final result, a culture-rules ask is answered by role with no per-run secret, and Claude Code and OpenCode have no ask path. A run that ends unanswered fails the step

## Assumptions

- The agent actor is pinned to a machine that runs a culture-agents core, and the culture-rules node there runs as the same OS user as the core (the socket is owner-only and has no network transport); D4 does not need a core on each of culture-rules' four node machines. Today the core is installed on one `x86_64` machine
- The workflow's submit names its caller as one agent principal for each culture-rules node, and the core's allow-list (an entry for each agent, harness and repository a workflow may dispatch, written by the core's operator) is the authority; this closes D0 decision 3 for workflow callers

## Scope exploration

- `s1` — `culture-rules culture_rules/actors/agent.py, node/actors.py, engine/actorport.py`: The production agent path today is BridgeAgentActor (agent.py lines 849 to 1186): a urllib POST to a cultureagent bridge /v1/invocations with a callback URL and token. ActorPort already has accepted-then-deliver (engine/runs.py 1726 to 1765), so a new adapter fits the seam without changing the run state machine
  - seeds: `c2`
- `s2` — `culture-rules node/daemon.py, node/completions.py; culture-agents contract (event cursor, runs show)`: culture-rules waits by callback plus redelivery from Mongo (`bridge_invocations` written before the POST; `redeliver_bridge` every cycle, daemon.py 503 to 505). culture-agents has no callback: a run is read by show or by events with a cursor over the control socket. So the adapter must poll or follow the cursor from the node's cycle
  - seeds: `c3`
- `s3` — `culture-rules actors/agent.py lines 15 to 24, 548; culture-agents CLAUDE.md (idempotency, caller reference)`: culture-rules' key is (run id, step key), the same across attempts, and the bridge document id adds the attempt. culture-agents takes an idempotency key on submit, steer and cancel and stores an untrusted caller reference (API 4.0)
  - seeds: `c4`
- `s4` — `culture-rules actors/agent.py 1041 to 1056, 1217 (cancel_orphans); culture-agents token rule`: culture-rules cancels a bridge invocation whose attempt is over (`cancel_orphans`, actors/agent.py 1195 to 1274). culture-agents refuses cancel without the run token, returned once on submit and never on a replay (contract/control-action.json 162 to 216); a submit whose answer was lost is recovered by repeating the key, which returns the run and no token. The socket's owner may then cancel without the token on the core's own socket only, never for a run on another member. A cancel on a run that already ended answers conflict
  - seeds: `c5`
- `s5` — `issue 2, gate D4; culture-agents CLAUDE.md target architecture table`: Issue 2 line 125: the actor resumes the workflow without becoming the agent session owner. The boundary table gives runs to culture-agents and workflow state to culture-rules
  - seeds: `c6`
- `s6` — `culture-rules pyproject.toml line 16, tests/test_zero_deps.py, tests/test_extension_boundary.py`: culture-rules: dependencies = \[\] and tests/`test_zero_deps.py` pins it; tests/`test_boundaries.py` forbids core imports of sibling projects. culture-agents' CLI client (`culture_agents`/cli/`_client.py`, 356 lines) is not standard library only as shipped: it reaches agentfront through `_errors.py` and validates with jsonschema through `_contract.py`, so it cannot be cited unchanged. Its socket connection, version check, keyed retry (`post_keyed`) and the event stream reader (`_stream.py`) are the parts to cite
  - seeds: `c7`
- `s7` — `culture-rules node/actors.py lines 44 to 83; pyproject.toml line 25`: Three agent paths exist: BridgeAgentActor (production), ColleagueActor (default with no bridge), MeshAgentActor over agentirc (not a production factory). The compatibility matrix keeps the bridges until culture-rules and embodiment move
  - seeds: `c8`
- `s8` — `culture-rules docs/operations/rules-culture-dev.md lines 20 to 30; culture-agents docs/d2/remote-runs.md`: The control socket is per host, mode 0600 in a 0700 directory, with no check of the connecting peer and no network transport (core/src/daemon/daemon.ts 39 to 96, submitter.ts 6 to 23): a client must be a process of the core's own user on the core's machine. culture-rules documents four engine nodes, not three (docs/operations/rules-culture-dev.md 316 to 318, rollout.md 70 and 105 to 110), as systemd user units; the core's unit is installed on one machine. An actor can be pinned to a machine so only that machine's node runs it (rules-culture-dev.md 299 to 305). Remote runs exist through the local socket (POST /v1/fleet/runs with an alias); a real harness on aarch64 is NOT VERIFIED
  - seeds: `c9`
- `s9` — `culture-rules node/actors.py 83 to 202, model/placement.py 12 to 20`: The agent factory picks the class from the stored actor's parameters (`bridge_url` set: BridgeAgentActor, else ColleagueActor); a step names an actor by id through placement.actor; any number of enabled agent actors coexist, cached per actor id. Agent actors are core code (actors/agent.py, 1382 lines; no file length cap in that repository)
  - seeds: `c10`
- `s10` — `culture-rules node/daemon.py 443, 503 to 526`: The node cycle's agent hooks are bridge-only: `redeliver_bridge`, `cancel_orphans` and `_bridge_adapter`; only a node whose machine matches the actor's cancels. culture-agents offers show, an events page and a server-sent event stream that closes after the terminal event (contract/api.json 242 to 361); no callback, no blocking show, no list filter by caller reference
  - seeds: `c11`, `c3`
- `s11` — `culture-agents contract/run.json 307 to 465, core/src/runs/scan.ts 136 to 166; culture-rules actors/agent.py 387 to 494`: Terminal states are succeeded, failed, cancelled, `timed_out`, unknown and unanswered; succeeded means the turn ended, not that the task was done. `GET /v1/runs/<id>/result` gives state, summary (all text output joined), branch `runs/<id>`, commit ids and error. The bridge result had 19 fields (summary, status, `head_before`, `head_after`, commits, worktree, `threads_addressed` and others) and `require_commit` compares `head_after` with `head_before`
  - seeds: `c12`, `q4` (question, resolved)
- `s12` — `culture-rules engine/runs.py 321, 1550 to 1557; actors/agent.py 1024 to 1029; culture-agents contract/control-action.json 112 to 160`: A step's deadline is now plus `timeout_s` (default 3600) and is never sent to the bridge, which uses its own 3600 seconds. culture-agents' submit takes an absolute deadline that cannot be changed later and ends the run `timed_out`
  - seeds: `c13`
- `s13` — `culture-rules issue 154; culture-agents contract/control-action.json 112 to 160, contract/remote.json 94 to 125; culture-rules actors/agent.py 723 to 734`: A bridge step must give repo (a clone URL), `head_branch` and `head_sha`. culture-agents' local submit takes a path on the core's host and runs HEAD at accept time, with no base commit field; the remote submit has `base_commit`. Issue 154 requires that a branch moved after the submit still runs the requested commit
  - seeds: `c14`, `q2` (question, resolved)
- `s14` — `culture-rules actors/agent.py 362, 751 to 846; culture-agents core/src/harness/config.ts 1 to 37; culture-rules docs/operations/jira-conversations.md`: A bridge step or actor sets model, sandbox (read-only, workspace-write, operate), mode and `working_path`. culture-agents' submit is a closed schema with none of these: model and sandbox are per core, in harness.json. No committed culture-rules workflow has a bridge agent step (the PR fixer was removed in 0.43.0); the one documented consumer, the Jira conversation, is configured live, reads only the answer text and plans the operate role
  - seeds: `c15`, `q3` (question, resolved)
- `s15` — `culture-rules actors/human.py, engine/actorport.py 75 to 150, engine/runs.py 1726 to 1761, server/app.py 1808 to 1821`: A culture-rules ask is a step routed to a human actor, kept in the asks collection, answered through `POST /asks/<id>/answer` by anyone with the editor role, shown only in the web editor. ActorPort delivers completed or failed and nothing in between; no agent path can raise a question (the bridge's blocked is a final failure)
  - seeds: `c16`
- `s16` — `culture-agents contract/common.json 164 to 182, core/src/daemon/allowlist.ts 52 to 64, docs/d0/decisions.md 76 to 93`: The submit's caller is operator or agent with a mesh id, recorded as given and not authenticated; dispatch needs an allow-list entry matching agent, harness and repository exactly. Decision 3 still reads open and names workflow callers as undecided, though the run token (API 4.0) settles steer, cancel and answer
  - seeds: `c17`, `q5` (question, resolved)
- `s17` — `issue 2 lines 125 and 134; culture-rules issue 154; docs/d0/compatibility-matrix.md 133 to 144`: Gate D4 and test 4 of issue 2, and the three results issue 154 requires before cutover. The matrix keeps the three bridges as compatibility bridges until consumers move and marks MeshAgentActor and the agentirc-cli extra as sunset in D4
  - seeds: `c18`, `q1` (question, resolved)
- `s18` — `culture-rules CLAUDE.md, .github/workflows/tests.yml, tests/test_extension_boundary.py, deploy/release.json, api/openapi.json; git status`: A change there must pass: zero dependencies, the core and extension boundary, black, isort, flake8, bandit, markdownlint, the secrets scan, teken doctor, coverage 60, SonarCloud, a version bump with changelog and deploy/release.json, and the OpenAPI contract test; five prompt files stay in step. The local checkout has uncommitted devague files of other work (qodo-bridge), so D4 work there goes in its own worktree. No file in culture-rules mentions culture-agents yet
- `s19` — `this machine, systemd user units (systemctl --user show, 2026-12-09)`: culture-agents-core.service and culture-rules-node.service are both active as user units of the same user on the `x86_64` machine that has the core, so the node there can open the core's owner-only socket. Checked on that one machine only
  - seeds: `c9`
- `s20` — `culture-rules issue 155 (2026-12-09); deploy/replica-set/compose.yaml line 7`: After a server and kernel upgrade, a replica-set member's mongod (image mongo:8.0 cached at 8.0.34) crash-looped on an Ubuntu 7.0 kernel until the image was pulled again (8.0.40); 8.0.21 to 8.0.36 refuse to start there. The floating tag lets members sit on different patch releases, and the issue names five member hosts where the operations document names four nodes. The other members were not checked. culture-rules' store is where D4 keeps the record of each submitted run, so a member that cannot start is a store outage for the node, not for the run
- `s21` — `challenge pass / security lens: run token, culture-rules replica set, deviation d1`: The store is a replica set every member reads, so a token there is readable on every node; the node, as the socket's owner, can cancel any run without a token. Seeded two requirements
  - seeds: `c28`, `c33`
- `s22` — `challenge pass / adjacent systems lens: culture-rules node/actors.py 106 to 111, node/daemon.py 518 to 523`: An agent actor with no machine runs on any node, and the factory's fallback for an actor without `bridge_url` is ColleagueActor, so a node without the new code would run colleague for the new actor. Nodes are upgraded one by one, one from a wheelhouse (deploy/node/README.md 68 to 97)
  - seeds: `c29`
- `s23` — `challenge pass / hidden dependency lens: core/src/runs/base-commit.ts 21, core/src/daemon/allowlist.ts 52 to 64; cultureagent bridges/core/workspace.py 218 to 291`: The bridge fetched the branch and the commit into its own cache. The core resolves the base commit in the named checkout with git rev-parse and fetches nothing, so a commit pushed after the last fetch of that checkout is not there
  - seeds: `c30`, `q6` (question, resolved)
- `s24` — `challenge pass / failure modes lens: contract/README.md 774 to 871 and 1237 to 1330, culture-rules issue 155`: The contract has ten refusal codes, a 30 day removal of finished run directories and a 7 day memory of idempotency keys; the frame mapped only terminal states. A store outage was seen on 2026-12-09. Seeded the outcome table and a store outage condition
  - seeds: `c31`
- `s25` — `challenge pass / concurrency lens: culture-rules engine/runs.py 2392 to 2406, core/src/worker/run-loop.ts 240 to 260`: With one instant for both deadlines the step times out by culture-rules' clock while the core is still stopping the run, so the step never sees `timed_out` or the run's commits, and a run that ends in its last seconds leaves a branch nobody reads
  - seeds: `c32`, `c37`, `q7` (question, resolved)
- `s26` — `challenge pass / overlooked actors lens: the owner's audience (c24), culture_agents/cli/_client.py`: With embodiment and other local agents as callers, a client written inside culture-rules would be written again for each; the frame had it in culture-rules only
  - seeds: `c34`
- `s27` — `challenge pass / observability and data flow lenses: culture-rules actors/agent.py 902 to 937, contract/common.json text`: The frame gave the run id to the step only at the end, and did not say how a step's inputs become the task or what happens above the 100000 character limit
  - seeds: `c35`, `c36`
- `s28` — `challenge pass / final message probe: core/src/harness/claude-code/map.ts 66 to 82, core/src/runs/scan.ts 146 to 166`: Claude Code's log holds text, `tool_call` and `tool_result` outputs in order, so the final message can be read as the text after the last tool output. The same was not checked for OpenCode's driver
  - seeds: `c21`
- `s29` — `challenge pass / migration and reversibility lens: decision F, culture-rules tests/test_docs_t40.py 14 to 26`: Going back is naming the bridge actor on the step again; the new records are a new collection. Removing the agent extra changes what pip accepts for culture-rules\[agent\] and a test lists the extras. Not examined: whether any installed node was installed with that extra
  - seeds: `c8`

## Decisions

- Decision B (Owner, 2026-12-09): a step keeps naming its repository by clone URL and commit; the stored actor maps each clone URL to a checkout on the core's machine, and a URL with no mapping is refused
- Decision D (Owner, 2026-12-09): control API 4.2, a minor addition, holds two things: a base commit on the local submit, and the agent's final message in a run's result
- Decision A (Owner, 2026-12-09): the core runs on one machine for D4 and the agent actor is pinned to that machine; a core on each culture-rules node machine is not part of D4
- Decisions E and G (Owner, 2026-12-09): for D4 a run's question is not shown as a culture-rules ask, and the Jira conversation with the operate role stays on the cultureagent bridge; both are follow-ups to close later, not settled for good
- The deadline margin is 60 seconds (Owner, 2026-12-09, resolves q7); nothing fetches a commit into the checkout in D4 (Owner, 2026-12-09, resolves q6)
- Where c12 and c31 are silent, the owner accepted on 2026-12-09 what task t9 built: a run that ends failed or `timed_out` fails the step and may be retried by the step's own retry setting; cancelled and unanswered fail it and are not retried; a submit refused with `admission_held` leaves the step blocked without using an attempt, like `limit_reached`; conflict, internal and an unrecognised answer fail the step, not retried; while a step waits, unavailable, `limit_reached` and `admission_held` change nothing and any other refusal fails the step

## Hard questions

- culture-rules issue 154 says the new actor replaces ColleagueActor, BridgeAgentActor and MeshAgentActor, and the compatibility matrix (docs/d0/compatibility-matrix.md line 144) marks MeshAgentActor and the agentirc-cli extra as sunset in D4. This claim leaves all three until D6. Which holds: add beside and remove later, or remove MeshAgentActor (not wired in production) in D4? (resolved: Owner, 2026-12-09, decision F: add beside; remove the unused mesh actor and its extra in D4; bridge and colleague stay until D6)
- A run's result gives the summary as every text output of the run joined together (core/src/runs/scan.ts 136 to 166), not the agent's final answer; the bridge gave the final answer, at most 8000 characters, and the one live consumer (the Jira reply) posts it. Should the core's result also carry the final message (an API addition), or does the step take the joined text? The bridge's `head_before`, `head_after`, worktree, `changed_files` and `threads_addressed` outputs have no equivalent: the removed PR fixer used them, no committed workflow does (resolved: Owner, 2026-12-09, decisions C and D: the result carries the final message (API 4.2); the bridge's other outputs are dropped)
- How does a step name the repository? The bridge takes a clone URL, a branch and a commit and makes its own checkout. culture-agents takes an absolute path of a checkout on the core's machine that its allow-list names (local), or an alias the member defines (remote). Options: the stored actor maps clone URLs to local paths; the step carries the path or alias itself; the core learns to take a clone URL (a larger change) (resolved: Owner, 2026-12-09, decision B: the stored actor maps each clone URL to a checkout on the core's machine)
- The Jira conversation step is planned on the bridge's operate role (a real path on the machine, no sandbox). culture-agents has no such role. Does that workflow stay on the cultureagent bridge after D4 (so the bridge cannot be archived for it), or is an unsandboxed role in culture-agents wanted, as its own later work? (resolved: Owner, 2026-12-09, decision G: stays on the cultureagent bridge for D4; a follow-up to close later)
- Who is the caller of a workflow's run: one agent principal for the culture-rules node, or one per workflow? And is the allow-list (agent, harness, repository, written by the core's operator) enough authority for workflow callers, closing D0 decision 3 for them, or is more wanted? (resolved: Owner, 2026-12-09, decision H: one agent principal per node; the allow-list is the authority)
- Who brings a commit into the checkout? Proposed: nobody in D4, the step fails with a clear message, and the workflow's author keeps the checkout current (for example a fetch step before the agent step). Other answers: the actor runs git fetch into the checkout before the submit (the node then starts a git process and changes a checkout it does not own); or the core fetches (the larger change decision B put aside) (resolved: Owner, 2026-12-09: as proposed. Nobody fetches in D4; the step fails with a clear message and the workflow's author keeps the checkout current)
- How long is the margin? Proposed: 60 seconds (the core's 30 second grace, one node cycle and a reserve). A longer margin takes time from every run (resolved: Owner, 2026-12-09: as proposed, 60 seconds)

## Open parks

- [unknown_nonblocking] The live bridge actors and agent steps on culture-rules' store were not read (configured live, never committed): which workflows would move in D4 is known only from documents
- [unknown_nonblocking] Whether every replica-set member of culture-rules' store runs MongoDB 8.0.37 or later (culture-rules issue 155) was not checked; the D4 acceptance needs a store that holds a majority
- [unknown_nonblocking] The final message for OpenCode: whether its driver's output lets the core tell the last message from earlier text was not checked (challenge pass)
- [unknown_nonblocking] What a sandboxed run can reach (network, credentials, the gh tool) was not compared with what bridge steps used on the host; a workflow moved to the new actor may miss something the bridge gave it (challenge pass, not examined)
- [unknown_nonblocking] Nodes of mixed versions during the rollout: one node is upgraded from a wheelhouse and is often offline; the order of the core's 4.2 and culture-rules' release is a plan matter (challenge pass)
- [follow_up] A run's question inside a workflow (decision E): not in D4. To close later: whether it becomes a culture-rules ask, which needs a change to the actor seam and an ask path in the harnesses
- [follow_up] The Jira conversation and the operate role (decision G): stays on the cultureagent bridge. To close later: an unsandboxed role in culture-agents or another answer; until then it holds back archiving cultureagent

## Resolved vagueness

- [unknown_blocking] Whether the culture-rules node and the culture-agents core run as the same OS user on the machine where the core is installed was not checked; the socket admits only that user — resolved: Owner, 2026-12-09: closed. On the `x86_64` machine that has the core, culture-agents-core.service and culture-rules-node.service are active user units of the same user (scope entry s19); one machine, as decision A says
