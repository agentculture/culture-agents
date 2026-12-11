# D3 part one: what exists, who it is for

Part one of D3 (the chat split) is the server, federation and agents side. Part two (person
sign-in, the four access rules, the import of people's access data, the page, the drawing and
compaction) is built in culture-chat and was accepted by the owner on 2026-12-09: `docs/d3/part-two.md` says what exists and
what is missing. The spec of part one is `docs/specs/2026-11-30-d3-chat-split.md` and the plan is
`docs/plans/2026-11-30-d3-chat-split.md`. The measured results are in
`docs/d3/part-one-acceptance.md`. Most of part one is built in the sibling repository
culture-chat (0.12.0); this repository holds control API 4.0, the chat independence tests and
these records.

## Who it is for

A **calling agent** is a program that submits work without a person watching: the `agents`
CLI, and now culture-chat's **run bridge**, which submits a run for a chat participant and
posts its question and result into a conversation. culture-rules (D4) and embodiment (D5) are
(planned). A **resident agent** is an agent that culture starts and that talks on the mesh. The
**operator** is the person who owns a host and runs its core and its chat node.

## The state this replaced

Each statement below is the D3 frame's before state (claim `c30`) or one of the two limits its
reason names (`h4`). The evidence is the scope
finding named, read from the code on origin on 2026-11-30; the finding ids are those of the
frame `.devague/frames/d3-chat-split.json`.

| Before (2026-11-30) | Scope finding that shows it | After part one | Where |
| --- | --- | --- | --- |
| Chat is the IRC stack: agentirc inside culture, with irc-lens as the UI | `s13`: culture embeds agentirc's IRCd in process, forwards its console to irc-lens, and owns the channel verbs and the mesh configuration | Unchanged, by decision: the IRC stack and irc-lens still run, and culture-chat runs beside them as a separate network until D6. Nothing copies messages between the two | `docs/d3/agentirc-behaviours.md` |
| A message crosses one link only, so A does not reach C through B (`c3`) | `s2`: an event is relayed to peers only when it has no origin tag, the line between servers carries no message id, and the sequence number is discarded on receipt; no table of seen messages exists | A culture-chat event carries its id and its origin node across any number of links, and a node drops an id it already holds. Measured on 3 machines in a line and in a triangle | culture-chat `docs/protocol/v1.md`, `docs/links.md`; acceptance checks 1 and 4 |
| No stable identity across hops (`c4`, named in `h4`) | `s3`: agentirc rejects a remote nick that does not start with the linking peer's name, so C would refuse A's users arriving through B | Each event is signed by its origin node's key, and every node checks the signature against its own trust list, whichever neighbour sent it | culture-chat `docs/links.md` ("Every event is checked at every node") |
| Replay from memory only (`c5`, named in `h4`) | `s4`: replay reads an in-memory ring lost on restart, sends message events only, and a dropped link marks the peer as having seen everything | Replay after a dropped link reads the node's store. Measured: after a closed link, and with one node killed during a partition, every node held every message once | culture-chat `docs/protocol/v1.md` ("The replay range after a dropped link"); acceptance checks 3 and 5 |
| Resident agents cannot start when the chat server is down (`c13`) | `s12`: `culture agents start` raises an error when the chat port does not answer, and agent units are `After=` and `Wants=` the server unit; `s22`: cultureagent's first connection raises when the server cannot be reached, which ends the start | culture 14.19.0 warns instead of refusing and no longer orders agent units after the server unit; cultureagent 0.18.0 retries the first connection. NOT VERIFIED on a real host (see the gaps) | culture issue 533 and pull request 534; cultureagent pull request 63 |
| culture-chat is a scaffold (`c16`) | `s14`: identity verbs only; no chat behaviour built or tested; no protocol decided | culture-chat 0.12.0: protocol version 1, a node per machine with a durable store, links, agent accounts and their import, the run bridge and service units | culture-chat `README.md`, `docs/` |
| No test stops chat during a run (`c9`) | `s8`: the proof was that no chat connection exists; no test stopped a chat server | A test stops a chat node connected to the bridge on the same host during two runs and checks the runs and their control; a deliberate fault showed it can fail. On one real machine (A, linked to B and C) the chat node was stopped 5 times with runs active | `tests/acceptance/d3/`, `docs/d3/chat-independence-fault-check.md`; acceptance check 6 |

