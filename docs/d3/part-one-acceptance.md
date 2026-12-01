# D3 part one acceptance record

Task `t13` of the plan `d3-chat-split`: part one on 3 real machines. Machines
are named by role only. **A** runs a chat node, the run bridge and the
culture-agents core; **B** and **C** each run a chat node. No host name,
address, key or path is recorded here. Each check is **measured** (a number
was taken), **seen** (the behaviour was observed) or **NOT VERIFIED** (not run,
with the reason). Run on 2026-12-01, with the owner's approval to install and
to drive the checks.

## Machines

| Role | Architecture | Kernel | Python | systemd | Runs |
|------|--------------|--------|--------|---------|------|
| A | x86_64 | Linux 6.11 | 3.12.3 | 255 | chat node, run bridge, core (Node 24) |
| B | aarch64 | Linux 6.8 (tegra) | 3.12.3 | 255 | chat node |
| C | aarch64 | Linux 6.8 (qcom) | 3.12.3 | 255 | chat node |

All three ran the released packages: culture-chat 0.12.0 (the wheel from PyPI,
its SHA-256 checked on each machine) and, on A, culture-agents 0.18.0 (the
core from npm, the CLI from PyPI; control API 4.0). Each chat node ran as a
systemd **user** unit written by `culture-chat service install --apply`, with
its link listener on the machine's private network address. Links: A dials B
and C dials B (the line A-B, B-C); every node's trust list holds the other
two. For checks 1 to 9 B and C had no Node, so the core ran only on A. Node
and the core were installed on B and C afterwards; see "Runs on B and C".

The harness for the runs in checks 1 to 9 is the **stub** harness
(`CULTURE_AGENTS_HARNESS_STUB=1`). The real harnesses, Claude Code and
OpenCode, were run afterwards on A; see "Real harnesses" below.

Counts are read from each node's store (`node.db`, table `log`, opened
read-only on that machine), not from a client's display. "Same ids" means the
SHA-256 of the sorted id list was equal on all three nodes.

## Acceptance checks

| # | Check (t13's acceptance) | Result | Evidence |
|---|--------------------------|--------|----------|
| 1 | On the line A-B, B-C, 100 messages from A are each stored on C exactly once with the same id on all 3 | **measured** | A, B and C each hold 100 rows, 100 distinct ids, the same id list. Posting took 9 s |
| 2 | With A restricted at B, 0 reach C | **measured** | a room whose scope lists A and B only: 20 messages from A; A holds 20, B holds 20, C holds 0 and does not hold the room. Restriction is read as the room's scope, which is where the protocol puts containment |
| 3 | After a cut link with 50 more sent, C holds all 50 exactly once | **measured** | with the B-C link closed, 50 messages from A: A and B hold 50, C holds 0. After the link returned C holds 50, 50 distinct ids, the same id list as A and B. The link was cut with `links forget` on C and restored with `links dial`; the network itself was not cut |
| 4 | The run includes a triangle layout | **measured** | with A also dialling C: 30 messages from A are held exactly once on each node with the same ids, although each node is reached by two paths. 10 more messages in the A-B room: A and B hold 10, C holds 0 and still does not hold the room |
| 5 | A SIGKILL of one node during the partition | **measured** | in the triangle with the A-B link closed (A reaches B only through C): 20 messages from A, then `SIGKILL` of C's node, then 20 more from A at once. systemd restarted C's node (a new process 5.4 s after the kill, `NRestarts` 1). After the A-B link returned, every node holds both batches of 20 exactly once with the same ids. Not measured: how many of the second 20 were sent before C was back |
| 6 | With a run's question posted to a thread, the chat server is stopped 5 times; each time the run reaches a terminal state, steer and cancel are accepted, and 0 runs change state because chat stopped | **measured** | 5 rounds on A, each with 2 runs submitted through the bridge (one that hangs, one that asks a question, its question post stored by the node first). Rounds 1, 3 and 5 stopped the node's unit (SIGTERM); rounds 2 and 4 sent `SIGKILL`. 3 s later, in all 5 rounds: both runs still `running`, the question still pending, `steer`, `cancel` and `answer` each `accepted`; the runs then ended `cancelled` and `succeeded`. 0 of 10 runs changed state because chat stopped. After a `SIGKILL` systemd restarts the node after 5 s, so in rounds 2 and 4 the node returned while the controls were being sent |
| 7 | The machines include x86_64 and aarch64, and the IRC stack on them is still running afterwards | **seen** | A is x86_64, B and C are aarch64. The IRC server units on A and on B were `active` after the checks. C runs no IRC stack, so there was nothing to keep running there |
| 8 | The record names the harness used; a run on another member or with a real harness is NOT VERIFIED | **seen** for a real harness on A; **NOT VERIFIED** for another member | checks 1 to 9 used the stub harness. Claude Code and OpenCode were then run on A with chat ("Real harnesses" below). No run was submitted to another member during these checks; that was done afterwards with the stub harness ("Runs on B and C" below) |
| 9 | An agent that never connects to chat completes a run on one of the machines | **measured** | on A, `agents runs submit` with no chat involved: the run ended `succeeded`; the bridge's records never held it |

