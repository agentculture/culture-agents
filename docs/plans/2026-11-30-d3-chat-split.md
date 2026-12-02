# Build Plan — D3 chat split

slug: `d3-chat-split` · status: `exported` · from frame: `d3-chat-split`

> culture-chat is AgentCulture's communication product: rooms, threads, presence, stored messages and replay work across three independently operated peers, agents attach to it only if they choose to, and stopping it leaves every active culture-agents run and its direct control intact.

## Tasks

### t1 — Part one, culture-chat: write the protocol document, version 1, with JSON Schemas and fixtures

- instruction: Work in the culture-chat repository under docs/protocol/ and contract/. Follow the shape of culture-agents' contract/ (schemas are the source of truth, README holds the rules schemas cannot express). Settle in the document, with a short reason each: the event envelope and id (origin node, a value that changes when a node starts from a store that is not the continuation of its last one, and a sequence number); how a duplicate is recognised; how identity is proven across hops (see parked v10; culture-agents' fleet uses Ed25519 keys against a local trust list); whether containment belongs to a link or a room, with the triangle case; the display order of a room across nodes; the replay range after a dropped link; an optional W3C trace context on every event; the identities (agent as mesh id, person as email, room name and its mapping from an IRC channel name); transport and storage, naming any dependency beyond the standard library for the owner to approve. No server code in this task. Stop for the owner's approval at the end.
- covers: c33, h53, c59
- acceptance:
  - docs/protocol/ states for each event type its fields, who may send it and how a peer that receives it twice recognises it
  - contract/ holds a JSON Schema and at least one valid and one invalid fixture per event type, and a test loads every fixture against its schema
  - the document answers the open point on c2 (containment in a triangle) and names the id field that prevents reuse after a store is restored
  - the document's status line reads 'pending' until the owner approves it, and no server task starts before that

### t2 — Part one, culture-agents: close D0 decision 4 with the keep-or-sunset list of AgentIRC behaviours

- instruction: Write docs/d3/agentirc-behaviours.md from the scope findings s2 to s7 on the frame and the protocol document. One row per behaviour: kept in culture-chat, changed, or left to the IRC stack until D6, with the reason. Update the status of decision 4 in docs/d0/decisions.md and the stale OpenCode record noted on the status page. Docs only.
- depends on: t1
- covers: c6, h26
- acceptance:
  - every behaviour named in scope findings s2 to s7 has a row marked kept, changed or left to the IRC stack until D6
  - docs/d0/decisions.md shows decision 4 as decided with a link to the list, and the owner has confirmed the list

### t3 — Part one, culture-chat: the node's durable store for events, rooms, threads and presence

- instruction: A storage module with no network code, behind an interface the server and the federation code use. Writes are durable before they are acknowledged. The id's restart value is created whenever the store is new or not the continuation of the last one. Test first.
- depends on: t1
- covers: c35, h7, c48
- acceptance:
  - a test acknowledges a message, kills the process with SIGKILL, reopens the store and reads the message back with the same id
  - a test copies the store, writes more, restores the copy, and shows the next id differs from every id issued before the restore
  - rooms, threads, messages and last known presence are read back after a restart

### t4 — Part one, culture-chat: the server program and the Python client for local participants

- instruction: One Python program per node in the `culture_chat` package, plus a client module the CLI and the bridge use. Sign in with an account secret, join a room, post, reply in a thread, receive a mention, publish presence, read history. The node name comes from the same server.yaml the culture-agents core reads. The server makes no model call. Keep every file at or under 400 lines; any dependency beyond the standard library must be one the owner approved in the protocol task. Add CLI verbs with explain catalog entries so 'teken cli doctor . --strict' still passes.
- depends on: t1, t3
- covers: c34, h50, c29, h1, c43, h51, c42, h16
- acceptance:
  - a test signs an agent in with the client alone, joins a room, posts, receives a mention and publishes presence, with no browser and no person
  - the server's tests run in culture-chat's CI and 'teken cli doctor . --strict' passes
  - a test fails if the server's dependencies include a model or embedding client, or if any `culture_chat` module opens an IRC connection
  - presence stored by the server has no field about runs

### t5 — Part one, culture-chat: federation between nodes

