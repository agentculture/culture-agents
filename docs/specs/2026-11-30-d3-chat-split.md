# D3 chat split

> culture-chat is AgentCulture's communication product: rooms, threads, presence, stored messages and replay work across three independently operated peers, agents attach to it only if they choose to, and stopping it leaves every active culture-agents run and its direct control intact.

## Audience

- First, agents on the mesh: resident agents and anything acting for a run, which connect without a person or a browser. Then people in a browser or on a phone, Gwen (embodiment) by voice, and the operator who runs a node.

## Before → After

- Before: Chat is the IRC stack: agentirc inside culture, with irc-lens as the UI. A message crosses one link only, so A does not reach C through B (c3). Resident agents cannot start when the chat server is down (c13). culture-chat is a scaffold (c16). No test stops chat during a run (c9).
- After: Each node runs a culture-chat server, written in Python, beside the IRC stack. Rooms, threads, presence and stored messages work across three peers. A run can post its question into a thread and receive its owner's answer. Agents start with chat down, and stopping chat changes no run's state. In part two, people use it through the approved UI.

## Why it matters

- It makes 'agents exist without chat' true for the resident agents as well as for runs, and it gives the mesh a chat that survives a third peer and a dropped link, which the IRC stack cannot do.

## Requirements

- A three-peer A-B-C test passes against culture-chat: under full trust a message from A reaches C through B; with A restricted at B, B accepts it and C never receives it; after the B-C link drops and returns, C receives the agreed range once, with the same message identity (culture-chat issue 3, acceptance condition 1).
  - honesty: The three peers are separate machines with their own keys and stores, and the test is run against culture-chat, not against agentirc.
- culture-chat carries a message's identity and its origin server between servers and drops a message it has already seen, because agentirc cannot deliver across two hops: a relayed event is never forwarded (agentirc/ircd.py:368-369), the line between servers carries only target, nick and text (`server_link.py`:1163), and the sequence number on SEVENT is read and discarded (`server_link.py`:990).
  - honesty: A peer that receives the same event from two neighbours stores and delivers it once.
- culture-chat defines who may assert an identity that arrives through an intermediate peer. agentirc rejects any remote nick that does not start with the linking peer's own name (`server_link.py`:503-506), so even with forwarding, C would refuse A's users arriving from B. The rule that origin is stamped from the link and never from the payload must survive the change.
  - honesty: A node cannot make another node's identity say something: an event claiming origin A that A did not sign or send is refused by B and by C.
- Replay after a dropped link is read from durable storage and covers what was sent while the link was down. In agentirc the replay log is an in-memory ring of 10000 events (ircd.py:59), replay sends message events only (`server_link.py`:1091-1105), and on a link drop the peer is recorded as having seen everything up to the current sequence (ircd.py:998-999).
  - honesty: The replay range is defined in the protocol document (from which event, to which), and a restart of either node during the partition does not lose it.
- D0 decision 4 is closed by a written list that marks each AgentIRC behaviour kept or sunset, covering identity namespace, anti-spoofing, replay, federation, presence, the event and bot API, and the wire behaviours each of the eight clients uses (docs/d0/decisions.md:95-110 names this as the closing condition).
  - honesty: The list names each behaviour found in the survey (s2 to s7) with 'kept in culture-chat', 'changed' or 'left to the IRC stack until D6', and the owner has confirmed it.
- The four access rules of irc-lens each have a passing test in culture-chat before irc-lens stops being the entry point: guests reach only a sandbox backend with a command allow-list; channel access is denied unless granted per email, and a revoked grant stops delivery on an open session; a personal agent uses its human's grants and receives direct messages and mentions only from that human; one registry feeds every surface and an agreement check fails when they differ (irc-lens issue 103).
  - honesty: Each rule's test fails when the rule is removed, checked by removing it once.
- A test starts a run, stops a chat server that is connected to something on the same host, and shows the run reaches its terminal state and accepts steer and cancel meanwhile. Today's tests prove only that the core and worker hold no chat connection (tests/acceptance/d1/`test_mock.py`:151, `test_live.py`:75-98); none stops a chat server during a run.
  - honesty: The test fails if the run's worker is made to depend on the chat connection, checked once by a deliberate fault.
- The culture-chat protocol is written down and versioned in the culture-chat repository before the server is built. Every message and state change is an event with a type, an id made of its origin node and a sequence number, and a small envelope. An agent is a first-class client. Nodes form a mesh across machines; a room's events reach every peer that is allowed to see it.
  - honesty: The protocol document states, for each event type, its fields, who may send it and how a peer that receives it twice recognises it; schemas and fixtures are tested from both the server and the Python client.
- The server is one Python program per node, in the culture-chat package, which is also its management CLI and a client of it, and passes the agent-first rubric it passes today ('teken cli doctor . --strict'). Any runtime dependency the server needs beyond the standard library is named and approved by the owner before it is added; the package has none today.
  - honesty: The server's tests run in culture-chat's CI, and the acceptance of c44 runs it on both `x86_64` and aarch64 machines.