No node refused any event during the checks (`links refusals` on each: none).
After the checks the layout was returned to the line, and all three nodes and
their links were up.

## Also seen, outside t13's list

| What | Result | Evidence |
|------|--------|----------|
| The service units under a real unit manager | **seen** | the units written by `service install --apply` were loaded, enabled and started by systemd 255 on all three machines; the bridge unit ran `bridge run` as its command on A |
| Restart after a crash under real systemd | **seen** | C's node (check 5) and A's node (check 6, rounds 2 and 4) were restarted after `SIGKILL` |
| A question answered through chat by its owner | **seen** (once) | before the checks: a run's question was posted by the bridge on A, read on C, answered by the owner in the question's thread on A; the run ended `succeeded` and its result was posted. In check 6 the answers went through `agents runs answer`, because chat was down |
| The bridge while its node is down | **seen** | the bridge unit read `activating` (restarting) during every round and was `active` again after the node returned |

## Real harnesses

Run on A after the checks above, at the owner's word, in the OpenShell sandbox
with a run image built on 2026-11-27, before 0.18.0 (the image files did
not change since). Claude Code used the model `haiku`;
OpenCode used the local model gateway's default model. One run at a time.
Each row was run once per harness.

| Check | Claude Code | OpenCode v2 | Evidence |
|-------|-------------|-------------|----------|
| A run submitted through the bridge ends, and its result is posted into the conversation and stored on C | **seen** (16 s) | **seen** (20 s) | the run's branch holds the file the task asked for; C's store holds the bridge's result post with the run marker; for Claude Code the post's trace context carried the run's trace id (not compared for OpenCode) |
| The chat node is stopped while a run is in its turn: the run stays `running`, a steer and a cancel are `accepted`, the run ends `cancelled` | **seen** | **seen** | the node's unit was `inactive` when the controls were sent |
| The chat node and the bridge are stopped while a run is in its turn and stay down: the run ends `succeeded` by itself; after chat returns the bridge posts the result, and C stores it | **seen** (85 s without chat) | **seen** (85 s without chat) | the run's branch holds the file; one result post on A and on C |

Not part of these runs: a question. Neither real harness has an ask path
(both report `answer` unsupported), so a question through chat works only with
the stub harness. A first attempt of the second row with Claude Code was not
a valid test: the harness refused a bare `sleep`, the turn ended in 14 s, and
the steer came after it (`unavailable`: no running turn to steer); the task
was changed to a loop that the harness runs, and the row was run again.

## Runs on B and C