- instruction: Links between servers as the protocol document defines them: authenticated peers, events passed on across more than one hop, a duplicate stored and delivered once, the containment rule, the one display order, replay from the store after a dropped link, trace context passed on unchanged, and a count plus an audit line for each event refused from a peer. Tests run several server processes on one host, including a triangle.
- depends on: t3, t4
- covers: c2, c3, h23, c4, h24, c5, h25, h33, c49, h34, c54
- acceptance:
  - in a line A-B-C a message from A is stored on C once with the same id; in a triangle the same event arriving from two neighbours is stored and delivered once
  - with A restricted at B, B accepts A's message and C never stores it, in the layouts the protocol document says containment holds
  - an event claiming origin A that A did not send is refused by B and by C, and the refusal is counted and audited
  - after a cut link during which 50 messages are sent and one node is killed and restarted, the far node holds all 50 once and all three list the room in the same order
  - a node restored from an earlier copy of its store sends a message and both peers store and deliver it
  - the trace context that leaves A is the one that arrives at C

### t6 — Part one, culture-chat: accounts and the import of agent accounts

- instruction: Implement the identity model from the protocol document and an import command for agent accounts from each node's agentirc accounts.json, carrying state (active, suspended, revoked). The command can be run again: it adds what is new, applies suspensions and revocations, and duplicates nothing. It reports each conflict between sources and how it was resolved. Decide and document how an existing secret keeps working (keep the stored hash, or store a stronger one the first time the secret is presented; open point on c51). Document which side is the place to change an account until D6. Message history is not imported.
- depends on: t4
- covers: c39, h13, c50, h35, h44, c60
- acceptance:
  - after the import the number of agent accounts equals the number in the sources and one imported account signs in with its existing secret
  - a test revokes an account in the source, re-runs the import and that account can no longer sign in
  - run on three sources in any order, the import gives the same result and reports each conflict it resolved
  - running the import twice changes nothing the second time

### t7 — Part one, culture-chat: install, start, stop, upgrade, roll back and remove the server and the bridge

- instruction: CLI verbs in culture-chat that install a unit per node for the server and one for the bridge, restart them on failure, upgrade to a newer build and return to the older one. culture's CLI is not changed. Follow the unit conventions in culture's docs/durable-mesh.md where they apply. Dry run by default, as this family's CLIs do.
- depends on: t4
- covers: c61, h46
- acceptance:
  - on a node one documented command sequence installs the server, upgrades it and returns to the older build, and stored rooms and messages are readable after each step
  - the units restart the server and the bridge after a crash and after a reboot

### t8 — Part one, culture-agents: control API 4.0, schemas and core: caller reference and per-run token

- instruction: Schemas first in contract/, then 'npm run gen:contract', then the core. Submit accepts a caller reference (for example a room and thread) that is returned on the run and in its events. Submit returns a per-run token to the submitter; answer, steer and cancel are refused without it, for local and fleet callers. The token is never written to events, logs or broker messages. A 3.x caller is refused with the version error. Keep every file at or under 400 lines. Update contract/README.md and the fixtures.
- covers: c37, h52
- acceptance:
  - contract/api.json is version 4.0 and 'npm run check:contract-types' passes
  - a second process running as the same local user, without the run's token, is refused when it tries to answer, steer or cancel that run
  - a test searches a run's events, logs and broker messages for the token and finds none
  - a 3.3 client that meets the 4.0 core receives the version error
  - the caller reference given at submit appears on the run and in its events

### t9 — Part one, culture-agents: the agents CLI on API 4.0, the upgrade steps and the prompt files

- instruction: Update `culture_agents`/ to the 4.0 contract: submit takes the caller reference and stores the run's token for the submitting user so later verbs use it; explain catalog entries updated. Write docs/d3/upgrade-to-4.md with the coordinated upgrade steps for every core, CLI and fleet member, before the change merges. Update CLAUDE.md and the other four prompt files.
- depends on: t8
- covers: h49
- acceptance:
  - the D1 and D2 mock acceptance suites pass against the 4.0 core with the updated CLI
  - docs/d3/upgrade-to-4.md lists the steps to move every core, CLI and fleet member together, and says mixed versions are refused
  - all five prompt files state API 4.0 and the token rule