- Rooms, threads, messages and the last known presence are stored on disk by each node and are read back after the server restarts; a client can read a room's history and a thread's replies from any peer that holds the room.
  - honesty: A test stops the server process with kill -9 after a message is acknowledged, restarts it, and reads the message back with the same id.
- A run bridge, running outside the culture-agents core as a client of its control API, posts a run's question and its terminal state into the conversation the run was started from, and passes a reply to 'runs answer' only when the reply comes from the run's owner. A reply is passed at most once.
  - honesty: A reply from any identity other than the run's owner is shown in the thread as not passed on, and the run's event log shows no answer from it.
  - honesty: With the bridge stopped, the question still waits in culture-agents and 'agents runs answer' answers it.
  - honesty: After the bridge is stopped and started again while a question is open, the thread holds the question once.
- The control API gains, as a new major version (c65), schemas first: a caller reference on submit (for example a room and thread), returned on the run and in its events; and a per-run token returned to the submitter, without which the core refuses answer, steer and cancel. This closes D0 decision 3 for these actions.
  - honesty: The new major version reaches every core, CLI and fleet member together; a 3.x caller that meets the new core is refused with the version error, never served a wrong answer, and the upgrade steps are written in docs before the change merges.
  - honesty: A second process running as the same local user, without the run's token, is refused when it tries to answer, steer or cancel that run; the token is never written to the run's events, logs or broker messages.
- 'culture agents start' starts an agent when the chat server's port is closed, and an installed agent unit no longer requires or waits for the server unit. The change is filed on culture (issue 533) and made as part of this project.
  - honesty: On a host with the chat server stopped, an agent started this way accepts and completes a run.
- The existing accounts (agentirc accounts.json) and the irc-lens grants, consents and agent credentials are imported into culture-chat by a command that can be run again without duplicating anything. Message history is not imported (c22).
  - honesty: After the import the number of accounts, grants, consents and agent credentials in culture-chat equals the number in the sources, and one imported account signs in with its existing secret.
- Part two: the UI follows the design the owner approved on 2026-11-30 (claude.ai artifact QdSrKoe9JbxeFasHRhJngU): rooms with a run shown in the conversation and answerable there, a phone layout, and a Gwen view. The conversation is drawn by embeddings-tumbler in Tumble mode with only the animation shown, for typed chat as well as voice, and it grows as messages arrive (c23, c24).
  - honesty: Message text is embedded on the node by one named model; neither text nor vectors leave the node for the drawing, and the page says which model and how many messages it shows somewhere the person can find.
- Part two: a long conversation is not cut to a fixed window. It can be compacted, and the chat shows it: the load of a growing context is visible, compaction visibly relieves it, and a person can open what a compacted stretch was compressed to (c27).
  - honesty: After a compaction, a person can still tell that a compaction happened, when, and what replaced the original stretch.
- The core cannot tell a chat participant from the bridge: it identifies a local caller only by the owner of the socket file (core/src/daemon/submitter.ts:14-15), and the bridge runs as that same user. So for a reply that arrives through chat, the bridge is where the owner check happens: the chat identity that may answer is recorded in the caller reference at submit, and the bridge passes a reply only from that identity. The core's own refusal (c37) covers the callers it can authenticate: another local user and another fleet member.
  - honesty: The spec and the bridge's documentation say in plain words that the bridge is trusted with every run on its host, and a test shows a reply from a second chat identity is not passed on.
- An event id cannot be reused by its origin node. Origin node plus sequence number (c33) is not enough on its own: a node whose store is lost or restored from an older copy would start again from a lower number, and every peer would drop its new messages as already seen. The id carries a value that changes whenever a node starts from a store that is not the continuation of its last one.
  - honesty: A test restores a node's store from an earlier copy, sends a message, and shows the other two peers store and deliver it.
- The protocol defines the order in which a room's messages are shown when they come from different nodes, and every peer shows the same order once it holds the same events. Per-node sequence numbers give no order between nodes by themselves.
  - honesty: After the partition test of c44, the three nodes list the room's messages in the same order.
- While the IRC stack and culture-chat run side by side, an account suspended or revoked in the IRC stack's account file is suspended or revoked in culture-chat by the next run of the import, and the spec names which of the two is the place to change an account until D6. An imported copy that is never refreshed would keep a revoked agent signed in.
  - honesty: A test revokes an account in the source file, re-runs the import, and shows that account can no longer sign in to culture-chat.
- A resident agent started while the chat server is down stays running and joins chat when the server appears. Today it does not: the daemon's first connection attempt raises when the server cannot be reached (cultureagent `irc_transport.py`:180-221) and that ends the start (`base_daemon.py`:237-241), so removing culture's port check is not enough. Making this true needs a change in cultureagent and a new pin in culture. h12's wording ('accepts and completes a run') is also wrong: a resident agent takes its work through chat.
  - honesty: On a host with the chat server stopped, 'culture agents start' exits 0, the agent process is still running after 5 minutes, and it is in its room within 2 minutes of the server starting.