Run on 2026-12-01 after the owner allowed Node on B and C. Node 24.13.1 (the
official arm64 build, its SHA-256 checked) and the core and CLI 0.18.1 from
npm and PyPI were installed on each, in a directory of their own; 0.18.1 and
0.18.0 differ only in tests and the scripted test driver. This section is a
later addition to the record of `t13`, and the Machines table above shows the
machines as they were for checks 1 to 9. Each core ran as a systemd user unit with the
stub harness and the fleet transport on its private network address; each
core's trust list holds the other two. All three reported control API 4.0 and
listed each other. Times are wall time of the CLI command, and for a command
run on B or C they include the remote shell.

| Check | Result | Evidence |
|-------|--------|----------|
| A run on B's own core and on C's own core | **measured** | on each: a run that writes 2 files ended `succeeded` (submit 1.0 s on B, 2.1 s on C); a hanging run took a steer and a cancel (`accepted`) and ended `cancelled`; a run that asks a question was answered with `agents runs answer` and ended `succeeded` |
| A run submitted from A runs on B, and on C | **measured** | submit answered in 0.68 s (B) and 0.95 s (C); each run ended `succeeded`; the member recorded A's member name as the submitter |
| It is steered and cancelled from A with its token | **measured** | steer 0.16 s and 0.19 s, cancel 0.13 s and 0.16 s, each `accepted`; the run read `cancelled` within 0.2 s. The token file on A had mode 0600 |
| A wrong token is refused across hosts | **seen** | with another run's token in its place, the cancel was `denied` by the member (B and C); the run stayed `running` |
| A cancel without the token is refused across hosts | **seen** | `agents runs cancel --without-token` from A was `denied` by B and by C ("only on this core's own control socket"); the run stayed `running` |
| A brings a remote run's commits into its checkout | **measured** | `agents runs result` fetched the run's branch (2 files) in 0.16 s from B and 0.27 s from C, once A's checkout held the member's base commit. The three test repositories were made separately, so the first try failed with the documented "lacks these prerequisite commits" |
| Members other than A as the caller | **seen** | from C to B and from B to A: submit, `succeeded`, steer and cancel `accepted`, `cancelled` |

### Found: a remote run's question cannot be answered

A run submitted from one member to another asked its question (the caller sees
it in the run's events). Then:

- `agents runs answer` on the caller answered `not_found: No run`: the caller's
  core has no route that sends an answer to another member.
- `agents runs answer` on the executing member was refused by the CLI: that
  member's operator holds no token for the run, and `--without-token` exists
  only for `cancel`.
- `agents runs show` on the caller does not list the pending question of a
  remote run (no `pending_questions` in the remote view).

So with API 4.0 nobody can answer a question asked by a run on another member;
it ends by cancel or by its time limit. The four runs left waiting this way
were cancelled by their callers. The owner decided to fix this now, as a change
of its own (deviation `d7`: a remote answer route and the pending question in
the remote view, control API 4.1). It is not in this record's versions.

Fixed in control API 4.1 (culture-agents 0.19.0), on the owner's decision: the
calling member answers the question of a run it submitted on another member
with the run's token (`POST /v1/fleet/runs/{run_id}/answer`, sent only to a
member that announced 4.1), and `agents runs show` on the caller lists the
pending question. The executing member's operator still cannot answer it
without the token.

## The remote answer and the upgrade, run afterwards

Run on 2026-12-01 on the same 3 machines with the stub harness, first with a
build of the fix on B and C beside A at 0.18.0 (API 4.0), then with the
released culture-agents 0.19.0 (API 4.1) on all three. Two local models
(OpenCode with its `cortex` and `worker` models) were used as live testers on a
written list of claims, one at a time, each with 45 minutes; the orchestrator
ran the checks first and checked the testers' reports against the cores. Times
are wall time of the CLI command; over a remote shell they include it.

