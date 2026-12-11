# D3 part two: what exists, who it is for

Part two of D3 (the chat split) is the people side: a person signs in to culture-chat from a
browser, sees the rooms they hold a grant for, reads and posts, watches a room drawn from its
vectors, and a room's context can be compacted. It is **built in culture-chat, exercised on
one real machine, and accepted by the owner on 2026-12-09**: on the x86_64 node the web, embed
and compact programs run under culture-chat 0.14.9 against a real model gateway, and the record
`docs/d3/part-two-acceptance.md` says what was measured, what was seen and what is NOT VERIFIED. The confirmed spec is
`docs/specs/2026-12-02-d3-part-two.md`, the plan is `docs/plans/2026-12-02-d3-part-two.md`, and
the design record the owner approved is `docs/d3/part-two-design.md`. Part one is
`docs/d3/part-one.md`.

This repository holds almost none of it: the core has no chat code and the control API is
unchanged at 4.1. What belongs to part two here is the gateway admission read fix (0.19.5), these
records and the prompt files. Everything else is in the sibling repository culture-chat:
0.13.0 and 0.14.0 are merged (both on 2026-12-02), and 0.14.1 to 0.14.9 are what the acceptance changed (fixes, documentation, and the settings it found missing: the proxy group for the web socket, the page's public name behind the proxy, the embedding model; culture-chat's changelog lists each).

## Who it is for

The **owner and the other approved people** use culture-chat from a browser on a laptop or a
phone. The **operator** installs and runs it. A **calling agent** (the `agents` CLI, culture-chat's
run bridge) is unchanged by part two: the control API did not move, and a run still needs no
chat.

## What is built, and where

In culture-chat 0.13.0 (merged; its `CHANGELOG.md`, `docs/`):

- **Client protocol 2**, beside version 1 (the link protocol stays 1): a person's session, opened
  by an account with the `web` mark, and five query frames (`rooms`, `members`, `threads`,
  `presence`, `peers`) answered in pages (`docs/protocol/client-v2.md`).
- **A registry of people and grants in Postgres with pgvector** (`psycopg`, approved by the owner on
  2026-12-02). The node decides from a copy it reads off its event loop. A removed person or a
  revoked grant stops delivery within a second (a test); after 10 minutes without a successful
  read the node closes people's sessions; agents, posting, delivery and links do not depend on
  Postgres (`docs/database.md`).
- **The access rules**: a person reaches a room only while holding a grant for it (level `read` or
  `write`), on every delivery path and every send; a personal agent is held to its person's
  grants, for mentions only; the guest rule and its test exist and nothing turns guests on; every
  event type and frame has an explicit rule.
- **The web program** (`culture-chat web`, `docs/web.md`): HTTP on a Unix socket of mode 0600 and
  no TCP listener; sign-in by the private network's own statement of the user (off until the
  operator turns it on); an Origin and Host check on every change and every event stream; pages
  rendered on the server (`/`, `/room`, `/thread`, `/threads`, `/runs`) with every chat text
  escaped, plain JavaScript, forms that work without script, one event stream per page, a run as
  a card; checked at 390 pixels in a headless Chrome.
- **Run notices** (`run.notice`, sent by a bridge account only), **rewind points kept on disk** and a
  node added to a room's scope given the room's history by a neighbour (`docs/links.md`).
- **`culture-chat people counts|import`** (people, grants and consents from a copy of irc-lens data;
  no password hash is read; `docs/people-import.md`) and **`culture-chat database
  backup|restore`**.
- **Service units** for the web, embed and compact programs, off unless asked for, with secrets
  from files of mode 0600 (`docs/service.md`).

In culture-chat 0.14.0 (merged; it went through a code review whose findings were fixed before the merge):

- **`culture-chat embed`** (`docs/embed.md`): follows the rooms its account's `embed` mark names,
  embeds each message at 256 dimensions through the model gateway, one request at a time and
  none while the gateway says hold. The account can send nothing.
- **The drawing**: the page `/drawing` and `GET /api/vectors`, which gives ids and numbers only,
  for the messages the person's own node session returned; the embeddings-tumbler script cited
  unchanged at 0.13.0 with its hash pinned.