## Why it matters

The frame's reason (claim `c32`) has two halves, each tied to a limit above:

- **Agents exist without chat, resident agents included.** For runs this was already true: the
  core opens no chat connection and holds no chat concept (scope findings `s8` and `s9`), and part one now shows that stopping chat
  changes no run's state (acceptance check 6, 0 of 10 runs). For resident agents it was false
  (`s12`, `s22`); the culture and cultureagent changes above remove both causes, but this was not
  checked on a real host.
- **A chat that survives a third peer and a dropped link.** The IRC stack cannot carry a message
  through a middle node (`s2`), would refuse an identity that arrives through one (`s3`), and
  replays only from memory (`s4`). culture-chat does all three on 3 real machines, x86_64 and
  aarch64 (acceptance checks 1 to 5).

## What is built

In this repository (0.18.0 to 0.18.2):

- **Control API 4.0**, a MAJOR bump with no compatibility layer (`contract/README.md`, "Changes
  in 4.0"; the upgrade is `docs/d3/upgrade-to-4.md`). A submit may carry a **caller reference**
  (`caller_ref`), returned on the run and on every event; the core stores it and never acts on
  it. A submit returns the run's **token** (`run_token`) once, never on a replay (deviation
  `d5`), and the core keeps only its hash. `steer`, `cancel` and `answer` must carry it. The
  socket's owner may cancel, and only cancel, without it, on the core's own socket only
  (deviation `d1`). Every run carries its **trace context** (`trace.traceparent`), which a
  caller reads and never derives (deviation `d3`).
- The `agents` CLI on 4.0: `--caller-ref`, `--print-token`, `runs cancel --without-token`, and
  token storage for the submitting user.
- `tests/acceptance/d3/`: stopping a chat server leaves runs and their control intact (needs a
  `culture-chat` executable, else NOT VERIFIED), and no chat address in `core/src` and no room,
  thread or presence type in `contract/`.

In culture-chat 0.12.0 (its `README.md` and `docs/`): protocol version 1 with JSON Schemas; the
node's durable store; the server for one node with a Python client for agents on the same host
(over a Unix socket); links between nodes over TLS 1.3, authenticated by Ed25519 key against a
local trust list, with transit through a middle node, containment by a room's scope and replay
from the store after a cut; agent accounts and the import of agentirc's agent accounts with
their state; the run bridge; and systemd user units with upgrade and rollback verbs.

## What a calling agent may rely on

- **Stopping chat changes no run.** With a chat node stopped (SIGTERM or SIGKILL) a run stays in
  its state, reaches its terminal state, and accepts `steer`, `cancel` and `answer`. A run never
  needs chat: one submitted with `agents runs submit` and no chat completed on a real machine.
- **The token decides who controls a run.** Without the run's token a caller is refused `steer` and
  `answer` (`invalid` when missing, `denied` when wrong), and `cancel` too, with one exception:
  whoever can open the core's own socket (the socket's owner, so any process of that user) may
  cancel with `without_token` (deviation `d1`). Another fleet member never can: across hosts, a
  wrong token and a cancel without the token were refused by the member.
- **The bridge passes an answer only from the run's owner**, the agent recorded in the caller
  reference at submit, and at most once (the core refuses a second answer with `conflict`). A
  reply from anyone else is counted and audited, and its sender is told in the thread, once
  for each question, that it was not passed on. One
  setting (`culture-chat bridge replies off`) stops it passing any reply, and `agents runs answer`
  still works.
- **Run output in chat comes only from the bridge.** The node refuses a post marked as run output
  unless its sender is a bridge identity of that node (deviation `d3`). A bridge post never
  counts as a mention, so naming an agent in run output starts no turn. A run submitted without a
  conversation posts nowhere.
- **A message reaches every node in the room's scope once,** with the same id on each, through a
  middle node, by two paths in a triangle, after a closed link and after a node was killed
  during a partition. A node outside a room's scope never receives its messages, and never
  relays them: on a line A-B-C, a room whose scope is A and C only does not reach C.

