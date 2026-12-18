# Changelog

All notable changes to this project will be documented in this file.

Format follows [Keep a Changelog](https://keepachangelog.com/). This project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.22.2] - 2026-12-18

### Changed

- Working state only: the handoff note says every build task of D5 is merged (embodiment 0.27.0 and 0.28.0, embeddings-tumbler 0.15.0 and 0.15.1) and what the live part needs from the owner; deviation `d7` of the D5 plan is recorded, and approved by the owner on 2026-12-18 (an empty label on every point handed to the still strip, and the strip's own switch).

## [0.22.1] - 2026-12-13

### Fixed

- A question from a Claude Code run could not be answered after about 10 minutes, and the run then stayed `running` for good with the answer recorded. The adapter held the question in a hook with Claude Code's own default timeout, measured at 10 minutes; past it the harness went on alone and the answer was accepted and dropped. The driver now sets the hook's timeout above the worker's own 12-hour question limit, so a question stays answerable for as long as the worker says it is.
- When a harness has stopped waiting anyway, the answer is refused with `conflict`, the question is withdrawn, no `run.answer` is written (two exceptions: a question of the same call answered before the refused one stays accepted and recorded although the model never got it, and an error from the harness found later in the stream fails the run after the caller already got its accepted answer), and the Claude Code run ends `failed` with a message that says so; it is never left `running`, and never `succeeded` on an answer the model did not get. The Claude Code driver decides within 5 seconds of the answer, inside the core's 8-second wait for the worker, so the caller hears the `conflict` and not `unavailable`; run end to end through a core and the CLI. For OpenCode, an answer is refused the same way when the server answers its reply with 404 and no longer lists the form; a 404 for a form still listed leaves the answer to be sent again (the run then ends as OpenCode's session says). When an earlier attempt to send that form's answer ended in an error or a timeout, the refusal says that attempt may have been taken, never that the answer was not taken.
- A cancel while the Claude Code driver waits for the harness to take an answer no longer records the answer as delivered, and a failed question call by the model (a malformed one, say) no longer fails the run as a lost answer, before any answer or after one was taken: an error for a question call the host never saw counts as a lost answer only while the driver decides whether the answer just passed was taken.
- `agents runs answer`: the hint on `conflict` names the harness that stopped waiting and points at `runs logs`. The contract README and the reference client's README say how a caller tells that `conflict` from a second answer, and what to do when the core's own wait gives `unavailable`.

### Added

- `docs/d5/ask-path-live.md`: what was seen (an answer after a 46-minute wait that went nowhere) and what was measured (holds of 20 seconds to 30 minutes on real sandboxes, with and without the timeout set; OpenCode held 30 minutes), and the end-to-end run through a core and the CLI. Probes and evidence in `spikes/d5-ask-path/`.

### Changed

- The D5 frame: lapse `l5` approved by the owner.

## [0.22.0] - 2026-12-13

### Added

- The reference client (`reference/python-client/`) gains `steer`, `answer`, `list_runs` and `read_events`, and a second file, `control_events.py`, whose `follow_events` yields a run's events after a cursor and can resume. Steer and answer carry the run token and an idempotency key and retry with the same key. Standard library only; the two files are cited together (D5 plan task `t3`).
- A real ask path in the Claude Code and OpenCode drivers (`t4`): a question the model asks its operator is stored by the worker, the run waits, one answer through `runs answer` reaches the harness and the same turn goes on. Questions only; a tool approval keeps its earlier behaviour. No contract shape changed, so the control API stays 4.2; the capability report now says `answer` is supported for both harnesses. `docs/d5/ask-path-live.md` records one live run per harness on 2026-12-13, with the core stopped and started while the question waited.
- `docs/d5/callers.md`: what Gwen and a relay author may rely on (`t5`).
- `docs/d5/ask-path-probe.md`: Claude Code and OpenCode each raised a question, held it for 20 seconds and took one answer, once each, on 2026-12-13; the D2 record already had the same result (`t1`). Evidence in `spikes/d5-ask-path/`.

### Changed

- `docs/d0/decisions.md`: Decision 5 is closed (the owner's decision of 2026-12-12).
- The five prompt files say that D5 is being built and what of it is on disk here.
- The handoff note: the owner's go on the split (2026-12-13) and wave 1.
- The D5 frame gains lapse `l5` (proposed): the scope survey missed the D2 probe of the ask path.

## [0.21.4] - 2026-12-12

### Added

- The D5 spec, confirmed by the owner on 2026-12-12: `docs/specs/2026-12-12-d5-embodiment-integration.md` (embodiment integration: runs from Gwen by voice and text, arrivals relayed by culture-rules, issue 90, web push, the still embeddings strip), with its frame, its challenge pass, 16 obligations and 4 lapses under `.devague/`.
- The design of Gwen's page for D5 as five files in `docs/d5/design/`.
- The D5 plan, confirmed by the owner on 2026-12-12: `docs/plans/2026-12-12-d5-embodiment-integration.md` (29 tasks in 13 waves) and the proposed split beside it, which the owner has not yet approved.

### Changed

- D4 is recorded as accepted by the owner on 2026-12-12 in `docs/d4/acceptance.md`, the D4 delivery summary and the five prompt files; what its record lists as NOT VERIFIED stays so.
- The handoff note starts with D5.
- `sonar-project.properties`: the design files in `docs/d5/design/` are left out of the duplication measure (they are still analysed for issues), and a comment says that `sonar.sources` and `sonar.tests` have no effect on SonarCloud's scanner, which analyses the whole repository.

## [0.21.3] - 2026-12-12

### Changed

- `docs/d4/acceptance.md`: row 14 (the agent run id read on the live site after culture-rules 0.50.0), the 0.50.0 rollout, and what was removed and what is left on the machines.
- The five prompt files, the handoff note and the D4 delivery summary say culture-rules 0.50.0 is rolled out and what is still open.

## [0.21.2] - 2026-12-11

### Changed

- `core/image/build.sh` builds the run image without the Claude bridge compatibility copy unless `--claude-compat` is given. With the repo provider profile the copy made every Claude Code run fail with "API Error: Connection refused".
- `docs/d4/acceptance.md`: rows 10 to 13, run on the real machine on 2026-12-11 (a lost answer to a submit, an agent step in a loop, Claude Code through the actor, the store stopped while a step waited); what is still NOT VERIFIED; what was prepared on an aarch64 machine.
- `docs/openshell-install.md`: the Claude Code provider steps as run, the image note, and what was run on aarch64.
- The five prompt files, the handoff note and the D4 delivery summary say what was closed; the owner approved the delivery records (lapses, evidence, obligations, one delta).

## [0.21.1] - 2026-12-11

### Added

- The D4 delivery summary (`docs/deliveries/2026-12-09-d4-workflow-integration.md`): planned against delivered for the 17 tasks, the drift (among it a rollout that removed the live web app for about 2.5 hours), the claims with their evidence and confidence, and the remaining work
- The delivery records behind it in `.devague/`: obligations `o18` to `o21`, evidence `e1` to `e21`, behavioral delta `b1` and lapses `l10` and `l11`, all proposed until the owner adjudicates

## [0.21.0] - 2026-12-11

### Added

- The D4 acceptance stage (`tests/acceptance/d4/`): a culture-rules workflow step through culture-rules' run-agent actor against the built core with the stub harness. It needs a culture-rules checkout (`CULTURE_RULES_CHECKOUT`); without one every test reads NOT VERIFIED, as in CI
- The D4 acceptance record (`docs/d4/acceptance.md`): the run on one real machine on 2026-12-11 with core 0.20.0 and culture-rules 0.49.0, with the stub harness and with OpenCode, and what is NOT VERIFIED
- `agents doctor` has a `sandbox` check: it says when the OpenShell CLI or the gateway's TLS directory a real harness needs is not set up, as a warning that leaves `healthy` true, and points at the new `docs/openshell-install.md` (the user-level install route, run on x86_64)

### Changed

- The five prompt files say D4 is built and was run on one real machine, not yet accepted by the owner

## [0.20.0] - 2026-12-09

### Added

- **Control API 4.2, a MINOR addition for D4 (culture-rules integration).** A local submit may name the commit the run starts from (`base_commit`, the remote submit's field): the run starts from that commit even when the branch moves afterwards, a commit the repository does not hold is refused `invalid` at `/base_commit` with no run created, nothing is fetched, and the same idempotency key with another commit is `conflict`. A run's result carries the agent's final message (`final_message`) beside the unchanged `summary`: the text after the run's last tool output, absent when there is none, and sent only to a caller that announces 4.2 or later, on the local socket and on both hops of a remote result, so a 4.1 client still reads a 4.2 core
- **The `agents` CLI speaks 4.2.** `agents runs submit --base-commit` (a second name for `--base`) works on a local submit and is checked before sending; `agents runs result` prints the final message in text mode and carries it in `--json`. A 4.2 CLI refuses a 4.1 core, as the client rule says
- **A reference client of the control API** in `reference/python-client/`: one module from the standard library only, to be cited (copied) into a caller, not imported. It resolves the socket path, checks the version, submits (with base commit, deadline, idempotency key and caller reference), shows, reads a result, cancels with the token or without, and retries a lost answer with the same body and key. Its tests run in CI against the contract and against the built core with the stub harness
- `docs/d4/callers.md`: what a direct caller of the control API (culture-rules, embodiment, other local agents) may rely on in D4, with the culture-rules side marked (planned)
- The D4 records: the owner's acceptance of D3 part two (2026-12-09), the D4 spec, plan and split under `docs/specs/` and `docs/plans/`, and the handoff note

### Fixed

- Fixes from the review of this version, before its release: the named base commit is looked up with git's lazy fetch off, so a partial clone does not fetch a missing commit from its promisor remote; a remote run's result is read under a cap of a little over 16 MiB (it was 8 MiB), so a result 4.1 could carry is still read when its final message repeats the summary's text; the reference client refuses an empty idempotency key and a keyed request with no key before sending anything, and a `CoreUnavailable` after the last attempt names the key so the caller can repeat the request; the contract, the CLI help, `agents explain` and `docs/d4/callers.md` say that a submit without a base commit starts from the harness's configured start ref (the repository's HEAD unless the operator set another), not always HEAD

## [0.19.9] - 2026-12-09

### Fixed

- **The part two acceptance record, corrected after its review.** Pull request 34 merged one commit before these: the record says its dates are the node's local time (UTC+2); the database-stop check says its passing run held the stream with a plain HTTPS client and that an open browser page through a stop is NOT VERIFIED; the record names who can reach the web socket on the node (the program's user, root, and any account that can become root); and the prompt files and `docs/d3/part-two.md` say culture-chat 0.14.1 to 0.14.9 are what the acceptance changed, settings included, where they said fixes and documentation only. The handoff note starts with what is owed next.
- **Part two's delivery summary** (`docs/deliveries/2026-12-02-d3-part-two.md`) and its validation records: evidence `e1` to `e24` for the 22 obligations and deltas `b1` to `b5`, all proposed until the owner adjudicates. The run is partial: 15 of 19 tasks delivered, 4 partial, and 6 obligations only partly asserted by tests.
- **The scope of D4, and a survey of D5 and D6.** The frame `d4-workflow-integration` holds what culture-rules has today and 8 proposed claims; the handoff note records what D5 and D6 touch. Nothing is designed or built.

## [0.19.8] - 2026-12-09

### Changed

- **D3 part two exercised on a real machine.** `docs/d3/part-two-acceptance.md` is the record of tasks `t10` and `t19`: people in chat on the x86_64 node with culture-chat 0.14.1 to 0.14.9, the web, embed and compact programs and a real model gateway (the owner on a phone, the access rules in two browsers, the drawing and a compaction read in a browser, each unit stopped, Postgres stopped for 60 seconds, the install from the documented steps, two restarts of the machine), with what is NOT VERIFIED and why. `docs/d3/part-two.md`, the five prompt files and the handoff note say so. Part two is not accepted until the owner says so. No code changes.

## [0.19.7] - 2026-12-07

### Added

- `agents service install|status|uninstall`: the core as the systemd user unit `culture-agents-core.service`, so it starts with the machine and restarts 5 s after a failure (a core started by hand did not come back after a restart, and culture-chat's run bridge restarted every 5 s until someone started it). `install` is a dry run unless `--apply`; with it, it writes the unit under `$XDG_CONFIG_HOME/systemd/user`, enables and starts it (or restarts it when one was installed) and waits for the control socket (`--wait`, 15 s by default; exit 2 naming `journalctl --user -u culture-agents-core.service` when it does not answer). `--core-main` (or `CULTURE_AGENTS_CORE_MAIN`) names the built daemon entry, `--node` the Node.js binary, `--env` takes `CULTURE_AGENTS_*` names and refuses secret-looking ones, `--env-file` takes only a file of the user with mode 0600 or stricter and never reads it. `install` and `status` report lingering and print `loginctl enable-linger <user>` when it is off, never running it. `status` exits 0 only when the unit is installed, active and the socket answers. No core is installed or upgraded. `docs/core-service.md`, `explain` entries, and the five prompt files say so.
- The unit carries `KillMode=process`, so a stop or restart of it stops the core only and the workers of running runs are left for the next core to take back (with systemd's default every running run would end); a running core is restarted only when the unit's text changed. Seen with a throwaway unit and a detached child on a real machine; a real run's worker across a restart of the unit is NOT VERIFIED.
- `install --apply` refuses to start the unit while a core that is not the unit answers on the socket, checks that the user manager loaded the file it wrote (a shell's `XDG_CONFIG_HOME` the manager does not have), checks that the unit is active after the socket answers, and refuses to drop an `Environment=` or `EnvironmentFile=` line of the installed unit without `--drop-settings`. A failed step is exit 2 and is not undone.
- `status` is healthy only for an enabled unit, says `starts_with_machine`, and probes the socket the installed unit gives its core.
- Refused in a unit: control characters, `#`, the wildcards `* ? [ ]`, a relative path for a setting that names a place, and an env file in a directory others may write. The unit file is written new (never through a link) and readable by its owner only.
- The CLI's other verbs start on a platform without the `pwd` module.

### Fixed

- A core test that failed once in CI on a slow runner ("with the daemon process SIGKILLed, the worker keeps appending") no longer depends on time: the run waits for a steer the test sends after the daemon is gone, where it slept 300 ms and could end by itself first.

## [0.19.6] - 2026-12-02

### Added

- `docs/d3/part-two.md`: what a caller or operator may rely on in D3 part two, the boundaries (the IRC stack and irc-lens unchanged and still running, no public address, guests off, no direct messages, agents in chat a later delivery), what is not built (planned), the open owner decisions, and the list of what people use in irc-lens today with each item marked present, absent by decision or missing (35 items: 14 present, 7 absent by decision, 14 missing). Part two is not ready for D6 while an item is missing without a decision. Nothing of part two has run on a real machine; its acceptance record is (planned).

### Changed

- The five prompt files state the same part two facts and no longer say that part two is not built; the gap lines about a person owning a run and about resident agents joining culture-chat are corrected (`docs/d3/part-one.md` too).
- The handoff note `.devague/handoff-issue-2.md` has a top block for part two: what is merged and what waits on the owner.

## [0.19.5] - 2026-12-02

### Fixed

- The core reads the model gateway's admission signal where the gateway writes it: four fields at the top level of its status (`admit`, `at`, `stale_after_s`, `reason`; lobes-cli 0.99.0). It read a nested `admission` object that no gateway release served, so every gateway read as not consulted. A status without the field still reads not consulted, never admit. Read against a running gateway on the x86_64 acceptance machine on 2026-12-02, after that gateway was restarted on lobes-cli 0.99.0: its status reads `hold` (reason `unreachable`), the old nested shape reads not consulted and a non-boolean `admit` reads unknown. An `admit` from a running gateway is NOT VERIFIED (plan `d3-part-two`, task `t13`).
- The mock acceptance stages no longer fail on a busy test machine: they assert that a submit's answer describes a run still `queued` (the submit does not wait for the run) and record the core's answer time. The 2 second bound is asserted only in the live stage, on a real machine, and from this version it bounds the time of the CLI's request to the core, not the wall time of the CLI process (rows measured before 0.19.5 are wall time).

### Changed

- Plan `d3-part-two`: deviations `d1` to `d3` (the compact account may join and leave rooms; an approved person may create a room; the import of people resolves room names to ids), and lapses `l1` to `l7` reported by the task agents.

## [0.19.4] - 2026-12-02

### Added

- The spec and plan for D3 part two, confirmed by the owner: `docs/specs/2026-12-02-d3-part-two.md`, `docs/plans/2026-12-02-d3-part-two.md` (19 tasks) and the split plan beside it. Part two ends at people, the page, the drawing and compaction. Agents in chat become their own delivery afterwards, only the private network sign-in is built, and the web program runs on one node. Plan `d3-chat-split` records this as deviation `d16`. No code.

## [0.19.3] - 2026-12-02

### Changed

- `docs/d3/part-two-design.md`: the owner approved the D3 part two design record on 2026-12-02, with changes now written into its decisions. Vectors and the registry of people, grants and sessions are stored in Postgres with pgvector (`psycopg` approved for culture-chat); the node's message log stays in its present store. Message text may be embedded on another machine of the owner's mesh. A compaction is asked for by the operator, the program itself or an agent in the room. Resident agents join culture-chat one at a time on the owner's word, which adds a task (`t22`, a culture-chat transport in cultureagent). Imported people set a new password through a mailed link. The web program stays in culture-chat as its own package. The plan gains task `t22` and deviations `d9` to `d15`. No code.

## [0.19.2] - 2026-12-02

### Added

- `docs/d3/part-two-design.md`: the design record of D3 part two (plan task `t15`), status pending until the owner approves it. Twelve decisions with a recommendation each: two protocol numbers (client and link), a separate web program on loopback, how a person signs in, the node as the place that enforces access, five query frames, the UI's stack, a node added to a room's scope later, narrowing a link, a `run.notice` event type, embedding, compaction, and resident agents while both networks run; the order of building; and twelve questions for the owner. No code.

## [0.19.1] - 2026-12-01

### Added

- `docs/d3/part-one-acceptance.md`, "The remote answer and the upgrade, run afterwards": the remote answer of API 4.1 run on the 3 acceptance machines with the stub harness (4.1 to 4.1 in both directions, a 4.0 caller with a 4.1 member, a 4.1 caller with a 4.0 member), the bridge beside a 4.1 core, and `service upgrade` with its roll back after a failed start, seen on one machine. Two local models were used as live testers; what they reported was checked against the cores.

### Changed

- The five prompt files and `docs/d3/part-one.md`: the remote answer is no longer NOT VERIFIED on real machines, and `service upgrade` is no longer in the list of things not run. No behaviour of the core or the CLI changes.

## [0.19.0] - 2026-12-01

### Added

- Control API 4.1, a MINOR addition: `POST /v1/fleet/runs/{run_id}/answer` (`fleet.runs.answer`) answers one pending question of a run on another member, carrying the run's token, with the same rules as a local answer (token required: missing `invalid`, wrong `denied`; a second answer `conflict`; only the member that submitted the run; never `without_token`). The calling core sends it only to a member that announced 4.1 or later, else `unsupported` (placement) without sending anything.
- The remote run carries `pending_questions` (the local run's shape) to a caller whose `Agents-Api-Version` is 4.1 or later, so `agents runs show` on the caller lists a remote run's questions in text and `--json`; a 4.0 caller never receives the field.
- `contract/README.md`, "Changes in 4.1"; `docs/d2/remote-runs.md`, "Answering a remote run's question".

### Changed

- `agents runs answer` on a run on another member goes through the fleet route; a member too old for it, or one that does not answer, is a clear error naming the member. The CLI speaks API 4.1 and refuses a 4.0 core.
- The five prompt files, `docs/d3/part-one.md` and `docs/d3/part-one-acceptance.md` state the remote answer of API 4.1 (NOT VERIFIED on real machines); the acceptance finding is kept as history.

### Fixed

- A question asked by a run on another member could not be answered by anyone under API 4.0 (found in the D3 part one acceptance). Fixed in API 4.1; tested with two cores on one machine only.

## [0.18.3] - 2026-12-01

### Added

- `docs/d3/part-one.md`: what a calling agent may rely on after D3 part one, the state it replaced with the scope finding behind each statement, and every gap.
- `docs/d3/part-one-acceptance.md`, "Runs on B and C": with Node and the core on the two aarch64 machines, runs on each machine's own core and remote runs between all three cores (stub harness): submit, steer, cancel and result fetch, and a wrong token and a cancel without the token refused across hosts.

### Changed

- The five prompt files describe D3 part one as built, with the same gap sentences in each.

### Fixed

- The prompt files said `answer` works on remote runs. It does not: a question asked by a run on another member cannot be answered by anyone under API 4.0 (no remote answer route; the executing member's operator holds no token). The record and the prompt files now say so; the fix is a separate change.

## [0.18.2] - 2026-12-01

### Added

- `docs/d3/part-one-acceptance.md`: D3 part one accepted on 3 real machines (x86_64 and aarch64) with the released culture-chat 0.12.0 and culture-agents 0.18.0, stub harness for the counted checks; Claude Code and OpenCode were then run on one machine with chat (result posted, chat stopped mid-run, steer and cancel accepted). A question from a real harness and a run on another member are NOT VERIFIED.

### Changed

- The D3 records under `.devague/` carry the review deviations (`d5`, `d6`) and lapses `l7` to `l9`.

## [0.18.1] - 2026-12-01

### Fixed

- Tests no longer race the processes they start. A shared teardown stops each daemon, ends each run's worker and waits for both to exit before a temporary directory is removed, and checks that the directory is gone (one such removal failed a release run with `ENOTEMPTY`). Tests that depended on a fixed sleep or a tight clock now wait on the condition: runs that must still be running are ended by a steer, and the worker-deadline test retries with a longer deadline. The scripted test driver gains an `await-steer` step. No behaviour of the core or the CLI changes.

## [0.18.0] - 2026-12-01

### Added

- Control API 4.0 (breaking). A submit may carry a `caller_ref` (a closed `{scheme, values}` object) and returns a per-run `run_token` once; the core stores only its SHA-256. A replayed submit (the same idempotency key and request) returns the run with `replayed: true` and no `run_token`, and the stored hash is untouched, so a reader who rebuilds the request from `runs show` gets no token. `caller_ref` values refuse C0, DEL and C1 control characters.
- `agents runs cancel --without-token`: the owner of the core's own socket may cancel, and only cancel, a run whose token is lost; the run's events record it. Never over the fleet transport.
- A run carries its W3C trace context (`trace.traceparent`), computed by the same code the trace exporter uses.
- `agents runs submit --caller-ref` and `--print-token`; the CLI keeps run tokens in its own state directory (mode 0600) and removes them when a run is terminal (a remote run too, when its member answers). On a replay the CLI keeps the token it stored; if storing a new run's token fails, the error names the run (and the key the CLI generated) and how to cancel it without the token.
- `tests/acceptance/d3/`: stopping a chat server leaves runs and their control intact (needs a `culture-chat` executable; NOT VERIFIED without one), and no chat address in `core/src` or chat type in `contract/`. The deliberate-fault record is `docs/d3/chat-independence-fault-check.md`.
- `docs/d3/upgrade-to-4.md`: how to move cores, CLIs and fleet members to 4.0 together.

### Changed

- `steer`, `cancel` and `answer` require the run token: a missing token is `invalid`, a wrong one `denied`. A 3.3 client or core is refused; mixed versions do not work.
- The D3 plan and ledger: deviations d1 to d4 and lapses l1 to l8.

## [0.17.3] - 2026-11-30

### Added

- The D3 (chat split) records: the confirmed spec `docs/specs/2026-11-30-d3-chat-split.md`, the plan and the approved split in `docs/plans/`, and the frame and plan state under `.devague/`.
- `docs/d3/agentirc-behaviours.md`: 158 AgentIRC behaviours, each marked kept in culture-chat, changed, or left to the IRC stack until D6.

### Changed

- D0 decision 4 (AgentIRC behaviours kept or sunset) is decided: the owner confirmed the list on 2026-11-30.

## [0.17.2] - 2026-11-27

### Changed

- The owner approved the part two validation records (evidence e25 to e34, obligation o28, deltas b10 to b12 and b14); `docs/current-spec.md` is regenerated from them and the D2 delivery summary's claims table reads from the approved evidence.

## [0.17.1] - 2026-11-27

### Added

- Part two of D2 is validated and summarized: evidence e25 to e34, obligation o28 for the part two success signal and deltas b10 to b12 and b14, all proposed for the owner; the delivery summary now reads 26 delivered, 6 partial, 0 blocked over 32 tasks.
- `docs/d2/reviews/pr-18-review.md`: the review of pull request 18 and how every finding was resolved before the merge.

### Changed

- The handoff note describes D2 as built and merged, with what is not verified and what it needs.

## [0.17.0] - 2026-11-27

### Added

- D2 part two: cores on more than one host. A network transport between cores (TLS 1.3, both sides authenticated by Ed25519 key against a local trust list), off unless CULTURE_AGENTS_FLEET_LISTEN is set; a fleet member list (`agents agents list`); member-defined repository aliases (`agents agents aliases`).
- Remote runs: `agents runs submit --agent <member> --alias <alias>` runs a task on another member; `runs show|attach|steer|cancel|logs|result` reach the member a run id names; `runs result` brings a remote run's branch into the caller's checkout from a git bundle read over the transport. Control API 3.1, 3.2 and 3.3.
- Admission on the member: a remote submit is refused `admission_held` when that member's heat or gateway signal says hold or reads unknown.
- The unreachable view: while a member does not answer, its runs read `unreachable` on the caller (computed, never stored), never `succeeded`.
- `agents runs unreadable` names the run directories the core could not read.
- `docs/d2/part-two-acceptance.md`: part two on 2 real hosts (x86_64 and aarch64) with the stub harness; a real harness across hosts and on aarch64 is NOT VERIFIED.

### Changed

- The five prompt files and CLAUDE.md describe D2 as built.

### Fixed

- `core/node_modules` is ignored when it is a symlink, so a run no longer commits it.
- A remote run's bundle is no longer cut off by the member's 5 s socket idle limit; the bundle route lifts it to the 60 s bundle limit plus 5 s (found by review).
- `agents runs result` refuses to fetch when the member's result names a branch other than `runs/<run id>` of the requested run (found by review).
- A member certificate's serial is now a minimal DER integer. About 1 key in 256 used to give a certificate OpenSSL could not parse (found by CI on this pull request). Certificates that parsed before keep the same bytes.
- A housekeeping test retries removing a run directory the exiting worker may still write to.
- `agents runs submit`: `--deadline` and `--deadline-in` set one parameter (SonarCloud S107: at most 13 parameters); giving both is still refused, now at parse time.
- Found by review, all fixed here:
  - A member is its key: a run records the submitting member's key fingerprint (`submitter.key`, contract 3.3), and a node name moved to another key inherits none of its runs.
  - A member's steer and cancel idempotency keys are held in its own namespace, as its submit keys are.
  - One remote address may hold at most 8 fleet connections; refused and failed handshakes are logged at most once per address a minute.
  - A remote result is read under 8 MiB, not 1 MiB, and a member cuts an events page to 4 MiB, so neither fails on every read.
  - A member that answers more than the cap, or with a key its trust entry does not hold, is `unavailable` saying so, not "did not answer" and not unreachable.
  - A member whose key leaves the trust list leaves the member list at once.
  - `agents runs submit --alias` in a SHA-256 checkout is refused, instead of silently sending no base commit.
  - `agents runs result` names a bundle git cannot read as such; `runs logs --limit` says 1-50 for a remote run.
- Found during acceptance, fixed here: the missing-heat refusal no longer carries the member's heat-file path; the stub harness ends each text line with a newline, so a result summary reads as lines.
- Remote attach follows a run's pages by scheduling each step from the last one's callback, with no `await` in a loop (SonarCloud S9382); new unit tests cover the poll wait, a client that leaves and a terminal event.

## [0.16.2] - 2026-11-27

### Changed

- The validation records of D2 part one are adjudicated: the owner approved evidence e1 to e22 and deltas b1 to b7 and b9; `docs/current-spec.md` is regenerated from them.
- Two records no longer name the chat servers that ran during D1 (`docs/d0/d1-acceptance.md`, and delivery record d5 of the issue 2 plan with its export); they name them by port, as the owner chose. The example-node test no longer exempts them.
- The D2 delivery summary records the adjudication and the owner's confirmation that retention also removes `timed_out` and `unanswered` runs.

## [0.16.1] - 2026-11-27

### Added

- The delivery summary for D2 part one, `docs/deliveries/2026-11-26-d2-fleet-and-recovery.md`: 17 tasks delivered, 7 partial, 7 blocked (part two), with what is not verified and what remains.
- Validation records for D2 part one: 22 evidence records and 8 behavioural deltas, filed as proposed for the owner to confirm. Two of the evidence records are failing ones.

### Changed

- Handoff note: part one is released as 0.16.0 and part two is building on its own branch.

## [0.16.0] - 2026-11-27

### Added

- D2 part one (single host): recovery and concurrency for the control plane. Control API 3.0.
- After a core restart the core reattaches to surviving workers before it answers control calls, so a running run can be steered and cancelled again.
- Concurrent runs in one repository. The `busy` refusal is removed; an operator may set `limits.runsPerRepository` and `limits.runsPerHost` in the core's config file, and a submit past a limit is refused with `limit_reached`. Nothing is queued.
- Idempotency keys on submit, steer and cancel, kept on disk: a repeated request returns the first result, a changed request with the same key gets `conflict`. The CLI sends a key on every such call and retries with the same key when the core does not answer.
- Operator questions: a question is written to the run's log before the run waits, survives a core restart, takes one answer (`agents runs answer`), and ends the run as `unanswered` after a limit of at most 12 hours while the run's deadline is paused. Only the stub harness asks today; Claude Code and OpenCode report `answer` as unsupported.
- `agents branches list|remove`: list a repository's run branches with their run's state, and remove finished ones only on git evidence, never forced.
- The base commit is recorded when a submit is accepted and the sandbox is built from it; the submitter of each run is recorded as the core established it.
- Run store: a schema version, reading of 2.0 run directories, retention of finished run directories (`CULTURE_AGENTS_RUN_RETENTION_DAYS`, default 30) and a summary cache so finished runs are not re-read from their logs.
- Capability report: configured limits, active runs and admission per signal. The heat signal is read, and for OpenCode the model gateway's `admission` object (1 s limit; anything unreadable or stale reads unknown).
- Optional publishing of run lifecycle events to a loopback MQTT broker (`CULTURE_AGENTS_BROKER_URL`), and optional export of run traces over OTLP to a local Langfuse (`CULTURE_AGENTS_TRACE_ENDPOINT`), content off by default; the trace endpoint must be a loopback address, as the broker's must. New npm dependency `mqtt` 5.16.1, exact pin.
- Contract 3.0 is ready for part two: `placement` may be reported as supported, and a typed `admission_held` refusal names the signal that holds a submit. Schema only; no harness reports placement and no route returns the refusal yet.
- The D2 part one acceptance suite in `tests/acceptance/d2/` and its record `docs/d2/part-one-acceptance.md`; the documents `docs/d2/part-one.md` and `docs/d2/corrections.md`; one report per task in `docs/d2/task-reports/`.

### Changed

- Injected secrets are read once at core start and deleted from the core's `process.env`, so no worker, host command or sandbox inherits them. The core's own initial environment stays readable to the same user through `/proc/<pid>/environ`; giving the core its secrets by file or descriptor is planned.
- The core refuses to start when its socket directory, set through `CULTURE_AGENTS_SOCKET`, is reachable by other users.
- A submit against a repository with no resolvable commit is refused with `invalid`.
- The example node in fixtures, tests and documents is `thor`; `scripts/check-example-node.py` enforces it in CI.
- The secret scan refuses the sandbox credential placeholder marker in tracked files.

### Fixed

- A file written into a sandbox in chunks of exactly the gateway's message limit failed; chunks are now half that limit.
- Two recovery gaps recorded after D1: a cancel whose grace period ends during retention cleanup now leaves its retention record, and SIGTERM or SIGINT arriving while the core starts now stops it cleanly. The third recorded gap, a conflict reply on a run that ended, has tests, but one of its lines cannot be reached and is not tested.

## [0.15.3] - 2026-11-26

### Added

- The D2 (fleet and recovery) spec, `docs/specs/2026-11-25-d2-fleet-and-recovery.md`, exported from the converged frame with the owner's decisions, the challenge pass and 27 obligations. It is a spec only; nothing of D2 is built.

## [0.15.2] - 2026-11-26

### Changed

- Release workflow: the pull-request staging job runs in its own `npm-stage` environment, with a trusted publisher on npm that may only stage. A pull request no longer runs under the `npm` environment that publishes releases.

## [0.15.1] - 2026-11-26

### Changed

- Release workflow: a same-repository pull request now stages a development version of the core on npm (`<version>-dev.<run number>.<run attempt>`, tag `dev`) with `npm stage publish` through the trusted publisher. A staged version is not publicly installable, and only the maintainer can approve or reject it. The fork-safe `npm publish --dry-run` job stays, and `main` still publishes the real version.
- The staging job waits for the version gate, so a pull request whose `core/package.json` and `pyproject.toml` versions differ no longer leaves a staged version behind.
- `AGENTS.md`, `AGENTS.colleague.md` and `AGENTS.override.md` describe the pull-request staging, as `CLAUDE.md` and `QWEN.md` already did.

## [0.15.0] - 2026-11-25

### Added

- The TypeScript core is released to npm as `@culture.dev/agents`, at the same version as the Python package. `core/` gains a README and the license file, which ship in the package.

## [0.14.2] - 2026-11-25

### Changed

- Delivery ledger: delta `b5` (API version 2.0) is approved and supersedes `b3`; `docs/current-spec.md` is regenerated.

## [0.14.1] - 2026-11-25

### Changed

- The prompt files state the control socket fallback (the per-user state directory, never `/tmp`) and the API version. The delivery summary and the handoff note are brought up to date after 0.14.0.
- Added `docs/current-spec.md`, derived from the delivery ledger.

## [0.14.0] - 2026-11-25

### Changed

- The control API version is now 2.0. The control socket fallback moved out of `/tmp` in 0.13.0 without a version bump; by the contract's own rule that change is a major one. A 0.13.x CLI refuses a 2.0 core, and the 0.14.0 CLI refuses a 1.x core, each with exit 2 naming both versions.
- CI installs Python dependencies with `uv sync --locked --no-build` and runs tools with `uv run --locked --no-build`; markdownlint is installed with `--ignore-scripts`.

### Fixed

- The SonarCloud quality gate on `main`: the harness-smoke config and toolchain stages are split into smaller functions, and the live harness test file has a direct test.

## [0.13.1] - 2026-11-25

### Added

- The delivery record for D0 and D1 of issue #2: `docs/deliveries/2026-11-24-issue-2-cross-repo-reorganization.md`, with 17 evidence records and 4 behavioural deltas in the delivery ledger (run at the merged commit, including a sixth live acceptance run).

## [0.13.0] - 2026-11-25

### Added

- The D1 control plane: a TypeScript core daemon (`core/`, npm package `@culture.dev/agents`, not yet published) that serves the control API over a Unix socket, stores runs on disk with one detached worker process per run, and runs harnesses inside an NVIDIA OpenShell sandbox. A run's repository enters the sandbox as a git bundle and its commits return to a `runs/<id>` branch; the host checkout is never written.
- Two harnesses: Claude Code through the Vercel AI SDK adapter and OpenCode v2 through its own server API, plus a stub driver for tests. Each declares its capabilities; `pause`, `resume` and `answer` are refused as `unsupported`. Codex is not verified.
- `contract/`: JSON Schemas (API version 1.0) for agents, runs, sessions, events, control actions, capabilities, errors and the allow-list, with fixtures tested from both the core and the CLI.
- `agents agents list|status` and `agents runs submit|list|show|attach|steer|cancel|logs|result`, clients of the core. Dispatch is denied unless an allow-list entry names the agent, harness and repository.
- `docs/d0/`: the consumer inventory, compatibility matrix, decision record, probe results, the D1 acceptance record and the boundary audit; the confirmed spec and plan under `docs/specs/` and `docs/plans/`.
- `tests/acceptance/d1/`: the real CLI against the real core. A mock stage always runs; an opt-in live stage covers Claude Code and OpenCode v2 and reports NOT VERIFIED when a harness is unavailable.
- CI: a `core` job (build, type-check, lint, tests from the lockfile), the core build before the Python tests, a secret scan and the 400-line cap extended to TypeScript.
- When a run's turn completed but its commits could not be brought to the host, the sandbox is kept for 7 days (`retainFailedSandboxDays`) and the failure message says how to fetch the work.
- The CLI validates every core response against the contract schemas (new runtime dependency `jsonschema`), shows control characters in run output as visible escapes, and `runs attach` survives a core restart.
- `version-bump` moves mirrored version files (the npm package in `core/`) together with `pyproject.toml`.
- The core reclaims the sandboxes of its own finished runs at startup and every five minutes, takes a second lock on its state directory, reports an unreadable run as `internal` (keeping its repository busy while its worker lives), and bounds its calls into the sandbox.

### Changed

- Without `XDG_RUNTIME_DIR` the control socket is now `${XDG_STATE_HOME:-$HOME/.local/state}/culture-agents/core.sock`, not a path under `/tmp`. The run image declares a non-root user. The unused AI SDK sandbox-provider adapter (`toHarnessSandboxProvider`) is removed.
- CI analyses each pull request on SonarCloud with Python and TypeScript coverage and fails on any open issue. The run image installs Node.js from a signed apt source instead of running a downloaded script, and `npm ci` runs without install scripts.
- A wedged OpenCode server now fails the turn mid-run instead of holding it in `running`: the session reads and the interrupt are bounded. The recovery instructions of a kept sandbox are never clipped by a long failure reason. The CLI refuses an event-stream line over 4 MiB.
- The CLI is built on `agentfront` 0.22's public API, so `learn`, `explain` and `overview` describe exactly the registered verbs.
- The publish workflow publishes npm with provenance before PyPI, and skips npm while `core/package.json` is `0.0.0`.
- All five prompt files describe the D1 slice.

## [0.12.0] - 2026-11-21

### Added

- `AGENTS.md`, giving project guidance to **OpenCode**, which reads a directory's `AGENTS.md` in preference to its `CLAUDE.md` and discovers `.claude/skills` natively. colleague (cascade layer 1) and Qwen Code (alongside `QWEN.md`) load it too, so it is written as harness-neutral project context. Pi is still shielded from it by `AGENTS.override.md`.
- OpenCode is the fifth harness in `scripts/harness-smoke.py`: `opencode` on the `acp` backend in `HARNESSES`/`HARNESS_BACKEND`, an `opencode run --agent plan --archived` probe in `docs/harness-invocations.yaml`, and native `.claude/skills` discovery in the config stage. `guild create` has no OpenCode harness, so the toolchain stage reports its dry-run as SKIP, never as a pass. The live probe's evidence is recorded as weaker than the other harnesses' (see `docs/automation-contract.md`).
- Tests: OpenCode fails the config stage when `AGENTS.md` is missing or empty, and a harness without a guild mapping is skipped, never passed.

### Removed

- The `no-bare-agents-md` config check, which failed on any root `AGENTS.md`.

### Changed

- `CLAUDE.md` initialized from the guildmaster seed into a full runtime prompt: the control-plane mission and honest scaffold-only status, the product boundaries, non-negotiables, proposed contract and D0–D6 gates from #1/#2, commands (including single-test and every CI lint gate), the CLI architecture, harness files, conventions, worktrees, and memory.
- `README.md` rewritten around the control-plane mission, with a Status section linking #1/#2, a planned "Where it fits" section, and a Contributing section that replaces the template-cloning steps.
- `AGENTS.override.md`, `AGENTS.colleague.md` and `QWEN.md` now describe the control-plane mission and current status instead of "a clonable template". `QWEN.md` swaps its template-cloning section for a Roadmap.

### Fixed

- Docs referenced the CLI as `culture-agents`, but the installed console script is `agents` (`uv run agents whoami`).
- Memory docs now match the vendored `remember` wrapper: records default to a private `$HOME` scope, and only `--visibility public` writes to the committed in-repo store.

## [0.11.0] - 2026-11-21

### Added

- `scripts/check-file-length.py` — a CI `lint` gate capping every tracked
  Python file (package, `scripts/`, `tests/`) at **400 lines**. The cap is
  `MAX_LINES` in that script; the vendored `.claude/skills/` are exempt. Bad
  input (an unknown flag, a `--max` below 1 or not an integer, a path outside
  the repo) exits 1 with an `error:` line; exit 2 is kept for a failed
  `git ls-files`. Covered by `tests/test_check_file_length.py`, which also
  pins that the `lint` job runs the gate.

### Changed

- `scripts/harness-smoke.py` (780 lines) split to fit the cap: its stages now
  live in `scripts/_harness_smoke/` (`common`, `config_stage`, `live_stage`,
  `toolchain_stage`), and the script stays the single entry point that
  re-exports every name callers used. Behavior is unchanged. It appends
  `scripts/` to `sys.path` rather than prepending, so nothing there can
  shadow the stdlib.
- `tests/test_harness_smoke.py` (440 lines) split: config-stage break tests
  stay there; output-contract, live and toolchain honesty tests move to
  `tests/test_harness_smoke_contract.py`, with shared helpers in
  `tests/smoke_support.py` and fixtures in `tests/conftest.py`.
- `CLAUDE.md` documents the file-length convention, and the README's
  "Make it your own" steps warn clones about the gate.

## [0.10.0] - 2026-10-06

### Added

- `culture.yaml` gate section: `gate.setup` and `gate.test` declare the argv
  lists that set up and test the repo (`uv sync`; `uv run pytest -n auto`),
  documented in the README.

## [0.9.0] - 2026-09-06

### Added

- **Four agent harnesses, each reading exactly one root file.** Claude
  Code→`CLAUDE.md`; Pi/`associate`→`AGENTS.override.md` (context) plus
  `.pi/SYSTEM.md` (system prompt, which *replaces* Pi's default);
  colleague→`AGENTS.colleague.md`; Qwen Code→`QWEN.md`. Deliberately **no**
  `AGENTS.md` — `AGENTS.override.md` is what stops Pi inheriting `CLAUDE.md`.
- One skill tree, four loaders: `.qwen/skills`, `.colleague/skills` and
  `.pi/skills` are relative symlinks onto `.claude/skills`. No forked scripts,
  no duplicated docs.
- `docs/harness-selection.md` (the two selections), plus
  `docs/automation-contract.md` and `docs/harness-invocations.yaml` (the four
  forced invocations as a machine-readable contract), and
  `docs/harness-verification.md` (the instrumented run).
- `scripts/harness-smoke.py` — a per-harness CI check that fails when **any one**
  of the four configs is broken, so three-quarters of a clone cannot rot
  unnoticed. A skipped check is reported as not-verified, never as a pass.
- `scripts/scan-secrets.py` — CI gate against committed credentials and
  non-localhost endpoints, with planted-secret tests proving it catches.

### Changed

- `culture.yaml` declares `backend: claude`. Because no code path rewrites that
  key, the template's declaration is what every clone inherits — the previous
  `colleague` value is why ~30 siblings carry a backend disagreeing with their
  seeded prompt file.
- `backend-fingerprints.yaml` re-synced from steward: list-valued prompts, so
  `acp` accepts `QWEN.md` and `colleague` accepts `AGENTS.override.md` and
  `.pi/SYSTEM.md`.

### Fixed

- `CLAUDE.md`, `README.md`, `QWEN.md`, `AGENTS.override.md`,
  `AGENTS.colleague.md` and `docs/skill-sources.md` had claimed this repo was a
  colleague resident, contradicting `culture.yaml`. Every harness prompt now
  names `backend: claude` / `CLAUDE.md` as the mesh resident, while stating
  that its own harness stays interactively available regardless.
- `.pi/settings.json`'s `skills` key is **inert** — that key belongs to a
  `package.json` manifest, not `settings.json`. Syscall instrumentation on a
  fresh clone: settings alone opened **0** `SKILL.md`; the `.pi/skills` symlink
  opened **19**. Replaced with the symlink, settings file removed.
- `doctor` no longer accepts an interactive harness's prompt file as the mesh
  resident's. Four harnesses ride three backend names, so `AGENTS.override.md`,
  `.pi/SYSTEM.md` and `QWEN.md` are *recognized* under `colleague`/`acp` — but
  the Culture daemon reads exactly one file per backend, and a clone carrying
  only Pi's files under `backend: colleague` used to report healthy with no
  resident prompt at all. `prompt_file_present` now requires the resident
  prompt; the others are reported by a new `harness_prompts` info check.
- `scan-secrets.py` closes three evasions: values containing `@`/`:`/`%`/`=`/`?`
  are now matched in full instead of stopping at a base64-ish alphabet (a
  quoted JSON key is matched too, which it never was); the placeholder
  exemption is a whole-value judgement, so a high-entropy literal merely
  *containing* `fake`/`example` is still reported; and endpoint hosts are
  parsed with `urlsplit`, so a bracketed IPv6 authority such as
  `http://[2001:db8::1]:8080` can no longer slip past the localhost allowlist.
- `harness-smoke.py`: a live probe is satisfied by **stdout only** (stderr
  noise mentioning `yes` or a prompt filename no longer counts as an answer,
  and a yes/no probe must answer exactly `yes`); a nonzero exit from `steward
  doctor` or `guild create` can no longer reach a passing branch on
  success-shaped JSON; failure/skip/waiver diagnostics go to stderr, leaving
  stdout to results; and an unknown `--stage` exits 1 (user error) rather than
  argparse's 2 (reserved for environment failures).

Known gaps carried into this release (not a changelog category — recorded
here so the release is not read as claiming more than it delivers): colleague
loads **0 of 19** skills from the nested tree, blocked on two upstream defects
filed with a reproduction as
[`agentculture/colleague#494`](https://github.com/agentculture/colleague/issues/494)
(the template ships the correct shape regardless); and retrofitting
already-provisioned siblings is an explicit **non-goal**, so
`culture-agents#25` stays open for the existing fleet.

## [0.8.0] - 2026-09-05

### Added

- **`validate-delivery` skill** (origin `devague`, re-broadcast by
  `guildmaster`) — the validation leg between `/assign-to-workforce` and
  `/summarize-delivery`: run the confirmed plan's behavioral tests agent-side,
  then file obligations, evidence, and behavioral deltas. Record-only; the
  `devague` CLI never runs a test.
- **`scripts/` wrappers for the five prompt-only workflow skills** — `scope`,
  `challenge`, `deviate`, `validate-delivery`, `summarize-delivery`. Each
  forwards its arguments to the `devague` CLI verbatim, so upstream owns the
  surface. Every clone now ships a complete, convention-clean skill directory
  instead of inheriting the script-less shape.

### Changed

- **Re-synced all eight `devague`-origin workflow skills** — `scope`, `think`,
  `challenge`, `spec-to-plan`, `assign-to-workforce`, `deviate`,
  `validate-delivery`, `summarize-delivery` — from devague `0.24.1`
  (`ec15362`), matching guildmaster's canonical copies. Notable upstream
  content: `/scope` fans out to read-only exploration subagents at 5+ candidate
  surfaces, and `assign-to-workforce split-plan --write` persists a durable
  gate-2 record.
- **All eight `SKILL.md` files are now byte-verbatim with upstream.** devague
  ships `type: command` on all eight itself, so nothing is added to the
  frontmatter here. The only divergence is the five wrapper scripts, which are
  additions, not edits.
- **`docs/skill-sources.md` updated for the re-sync** — count corrected from
  seven skills to eight (`validate-delivery` had no row), all eight rows
  repointed to `../guildmaster/.claude/skills/`, and pins refreshed to devague
  `0.24.1`.
- **The 2026-07-15 "vendor directly from devague" divergence is superseded.**
  That decision existed to keep guildmaster's `scripts/*.sh` wrappers out of
  this repo. The wrappers are now wanted: without them a clone ships a
  `SKILL.md` with no sibling `scripts/` and fails a
  `test_skills_convention`-style gate (guildmaster#95). The old section is
  retained, marked superseded, with its stale re-sync recipe replaced — that
  recipe would have deleted the wrappers this release adds and skipped
  `validate-delivery` entirely.

### Fixed

- **`scope.sh` usage advertised an invalid claim kind** — `--kind non-goal`
  (hyphen) is rejected by `devague capture`, which accepts `non_goal`. Anyone
  copying the wrapper's usage line got `invalid choice: 'non-goal'`. Corrected
  in both this repo and guildmaster.

## [0.7.0] - 2026-08-24

### Added

- **`resume <task-id|last> [--detach]` verb** in `ask-colleague` — pick a cut / timed-out / SIGTERM'd run back up from its persisted artifact, continuing on the original `colleague/<id>` work branch.
- **Per-seat thinking effort** in `ask-colleague` — `--effort` (acting seat), `--seat-effort S=R` (any seat), `--role NAME` (colleague#416). Rule of thumb: `--effort off` for small well-specified briefs, default for ordinary work, `xhigh` for open-ended judgement.
- **Review diff front-loading** — `ask-colleague review` embeds a filtered, bounded diff directly in the prompt instead of relying on the colleague run to fetch it.

### Changed

- **`ask-colleague` re-vendored byte-verbatim from `agentculture/colleague` @ 1.63.0** (cite-don't-import) — all five files (`SKILL.md`, `scripts/ask-colleague.sh`, `prompts/{explore,review,write}.md`). Every repo scaffolded from this template (`guild create` instantiates it) shipped the Qwen3.6-era wrapper until now.
- **Default colleague model is `unsloth/Qwen3.8-27B-NVFP4`** (was the Qwen3.6 pin). The lobes gateway on `:8001` no longer serves 3.6, so the previous default only worked via colleague's auto-refresh warning path.
- **`docs/skill-sources.md` ledger row** for `ask-colleague` updated to the 1.63.0 sync (was `2026-06-12 (colleague 1.7.0, direct)`) and its verb list extended with `plan` / `resume` / the pilot verbs.

## [0.6.1] - 2026-07-20

### Added

- **Worktree location convention** in `CLAUDE.md` — every worktree you create
  by hand (workforce fan-out lanes, scratch checkouts) lives in
  `../.worktrees.culture-agents/<name>/`, one
  repo-named directory beside the checkout, replacing a shared `../worktrees/`
  folder. This workspace holds many sibling projects, so a generic shared
  folder accumulates orphaned trees from several repos at once with nothing
  indicating ownership — a stale-tree sweep can't tell a live lane from junk.
  Matches the convention already documented in sibling repo `reachy-mini-cli`.
  Adds branch-prefix guidance (scope the prefix to the work; plain `agent/*`
  collides with leftovers from earlier fan-outs and fails `git worktree add
  -b`), and notes that the vendored `assign-to-workforce` skill uses both the
  shared path *and* `agent/<task-id>` branches in its fan-out example — it is
  cited verbatim and must not be edited, so both are overridden when following
  it. Teardown guidance names `git worktree remove <path>` as the verb that
  actually deletes a worktree; `git worktree prune` only clears metadata for
  directories that are already gone. Tool-managed throwaways are explicitly
  out of scope: `ask-colleague`'s read-only verbs create a detached worktree
  under `${TMPDIR:-/tmp}` and reap it on an EXIT trap, so they never persist
  to need an owner.

## [0.6.0] - 2026-07-18

### Added

- **Four devague-origin skills re-vendored into `.claude/skills/`**
  (cite-don't-import), synced to the fixed devague source
  (devague#74/#75/#76):
  - `challenge` — a risk-scaled blind-spot discovery pass that runs between
    `/think` and `/spec-to-plan`, routing findings back through the existing
    deterministic moves as human-adjudicated proposals.
  - `scope` — the idea→scope leg that surveys the surfaces an idea touches
    before framing, seeding the Announcement Frame with provenance-backed
    boundary/non-goal/assumption claims.
  - `deviate` — stops an in-flight `assign-to-workforce` run when execution
    must diverge from the confirmed plan and records the divergence as a
    first-class, append-only deviation record.
  - `summarize-delivery` — closes the loop after an `assign-to-workforce`
    run with a planned-vs-actual accountability artifact.

  These four originate in `devague` and are re-broadcast via guildmaster; see
  `docs/skill-sources.md` for provenance.

## [0.5.0] - 2026-06-24

### Added

- **Memory-discipline "Conventions and workflow" section in `CLAUDE.md`** — a
  per-task *recall-before / remember-after* convention (scope localized to this
  repo's nick) so the vendored `remember` / `recall` skills are actually used,
  not just present: `/recall` before non-trivial work to build on prior
  decisions instead of re-deriving them, and `/remember` when a non-obvious
  decision, constraint, fix-and-why, or hard-won gotcha surfaces. The section
  documents this repo's memory as **in-repo and public** — records resolve to
  `<repo-root>/.eidetic/memory` (committed, team- and mesh-shared). Inserted
  idempotently (skipped if already present), slotted under an existing
  "Conventions and workflow" heading when one exists, else appended.

### Changed

- **Refreshed the `remember` + `recall` wrappers from eidetic-cli 0.10.0**
  (cite-don't-import) — picks up eidetic's **project-local store default**: the
  files backend now resolves per record by visibility — PUBLIC records inside a
  git repo go to `<repo-root>/.eidetic/memory` (committed, team-shared), PRIVATE
  records (or any record outside a repo) go to `$HOME/.eidetic/memory` (never
  committed), an explicit `EIDETIC_DATA_DIR` still wins, and recall reads both
  stores and merges. Also carries the 0.9.3 hardening (interactive-stdin guard,
  `help` as a search term, SIGPIPE-safe suffix parsing). **Recipe policy
  override (the wrappers here are NOT byte-verbatim):** the injected default
  visibility is flipped from eidetic's `private` to **`public`**, so a plain
  `/remember` lands the note in `./.eidetic/memory` in this repo, kept as part
  of the repo — pass `--visibility private` to route a record to `$HOME`
  instead. `remember` drives `eidetic remember` (idempotent upsert of one JSON
  record or an NDJSON batch on stdin); `recall` drives `eidetic recall` with
  four search modes (exact / approximate / keyword / hybrid). Each `SKILL.md` is
  localized only in the illustrative `--scope <nick>` examples (Provenance keeps
  "First-party to eidetic-cli"). Runtime dep: the `eidetic` CLI on PATH (else a
  local eidetic-cli checkout with `uv`) — **`eidetic >= 0.10.0`** for the
  in-repo routing; on an older CLI the public records still work but are stored
  in `$HOME/.eidetic/memory` instead of in-repo. Propagated by rollout-cli's
  `eidetic-memory` recipe.

## [0.4.0] - 2026-06-23

### Added

- **Vendored the `remember` + `recall` memory skills from eidetic-cli**
  (cite-don't-import) — the write/read halves of eidetic's shared
  `$HOME/.eidetic/memory` surface, so this agent (Claude and its colleague
  backend) can persist facts across sessions and recall them later, sharing
  one store.
  `remember` drives `eidetic remember` (idempotent upsert of one JSON record or
  an NDJSON batch on stdin, dedup by id + content hash); `recall` drives
  `eidetic recall` with four search modes — exact / approximate / keyword /
  hybrid — each hit carrying text, full provenance metadata, a relevance score,
  and a freshness signal. The `.sh` wrappers are byte-verbatim from eidetic-cli
  (their first-party origin); each `SKILL.md` is localized only in the
  illustrative `--scope <nick>` examples (Provenance keeps "First-party to
  eidetic-cli"). Both default to this agent's PRIVATE scope, reading the suffix
  from `culture.yaml`. Runtime dep: the `eidetic` CLI on PATH (else a local
  eidetic-cli checkout with `uv`). Propagated by rollout-cli's `eidetic-memory`
  recipe.

## [0.3.4] - 2026-06-20

### Fixed

- Identity docs and self-description strings still claimed `backend: claude`
  (prompt file `CLAUDE.md`), but this template was promoted to a colleague
  resident in #14/#15: `culture.yaml` declares `backend: colleague` (Qwen) with
  `AGENTS.colleague.md` as the resident prompt. Corrected the stale claim in
  `CLAUDE.md` (Identity section), `README.md`, `docs/skill-sources.md`, and the
  two CLI description strings (`overview` artifacts and `explain doctor`). The
  `doctor` backend→prompt-file mapping and the tests were already on
  `colleague`; this aligns the prose and self-description with them.

## [0.3.3] - 2026-06-20

### Fixed

- pyproject.toml: correct the `license` field and PyPI classifier from MIT to
  Apache-2.0 to match the `LICENSE` file. The README License section was already
  corrected in 0.3.2, but the package metadata was missed; the built wheel now
  reports `License-Expression: Apache-2.0`.

## [0.3.2] - 2026-06-18

### Added

- ask-colleague skill: `monitor`/`guide`/`stop` pilot verbs plus a `--watch`
  flag to dispatch, watch the live feed of, send mid-flight guidance to, and
  cooperatively stop a running colleague flight (re-vendored from colleague).

### Changed

- README: correct the License section from MIT to Apache 2.0 to match the
  `LICENSE` file.

## [0.3.1] - 2026-06-13

### Changed

- CLAUDE.md: add a convention to reach for the `ask-colleague` skill reflexively
  for explore/review/write/grade — read-only `review`/`explore` are always safe;
  side-effecting `write` needs the user's go-ahead.

## [0.3.0] - 2026-06-13

### Added

- AGENTS.colleague.md resident prompt file (backend colleague <-> AGENTS.colleague.md)

### Changed

- Promote agent identity to a colleague resident: culture.yaml backend
  claude -> colleague with a pinned model. The `doctor` backend-consistency
  map gains `colleague` -> AGENTS.colleague.md.

## [0.2.1] - 2026-06-12

### Changed

- **Re-vendored the `ask-colleague` skill from colleague (now 1.7.0, up from the
  0.39.2 sync)** — the wrapper had drifted multiple releases behind origin. Picks
  up the `clean` verb (reap stale/corrupt `colleague/*` branches + orphaned
  `.colleague/` artifacts a crashed run left behind), the `--json` flag on every
  verb (result JSON on stdout, diagnostics/digest on stderr), the
  `_colleague_via_uv` local-dev resolution that honors `--repo`, and the
  tri-state (0/1/2) exit-code contract. `scripts/ask-colleague.sh` + `prompts/`
  are byte-identical to the origin; `SKILL.md` diverges only in the one
  consumer-identifying Provenance clause (`culture-agents vendors from
  guildmaster`). `docs/skill-sources.md` sync row updated to
  `2026-06-12 (colleague 1.7.0, direct)`. Refs: colleague#183, #186.

## [0.2.0] - 2026-06-06

### Added

- **`ask-colleague` skill** (`.claude/skills/ask-colleague/`) — the first-party front door to the `colleague` CLI (the renamed `convertible`). On top of `explore` / `review` / `write` it adds a `feedback` verb (grade a finished work item — the ROI loop), and `write` now **previews by default** in a throwaway worktree (no side effects) unless `--apply` / `--pr` is given. Reach for it reflexively — `review` for a diverse second opinion on a committed diff before opening a PR, `explore` for a fresh read of an unfamiliar area.

### Changed

- **Replaced the `outsource` skill with `ask-colleague`.** `outsource` was renamed to `ask-colleague` upstream ([colleague#148](https://github.com/agentculture/colleague/pull/148)). Because guildmaster has not re-broadcast the rename yet (its kit still ships the old `outsource`), `ask-colleague` is vendored **directly from the sibling `colleague` checkout** rather than from guildmaster — a tracked local divergence recorded in `docs/skill-sources.md`, parallel to the `agex` → `devex` one. Vendored verbatim except one consumer-identifying clause in the Provenance paragraph.
- **Ledger + CLAUDE.md + `.gitignore`:** point `docs/skill-sources.md` and the CLAUDE.md Skills section at `colleague` / `ask-colleague`, swap the *optional* runtime prerequisite `convertible` → `colleague` (env prefix `CONVERTIBLE_*` → `COLLEAGUE_*`, with the legacy names kept as a deprecated fallback), and gitignore the `.colleague/` run-artifact dir the skill writes (plus the stale `.agex/`).

## [0.1.4] - 2026-05-31

### Added

- **Vendor the `outsource` skill** (`.claude/skills/outsource/`) from
  guildmaster's canonical copy (origin
  [`agentculture/convertible`](https://github.com/agentculture/convertible),
  re-broadcast via guildmaster — guildmaster
  [#51](https://github.com/agentculture/guildmaster/pull/51)). Every agent
  cloned from this template now inherits the ability to hand a scoped task to a
  *different* engine/mind: `explore` (read-only investigation), `review` (a
  diverse second opinion on the committed diff), and `write` (delegate a small
  implementation). `explore`/`review` run isolated in a throwaway `git worktree`;
  `write` refuses a dirty tree. Fulfils
  [#8](https://github.com/agentculture/culture-agents/issues/8).
- **Ledger + CLAUDE.md:** record `outsource` in `docs/skill-sources.md`
  (origin = convertible, re-broadcast via guildmaster; vendored verbatim — it
  already carries `type: command`) and document its *optional* runtime
  dependency on the `convertible` CLI (the skill exits with an install hint if
  absent, so a clone that never uses it is unaffected).

### Changed

### Fixed

## [0.1.3] - 2026-05-31

### Changed

- Expanded the clone-and-rename instructions in `CLAUDE.md`: added `README.md` to
  the rename targets and a portable `git grep` discovery command so a cloner can
  find every occurrence of the template name (hard-coded in ~100 places across the
  package, including the CLI command files and `_ISSUES_URL` in
  `culture_agents/cli/__init__.py`) rather than renaming by hand.
- Synced `README.md`'s "Make it your own" checklist with `CLAUDE.md`: it now lists
  `README.md` itself as a rename target and points to `CLAUDE.md`'s discovery
  command as the authoritative procedure, so the two onboarding checklists no
  longer drift.

## [0.1.2] - 2026-05-30

### Changed

- Renamed the PR-lifecycle CLI references `agex` / `agex-cli` to `devex` (same
  tool, new name) across `CLAUDE.md`, `docs/skill-sources.md`, `.gitignore`, and
  the vendored `cicd`, `assign-to-workforce`, and `communicate` skills — the
  `cicd` scripts now invoke `devex pr`.
- Logged the vendored-skill in-place patch as a local divergence in
  `docs/skill-sources.md`; the matching canonical rename is tracked upstream for
  guildmaster in
  [agentculture/guildmaster#48](https://github.com/agentculture/guildmaster/issues/48)
  so a future re-sync reconciles cleanly.
- Aligned the documented `devex` version floor to `>=0.21` across the vendored
  `cicd` `SKILL.md` and `workflow.sh` install hint (were `>=0.1`), matching
  `docs/skill-sources.md` and the `await`-era feature set; flagged upstream on
  guildmaster#48.

### Fixed

- SonarCloud now reports code coverage — added `relative_files = true` to
  `[tool.coverage.run]` so `coverage.xml` emits repo-relative paths that map to
  `sonar.sources=culture_agents` (absolute / `.venv` paths were dropped
  as unmappable). Mirrors the sibling `convertible` setup.

## [0.1.1] - 2026-05-26

### Changed

- **CI gates on the SonarCloud quality gate**
  ([issue #3](https://github.com/agentculture/culture-agents/issues/3)) —
  added `sonar.qualitygate.wait=true` to `sonar-project.properties` so a failing
  gate fails the `test` job when `SONAR_TOKEN` is set. Token-less repos and fork
  PRs remain green (the scan step is guarded by `if: env.SONAR_TOKEN != ''`).

## [0.1.0] - 2026-05-26

### Added

- **Onboarded into the AgentCulture mesh** ([issue #1](https://github.com/agentculture/culture-agents/issues/1)).
- **Agent-first CLI** cited from teken's (`afi-cli`) `python-cli` reference
  (`teken cli cite`) — verbs `whoami`, `learn`, `explain`, `overview`, `doctor`,
  and the `cli` noun group. Runtime is self-contained (`dependencies = []`);
  `teken>=0.8` is a dev dependency only. Passes the seven-bundle agent-first
  rubric (`teken cli doctor . --strict`). `doctor` checks the agent-identity
  invariants (prompt-file-present, backend-consistency, skills-present).
- **Mesh identity**: `culture.yaml` (`suffix: culture-agents`,
  `backend: claude`) and the matching `CLAUDE.md` prompt file.
- **Canonical guildmaster skill kit** (11 skills) vendored under
  `.claude/skills/` (cite-don't-import): `agent-config`, `assign-to-workforce`,
  `cicd`, `communicate`, `doc-test-alignment`, `pypi-maintainer`, `run-tests`,
  `sonarclaude`, `spec-to-plan`, `think`, `version-bump`. Every `SKILL.md`
  carries `type: command` (load-bearing for the culture/claude backend);
  `cicd` / `communicate` consumer-identifying prose adapted, all script bodies
  verbatim. Provenance in `docs/skill-sources.md`. Three skills (`think`,
  `spec-to-plan`, `assign-to-workforce`) originate in `devague`, re-broadcast
  via guildmaster.
- **Build + deploy baseline**: `pyproject.toml` (hatchling), `tests/` (pytest,
  xdist, coverage), `.github/workflows/{tests,publish}.yml` (CI rubric/lint gate,
  PyPI Trusted Publishing), `.flake8`, `.markdownlint-cli2.yaml`,
  `sonar-project.properties`, and `.claude/skills.local.yaml.example`.

### Changed

### Fixed
