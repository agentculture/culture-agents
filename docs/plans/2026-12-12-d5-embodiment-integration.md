# Build Plan — D5 embodiment integration

slug: `d5-embodiment-integration` · status: `exported` · from frame: `d5-embodiment-integration`

> D5 shipped: you ask Gwen, by voice or by typing, for work that takes longer than a turn; she answers within the turn that a run has started, and the work runs in culture-agents, not in embodiment. The same run can be read, steered, stopped or answered from her text interface and her dashboard; when it ends, asks a question or fails, Gwen learns of it and says it, or stays silent, by her own attention policy. Gwen also starts a conversation, or continues one, when something happens elsewhere: a workflow, an agent's run, a chat or another surface raises an event, culture-rules catches it, and a workflow relays it to her. Embodiment holds no run manager of its own, the realtime audio path, barge-in and intentional silence stay local, and the voice path's latency was measured with and without a background run and published.

## Tasks

### t1 — culture-agents: probe the ask path of the Claude Code and OpenCode drivers

- instruction: Throwaway probe under spikes/, never built or linted. Read core/src/harness/claude-code and opencode, docs/d0/decisions.md decision 1 and docs/d0/probe.md. Run one real run per harness that must ask. Record facts only; this closes park v1 and sizes the ask path task.
- acceptance:
  - docs/d5/ask-path-probe.md states, for each driver, whether a question from the harness can be caught, held and answered, with the commands run and what was seen
  - A driver that cannot carry a question through its current path names the other path (the compatibility bridge for Claude Code) or is reported as not possible

### t2 — embodiment: probe web push and the service worker on the owner's phone behind Cloudflare Access

- instruction: A throwaway page and worker on a branch, served by a test instance, not the always-on unit. The owner adds the page to the home screen. Use pywebpush with a throwaway key. Closes parks v2 and v3. Needs the owner present.
- acceptance:
  - docs/live-test-results/ in embodiment gains a dated record: a push reached the phone from a page added to the home screen, or the exact step that failed
  - The record says how a service worker is updated behind the zone's cache and what cache rule it needs

### t3 — culture-agents: the reference client gains steer, answer, list and the event stream read

- instruction: Tests first, in `reference/python-client/tests`. Keep the file under 400 lines: split the event read into a second module if needed and say in the README that both files are cited together. Contract version stays 4.2 unless the ask path task bumps it.
- covers: c4, h3
- acceptance:
  - `reference/python-client/control_client.py` has steer, answer, `list_runs` and an event read that returns events after a cursor and can resume; steer and answer carry the run token and an idempotency key and retry with the same key
  - The module imports only the standard library and its tests run against the contract fixtures and a core with the stub harness
  - Obligation o5 holds, by test

### t4 — culture-agents: a real ask path for the Claude Code and OpenCode drivers, as a contract change

- instruction: Follow the probe's finding (t1). Reuse core/src/worker/questions.ts; the stub driver is the reference for the driver side. All-backends rule: both drivers in one pull request or the capability report stays honest for the one that is missing. Every file at or under 400 lines.
- depends on: t1
- covers: c45, h33, c84, h67
- acceptance:
  - A run on Claude Code and a run on OpenCode each ask a question that is stored by the worker, wait, receive one answer through runs.answer and continue; a core restart between question and answer loses neither
  - Schemas change first, generated types follow, a MINOR version is taken if a shape changes, and the capability report says answer is supported only for a driver that passed
  - The five prompt files, contract/README.md and docs/d2/part-one.md gaps are updated; a harness that cannot ask still answers unsupported
  - Obligation o6 holds, by test with recorded streams and by one live run per harness

### t5 — culture-agents: the caller page for D5, Decision 5 closed, and the issues on embodiment and embeddings-tumbler

- instruction: Docs only. The caller reference for Gwen: scheme 'embodiment', values conversation and turn. Do not name hosts. Sign posts through the skill.
- acceptance:
  - docs/d5/callers.md says what Gwen and a relay author may rely on: the client, the token, the event read, the caller reference fields that link a run to a conversation
  - docs/d0/decisions.md records Decision 5 as closed with the owner's decision and the named correlation fields
  - A brief is filed on embodiment (under its issue 130) and on embeddings-tumbler through the communicate skill, each naming the tasks of this plan that land there