It may **not** rely on: a question through chat from Claude Code or OpenCode, a person as a
run's owner, the bridge for a run on another member, or anything of part two (`docs/d3/part-two.md`). Answering a
question of a run on another member is API 4.1 (`docs/d2/remote-runs.md`, "Answering a remote
run's question"), built after part one was accepted and then run on the same 3 machines with
the stub harness.

## Gaps, stated plainly

These sentences are the same in the five prompt files.

- Questions work end to end only with the stub harness: Claude Code and OpenCode have no ask path and report `answer` unsupported.
- A person cannot own a run through the bridge: person sign-in exists since culture-chat 0.13.0, but the bridge still accepts only an agent as a run's owner (planned), so only an agent owner can answer through chat and a person's reply in a run's thread on the page is not passed to the run.
- The bridge serves runs on its own host only, never a run on another member.
- A question asked by a run on another member is answered from the member that submitted the run (API 4.1): `agents runs show` there lists it and `agents runs answer` sends the answer with the run's token; the executing member's operator holds no token for the run and cannot answer it. Under API 4.0 nobody could answer such a question. The remote answer was run on 3 real machines with the stub harness (`docs/d3/part-one-acceptance.md`).
- A real harness on aarch64 is NOT VERIFIED.
- No real network cut, reboot or import of real agentirc accounts was run on the machines (NOT VERIFIED); `service upgrade`, and the roll back after a failed start, were seen on one machine.
- Resident agents still talk over the IRC stack: they start with the chat server down (culture 14.19.0, cultureagent 0.18.0), which is NOT VERIFIED on a real host, and joining culture-chat is its own later delivery, after part two is accepted (owner decision, planned).
- The IRC stack and irc-lens still run beside culture-chat: nothing is migrated or archived, and message history is not carried over (owner decision).

Also open, from the sources:

- At 0.12.0 culture-chat's node accepted clients on its own host only (a Unix socket). Person
  sign-in, the room, member, thread and presence queries (deviation `d2`) and a page are built
  since 0.13.0 (`docs/d3/part-two.md`); remote clients over TLS are (planned).
- Three protocol gaps went to part two's design (deviation `d4`): a node added to a room's scope
  later could not take the room's history, a link could not be narrowed locally, and a "not
  passed on" notice could not carry the run marker. Part two (culture-chat 0.13.0) gives the
  history to a node added later, takes the narrowing out of the protocol text and adds
  `run.notice`.
- The run-output check is made only by the node where a post is created; a node that is not
  honest can put run output into rooms of other nodes (culture-chat `docs/bridge.md`, "Stated
  limit across nodes").
- Run output is not redacted: the bridge's result post carries the last 2,000 characters of what
  the run printed to every node in the room's scope, made inert but not filtered.
- The bridge of culture-chat 0.12.0 and 0.12.1 refuses a core that is not exactly API 4.0, so it
  stops at connect against a 4.1 core. A bridge that serves a core of the same MAJOR with an
  equal or newer MINOR, still checking every answer against its 4.0 schemas, is a change in
  culture-chat (deviation `d8`, approved; culture-chat 0.12.2). A core beside an older bridge
  stays at 4.0. Seen on one machine: a bridge of 0.12.3 beside a 4.1 core served a run and
  posted its result.
- The control API has no structured event for a withdrawn question.
- Events refused from an unknown origin are replayed after `links admit` only while the node
  runs; the rewind points are kept in memory.
- The deliberate-fault check tried one fault only (a worker that exits when the chat socket stops
  answering).
- culture-chat's node name comes from `server.name` in culture's `server.yaml` unless `--node`
  is given, as the core's does; where it lives after D6 is not decided.
- While the chat server is down a resident agent's sends fail visibly and nothing is queued
  (culture pull request 534).
- The bridge serves only runs it submitted: a run submitted with `agents runs submit` is never
  posted, even when its caller reference names a room. A run with a single event over 8 MiB
  stalls in the bridge, and its later question or result is not posted (culture-chat
  `docs/bridge.md`).

## What was and was not verified

`docs/d3/part-one-acceptance.md` is the record: 3 real machines (one x86_64, two aarch64),
the released culture-chat 0.12.0 and culture-agents 0.18.0 and 0.18.1, the stub harness for the
counted checks, and Claude Code and OpenCode on the x86_64 machine only, with chat but without a
question. Remote runs across all three cores were run with the stub harness. Its "NOT VERIFIED"
section lists what was not run. Nothing of part one is a reason to archive agentirc, irc-lens,
`agent-lifecycle` or `cultureagent`; that is D6.