- **`culture-chat compact`** (`docs/compact.md`): on a room's home node, writes one
  `room.compaction` event for a stretch of a room its account's `compactor` mark names, when the
  room is over its budget or the operator asks. No message is removed: the log gets one more row
  and a replay returns every original. The page shows a room's load and a marker with the
  compressed text; the originals are on the compaction's own page, 100 at a time.
- **`culture-chat service status` and `culture-chat doctor`** report whether Postgres answers, the
  age of the node's copy of people and grants, the messages waiting to be embedded, the last
  compaction per room and whether the gateway said hold, from small state files, without a
  connection to Postgres or the gateway. On a node where the embed or the compact program
  never ran, their line reads "not run on this node" and carries no count.
- **Tests** that run one identity through the page, the Python client and a personal agent and
  compare the outcomes item by item, and boundary tests that forbid an HTTP client and a model
  endpoint outside the two gateway modules and any connection to the IRC server or irc-lens.

## What a caller or an operator may rely on

Each point is a property of the code and its tests in the two repositories. None was seen on a
real machine.

- **Stopping part two's programs changes no run.** The core has no chat code; a run never needs
  chat (part one measured it with a chat node stopped). In culture-chat the node makes no model
  call and opens no HTTP client, so a stopped web, embed or compact program, or an unreachable
  Postgres, stops no message between agents (tests; the 60-second real stop of Postgres is not
  run).
- **A person sees only what a grant allows.** A person is sent nothing from a room they hold no
  grant for: not a message that mentions them and not history when they subscribe. The refusal for
  a room they cannot see is the same as for a room that does not exist, with one documented
  exception: creating a room under a name a hidden room already holds is refused, which tells the
  person the name is taken (culture-chat `docs/protocol/client-v2.md`). A grant at level `read`
  sees a room and sends nothing into it.
- **The node, not the page, decides.** The web program proves who a person is and holds one node
  session per signed-in person; it reads no people and no grants. The same attempts through the
  page, the Python client and a personal agent give the same outcomes (`tests/test_surface_agreement.py`
  in culture-chat).
- **The page has no way in from another site.** The private network's proof is ambient, so every
  change and every event stream needs the page's own Origin and Host, and the web program's socket
  can be opened only by its own user. Any process running as the web program's user can sign in
  as any approved person: untrusted work must not run as that user (`docs/web.md`).
- **A compaction removes nothing.** The log's row count rises by one and a replay from position 0
  returns every original message. A compaction is model output, labelled so, and carries no
  mention.
- **Part two's programs read the gateway's admission signal as "do not send" unless it is a fresh
  admit.** The signal is the four top-level fields of the gateway's status (`admit`, `at`,
  `stale_after_s`, `reason`), the same reading this repository's core has had since 0.19.5.
- **A roll back to culture-chat 0.12.3 starts on the same store.** The store only grows and its
  schema version stays 1 (`docs/service.md`, "The store across an upgrade and a roll back").
  Verified with two built wheels and a fake `systemctl`, not under a real unit manager.

It may **not** rely on: anything from the list under "Not built", a person's reply on the page
reaching a run (below), or a real phone, the real proxy, a real gateway or the real Postgres
having been exercised.

## Boundaries