### t6 — embeddings-tumbler: the still strip form and the option to leave the provenance block out, released

- instruction: Work in a worktree of embeddings-tumbler from its main; follow its CLAUDE.md, its version bump and its pull request flow. The strip is one frame of a seeded projection, redrawn on update. The design reference is docs/d5/design/Main.dc.html in culture-agents.
- acceptance:
  - The viewer has a strip form that draws dots only, does not move, shows no text and no control, takes no keyboard focus and loads or sends nothing over the network
  - A mount option leaves the provenance block out only when the host sets it; the default is unchanged
  - The host guide documents both; the release carries the same file in the wheel and the npm package; obligation o12 holds, by test

### t7 — embodiment: the control client as a cited module, with its pins

- instruction: Cite, do not import: copy the reference client and record the source commit in the header. New package embodiment/runs/. No daemon wiring in this task.
- depends on: t3
- covers: c20, h11
- acceptance:
  - embodiment/runs/client.py is the cited reference client, unchanged but for its header, importing only the standard library
  - An AST test pins the routes it may call and that it imports no subprocess; tests/`test_zero_deps.py` passes with the runtime import set extended only by what the module needs from the standard library

### t8 — embodiment: the run book

- instruction: Model on embodiment/`mesh_asks.py` (AskBook). Pure module with tests; no daemon wiring. The token never appears in repr, logs or errors.
- covers: c23, h14
- acceptance:
  - embodiment/runs/book.py keeps, per run: id, idempotency key, token, cursor, conversation, state; the file is 0600, written atomically, and carries a format version
  - The key is on disk before a submit is sent; a test that kills between the write and the answer finds one run after the restart; obligation o3 holds

### t9 — embodiment: the arrivals store

- instruction: Pure module with tests; no daemon wiring. Levels: quiet, normal, urgent. File 0600 with a format version. Bounds are named constants.
- covers: c81, h64
- acceptance:
  - embodiment/arrivals/store.py writes an arrival to disk before it is acknowledged, deduplicates by event id, keeps level, source, conversation, seen state and time, and survives a restart
  - It drops and counts an event older than a named age and a run event whose run id is in the run book; arrivals past a named bound are pruned; a run the core no longer has is marked gone

### t10 — embodiment: the `stay_silent` tool and a turn that may end in silence

- instruction: Touch embodiment/tools.py and the guard in daemon/app.py (`_answer_tool_step`) and turn.py's fallback only where a chosen silence must pass; do not touch the loop call. Add the prompt rule; no classifier.
- covers: c40, h28
- acceptance:
  - A turn that calls `stay_silent`(reason) ends with no speech, no text reply, no fallback sentence and no degradation; it adds one to its own counter and publishes its own event with the reason
  - The tool is offered on spoken, typed and daemon-started turns; the tests that pin the never-silent rule for every other case pass unchanged; obligation o8 holds

### t11 — embodiment: the context chunker

- instruction: Pure module with an injected embed function; tests use a fake embedder. Reuse embodiment/vectors.py for the cache shape. The threshold is a parameter; its measured value is set by the latency task's session.
- covers: c68, h53, c83, h66
- acceptance:
  - embodiment/`context_chunks.py` cuts a context into chunks by sentence similarity with a threshold and a size cap; the same context and threshold give the same chunks
  - Sentence vectors are cached by hash, embedding calls have a named cap per minute and yield to recall; no chunk text leaves the module with its vector; obligation o16 holds

### t12 — embodiment: web push, with the two approved dependencies

- instruction: Follow the probe (t2). The pinned set changes only by the owner-approved packages (owner, 2026-12-12). Module only; route and page wiring come later.
- depends on: t2, t7
- covers: c50, h37, c85, h68
- acceptance:
  - embodiment/push/ holds the signing key and the subscriptions (0600), sends a payload of the level and a count and nothing else, sends none for a quiet arrival, and removes a subscription the service reports gone
  - pyproject and tests/`test_zero_deps.py` gain pywebpush, cryptography and what they require, and nothing else; the daemon contacts only a subscription's endpoint; obligation o11 holds