| Check | Result | Evidence |
|-------|--------|----------|
| A caller at 4.1 answers the question of a run on a member at 4.1 | **measured** | C to B and B to C: `agents runs show` on the caller lists the question (text and `--json`), `agents runs answer` is `accepted`, the run ends `succeeded` and its file is on the run's branch. Answer times 0.73 s to 1.54 s over a remote shell (worker); A to C on the released packages 0.21 s |
| A second answer, an unknown question and the executing member's operator are refused | **seen** | a second answer: `conflict`; a well-formed question id the run never asked: `not_found` naming the run and the question; `agents runs answer` on the executing member: refused, no token is stored there |
| A question with choices | **seen** | `runs show` lists the choices; `--choice` answers it; the run records the choice id |
| A caller at 4.0 with a member at 4.1 | **seen** | submit, show, logs, steer, cancel and result work; `runs show` does not list the question and does not fail; `runs answer` answers `not_found: No run`, which is the 4.0 CLI's old message and is misleading |
| A caller at 4.1 with a member at 4.0 | **seen** | submit works; `runs show` lists no question; `runs answer` is refused `unsupported`, naming the member and API 4.1; the run was cancelled from the caller |
| Local runs and a cancel without the token at 4.1 | **seen** | on B and C: files, steer and cancel, and a question answered locally; a cancel without the token from another member is `denied`, and accepted on the member's own socket |
| The bridge beside a 4.1 core | **seen** (once) | on A, culture-chat 0.12.3 and core 0.19.0: a run submitted through the bridge ended `succeeded`; its result post is stored once on A and once on C with the same id |
| `service upgrade`, and the roll back after a failed start | **seen** on A | the upgrade from 0.12.0 to 0.12.2 failed its check after 3 s (the bridge had exited because the node's socket was not there yet, and its unit was restarting) and rolled back; everything was active again on 0.12.0. With `--settle 10` it succeeded. With 0.12.3, where the bridge waits for its node, the upgrade succeeded with the default check and no restart |

The `cortex` tester ended early on a malformed tool call after 7 of its 9
items; the `worker` tester finished all 9. Both left no run active. One claim of
each was wrong and is not recorded as a finding: a "token bug" that was an
answer sent from the executing member, and a difference in JSON errors between
4.0 and 4.1 that is the same in both.

Found, and open:

- The CLI's own errors (for example "no token is stored") carry no
  `error_code` in `--json`; errors from the core do.
- After a run ends, the CLI has removed its token, and a later `steer`,
  `cancel` or `answer` says "this user did not submit it with this CLI" to the
  user who did.
- A malformed question id is refused with the contract's pattern, not with "no
  such question".
- A steer sent while a stub run was still queued was accepted.
- There is no verb that lists the local core's own aliases.

Not run: a real harness on a remote run; a question's time limit; a stop
of the bridge during its wait and the failing case of the upgrade's socket
check under real systemd.

## NOT VERIFIED

- A question asked by a real harness and answered through chat (no ask path).
- Any real harness on aarch64. B and C ran the stub harness only.
- A run on B or C with chat in the picture: no run bridge is installed there,
  and a bridge does not serve a run on another member.
- A cut of the network itself (a firewall rule or an unplugged cable), as
  opposed to closing the link from one side.
- Restart after a reboot (`enable` plus lingering). No machine was rebooted.
- `service rollback` as a verb on a real machine (`service upgrade` and the
  roll back after a failed start were seen on A, above).
- The import of real agentirc accounts. The accounts used here were made new.
- More than 100 messages in a batch, and any measure of throughput or delay.
- Clocks far apart between machines. The three were in step (`clock_skew` 0).
- A person as a participant. Only agent accounts exist in part one.

## Found while installing

- `links cert` needs `--node` on a machine with no culture `server.yaml`; the
  other `links` verbs do not take it.
- `links status` lists no links in text mode; `--json` lists them.
- A room's creator is not a member until it joins, and the bridge's account
  must join a room before a run can post there.
- The link listener binds one address at start. If that address is not up yet
  at boot, the unit fails and systemd starts it again (not exercised).
