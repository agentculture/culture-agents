# Delivery Summary — d4-workflow-integration

plan: `d4-workflow-integration` · run: `complete` · date: `2026-12-09`
baseline: `devague summary skeleton`

## Intent

> D4 is built: a culture-rules workflow step dispatches an agent through culture-agents, waits for the run's terminal event, and resumes, without owning the agent's session

After: A workflow author points a step at an agent actor that dispatches through culture-agents. The step's work is a run of the one control plane: it is listed by agents runs list, can be watched or cancelled by its operator there, lives in a sandbox, ends by the step's own deadline, and its commits return on a `runs/<id>` branch. The step resumes with the run id, state, final message, branch and commits, and a restart of the node or of the core loses nothing

The run built the plan's 17 tasks in 7 waves and delivered them as four pull
requests and one follow-up, merged between 2026-12-10 and 2026-12-11. The owner
has not accepted D4 yet: this summary says what was delivered and checked, not
that the gate is closed.

## Planned Work

- `t1` — culture-agents contract 4.2: a base commit on the local submit and the final message in a run's result
- `t2` — core: the local submit runs the base commit it is given
- `t3` — core: a run's result carries the agent's final message
- `t4` — agents CLI speaks 4.2: submit --base-commit and the final message in runs result
- `t5` — a reference client of the control API from the standard library only, kept and tested in culture-agents
- `t6` — culture-agents record: what a direct caller may rely on in D4
- `t7` — culture-rules: the cited client and its contract fixtures
- `t8` — culture-rules: the record of a submitted run and the token file
- `t9` — culture-rules: pure mapping rules for the new actor (task text, repository, refused settings, deadline, outcomes)
- `t10` — culture-rules: the new agent actor's invoke
- `t11` — culture-rules: choosing the new actor and refusing an unpinned one
- `t12` — culture-rules: the node's two hooks for the new actor
- `t13` — culture-rules: the waiting step shows its run id
- `t14` — culture-rules: remove the unused mesh actor and the agent extra (decision F)
- `t15` — culture-rules: the actor guide, the operations page and the release
- `t16` — the D4 acceptance suite: the real core with the stub harness and the real culture-rules node code
- `t17` — acceptance on the real machine, and its record

Quoted verbatim from the `devague summary` skeleton.

## Actual Delivery

| Plan task | Status | What actually landed |
|-----------|--------|----------------------|
| `t1` | delivered | contract 4.2 in culture-agents PR `#36` (0.20.0) |
| `t2` | delivered | the base commit on the local submit, PR `#36` |
| `t3` | delivered | the final message in a run's result, PR `#36` |
| `t4` | delivered | `submit --base-commit` and the final message in `runs result`, PR `#36` |
| `t5` | delivered | `reference/python-client/`, PR `#36` |
| `t6` | delivered | the caller's record of D4 in culture-agents, PR `#36` |
| `t7` | delivered | the cited client and contract fixtures, culture-rules PR `#157` (0.49.0) |
| `t8` | delivered | run records and the token file, culture-rules PR `#157` |
| `t9` | delivered | the mapping rules, culture-rules PR `#157` |
| `t10` | delivered | the actor's invoke, culture-rules PR `#157` |
| `t11` | delivered | the actor kind and the machine pin, culture-rules PR `#157` |
| `t12` | delivered | the node's two hooks, culture-rules PR `#157` |
| `t13` | partial | `agent_run` on the step in the API and the CLI, culture-rules PR `#157`; the web app does not show it: a waiting step reads "waiting on core" with no run id (seen on the live page on 2026-12-11) |
| `t14` | delivered | the mesh actor and the agent extra removed, culture-rules PR `#156` (0.48.0) |
| `t15` | delivered | the guide, the operations page and the release, culture-rules PR `#157`, corrected in PR `#158` (0.49.1) |
| `t16` | delivered | `tests/acceptance/d4/`, culture-agents PR `#37` (0.21.0) |
| `t17` | partial | the run on one real machine and `docs/d4/acceptance.md`, PR `#37`. Missing against its criteria: the other store members' MongoDB version was not checked (the record says so); culture-rules issue 154 is not yet updated; the web app was not part of the acceptance |

## Mid-work Decisions