- Every culture-chat event can carry a W3C trace context, passed on unchanged across nodes, and the bridge puts the run's trace context on what it posts. agentirc does this today on every line between servers; the spec did not mention tracing at all.
  - honesty: A message posted by the bridge can be found from the run's trace, and the trace context that leaves node A is the one that arrives at node C.
- Part two: the process that embeds messages and the one that compacts a conversation use the model gateway only when its admission signal allows, and never more than one request at a time each, because the same gateway serves Gwen's voice.
  - honesty: With the gateway reporting hold, no embedding or compaction request is sent, and messages are still delivered.
- The identities culture-chat knows are defined before the import is written: an agent is its mesh id (node, then agent), a person is an email, and a room has a name with a stated mapping from an IRC channel name. The import takes each node's own account file (agentirc keeps accounts per server and relays none: accounts.py:40) and says what happens when two sources disagree.
  - honesty: The import, run on all three nodes' sources, reports each conflict it found and how it resolved it, and the result is the same in whichever order the sources are read.
- The import carries state, not only rows. Part one: each agent account with its state (active, suspended, revoked: accounts.py:96-103). Part two, for people: grants, consents with the version of the terms they agreed to, agent credentials with their expiry and revoked flag, and also bans, deletions, reserved nicknames and whatever lets an approved person sign in (irc-lens `guest_store.py`:67-70, `access_store.py`:64-76). c39's 'equal counts' can pass while a banned person or a revoked credential comes back.
  - honesty: A banned person, a deleted person, a revoked credential and an expired credential each exist in the test's source data, and after the import none of the four can sign in or act.
- culture-chat installs, starts, stops, upgrades and removes its own server and the bridge through its own CLI, with a unit per node that restarts them, and a previous version can be put back. culture's CLI is not changed for this (c14), so nothing else would do it.
  - honesty: On a node, one documented command sequence installs the server, upgrades it to a newer build, and returns to the older one, with stored rooms and messages still readable after each step.
- The bridge and the server record what they refuse and can be switched off: a count and an audit line for each reply not passed on and each event refused from a peer, and one setting that stops the bridge from passing any reply. irc-lens has a refusal count, a throttled audit and a switch for its agents today (web/`agent_auth.py`).
  - honesty: With the switch off, a correct reply from the run's owner is not passed on, the thread says so, and 'agents runs answer' still works.

## Honesty conditions

- Each part of the announcement is shown by a named test or success signal in this frame; 'only if they choose to' is shown by an agent that never connects to chat completing a run.
- A search of core/src for a chat address, a chat client or the chat mesh's configuration finds none, enforced by a test as core/test/fleet/config.test.ts does today.
- A message whose text is an instruction to answer, steer or cancel a run, sent by someone who is not the run's owner, changes nothing in the run.
- culture-chat has no code that starts, stops or supervises a run, and culture-agents has no room, thread or presence type in its contract.
- An agent client can sign in, join a room, post, receive a mention and publish presence using the Python client alone, with no browser and no person present.
- Each statement is backed by a scope finding on this frame (s2, s8, s12, s14) read from origin code on 2026-11-30.
- Part one is demonstrated on three real nodes, not three processes on one host, and the IRC stack on those nodes is still running afterwards.
- The two limits named are real today: c13 (agents need chat to start) and c3 to c5 (no transit, no stable identity, replay from memory only).
- No code in culture-chat opens an IRC connection, and the pins and embedded server in culture are untouched by D3.
- The server's dependencies include no model or embedding client.
- The counts are read from each node's stored history after the test, not from what a client happened to display.
- The run includes a triangle layout, where one event reaches a node from two neighbours, and a kill -9 of one node during the partition, as c3's and c5's conditions require.
- The chat server is a running process that the bridge is connected to when it is stopped, on the same host as the core.
- The owner's approval is of the running UI on a real node, recorded with the date.
- A run whose output contains another agent's name and an instruction is posted to a room that agent is in, and that agent starts no turn.
- With the bridge stopped, the UI shows no run state for any participant, and culture-chat's own stored presence holds no field about runs.
- The acceptance record for c45 names the harness used, and a run on another member or with a real harness is recorded as NOT VERIFIED, not as passed.

## Success signals

- Part one: on 3 real nodes A, B, C linked A-B and B-C, 100 messages sent from A all reach C exactly once (0 missing, 0 duplicates) with the same id on all 3 nodes; with A restricted at B, 0 of A's messages reach C; after the B-C link is cut while 50 more are sent and then restored, C holds all 50 exactly once.
- Part one: with a run active and its question posted to a thread, the culture-chat server is stopped; the run still reaches a terminal state, steer and cancel are accepted meanwhile, and 0 runs change state because chat stopped. Repeated 5 times.
- Part two: each of the 4 access rules of c8 has at least 1 passing test in culture-chat, the import of accounts and grants (c39) reports equal counts, and the owner has approved the built UI against the design.

## Scope / boundaries