### t13 — embodiment: the run and arrival bus kinds, local only

- instruction: Both sides of the event contract in one task. No page rendering here beyond the type and the switch case in useEventStream.ts.
- covers: c18, h9, c74, h57
- acceptance:
  - embodiment/bus.py gains the kinds with their required fields; both are in `LOCAL_ONLY_KINDS` and a test finds nothing forwarded to the broker client
  - tests/fixtures/events gains a fixture and schema entries; web/src/api/events.ts and its test gain the kinds; the parity tests on both sides pass; obligation o7 holds

### t14 — embodiment: the event inlet route with a credential of its own

- instruction: embodiment/http/server.py and guard.py only. The control is bound later. Obligation o1's first half is tested here.
- acceptance:
  - A new route accepts a relayed event only with the inlet's credential, which is its own 0600 file and opens no other route; the install secret is refused there; a body over the limit is refused with a declared code
  - The route's handler calls an injected control; unbound it answers 503; tests cover 401, duplicate id and size

### t15 — embodiment: the runs lane, the submit tool, status and the scrub

- instruction: First wiring task in embodiment/daemon/app.py; later wiring tasks depend on it so the file is changed by one task at a time. Bind the tool in `_turn_tools` for spoken and typed turns, never mesh turns. Say what was started in one sentence; 'stop' cancels (owner, q17).
- depends on: t7, t8, t13
- covers: c7, h4, c12, h6, c22, h13, c56, h43, c75, h58
- acceptance:
  - A spoken or typed turn on the operator's own words submits a run and returns its id within 2 seconds or a declared refusal; with the core stopped the turn ends with a spoken refusal and one degradation; nothing is dispatched with the default configuration
  - A lane off the turn thread reads each run's events by cursor and turns an end, a question and a failure into one arrival each; after a restart it attaches from the stored cursor
  - status has a runs block; run tokens and the inlet credential are in the scrub set and in no bus event, log or status; the barge-in and head start tests pass unchanged; obligation o2 holds

### t16 — embodiment: the run routes and the arrivals read

- instruction: embodiment/http/server.py plus the controls in daemon/app.py. Follow the todos routes for shape and tests.
- depends on: t9, t14, t15
- covers: c17, h8, c79, h62
- acceptance:
  - Guarded routes list and show runs and steer, stop and answer one; they send the token from the run book and an idempotency key; a response never holds a token; an answer to an answered question reports answered
  - With two questions pending, an answer from a turn is sent only once the run is named; a route returns the arrivals after a given one and marks one seen; obligations o4 and o15 hold

### t17 — embodiment: a turn the daemon starts, and how an arrival enters a turn

- instruction: daemon/app.py. Model on `_mesh_agent_turn` and `_mesh_begin`. Sessions for event-started turns are built without the ask detector. An unread arrival is re-read from the store after a restart.
- depends on: t9, t10, t15, t16
- covers: c24, h15, c32, h21, c41, h29, c43, h31, c46, h34, c59, h46, c73, h56
- acceptance:
  - An arrival with no turn running starts one completion with no operator words and read-only on-machine tools; its outcome is a reply or a chosen silence; it never runs while the operator's turn holds the conversation
  - An arrival during a turn enters that conversation's next completion inside the one fence; event-started turns have a named cap; a switch, on by default, turns daemon-started turns off and status shows it
  - Imperative text in memory, a chat message, a run's output and a relayed event causes no submit, steer, cancel or answer, by four tests that fail when their guard is removed; obligation o9 holds

### t18 — embodiment: the inlet wired to the store and the turns

- instruction: daemon/app.py binds the inlet control. Counters: accepted, duplicate, refused, stale, capped.
- depends on: t9, t14, t17
- covers: c31, h20, c76, h59, c77, h60
- acceptance:
  - A relayed event becomes one arrival on disk before the route answers; a repeated id stores nothing; an old event and a run in the run book are dropped and counted
  - A turn it starts is logged with its own via value and the write guard refuses remember, forget and `set_todo_done` in it; obligation o1 holds in full