No deviation was recorded with `devague deviate`. These choices were made during
the run and are not in the plan:

- The reference client was cited at the merged commit of PR `#36` and its digest test kept — so culture-rules' copy names a commit on main.
- culture-rules requires signed commits, so each of its branches was recreated through the GitHub API as verified commits with the same tree.
- Review of PR `#157` (16 Qodo comments, one independent review) changed the actor after the plan's tasks were done: a per-stage budget of 20 seconds in the node's hooks, a record's socket kept for its reads and cancel, `not_found` as the only refusal that settles a record, an index on open records. Three findings were left to the owner (below).
- PR `#158` was added after an OpenCode agent followed the guide and an independent review found three of the new sentences wrong.
- The owner asked during `t17` for the CLI to say how to install OpenShell when it is missing: the `sandbox` check in `agents doctor` and `docs/openshell-install.md` (behavioral delta `b1`, proposed), in PR `#37`.
- `t17` used the release's own rollout. The remote upgrade steps were run by the owner, because the agent's session was not allowed to run them.
- OpenShell was installed again on the machine, in a durable directory with a systemd user unit: the earlier install was in a temporary directory and was lost at a reboot.

## Drift From Plan

| Plan item | Reason for divergence | Classification |
|-----------|-----------------------|----------------|
| `t13` | the plan's task ends at the API; the owner works in the web app, which shows nothing of the run | needs-follow-up |
| `t15` | the guide shipped in `#157` had three wrong statements about `terminal_state` and a socket edit, found only by a later review; corrected in `#158` | acceptable |
| `t17` | the rollout installed the PyPI wheel, which has no web app, against the rollout guide; the live web app answered Not Found for about 2.5 hours until the owner noticed; a wheel with the web app was then built and the owner installed it (lapse `l10`, proposed) | risky |
| `t17` | two nodes are not on 0.49.0 (one did not answer over ssh, one is disabled); `rollout verify` fails on them | needs-follow-up |
| `t17` | the acceptance was made through the CLI and the API only (lapse `l11`, proposed). After the owner asked, one OpenCode run was started from the web app's Run dialog on 2026-12-11: the step read "waiting on core", then "succeeded on core", the outputs showed the final message and the branch, and the commit held the line asked for. The Actors page lists both test actors with their kind, machine and the workflow that uses them | acceptable |
| `t17` | the plan asks to update culture-rules issue 154; not done at the time of this summary | needs-follow-up |

## Evidence

- tests: culture-agents `uv run pytest -n auto` at the PR `#37` head — 2608 passed, 19 skipped
- tests: `tests/acceptance/d4` at culture-agents `12efc14` against culture-rules `8b13d3a` — 9 passed (run for this summary)
- tests: culture-rules `tests/actors/test_run_*.py`, `tests/actors/test_agents_client.py`, `tests/node/test_run_agent_kind.py`, `tests/server/test_run_agent_run_id.py` at `8b13d3a` — 355 passed (run by a subagent)
- tests: core test files for the 4.2 obligations at `12efc14` (idempotency, base commit, final message, owner cancel, allow-list) and the reference client's 68 tests — all passed (run by a subagent; `reattach.test.ts` and the full `npm test` were not run for this summary)
- real machine: `docs/d4/acceptance.md`, 9 rows, each run once on 2026-12-11; plus one run of a workflow beside a direct caller made after the merge and filed as evidence `e1`, not in the committed record
- devague records: obligations `o1` to `o21`, evidence `e1` to `e21`, delta `b1`, lapses `l1` to `l11`; everything filed by the agent is `proposed` until the owner adjudicates
- commits: culture-agents `3cb3151` (PR `#36`) and `12efc14` (PR `#37`); culture-rules `e520ebac` (PR `#157`) and `8b13d3a` (PR `#158`)
- PRs: culture-agents `#36`, `#37`; culture-rules `#156`, `#157`, `#158`

## Delivery Claims

Confidence is capped where a lapse or a partial test bears on the claim. Lapses
`l2` to `l11` and all evidence records are still proposed.