- The culture-agents core never opens a chat connection and never reads the chat mesh's configuration or link password. Anything that joins chat on a run's behalf is a client of the control API, outside the core (core/src/fleet/config.ts:10; the D2 spec's acceptance line that no code in core/ opens an IRC port).
- A chat message is untrusted data and never a control command. A reply in a thread reaches a run only through a bridge that has verified who sent it, and the core authorises the action. Today the core records the caller as supplied and any client on the socket may control any run (contract/README.md, 'Any connected client may control any run'); D0 decision 3, ownership, is still open.
- culture-chat does not own, start or supervise an agent run, and culture-agents does not own rooms, threads or presence (the boundary table of issue 2; culture-chat/CLAUDE.md:32-45).
- In D3 culture-chat and the IRC stack are two separate networks. Nothing copies messages between them, and no existing IRC client is changed (c18, c20).
- The culture-chat server makes no model call. Embedding and compaction are done by a separate process on the node and reach the server as ordinary events.
- The bridge posts a run's question or result only into the conversation named when the run was submitted. A run submitted without one posts nowhere. What the bridge posts is marked as coming from a run and never counts as a mention or an instruction to another agent, because run output is untrusted text and a room may be shared with other peers.
- culture-chat's presence says whether a participant is connected and what it reports about itself. It does not assert that a run is active or finished; anything shown about a run comes from culture-agents through the bridge, and is absent when the bridge is down.
- In part one the bridge serves runs on its own host only, and a run's question is shown end to end with the stub harness only. The control API has no fleet route for answering a run on another member (contract/api.json lists fleet submit, show, view, attach, steer, cancel, logs, result and bundle, and no fleet answer), and the Claude Code and OpenCode drivers report 'answer' as unsupported (CLAUDE.md, D2 gap; deviation d3).

## Non-goals

- D3 does not rewire culture's CLI groups or replace its pins on agentirc-cli, cultureagent and irc-lens, and does not archive agentirc or irc-lens. Those are gate D6 (culture issue 533; issue 2's delivery plan). The legacy IRC-facing endpoints stay alive until then.

## Assumptions