### t10 — Part one, culture-chat: the run bridge

- instruction: A separate process in culture-chat, a client of the culture-agents control API over its Unix socket (validate against the published contract schemas) and of the chat server. It submits a run for a chat identity with the conversation as caller reference, keeps the run's token, posts the run's question and terminal state into that conversation once per run event, and passes a reply to 'runs answer' only when it comes from the identity recorded for the run. Posts are marked as run-originated and never count as a mention. It serves runs on its own host only. Each reply not passed on is counted and audited, and one setting stops it from passing any reply. It puts the run's trace context on what it posts. Run state shown in chat comes only from here.
- depends on: t4, t8
- covers: c36, h8, h9, h37, c47, h32, c52, h36, c58, c62, h47, c12, h30, h39, c56, h41
- acceptance:
  - a reply from any identity other than the run's owner is shown in the thread as not passed on, and the run's event log shows no answer from it
  - with the bridge stopped, the question still waits in culture-agents and 'agents runs answer' answers it
  - after the bridge is stopped and started again while a question is open, the thread holds the question once
  - a run whose output names another agent and gives it an instruction is posted to a room that agent is in, and that agent starts no turn
  - a run submitted without a conversation posts nowhere, and a run on another member is not served
  - with the off switch set, a correct reply from the owner is not passed on, the thread says so, and 'agents runs answer' still works
  - a message posted by the bridge can be found from the run's trace
  - with the bridge stopped, no participant's presence shows run state

### t11 — Part one, cultureagent and culture: a resident agent starts with the chat server down

- instruction: File the tracking issues with the communicate skill first (cultureagent, and culture issue 533). In cultureagent, the first connection attempt is retried with the existing backoff instead of ending the start (`irc_transport.py` connect, `base_daemon.py` start). In culture, remove the port check from 'culture agents start' and stop the agent unit from requiring or waiting for the server unit; take the new cultureagent pin. This is the one allowed change to an IRC client in D3 (c64). Each change is a pull request in its own repository with its own version bump.
- covers: c38, c53, h38
- acceptance:
  - on a host with the chat server stopped, 'culture agents start' exits 0, the agent process is still running after 5 minutes, and it is in its room within 2 minutes of the server starting
  - a permanent sign-in refusal still ends the daemon with exit status 78
  - the installed agent unit has no After= or Wants= on the server unit

### t12 — Part one, culture-agents: tests that chat cannot affect a run

- instruction: Extend tests/acceptance/ with a d3 directory. A mock-stage test starts a run with the stub harness, connects a chat server and the bridge on the same host, stops the chat server, and checks the run. Add the deliberate-fault check once and record it. Keep the existing rule that no core source names a chat address or the chat mesh's configuration, and add a check that the contract has no room, thread or presence type.
- depends on: t10
- covers: c9, h28, c10, h29, c15, h31
- acceptance:
  - with a run active and a chat server connected to the bridge on the same host, stopping the chat server leaves the run to reach its terminal state, and steer and cancel are accepted meanwhile
  - the test fails when the run's worker is made to depend on the chat connection, shown once by a deliberate fault and recorded
  - a test finds no chat address, chat client or chat mesh configuration in core/src, and no room, thread or presence type in contract/

### t13 — Part one acceptance on three real machines, and its record

- instruction: Run on the owner's three machines with the owner present for the steps that need their hosts. Counts are read from each node's stored history, not from a client's display. Record the harness used for the question check; anything not run is NOT VERIFIED. Write docs/d3/part-one-acceptance.md. Name no host in tracked files other than the example node.
- depends on: t5, t6, t7, t10, t11, t12
- covers: c44, h18, h48, c45, h19, h22, c31, h3, h43, c1
- acceptance:
  - on 3 real machines linked A-B and B-C, 100 messages from A are each stored on C exactly once with the same id on all 3; with A restricted at B, 0 reach C; after a cut link with 50 more sent, C holds all 50 exactly once
  - the run includes a triangle layout and a SIGKILL of one node during the partition
  - with a run's question posted to a thread, the chat server is stopped 5 times; each time the run reaches a terminal state, steer and cancel are accepted, and 0 runs change state because chat stopped
  - the machines include `x86_64` and aarch64, and the IRC stack on them is still running afterwards
  - the record names the harness used, and a run on another member or with a real harness is recorded as NOT VERIFIED
  - an agent that never connects to chat completes a run on one of the machines