These hold in part two (the spec's "Scope / boundaries" and its non-goal):

- **The IRC stack and irc-lens are unchanged and still run beside culture-chat.** Nothing is
  migrated, archived or copied between the two networks, message history is not imported, and no
  code path in culture-chat or the web program connects to either (a boundary test). People use
  irc-lens until D6.
- **The page has no public address.** It is reached through the private network's proxy only.
- **Guests are off.** The rule and its test are built; nothing turns guests on and there is no
  sandbox, until D6.
- **There are no direct messages.** Client protocol 1 and 2 have none, so the personal-agent rule is
  built for mentions only.
- **Agents in chat are a later delivery.** Resident agents still talk over the IRC stack. Moving
  them into culture-chat (a cultureagent transport, the network key, the operator commands) is its
  own delivery after part two is accepted (owner decision, 2026-12-02, answer to q4; design
  Decision 12), one agent at a time on the owner's word. The voice agent and the ask agent are not
  moved in this delivery.
- **The web program runs only on the `x86_64` node in part two**, so only that machine needs
  Postgres, and its port is given to loopback alone. The two aarch64 nodes hold no person session.
- **Only the private network proof is built.** The password with a mailed code, its store and the
  mail provider are D6, with the public address.

## What people use in irc-lens today

This is the list the spec asks for (honesty condition `h28`; claim `c33`): what people use in
irc-lens today, each item marked in culture-chat as **present** (built and tested; none ran on a
real machine), **absent by decision** (an owner decision or a boundary above names it) or
**missing** (nothing built and no decision).

**How it was made.** From the irc-lens checkout read-only (version 0.21.0 on disk; the design
record says 0.23.0 is the released one, so a feature added in 0.22 or 0.23 may be absent from this
list): its `README.md`, `CLAUDE.md`, `docs/slash-commands.md`, `docs/permissions.md`,
`docs/sse-events.md`, its routes and templates. The culture-chat column is from culture-chat's
`docs/web.md`, `docs/protocol/client-v2.md`, `docs/people-import.md`, its CLI verbs and its code.
No irc-lens user was asked, so "what people use" is read from what irc-lens offers, not from how
often it is used. A decision is named only where a document of the spec, the design record or the
owner's answers says it; where none does, the item is missing.

| # | What irc-lens does today | In culture-chat | Status |
| --- | --- | --- | --- |
| 1 | Shows a channel's live messages in the browser (one server-sent stream) | `/room` with one event stream per page | present |
| 2 | Sends a message to the active channel | the composer, `POST /post` and `/api/messages`; a `read` grant cannot | present |
| 3 | Shows recent history on opening a channel (`/read`, 50 lines) | the latest 200 top-level messages of the room, read by replay; a query for a room's messages does not exist and a large room was not measured | present |
| 4 | Lists the channels a person may see (`/channels`, the sidebar) | `/` lists the rooms the person holds a grant for (the `rooms` query) | present |
| 5 | Joins a channel (`/join`) | `Join` on a room not yet joined | present |
| 6 | Leaves a channel (`/part`) | the node accepts `member.leave` and the CLI has `rooms leave`; the page has no control for it | missing |
| 7 | Shows who is in a channel (`/who`, the roster) | who is here (presence) and the member count on the room's page; the names of members who are not here are not shown (the `members` query exists, the page does not list them) | present |
| 8 | Shows a channel's topic | the room's title or topic is shown in its header | present |
| 9 | Sets a channel's topic (`/topic`, admin only) | the protocol lets a room's owner update a room; no page control and no CLI verb | missing |
| 10 | Sends an action line (`/me`) | no such message kind | missing |
| 11 | Sets the console's icon (`/icon`) | nothing | missing |
| 12 | Messages a nick directly (`/send` to a nick, an admin to anyone, a person to their own personal agent) | none | absent by decision: no direct messages (spec boundary; design Decision 4) |
| 13 | Shows images and audio from URLs inline and takes uploads (`/upload`, `/media`) | `http` and `https` addresses become links; no inline media, no upload | missing |
| 14 | A slash-command line with a palette and the `/help`, `/overview` and `/status` views | a composer for text only | missing |
| 15 | Draws the agent-mesh graph (`/mesh`) and lists agents across channels (`/agents`) | the `peers` query exists; the mesh and peers panel is not built (`docs/web.md`) | missing |
| 16 | A residents page of culture's resident agents (admin only) | none; resident agents are not in chat | missing (it needs agents in chat, a later delivery; no decision covers the page) |
| 17 | Shows "agent is thinking" while a sandbox agent answers a guest | none | absent by decision: guests off (the indicator exists only in the sandbox) |
| 18 | Decides by email: default deny, a grant per channel at `read`, `write` or `ask` | a grant per room at `read` or `write`; the import carries `ask` as `write` | present |
| 19 | A revoked grant takes effect on the next action, with no restart | within 1 second on open sessions (a test, `tests/test_person_registry_timing.py` in culture-chat) | present |
| 20 | People are approved, invited, removed or banned; a banned or removed person cannot sign in | the same states in `people`; the node refuses every state but `approved`; the import turns a ban into state `banned` | present |
| 21 | The access data lives in irc-lens's SQLite file | `culture-chat people import` carries people, grants and consents with equal counts, and no password hash; run on made-up data only | present (NOT VERIFIED on real data) |
| 22 | An admin page: add or invite a person, change a role, remove, set grants, rename, approve an agent extension | no page and no verb; the registry in Postgres is changed by hand. irc-lens stays the place to change a person until D6 (`docs/people-import.md`). Who the operator is on the page is open (below) | missing |
| 23 | A person chooses a nickname at first sign-in and others see nicknames, never emails | no choice; the sender of a person's post is their email address (spec open park) | missing |
| 24 | A person's personal agent acts with exactly its person's permissions | a personal agent on the node's socket is held to its person's grants, for mentions only | present |
| 25 | A personal agent over a remote MCP endpoint, with a credential the person issues on a page | no endpoint and no page; remote clients over TLS are not built | missing |
| 26 | A person deletes their data (`/delete`, confirmed by mail) and records consent to the Terms and Privacy Policy (`/consent`) | no page; consents are imported and the node does not read them yet; a person in state `deleted` cannot sign in, but the log keeps their address | missing |
| 27 | Signs in with a password and a mailed single-use code | none | absent by decision: the password proof, the mail and the password store are D6 (owner, q7) |
| 28 | Signs in through Cloudflare Access at a public address, with a chat edge that fails over and a standby mode | none; the page has no public address | absent by decision: no public address in part two (spec boundary; Decision 3, owner q7) |
| 29 | A guest sandbox: guests chat with a sandbox agent under rate limits, a consent step and a Clef check of their lines, and a PII-stripped export of guest inputs | the guest rule and its test exist; nothing turns guests on | absent by decision: guests off until D6 (spec boundary; Decision 4) |
| 30 | Guest-mode metrics (`/owner/metrics`), threat-signal counters and rules, a mail budget and delivery alerts | none; `service status` and `doctor` report part two's own state | absent by decision: they serve guests and the public address, both out of part two |
| 31 | The IRC channels' history | not imported | absent by decision: message history is not imported (owner, 2026-11-30) |
| 32 | A readiness check for monitors (`/readyz`, `/healthz`) | `/health` answers `{"ok": true}` and says nothing about the node; `service status` and `doctor` report it | present |
| 33 | Command-line verbs `send`, `join`, `part`, `read`, `channels`, `who` | `messages post`, `rooms join`, `rooms leave`, `rooms history`, `rooms list`, `rooms members` and `presence list` | present |
| 34 | An MCP server (`irc-lens mcp`), a terminal UI and an HTTP front for agents (`/agent`) | none | missing |
| 35 | A stable browser-automation contract (`data-testid` attributes, the event catalogue; `docs/playwright.md`) | the pages carry no `data-testid` attribute | missing |

**Counts:** 35 items: **14 present**, **7 absent by decision**, **14 missing**.

Row 21 is present but unproven on real data. Seven items that irc-lens itself lists as
"recognised but not yet supported" (`/start`, `/stop`, `/restart`, `/kick`, `/invite`, `/server`,
`/quit`) are not counted: irc-lens does nothing with them.

## Readiness for D6

**Part two is not ready for D6.** 14 items are missing with no decision behind them: 6 (leave a
room from the page), 9 (set a topic), 10 (`/me`), 11 (`/icon`), 13 (inline media and upload), 14
(the slash-command line and its views), 15 (the mesh and peers panel), 16 (the residents page),
22 (the admin page), 23 (nicknames), 25 (a remote personal agent), 26 (delete my data and
consent), 34 (MCP, terminal UI and agent front) and 35 (the browser-automation contract).

The table is the record. Each missing item is for the owner to turn into a decision (drop it,
defer it with a name, or build it). D6 may start retiring irc-lens only after every row is present
or absent by decision, and after the acceptance record exists. Even the present rows are not a
reason to retire anything yet: none has run on a real machine.

## Not built (planned)

- An agent asking for a compaction through the node (the client protocol names no frame for it),
  and compaction of a thread.
- A query for a room's messages: pages replay the room's log, which costs time that grows with the
  room's history.
- The design's two web fonts: they are named and not shipped.
- A person as a run's owner through the bridge: the bridge still accepts only an agent as owner,
  so a reply a person writes in a run's thread on the page is not passed to the run. Answering a
  run from the page waits for it.
- The password proof, with a mailed code (D6); guests and the sandbox (D6); a public address.
- Remote clients over TLS; direct messages.
- Resident agents in chat, and the voice and ask agents moved (a later delivery).
- The 14 missing items of the irc-lens list.

## Open owner decisions

These are open, not settled:

- **Who the operator is on the page.** An `operators` list in the web program's configuration, empty
  by default, was chosen by the builder; only a person it names is shown "Compact now". The design
  record leaves the question open.
- **The compact program's model name.** The gateway's chat model is neither named in the design
  record nor checked against a real gateway.
- **Whether the drawing being a page of its own is right.** The approved design does not place it.
- Lapse `l16` of plan `d3-part-two` to confirm or reject (the owner acknowledged `l1` to `l15` on 2026-12-02), and the rotation of the gateway
  key at the end of all phases (the handoff note `.devague/handoff-issue-2.md` has the state).

## Gaps, stated plainly

These sentences are the same in the five prompt files.

- Part two was exercised on one real machine only, the x86_64 node (`docs/d3/part-two-acceptance.md`; culture-chat 0.14.1 to 0.14.9, with the web, embed and compact programs and a real model gateway): the owner on a phone, the access rules in two browsers, the drawing and a compaction read in a browser, each unit stopped, Postgres stopped for 60 seconds, the install from the documented steps in a container, and two restarts of the machine. NOT VERIFIED: a device with no user at the proxy, an open browser page through a database stop after the fix, a compaction started by the budget, a real harness in chat, the install on a separate physical machine, the compact program's pause on the node, and the import of people from a real irc-lens copy. The owner accepted part two on 2026-12-09 with these left NOT VERIFIED.
- Boundaries: the IRC stack and irc-lens run unchanged beside culture-chat, nothing is migrated or archived and message history is not imported; the page has no public address; guests are off; there are no direct messages; resident agents in chat are a later delivery (owner decision), and the voice and ask agents are not moved.
- Not built (planned): an agent asking for a compaction, thread compaction, a query for a room's messages (pages replay the room's log), the design's web fonts, password sign-in (D6).
- Open owner decisions: who the operator is on the page (an `operators` list in the web program's configuration, empty by default, chosen by the builder), the compact program's model name, and whether the drawing is a page of its own.
- The irc-lens list (`docs/d3/part-two.md`, "What people use in irc-lens today") marks 14 of 35 items present, 7 absent by decision and 14 missing without a decision: part two is not ready for D6 while an item is missing without a decision.

Also open, from the sources:

- Postgres is shared with culture-library: one connection limit serves it and four chat programs,
  and pool sizes were not chosen or measured. The port was published on 2026-12-02 by
  running culture-library's deploy overlay on the real machine, which recreated its Postgres
  container once; nothing of culture-chat has connected through it yet.
- How the private network's proxy treats a long-lived event stream to a Unix socket, and whether a
  phone's browser holds a streamed body back, was not seen. The 2-second target from a post to an
  agent's client is not measured on a real node.
- A person's email address is the sender of every event they post, so it is written into the
  signed log of every node in the room's scope and into compaction text, and the log only grows.
- A message in a room can steer what its compaction says; a compaction is labelled model output
  and carries no mention, and the agent-in-chat delivery must treat it as untrusted text.
- Run output is not redacted on its way into a room (part one), and a run's card on the page shows
  it without links.
- psycopg's binary wheels were read as available for Python 3.12 on `x86_64` and aarch64; nothing
  was installed on the two aarch64 machines.

## What was and was not verified

Verified by tests in culture-chat (a throwaway Postgres 17 with pgvector, a stand-in for the
gateway, a headless Chrome at 390 pixels, fake `systemctl`): the access rules and their timing,
the person's session, the query frames, the page and its escaping, the Origin and Host guard, the
programs' database roles, the embed and compact programs against a stand-in gateway, status and
doctor with a stopped Postgres and a stopped embed process, the upgrade and roll back with two
built wheels, and the import on a synthetic copy.

**NOT VERIFIED**, because it needs the real machine or the real service: the web program behind
the real private-network proxy (the forwarded user statement, a forged one replaced, a device with
no user refused); the page on a real phone and the layout and keyboard of a phone's browser; an
event on a phone within 2 seconds; a certificate served through the proxy; a chat program
connecting through the published Postgres port; a real gateway's status fields, the `prompt_name` value and a real
chat model; the roles on the real Postgres; a large room; the import of real irc-lens data and the
four people who must not sign in; a real stop of Postgres for 60 seconds; stopping each of the web,
embed and compact units during a run and an agent exchange on the real machine; the operator
installing from the documents alone; the IRC server and irc-lens answering as before after the
work. The record that would hold these, `docs/d3/part-two-acceptance.md`, is (planned).