| Claim | Confidence | Evidence |
|-------|------------|----------|
| `c1`: a workflow step dispatches an agent, waits for the terminal state and resumes without owning the session | medium | `docs/d4/acceptance.md` rows 1, 6, 7, 8 (once each, one machine); evidence `e4` |
| `c18`: a workflow and a direct caller each start a run and the ids stay distinct | medium | evidence `e1`: one run on the real machine, not in the committed record |
| `c18`: a lost acknowledgement gives one run and one advance; a moved branch still runs the named commit | medium | `tests/acceptance/d4/test_lost_ack_and_direct_caller.py`, `test_workflow_step.py` (in-memory store, not a real machine; lapse `l9`); evidence `e2` |
| `c26`: listed, cancellable, deadline-bound, commits on `runs/<id>`, five outputs, restarts lose nothing | medium | `docs/d4/acceptance.md` rows 1 to 7; evidence `e3`. "Lives in a sandbox" holds for row 8 only |
| `c14`, `c21`, `c4`, `c5`, `c17`, `c34`: the 4.2 contract, idempotency, the token rules, the allow-list, the reference client | high | core tests and the reference client's tests at `12efc14`; evidence `e5`, `e6`, `e8`, `e9`, `e10`, `e11` |
| `c13`: the step's deadline ends the run on the core's clock | medium | `core/test/worker/worker.test.ts`; acceptance row 5; a past deadline is tested against a stub service only (evidence `e7`, lapse `l6`) |
| `c11`, `c33`, `c10`, `c28`, `c31`: the two hooks, own runs only, the actor kind, the token file, the refusal table | high | culture-rules tests at `8b13d3a`; evidence `e12`, `e13`, `e16`, `e18`, `e19` |
| `c2`, `c3`: the record is written before the submit is sent | low | shown only through an injected crash (evidence `e14`, `e15`; lapse `l8`) |
| `c12`: unknown is retried only for a step declared idempotent | low | asserted on the mapping function only, never through the actor (evidence `e17`) |
| `c7`: no import from culture-agents; the cited client matches its source | medium | a digest test against a recorded value and a grep; no test forbids the import across the package (evidence `e20`) |
| `c6`: culture-rules sends submit, read and cancel only | medium | absent methods and a node stop seen on the real machine; no request log over a whole flow (evidence `e21`) |
| a run can be started and read to its outputs in the web app | medium | one run seen on the live page on 2026-12-11 (commit `a19ffd5` on its run branch in the test checkout); no automated test |
| the web app shows a waiting step's agent run id | unverified | seen absent on the live page: not delivered |
| Claude Code through the actor; a real harness on aarch64; an agent step in a loop on a real node | unverified | (not run: not claimed done) |

Lapse ledger: `l1` is approved (the final message was taken as available before
the drivers were read; `t3` then read them). `l2` to `l11` are pending the
owner's word and are named above where they bear on a claim.

## Remaining Work / Follow-up

Updated 2026-12-11, late evening, after the owner asked to close the open list.

- `t13`, the three behaviours from the review of PR `#157` and the five missing tests: delivered in culture-rules PR `#159` (0.50.0), merged and rolled out on 2026-12-12. A review of that pull request found one defect that could run a step twice and eight smaller ones; all were fixed before the merge. The agent run id was then read on the live site (`docs/d4/acceptance.md`, row 14).
- Run on the real machine that evening and recorded in `docs/d4/acceptance.md` (rows 10 to 13): a lost submit answer, a loop, Claude Code through the actor, a store outage. Evidence `e22` to `e25`.
- NOT VERIFIED: a real harness on aarch64 (one machine prepared up to the Claude provider's token), two nodes racing, the store's own member list.
- Deferred by the owner to after D5: the two nodes that are not on 0.49.0.
- Not built (planned): a run's question inside a workflow (decision E); the Jira conversation's move (decision G).
- The rollout guide does not check that the wheel carries the web app, and `rollout verify` does not load the site: worth a guard in culture-rules.
- The owner approved lapses `l2` to `l11`, evidence `e1` to `e24`, obligations `o18` to `o21` and delta `b1` on 2026-12-11. Evidence `e25` was filed after that and is proposed.
- The owner accepted D4 on 2026-12-12, with the items above still NOT VERIFIED, deferred or not built.
- The test actors, workflows and run branches were removed on 2026-12-12. Left on the machines: see "Left behind" in `docs/d4/acceptance.md`.