- The wire protocol is the first decision, and the client inventory shapes it: eight clients speak to the chat server and seven of them use hand-written raw sockets, not agentirc-cli (cultureagent `irc_transport.py` 684 lines, codexd, embodiment `mesh_client.py` 1287 lines, colleague connection.py, irc-lens transport.py, and culture's observer, collector and sandbox agent). Keeping them unchanged means keeping CAP, SASL PLAIN, MODE +A, THREAD, PRESENCE, HISTORY and four message tags.
- For an agent to attach to chat optionally, something must connect a run to a conversation: post a run's question or result into a thread and carry a verified reply back to 'agents runs answer'. The control API has what it needs to read (run events by cursor, run.question, the SSE stream) but a submit request has no field for a caller's reference such as a thread id (request schemas are closed; contract/event.json, contract/README.md:695-850).
- 'Agents optionally attach' is not true of the resident agents today: culture refuses to start an agent when the chat server's port is closed (`culture_core`/cli/agents.py:636-655, called at 768) and orders each agent unit after the server unit (agents.py:2059-2066). culture issue 533 assigns removing this to gate D2; it is open and not done.
- culture-chat starts from nothing: it is a scaffold with identity verbs only, no server, storage or UI, no runtime dependency, version 0.10.0 on main, and no decision on wire protocol, language or storage (culture-chat/CLAUDE.md:16-21, README.md:33-38, pyproject.toml:16). Its only open pull request adds agent files and the 400-line cap.
- Part of steward issue 88 already holds: steward doctor returns no finding for an agent that declares no channels (steward/cli/`_commands`/doctor.py:312-340 on origin/main). Only its roster and graph parts may remain, and they were not read.
- Part two: Gwen's view shows the conversation with embeddings-tumbler in Tumble mode, one point per message, fed by update() with op 'append' as messages arrive (embeddings-tumbler/docs/data-contract.md:310-365 names streaming a conversation as a use). It needs a producer on the host that embeds each message with one model; the viewer itself sends nothing anywhere. No such producer exists in culture-chat or embodiment yet.
- The imported secrets stay safe under the hash they are stored with. agentirc stores sha256 of the secret with no salt (agentirc/accounts.py:12, 205-206) and irc-lens stores sha256 of an agent token (src/`irc_lens`/`access_store.py`:188). That is sound only if every secret is long and randomly generated; whether any was typed by a person was not checked.
- culture-chat takes its node name from the same place the culture-agents core does, the name in ~/.culture/server.yaml (core/src/daemon/paths.ts:46-48), which is the IRC stack's configuration. D3 does not change that; where the node name lives once the IRC stack is retired is a D6 decision.

## Scope exploration

- `s1` — `culture-chat issue 3 (agentculture/culture-chat#3)`: Open, no comments. Two unchecked acceptance conditions: the three-peer A-B-C test on the replacement protocol, and that stopping culture-chat during an agent run leaves the run and its direct control intact. It says nothing is approval to delete or archive a repository.
  - seeds: `c2`
- `s2` — `agentirc federation relay (origin/main 9.14.1: agentirc/ircd.py:368-369, server_link.py:990, 1163)`: Transitive delivery does not work today. `emit_event` relays to peers only when the event has no origin tag; SMSG carries no message id; the SEVENT sequence is discarded on receipt; no table of seen (origin, id) exists. Checked by the main agent against origin/main.
  - seeds: `c3`
- `s3` — `agentirc nick namespace rule (origin/main: agentirc/server_link.py:491-506)`: `_handle_snick` rejects a remote nick without the '<`peer_name`>-' prefix and rejects the reserved 'system-' prefix. This is the anti-spoofing rule, and it is also a second blocker for A-B-C that docs/d0/inventory.md does not list.
  - seeds: `c4`
- `s4` — `agentirc backfill and replay (origin/main: agentirc/ircd.py:59, 996-999; server_link.py:1043-1105)`: BACKFILL replays from an in-memory deque lost on restart, sends only MESSAGE events, and starts from max(claimed seq, acked seq) where acked is set to the current seq when the link drops. Whether messages sent during a partition are therefore lost was inferred from the code and not run.
  - seeds: `c5`
- `s5` — `docs/d0/decisions.md decision 4 (lines 95-110)`: Status open. Closing it needs a per-behaviour keep or sunset list with each raw IRC client's wire behaviour, agreed by the culture-chat and agentirc owners. agentirc issue 70 asks for the same list plus a rehearsed data migration with one peer rolled back.
  - seeds: `c6`
- `s6` — `chat clients across the workspace (cultureagent, codexd, embodiment, colleague, culture, irc-lens, culture-rules, agentirc agent_client)`: Seven raw-socket clients and one library client. cultureagent's transport is copied into codexd and irc-lens. colleague's client uses no CAP, SASL, tags or threads. culture-rules MeshAgentActor is the only importer of agentirc.`agent_client` and is not in the production factories. D0's matrix lists three raw clients (docs/d0/compatibility-matrix.md:99-112); the survey found seven.
  - seeds: `c7`
- `s7` — `irc-lens access perimeter (origin/main 0.23.0: src/irc_lens/access.py, access_store.py, web/agent_sessions.py, commands.py:122-215, tests/test_front_agreement.py)`: All four rules exist in code. The grant and personal-agent logic is separate from the IRC wire handling, which sits in session.py (1809 lines) and irc/transport.py. Approved identity depends on a Cloudflare Access JWT; state is sqlite. Session disables reconnect. The local checkout is 6 commits behind origin.
  - seeds: `c8`
- `s8` — `culture-agents chat independence tests (tests/acceptance/d1/test_mock.py:151, test_live.py:75-98, netcheck.py)`: The proof is that no chat connection exists: zero TCP sockets in the mock stage, no socket to a chat port in the live stage. No test simulates a chat server stopping. docs/d0/d1-acceptance.md:136 says the suite was not run on a host with no chat server at all.
  - seeds: `c9`
- `s9` — `culture-agents core and the chat mesh (core/src/fleet/config.ts:10, docs/d2/part-two-design.md:15, core/test/fleet/config.test.ts)`: The core's fleet membership deliberately does not use the chat mesh, and a test asserts no core source names the chat mesh's configuration or link password. No chat, room, thread or presence concept exists in core/src, `culture_agents` or contract.
  - seeds: `c10`
- `s10` — `culture-agents control API as seen by a chat bridge (contract/event.json, contract/run.json, contract/api.json, core/src/publish/)`: Events have a gap-free per-run cursor, an SSE attach route and paged reads. run.question carries the question; the MQTT broker publishes lifecycle facts only, never question text, so a bridge reads content from the core. No correlation or caller-reference field exists on submit or on the run.
  - seeds: `c11`
- `s11` — `culture-agents caller identity and run ownership (core/src/daemon/submitter.ts, contract/common.json:104, docs/d0/decisions.md decision 3)`: The submitter is read from the socket owner or the fleet member key; the caller principal is recorded as supplied and not authenticated. Per-run ownership is open as D0 decision 3 and as q3 on the D2 frame, which says operator answers need it.
  - seeds: `c12`
- `s12` — `culture agent start and the chat server (origin/main 14.18.1: culture_core/cli/agents.py:636-655, 768, 2059-2066; residents.py:140-175; issue 533)`: agents start raises an error when the chat port does not answer, with no flag to skip. Agent units are After= and Wants= the server unit. culture residents and culture mesh overview show nothing when chat is down. culture does not call culture-agents anywhere. docs/workspace-map.md still marks D2 as planned.
  - seeds: `c13`
- `s13` — `culture's embedded chat (origin/main: culture_core/cli/server.py, console.py, channel.py, observer.py, mesh_config.py; pyproject pins)`: culture embeds agentirc's IRCd in process, forwards console to irc-lens, and owns the channel verbs, the mesh configuration and the overview collectors. Pins: agentirc-cli>=9.14.0,<10, cultureagent~=0.16.0, irc-lens>=0.18.1,<1.0. docs/workspace-map.md:34-42 puts the archive of agentirc and irc-lens at D6.
  - seeds: `c14`
- `s14` — culture-chat repository (the sibling checkout `../culture-chat`, main 0.10.0, pull request 2 open): A scaffold cloned from culture-agent-template: verbs whoami, learn, explain, overview, doctor. No chat behaviour is built or tested. Issue 1 lists protocol options A, B and C and says none is decided. Correction from the challenge pass: the boundary rules cited in c15 and c16 (culture-chat/CLAUDE.md:16-21, 32-45) are on the unmerged branch of pull request 2; on main that file is a 28-line seed. The citations hold once that pull request merges.
  - seeds: `c15`, `c16`
- `s15` — `steward doctor channel-membership (origin/main 0.28.1: steward/cli/_commands/doctor.py:283-340; issue 88)`: The check fails only a channel name that does not start with '#'. An agent with no channels passes. Checked by the main agent. Roster and graph code were not read.
  - seeds: `c17`
- `s16` — `embeddings-tumbler 0.13.0 (README.md, docs/guides/host.md, docs/data-contract.md:310-365)`: One dependency-free JavaScript file (672547 bytes as written by 'embeddings-tumbler viewer write' from 0.13.0) with mount, update and destroy; modes Tumble, Lattice, Wander and Focus; search over the shown points. update() accepts an append that adds points without resetting the camera, and the contract describes a host streaming a conversation that way. One model per view; an append with another model or dimension is refused. The owner states it is published (2026-11-30); the README's 'being built' line is out of date. It is themed with CSS custom properties and can hide its controls and masthead (js/api/50-viewer.md:57-76).
  - seeds: `c23`
- `s17` — `challenge pass / security lens: core/src/daemon/submitter.ts:14-18 against c36, c37, h10`: The submitter is {kind: `local_user`, uid} read from the socket file's owner. A bridge on the same host has the same uid as the person, so the core's owner check cannot separate chat participants. Seeded a corrected requirement and a blocking question on c37.
  - seeds: `c47`
- `s18` — `challenge pass / distributed-state lens: c33's event id and the replay rule of c5`: Two gaps in the protocol claim as written: an id of origin plus sequence can repeat after a store is lost or restored, which silent deduplication turns into message loss; and nothing defines one display order across nodes. No code exists yet; this is a reading of the spec's own text.
  - seeds: `c48`, `c49`
- `s19` — `challenge pass / failure-mode lens: the three-peer test of c2 and c44`: The test topology is a line of three. Duplicate delivery and trust containment behave differently when two paths exist; neither c2 nor c44 exercises that. Recorded as a hard question on c2.
- `s20` — `challenge pass / migration lens: agentirc/accounts.py:12-206 and irc-lens access_store.py:188 (origin/main)`: The account file is written by culture and read by agentirc; states are active, suspended, revoked. Secrets are unsalted sha256. An import copies a moving source: revocation can diverge during the parallel period. Seeded a requirement and an assumption.
  - seeds: `c50`, `c51`
- `s21` — `challenge pass / data-flow lens: c36 with culture-agents' rule that run logs are restricted, not redacted (D2 c65)`: A run's question text can carry anything the run saw. Posting it to a room that federates sends it to other peers, and other agents read rooms. The spec named the owner check but not where the bridge may post or how run text is kept from triggering agents. Seeded a boundary and a condition on c36.
  - seeds: `c52`
- `s22` — `challenge pass / lifecycle lens: cultureagent irc_transport.py:43-67, 186-198 (origin/main) against c38 and h12`: connect() catches only a transient failed attempt; an unreachable server raises ConnectionError (`irc_transport.py`:180-221, its own docstring says so), and `base_daemon.py`:237-241 awaits connect() before the daemon's socket server starts. So a resident daemon fails to start with chat down even without culture's port check. Background retry applies only after a first successful start. Read by the main agent after an independent reader contradicted the first version of this entry.
  - seeds: `c53`
- `s23` — `challenge pass / observability and adjacent-systems lens: the spec text, agentirc traceparent handling (issue 2 verification comment), the lobes gateway, D2's admission signal`: The spec has no word on tracing (0 matches for 'trace'). Part two adds two new users of the model gateway that Gwen's voice shares. The approved design shows 'working on 1 run' as presence, which would make chat a second source of truth for run state. Seeded two requirements and a boundary.
  - seeds: `c54`, `c55`, `c56`
- `s24` — `challenge pass / operations lens: build host and culture-chat CI`: No Go toolchain on the build host. culture-chat's gates are Python-only. How a node installs and upgrades the server is not in the spec. Recorded as a question for the owner.
- `s25` — `challenge pass / testability lens: success signals c44, c45, c46`: c44 depends on a third real node whose existence is not established. 'Scalable' has no number. c45 and c46 are testable as written. Recorded as two questions for the owner.
- `s26` — `challenge pass / reversibility lens: contract/README.md:104-116 against c37 and h11`: The version rule makes any new response or event field a MAJOR change, and clients work only within one MAJOR. c37 as written forces a MAJOR; h11 promises the opposite. Verified by the main agent. Seeded an alternative requirement and a blocking question on c37.
  - seeds: `c57` (rejected)
- `s27` — `challenge pass / overlooked-lifecycle lens: contract/api.json route table and the D2 gaps in CLAUDE.md, against c36 and c45`: No fleet.runs.answer route exists, so a question on a remote run cannot be answered through the fleet. Operator questions work end to end only with the stub harness. The spec's bridge and its success signal c45 did not say either. Seeded a boundary.
  - seeds: `c58`
- `s28` — `challenge pass / migration lens (independent reader, checked against the cited lines): agentirc accounts.py:40, 96-103; irc-lens guest_store.py, access_store.py:64-76`: Accounts are per server, so there are three files to merge. People are keyed by email, agents by nick, grants by IRC channel name; the spec defined no culture-chat identity or room mapping. The import list in c39 omits bans, deletions, reserved nicknames and the tables a person's sign-in needs. Equal counts do not prove state survived.
  - seeds: `c59`, `c60`
- `s29` — `challenge pass / hidden-dependency and containment lens (independent reader, checked): core/src/daemon/paths.ts:46-48; culture agents.py:2059-2066; irc-lens web/agent_auth.py`: The core's node name comes from the IRC stack's server.yaml. culture installs today's units and is not changed in D3, so the culture-chat server and the bridge have no installer. The spec gave the bridge no refusal audit, metric or off switch.
  - seeds: `c61`, `c62`, `c63`

## Decisions

- culture-chat speaks a new protocol, not IRC. It is designed for agents first, and is scalable, lightweight, event based and a mesh across machines. IRC compatibility is not required. Until D6 it runs separately from the IRC stack, and both run in parallel.
- The culture-chat server is a new implementation, not agentirc's code moved in. Go may be used for the server; Python is the management CLI and the frontend CLI.
- D3 includes the bridge between runs and conversations, removing the chat-server requirement from 'culture agents start', and the migration of agentirc's stored data. The existing raw IRC clients, embodiment's included, do not change in D3.
- D3 is delivered in two parts: the server, federation and the agents side first; the UI and access rules second. The frame and plan stay in culture-agents.
- Owner, 2026-11-30: agentirc's stored message history is not migrated to culture-chat; it may be lost, to simplify the work. This replaces the data-migration part of c20 and the earlier answer to q7. The old history stays where it is, readable through the IRC stack, until that stack is retired at D6.
- Owner, 2026-11-30: the conversation view built on embeddings-tumbler (Tumble mode, animation only) is approved for the UI. It is for typed chat as well as voice, and it changes as the conversation's context grows.
- Owner, 2026-11-30: the existing accounts (agentirc accounts.json) and the irc-lens grants, consents and agent credentials are carried into culture-chat; there are not many. Only message history is left behind (c22).
- Owner, 2026-11-30: the culture-chat server is written in Go. This fixes the language that c19 left open. Python remains the management CLI and the frontend CLI.
- Owner, 2026-11-30: a conversation is not cut to a fixed window. It can be compacted instead, and compaction is visible in the chat: people see the load of a long context build up, see the relief when it is compacted, and can see what it was compressed to.
- Owner, 2026-11-30: the design page for the UI is a mock and may show growth and compaction with mock data.
- Owner, 2026-11-30: D3 may change cultureagent so a resident agent's first connection is retried instead of ending the start, and culture takes the new pin. This is the one exception to 'no existing IRC client is changed' (c18, c20, c42) and to leaving culture's pins alone (c14).
- Owner, 2026-11-30: the caller reference of c37 is added to the run and its events as a new major version of the control API. Breaking 3.x callers is accepted because the system is not really live. As a standing preference for this work: change to what is right over keeping what exists.
- Owner, 2026-11-30: the part one acceptance runs on three real machines. 'Scalable' carries no fixed target: nothing in the protocol or server builds in a limit on nodes, agents or message rate, and capacity is measured and raised as needed.
- Owner, 2026-11-30: the culture-chat server is written in Python, to simplify. This replaces c26 and the Go part of c19; there is no Go in D3. A node gets the server by installing the Python package.
- Owner, 2026-11-30: ownership of a run is enforced two ways. The core gives the submitter a token for the run at submit, and answer, steer and cancel are refused without it. The bridge also passes a reply only from the chat identity recorded for the run (c47). This is part of the new major version of the control API (c65) and closes D0 decision 3 for these actions.
- Owner, 2026-11-30: the culture-chat protocol document, version 1 (culture-chat docs/protocol/v1.md, commit 410a44f on branch d3/protocol-v1), is approved, with 'cryptography' as the server's one runtime dependency.

## Hard questions

- The A-B-C test is a line. In a triangle (A also linked to C) a message A sends reaches C by two paths, and 'A restricted at B' no longer contains anything. Is containment a property of a link or of a room? The protocol document must say, and the test needs a triangle case.
- c37 and h10 say the core refuses a caller who is not the run's owner, established from the connection. On one host every caller is the same user. Is the corrected reading in c47 what you want, or should the core authenticate chat identities itself (for example a token the bridge presents per person)? (resolved: Owner, 2026-11-30: the bridge check plus a per-run token issued by the core at submit.)
- risk: A new control API version reaches fleet members one at a time. What a member on 3.3 does with a submit that carries a caller reference, and what a newer member does for an older caller, is not stated; docs/d2/upgrade.md covers stores, not this. (resolved: Owner approved a breaking major version on 2026-11-30; mixed versions are not supported, and the upgrade is coordinated (see the condition added on c37).)
- h11 says existing callers keep working, but c37's field on the run and its events is a MAJOR version, which breaks them. Choose: (a) the bridge keeps the mapping itself and the API does not change (c57); (b) a request-only field, MINOR, stored but not returned; (c) accept a MAJOR version and a coordinated fleet upgrade. (resolved: Owner, 2026-11-30: option (c). A new major version of the control API and the breaking change are approved; the system is not really live, and changing to something right is preferred over keeping the past.)
- Making c38 true needs a change in cultureagent (retry the first connection instead of failing) and a new cultureagent pin in culture. That contradicts c18, c20 and c42 ('no existing IRC client is changed') and the non-goal c14 that leaves culture's pins alone. Allow this one narrow change in D3, or move c38 to D6? (resolved: Owner, 2026-11-30: allow this one narrow change in D3. cultureagent retries its first connection instead of failing, and culture takes the new pin.)
- To let an existing secret keep working, culture-chat must either keep unsalted sha256 or store a stronger hash the first time each secret is presented. Which? The spec does not say.

## Open parks

- [unknown_nonblocking] Whether agentirc loses messages sent while a link is down was inferred from ircd.py:998-999 and not run. A two-server test on agentirc 9.14.1 would settle it and tell D3 whether replay is a fix or a new build.
- [unknown_nonblocking] Whether codexd's IRC transport and colleague's resident client are deployed anywhere. codexd's `irc_transport.py` exists only on a local branch 18 commits ahead of origin; colleague resident's last commit is 2026-09-02.
- [unknown_nonblocking] What a cultureagent resident daemon does when the chat server stops after the agent has started. The daemon is built around its IRC transport; the code path was not read. D0's inventory marks it 'not verified' (docs/d0/inventory.md:448-471).
- [unknown_nonblocking] Whether revoking a channel grant in irc-lens stops delivery on an SSE stream that is already open. The per-line check was seen in session.py:1293-1296, not in the stream code.
- [unknown_nonblocking] What compaction does to the stored messages: whether the originals stay on disk and only the working context and the drawing change, or are replaced. And which agent or model performs it, and who may ask for it.
- [unknown_nonblocking] Which model embeds messages for the conversation view, and how the producer reaches it. The local model gateway refuses a request without a key (seen 2026-11-30), and no producer exists in culture-chat or embodiment.
- [unknown_nonblocking] How identity is proven across hops (c4): whether each node signs its events with a key, as culture-agents' fleet does with Ed25519, or trust is link by link. To be settled in the protocol document.
- [unknown_nonblocking] While both networks run, whether a resident agent is present in culture-chat, in IRC, or in both, and who decides per agent.
- [unknown_nonblocking] Part two: how a person signs in to culture-chat. irc-lens depends on a Cloudflare Access token for approved people and has a separate app sign-in mode (src/`irc_lens`/web/auth.py:52, 270-273); the spec carries the grants over (c39) but does not say what proves who the person is.
- [unknown_nonblocking] What was not examined in this pass: culture-rules and embodiment as future callers of the bridge; the Go ecosystem's choices (storage engine, transport); the phone layout's behaviour offline; backup and restore of a node's store beyond the id question.
- [unknown_nonblocking] Whether a mesh server that holds many connections and stores events can be written on Python's standard library alone, or needs a dependency (for example for storage or TLS), and which. culture-chat has no runtime dependency today.
- [follow_up] culture/docs/workspace-map.md still marks D2 as planned and the culture-agents core as planned. File the correction on culture through the communicate skill.
- [follow_up] The local checkouts are behind origin: agentirc by 4 commits (9.12.0 against 9.14.1), irc-lens by 6 (0.21.0 against 0.23.0), cultureagent by 2, culture and steward by 1. The survey read origin/main; nothing was pulled.
- [follow_up] The owner's status page (claude.ai artifact RoWVa9am389rfeHhFxEpD7) still shows pull request 20 as open and D3 as 'later'.
- [follow_up] culture-chat pull request 2 must merge before the D3 work starts there; c15 and c16 cite text that exists only on its branch.

## Resolved vagueness

- [unknown_nonblocking] Go is a third toolchain beside TypeScript and Python: release path, CI on aarch64, and whether the run bridge is written in Go against the control API's schemas or stays a Python or TypeScript process. — resolved: Moot: the owner chose Python for the server on 2026-11-30, so there is no third toolchain.