### t19 — embodiment: an arrival in the audio

- instruction: Use the Unprompted seam in daemon/`recall_events.py` and the playback path that plays the warm-up silence. Do not change the ears thread or the barge-in path.
- depends on: t17, t18
- covers: c44, h32
- acceptance:
  - A tone plays when an arrival of level normal or urgent comes and the floor is free; Gwen's words wait for a gap inside the arrival's window and are dropped after it; nothing plays while the floor is held or live voice is off
  - A speech level cap in configuration decides which levels speak (default normal and urgent); barge-in stops the words within 0.2 seconds; obligation o10 holds

### t20 — embodiment: the context's points for the strip

- instruction: daemon/app.py plus one guarded read route. The points are vectors only.
- depends on: t11, t17, t19
- covers: c67, h55
- acceptance:
  - The daemon chunks the live conversation's context off the turn thread and serves the points, with no text, to the page; the points change when the context changes
  - The turn-latency tests pass with the chunking running

### t21 — embodiment page: arrivals in the chat, the unread mark and the catch-up

- instruction: web/src: a new component for the entry, the list's unread dot, the catch-up on connect. Follow MeshCards for untrusted text. Vitest for each state.
- depends on: t13, t16, t18
- covers: c33, h22, c42, h30
- acceptance:
  - An arrival shows as an entry in its conversation while a reply is streaming; a page that reconnects shows every arrival after the last one it saw; an unseen one is marked and status counts it
  - Each state is one word with a dot from the legend of docs/d5/design/Arrivals.dc.html

### t22 — embodiment page: the runs view and the run controls

- instruction: web/src: a new view in VIEWS and a client in web/src/api. Follow TodosView for a control with a server write and rollback.
- depends on: t21
- covers: c63, h50
- acceptance:
  - A Runs view lists runs with their dots and shows one run with its question, the choices, an answer field, steer, stop and its history, as in docs/d5/design/Runs.dc.html; the runs pane on the Ask view shows the same controls
  - No card, band or button is filled with a state colour

### t23 — embodiment page: the still strip on top of the chat

- instruction: web/: add the package at the released version, exact pin. Layout per docs/d5/design/Main.dc.html and PhoneChat.dc.html.
- depends on: t6, t20, t22
- covers: c64, h52, c66, h51, c69, h54
- acceptance:
  - The page mounts the strip form from the released embeddings-tumbler file, served from Gwen's origin, with vectors and no text; the no-external-origin check passes
  - The strip is collapsible by one control the keyboard reaches and the state is remembered; on scroll, at desktop and phone width, the strip and the input stay and only the history scrolls; it stops moving nothing because it does not move

### t24 — embodiment page: the manifest, the service worker and push

- instruction: web/ and the push routes in http/server.py with their controls. The push shows a level and a count only.
- depends on: t12, t18, t23
- covers: c47, h35, c49, h36
- acceptance:
  - The build ships a web manifest and a service worker in the wheel; the page subscribes and unsubscribes through guarded routes; an arrival of level normal or urgent sends a push and a quiet one sends none
  - The worker is versioned so a release replaces it, as the probe recorded

### t25 — embodiment: the release: counters, documents, version, rollout and roll back steps

- instruction: Version bump by embodiment's own skill. The four prompt files of embodiment say what D5 added. One pull request per wave of embodiment work is opened by the main agent, not by this task.
- depends on: t19, t24
- covers: c19, h10, c21, h12, c25, h16, c80, h63, c82, h65
- acceptance:
  - status counts the inlet's outcomes, proactive turns, pushes and each run's lane state, and every new failure has a declared code; README 'Not yet', the explain root, `TOOLS_BOUND` and the pinned version move together
  - The diff of D5 touches neither `mesh_client.py`, the ears thread, the barge-in path nor the loop call in turn.py, and the tests that pin them pass with no edit
  - A written rollout and roll back for the live unit exists; the state files carry format versions

### t26 — the relay: a guide and the live culture-rules configuration, with run events turned on