### t14 — Part one, culture-agents: what a caller may rely on after part one

- instruction: Write docs/d3/part-one.md in the style of docs/d2/part-one.md: what is built, what is not, and each gap. State the before and after with the scope findings as evidence. Update CLAUDE.md and the other four prompt files, and file the correction to culture's docs/workspace-map.md with the communicate skill. Docs only.
- depends on: t13
- covers: c30, h2, c32, h4
- acceptance:
  - docs/d3/part-one.md states each limit named in c30 and c32 with the scope finding that shows it, and every gap of part one
  - the five prompt files describe D3 part one as built, with the same wording for the gaps

### t15 — Part two: the design record, for the owner's approval

- instruction: Write docs/d3/part-two-design.md with one-line questions and a recommended answer each, as D2's part two design record did. It must settle: how a person signs in (parked v13); what compaction does to stored messages and who performs it (v8); which model embeds messages and how the producer reaches the gateway (v9); the UI's stack and where it is served from; whether a resident agent is present in culture-chat, in IRC or both (v11); how a client lists rooms, members and threads and reads presence, which protocol version 1 has no frame for (deviation d2, item 4 of docs/d3/agentirc-behaviours.md); and the three protocol gaps of deviation d4: how a node added to a room's scope later takes the room's history, how an operator narrows a link locally, and a 'notice' kind for the run marker. Status 'pending' until the owner approves. No code.
- depends on: t13
- acceptance:
  - each of the parked items v8, v9, v11 and v13 has a question with a recommended answer in the record
  - no part two code task starts before the record's status is 'approved' by the owner
  - the record has a question with a recommended answer for room, member, thread and presence queries
  - the record has a question with a recommended answer for each of the three protocol gaps of deviation d4

### t16 — Part two, culture-chat: the four access rules

- instruction: Guests reach only a sandbox backend with a command allow-list; channel access is denied unless granted per email and a revoked grant stops delivery on an open session; a personal agent uses its human's grants and receives direct messages and mentions only from that human; one registry feeds every surface and an agreement check fails when they differ. Read irc-lens's access.py, `access_store.py` and web/`agent_sessions.py` for the behaviour to match; do not copy its IRC handling.
- depends on: t15
- covers: c8, h27
- acceptance:
  - each of the 4 rules has at least 1 passing test in culture-chat
  - each rule's test fails when the rule is removed, shown once per rule and recorded

### t17 — Part two, culture-chat: import of people's access data

- instruction: Extend the import to irc-lens's data: grants, consents with the version of the terms agreed to, agent credentials with expiry and revoked flag, bans, deletions, reserved nicknames and what an approved person needs to sign in. Re-runnable, as the agent import is.
- depends on: t15, t6
- covers: c39, h13, c60, h45
- acceptance:
  - after the import the numbers of grants, consents and agent credentials equal the numbers in the sources
  - a banned person, a deleted person, a revoked credential and an expired credential exist in the test's source data, and after the import none of the four can sign in or act

### t18 — Part two, culture-chat: the UI for rooms, runs and phones

- instruction: Build to the design the owner approved on 2026-11-30 (claude.ai artifact QdSrKoe9JbxeFasHRhJngU, pages Design): rooms and who is here, a run shown as a card in the conversation and answerable there by its owner, the mesh peers, and the phone layout. Run state comes only from the bridge.
- depends on: t15, t16, t10
- covers: c40
- acceptance:
  - the run card shows the question and passes the owner's choice to the run once
  - with the bridge stopped, the UI shows no run state for any participant
  - the layout works at 390 px width with no horizontal scroll

### t19 — Part two: the conversation view on embeddings-tumbler, and the process that embeds messages

- instruction: A separate process on the node embeds each message with one named model and sends vectors to the page; the server makes no model call. The view mounts embeddings-tumbler in Tumble mode with only the animation shown, starts with a full set and appends as messages arrive, for typed chat and voice. The producer sends at most one request at a time and none while the gateway's admission signal says hold.
- depends on: t15, t18
- covers: h14, c55, h40
- acceptance:
  - neither message text nor vectors leave the node for the drawing, and the page says which model and how many messages it shows
  - a new message appears as a new point without the view restarting
  - with the gateway reporting hold, no embedding request is sent and messages are still delivered

