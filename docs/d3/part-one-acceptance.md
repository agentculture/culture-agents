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
two. B and C have no Node, so the core ran only on A.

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
| 8 | The record names the harness used; a run on another member or with a real harness is NOT VERIFIED | **seen** for a real harness on A; **NOT VERIFIED** for another member | checks 1 to 9 used the stub harness. Claude Code and OpenCode were then run on A with chat ("Real harnesses" below). No run was submitted to another member: the core ran on A only |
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

## NOT VERIFIED

- A question asked by a real harness and answered through chat (no ask path).
- Any real harness on aarch64, and any run on B or C.
- A run on another member with chat in the picture.
- A cut of the network itself (a firewall rule or an unplugged cable), as
  opposed to closing the link from one side.
- Restart after a reboot (`enable` plus lingering). No machine was rebooted.
- `service upgrade` and `service rollback` on a real machine.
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