- instruction: First read culture-rules at its main for intake, placement and http.call (assumption c86, lapse l3). Live configuration and the core's unit change need the owner's go at that moment. The guide is tested by the OpenCode worker following it unaided.
- depends on: t5, t18, t25
- covers: c27, h18, c29, h19, c34, h23, c35, h24, c37, h25, c52, h39, c78, h61
- acceptance:
  - A guide says how to relay an event to Gwen: the rule per event type, the condition on source and time, the workflow, the http.call actor placed on Gwen's machine with the inlet's credential by grant reference; an agent that reads only the guide builds a relay
  - On the live machine the relay exists for the four event kinds of the acceptance, created with no change to culture-rules' code and not committed; an event whose source is Gwen's is not relayed
  - Run-event publishing is enabled on the core with no arrival older than the stated age reaching Gwen; the published message is unchanged; nothing in embodiment subscribes to the broker; obligations o13 and o14 hold

### t27 — the latency measurement on the rig

- instruction: Needs the owner at the rig. The chunker's threshold is measured in the same session and published.
- depends on: t25
- covers: c14, h7, c58, h45
- acceptance:
  - A published file gives end of speech to first audio for at least 30 spoken turns without a background run and at least 30 with one, in one session, with every turn's time, the load on the gateway, the chunking on, and both medians and p90s
  - Barge-in stops speech in under 0.2 seconds in both; the numbers are published also if the run slows the turns

### t28 — the silence pass on the rig

- instruction: Needs the owner at the rig. Embodiment issue 90 is closed only from this file.
- depends on: t25
- covers: c38, h26, c62, h49
- acceptance:
  - A published file gives at least 30 utterances not addressed to Gwen and the count she stayed silent for, whatever the number, and the degradation ledger before and after

### t29 — the live acceptance of D5 and its record

- instruction: Roll the live unit by the written steps. The owner writes the allow-list entry for Gwen's agent. Machines are named by role. Then validate-delivery and summarize-delivery.
- depends on: t4, t26, t27, t28
- covers: c1, h1, c2, h2, c9, h5, c26, h17, c39, h27, c51, h38, c53, h40, c54, h41, c55, h42, c57, h44, c60, h47, c61, h48
- acceptance:
  - docs/d5/acceptance.md has a row per result of embodiment issue 130 and per success signal, each with the command and what was seen; what was not run is NOT VERIFIED
  - On the live machine: a spoken run; a restart of the daemon and of the core during a run; four relayed events shown within 5 seconds once each; a question from Claude Code and from OpenCode answered from the page and by voice; a push with the page closed; an arrival in each of the five moments of the design
  - The built page is compared with the five design files and each difference is listed; no commit of D5 changed culture-chat's bridge; no run manager exists in embodiment

## Risks

- [unknown_nonblocking] Whether the Claude Code driver can carry a question through the Vercel AI SDK adapter is not known (frame park v1); the probe decides the size of the ask path task, and a 'no' for one harness changes what D5's acceptance can show (task t1)
- [unknown_nonblocking] Whether web push works for a page behind Cloudflare Access on the owner's phone, and how a service worker is updated behind the zone's cache (frame parks v2 and v3) (task t2)
- [unknown_nonblocking] Almost all daemon wiring lands in one file, embodiment/daemon/app.py (about 10,700 lines), so tasks t15 to t20 are a chain and cannot run in parallel; a merge between them needs the full embodiment suite (task t15)
- [unknown_nonblocking] The rig measurements (latency, silence, the phone) need the owner present, and a local-model run shares the gateway with Gwen's turns; the dates of t27 to t29 depend on the owner (task t27)
- [unknown_nonblocking] Embodiment's checkout has uncommitted and untracked files that are not this project's, and its live unit runs 0.25.1 from a detached worktree while main is 0.25.3; all work happens in new worktrees from main and the first rollout also carries 0.25.2 and 0.25.3 (task t25)
- [unknown_nonblocking] The quality of Gwen's own replies to arrivals in Hebrew is unmeasured (frame park v4); the acceptance records what was seen, not a rate (task t29)
- [unknown_nonblocking] Live configuration of culture-rules, enabling run-event publishing on the core's unit, the allow-list entry and the inlet's credential in grant are acts on the live machine; each needs the owner's go at that moment (task t26)