### t20 — Part two: compaction that the chat shows

- instruction: Implement compaction as the design record settles it. No fixed window. The chat shows the load of a growing context, a marker where a compaction happened with the time, and a way to open what the stretch was compressed to. The process that compacts respects the gateway's admission signal.
- depends on: t15, t18
- covers: c41, h15
- acceptance:
  - after a compaction a person can tell that it happened, when, and can open what replaced the original stretch
  - the load shown falls after a compaction
  - with the gateway reporting hold, no compaction request is sent

### t21 — Part two acceptance and the owner's approval of the built UI

- instruction: Run the access rule tests and the import counts on a real node, then walk the owner through the running UI against the design. Record the approval with its date in docs/d3/part-two-acceptance.md.
- depends on: t16, t17, t18, t19, t20
- covers: c46, h20, h21
- acceptance:
  - each of the 4 access rules has at least 1 passing test and the import reports equal counts, on a real node
  - the owner's approval of the running UI on a real node is recorded with the date

### t22 — Part two: a resident agent the owner names is present in culture-chat (a culture-chat transport in cultureagent)

- instruction: Design record docs/d3/part-two-design.md, Decisions 11 and 12 and deviation d10. The change is in cultureagent, tracked there as an issue and built as part of this project (owner approved cross-repo work). Build after the page is on the owner's phone. Version 1 has no direct messages: an agent is reached by a mention.
- depends on: t15, t16, t20
- acceptance:
  - cultureagent's daemon can be configured per agent for one network, IRC or culture-chat, never both; an agent configured for culture-chat joins its rooms through culture-chat's Python client, shows presence, and answers a mention in a room
  - No agent moves by default: with no configuration change every resident agent stays on IRC, and a test fails if an agent could be started on both networks
  - An agent in culture-chat is given a room's context as its compactions followed by the messages after the last one, and may ask for a compaction of a room it is a member of and may write in; a test shows the request refused for a room it is not a member of
  - On a real node, one agent the owner names is present in a room and answers a mention from the owner's page; the record states which agent and the date, and anything not run reads NOT VERIFIED

## Deferred targets

- `h12` (honesty): On a host with the chat server stopped, an agent started this way accepts and completes a run. — deferred: Owner, 2026-11-30: h12's wording ('accepts and completes a run' with chat down) was shown wrong by the challenge pass; c53 and h38 replace it and task t11 covers those.

## Risks

- [unknown_nonblocking] Whether the server can be written on Python's standard library alone or needs a dependency for storage, transport or keys. The protocol task names any dependency and the owner approves it before server work starts. (task t1)
- [unknown_nonblocking] The bridge is planned inside the culture-chat repository because it needs both clients, and the culture-agents core must hold no chat code. The owner has not been asked where it lives. (task t10)
- [unknown_nonblocking] Most tasks change sibling repositories (culture-chat, cultureagent, culture). This repository's rule is that cross-repo work goes through tracked issues; D2 decided sibling changes are filed as issues and implemented as part of the project. The same is assumed here.
- [unknown_nonblocking] A run's question is shown end to end with the stub harness only; the Claude Code and OpenCode drivers cannot ask. Part one's acceptance therefore proves the bridge, not a real harness asking through chat. (task t13)
- [unknown_nonblocking] API 4.0 breaks the two dogfood cores used to dispatch this very work; they must be upgraded together with the CLI wrappers, or dispatch stops mid-plan. (task t8)
- [follow_up] culture-chat pull request 2 (agent files and the 400-line cap) must merge before work starts there. (task t1)
- [unknown_nonblocking] Tasks t16 to t20 are coarse on purpose: part two's design record (t15) may split or change them, which would be recorded as a deviation. (task t15)
- [unknown_nonblocking] Wave 3 has four tasks in culture-chat (t5, t6, t7, t10). Three of them add CLI verbs, so they can collide on the verb registry and the explain catalog. t4 must leave one registration file per verb group so each later task adds its own file; if it cannot, t6, t7 and t10 are built one after another.
