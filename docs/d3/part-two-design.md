# D3 part two design record

Task `t15` of the plan `docs/plans/2026-11-30-d3-chat-split.md`. This is a
decision document for the owner and a human gate: no part two code task
(`t16` to `t21`) starts until the section [Owner approval](#owner-approval)
says approved. Nothing here is built. Every behaviour below is **(planned,
part two)**. No code was written for this record.

It settles what the plan says it must: how a person signs in (parked item
`v13`), what compaction does to stored messages and who performs it (`v8`),
which model embeds messages and how the producer reaches the gateway (`v9`),
the UI's stack and where it is served from, where a resident agent is present
while both networks run (`v11`), how a client lists rooms, members and threads
and reads presence (deviation `d2`), and the three protocol gaps of deviation
`d4`. It does not reopen what the spec settled: a person is an email address,
the server is one Python program per node and makes no model call, the four
access rules of irc-lens are kept, message history is not imported, and the
IRC stack and irc-lens stay as they are until D6.

Machines are named by role only. The only example node name is `thor`. No host
name, address or key is written here.

## Summary of recommendations

| Decision | Recommendation | Built by |
| --- | --- | --- |
| 1. Protocol versions | Give the client protocol its own version, separate from the link protocol. Part two moves the client protocol to 2 (new frames) and keeps the link protocol at 1, adding only new event types, which version 1 already allows. The three installed nodes keep linking while they are upgraded one at a time. | `t16` |
| 2. Where the UI is served | A third program on the node, `culture-chat web`: HTTP on loopback only, written on the standard library, with server-sent events for live updates. It is a client of the node's socket. The operator puts it on a private network or behind a tunnel; the program never listens on a public address by itself. | `t16`, `t18` |
| 3. How a person signs in | Two proofs, one registry. On a private network: the identity the private network's own proxy vouches for (first to build). For a public address: a password plus a mailed single-use code, as irc-lens does today. Either way the email must be an approved person in the node's registry, and every request is checked against it again. | `t16`, `t17` |
| 4. Who enforces access | The node, not the web program. The node holds the registry of people and grants, signs a person's events, and stops delivery on an open session when a grant is revoked. The web program only proves who the person is. | `t16` |
| 5. Queries | Four new client frames answer from tables the node already keeps: rooms the participant may see, a room's members, a room's threads, and presence. A fifth lists the node's links for the "peers" view. | `t16`, `t18` |
| 6. The UI's stack | Pages rendered by the server, plain JavaScript with no build step and no framework, one stylesheet, a strict content security policy. The embeddings-tumbler script is cited into the repository at a pinned version. | `t18`, `t19` |
| 7. A node added to a room's scope later | Build what version 1 already promises: a neighbour in the scope replays the room to the added node, and the receive rules judge each event by the scope at its place in display order. No change on the wire. | `t16` |
| 8. Narrowing a link | Do not build per-room narrowing in part two. Narrowing is what exists: forget or revoke a neighbour. Correct the protocol text. Keep the rewind points on disk, which the open findings ask for anyway. | `t16` |
| 9. The run marker on notices | A new event type, `run.notice`, sent only by a bridge identity and never a mention. A new event type is the one addition version 1 allows without a new major version. | `t16` |
| 10. Embedding | The gateway's `gemma2-embed` lane at 256 dimensions. A separate program on the node, `culture-chat embed`, one request at a time, none while the gateway says hold. Vectors stay in a local table of that node and go only to that node's signed-in clients. | `t19` |
| 11. Compaction | The originals always stay. A compaction is a new signed event that names a stretch of a conversation and carries what it was compressed to. A separate program on the room's home node writes it. People who may write in the room may ask for it. | `t20` |
| 12. Resident agents | A resident agent stays on IRC during part two. No resident is present in both networks at once. Moving one is a per-agent operator choice that needs a culture-chat transport in cultureagent, which no part two task builds. | none in part two |

## What was read

Three read-only passes over the code on 2026-12-01, and the owner's approved
design (the design canvas named in `c40`, page "Design": a room with a run
card, the same space by voice, and a room on a phone).

- **People today.** irc-lens 0.21.0 on disk (0.23.0 is the released one; scope
  finding `v6`). A person signs in with a password (argon2id) and a mailed
  single-use code; Cloudflare Access is the older path and still works. An
  approved person is a row in a `users` table with state `approved`. Grants are
  per email and per channel. One SQLite file holds users, grants, consents,
  agent credentials, bans, deletions, sessions and nickname holders. The web
  layer is aiohttp with server-rendered pages and server-sent events, on
  loopback, behind a tunnel.
- **Protocol version 1.** Ten client frames, none of which lists anything. The
  node already keeps tables for rooms, members, threads and presence and has
  read functions for them that no frame uses. `hello` accepts an agent only. A
  new event type is the only compatible addition; any new frame or field is a
  new major version, and nodes of different major versions do not link.
- **The gateway.** Embedding lanes are served through the model gateway's
  `/v1/embeddings`. `gemma2-embed` gives 768 dimensions with shorter forms of
  128, 256 and 512. The gateway needs a key. On the x86_64 acceptance machine
  both embedding models are served by another machine of the mesh through the
  gateway, not locally.
- **embeddings-tumbler 0.13.0.** One script with no dependencies. A page mounts
  it, gives it a set of vectors, and appends more without a restart. It needs
  no message text. Its mode switch and its provenance line cannot be turned off
  by an option.
- **Resident agents.** cultureagent's daemon builds its IRC transport directly.
  culture-chat's Python client has what a transport needs for rooms, posts,
  mentions and presence, but not direct messages, which version 1 does not
  have.

## Decision 1: how part two changes the protocol

Version 1 has one number for everything, and its rule is strict: a new frame
is a new major version, and different major versions do not link. Part two
needs new client frames (queries, a person's session). Client frames never
cross a link. Under the present rule they would still stop every link until
all nodes were upgraded together.

**Recommendation.** Split the number in two.

- The **link protocol** stays at 1. Part two adds only new event types to it
  (Decisions 9 and 11), which version 1 allows: an older node stores and
  forwards a type it does not know and does not deliver it.
- The **client protocol** becomes 2. `hello` and `welcome` carry it. A node
  answers a version 1 client as before, so the run bridge and the Python
  client of 0.12 keep working against a newer node.
- Decision 7 changes how a node judges events it receives, not their shape.
  An older node keeps refusing what it refuses today; nothing breaks.

What this costs: two version numbers to explain. What it buys: the three
installed nodes upgrade one at a time, as the cores now can.

## Decision 2: where the UI is served from

**Recommendation.** A third program, `culture-chat web`, with its own unit
beside the node and the bridge.

- It speaks HTTP/1.1 on a loopback address only, written on the standard
  library's asyncio. Live updates are server-sent events; sends are POSTs.
  No WebSocket. No new dependency.
- It is a client of the node's Unix socket, like the bridge. It holds no rooms,
  no grants and no messages of its own.
- It never binds a public or private network address by itself. The operator
  chooses how it is reached: the private network's own HTTPS proxy on that
  machine (which gives the page a real certificate on the machine's private
  name), or a tunnel for a public address later. This is how irc-lens is
  deployed today.
- A fault in HTTP handling cannot stop the node, and the node keeps no HTTP
  code.

The alternative, an HTTP listener inside the node, saves one unit and puts a
browser-facing parser in the process that holds every message. Not
recommended.

## Decision 3: how a person signs in (`v13`)

The question is what proves who the person is. The registry of who is approved
and what they may see is the same whatever the answer (Decision 4).

**Recommendation.** Two proofs, chosen per deployment by the operator, both
off until configured.

1. **Private network proof (built first).** When the web program is reached
   only through the private network's HTTPS proxy on the same machine, that
   proxy states which signed-in network user made each request. The web
   program accepts that statement only from loopback and only when the
   operator has turned this mode on, and the stated address must be an approved
   person. Nothing is typed. This is what puts the page on the owner's phone
   soonest, with no mail provider and no password store.
2. **App proof (built second, needed before any public address).** A password
   and a mailed single-use code, the two steps irc-lens uses today, with its
   limits: the same answer for a known and an unknown address, attempts
   limited per address and per source, a session ended by a password change.
   Passwords are stored with scrypt from the standard library. Mail goes
   through the provider irc-lens already uses, over HTTPS from the standard
   library.

Sessions, for both: a random id in a cookie (`HttpOnly`, `Secure`,
`SameSite=Lax`); only its hash is stored; refused after 7 days idle or 30 days
in all, the values irc-lens uses.

What is not carried: Cloudflare Access as a proof. The public address stays
with irc-lens until D6.

One thing the import cannot carry without a new dependency: irc-lens stores
passwords as argon2id, which the standard library cannot check. Recommended:
do not import password hashes; an imported person sets a password once
through a mailed link at first app sign-in. The alternative is to approve the
`argon2-cffi` dependency so existing passwords keep working.

## Decision 4: who enforces the access rules

**Recommendation.** The node.

- The node keeps the registry: people with their state (approved, invited,
  removed, banned, deleted), grants per email and room, consents, personal
  agent credentials. It is one more file beside `accounts.json`, read again
  when it changes, as accounts are.
- The web program signs in to the node with an account that carries a `web`
  mark, as the bridge carries a `bridge` mark. Only such a session may open a
  session for a person, naming the proof it checked. The node signs the
  person's events, as version 1 already says it does.
- Every check is made by the node at the time of the event: may this person
  see this room, post in it, join it. A grant removed while a session is open
  stops delivery on that session within a second, the way a revoked agent
  account does today.
- This is what makes rule 4 of `c8` checkable: every surface (the web program,
  the Python client, a personal agent) goes through the same node checks, and
  the agreement test compares what each surface lets one identity do.

Two limits to state now. Version 1 has no direct messages (they stay on the
IRC stack until D6), so the personal agent rule is built for mentions only.
And the guest rule needs a sandbox to send guests to; see open question 9.

## Decision 5: queries (deviation `d2`)

**Recommendation.** Five new frames in client protocol 2. Each answers from
state the node already keeps, limited to what the asking participant may see.

| Frame | Answers | From |
| --- | --- | --- |
| `rooms` | the rooms the participant is a member of or may join, with title, topic, home node and whether it is joined | the `rooms` and `room_fields` tables, the membership map, and for a person the grants |
| `members` | a room's members and their state | the `members` table |
| `threads` | a room's threads: root, number of replies, last activity, closed or not | the `threads` table and the log |
| `presence` | the last known presence of the participants who share a room with the asker | the `presence` table |
| `peers` | the node's links: the neighbour's name, whether it is caught up | the link status the node already writes |

Each answer is a page with a cursor, at most 1 MiB. A thread today exists in
the table only once it has a reply or was closed; the `threads` answer will
list a root message with no replies as well, which needs the node to mark
roots when it stores them.

## Decision 6: the UI's stack

**Recommendation.**

- Pages rendered by the web program from templates in the package; plain
  JavaScript modules served as files; one stylesheet. No framework, no
  bundler, no npm in culture-chat.
- A content security policy of `default-src 'self'`. The approved design uses
  two web fonts; they are served from the node, never from a third party.
- The layout is the approved one: rooms and who is here, the conversation with
  a run as a card, threads, runs, the peers, and the voice view; one column at
  390 px with four tabs.
- The run card shows what the bridge posted and nothing else. Its choices send
  an ordinary reply in the run's thread, which the bridge passes on once if it
  comes from the run's owner. The page never calls the control API.
- embeddings-tumbler is one script. It is cited into culture-chat at a pinned
  version with its checksum and licence (Apache 2.0), not installed as a
  dependency. Its mode switch and provenance line are hidden by the page's own
  stylesheet, as the approved design does; the page states the model and the
  number of messages in its own words.

## Decision 7: a node added to a room's scope later (deviation `d4`, gap 1)

Today such a node never holds the room: it refuses the room's later events
because it never stored the room's creation, and it would refuse the creation
because the creation's own scope does not name it.

**Recommendation.** Build the replay version 1 already describes, and the
display-order rule it marks as planned.

- When a node commits a `room.scope` event that adds a node, each neighbour in
  the scope that links to the added node replays the room to it: the creation,
  every event since, in the order of its log.
- The added node accepts a room's creation that leaves it out when a later
  signed `room.scope` from the room's home node includes it. It holds the
  replayed events until it has seen that `room.scope`, then judges each event
  by the scope at that event's place in display order.
- Every event is still the original, signed by its origin. Nothing is
  re-signed or summarised. A replay of something already held is dropped, as
  today.

The cost is one read of the replaying node's whole log for each added node,
which version 1 already accepts for a first link. The alternative, admitting
the node from that moment on without history, is cheaper and breaks the
spec's promise that a room's history can be read from any node that holds
it (`c35`).

## Decision 8: narrowing a link locally (deviation `d4`, gap 2)

Version 1 says an operator may refuse a neighbour, refuse an origin, or allow
only some rooms over a link. The first two exist (`links forget`, `links
revoke`). The third does not, and it has a real cost: a node that stays in a
room's scope but receives the room over a narrowed link holds the room with
holes, and passes the holes on.

**Recommendation.** Do not build per-room narrowing in part two. One owner
runs every node today, so nothing needs it yet, and the gap it opens is worse
than what it prevents. Correct the protocol text to say what exists. Build
one thing from this area now: write the rewind points to disk, so that events
refused for an unknown origin are replayed after `links admit` across a
restart as well. That is an open finding of part one.

If a second operator joins the mesh, the design to take up is a local policy
file checked last on receipt, refusing with the code version 1 already has
(`refused_by_policy`), with the narrowed rooms shown in `links status`.

## Decision 9: the run marker on notices (deviation `d4`, gap 3)

A "not passed on" notice is an ordinary post today, because the run marker
allows only `question` and `result`. Adding a third value changes a closed
shape, which older nodes refuse.

**Recommendation.** A new event type, `run.notice`: the room, the thread, the
post it answers, the run's id and a short text. Only a bridge identity may
send it, checked where it is created, as for run posts. It never carries a
mention, and a client shows it as run output. An older node stores and
forwards it and does not show it.

## Decision 10: embedding (`v9`)

**Recommendation.**

- **Model.** The gateway's `gemma2-embed` lane (EmbeddingGemma), asked for 256
  dimensions, with the document prompt. embodiment already uses this lane for
  recall. 256 dimensions is enough for a drawing and keeps 1,800 messages
  under 2 MB. One model per view; the page names it.
- **Producer.** A separate program on the node, `culture-chat embed`, with its
  own unit. It follows the node's log as a client, embeds each new message of
  the rooms it is given, and sends at most one request at a time. Before each
  request it reads the gateway's status; when the gateway says hold, or its
  answer cannot be read, it sends nothing and tries again later. Messages are
  delivered whether or not it runs.
- **Reaching the gateway.** A loopback address only. The key comes from an
  environment file with mode 0600 beside the bridge's, never from a tracked
  file or the page.
- **Where vectors live.** In a local table of that node, keyed by message id.
  They are not events and are not sent to other nodes. The web program gives
  them to that node's signed-in clients for rooms they may see, as a full set
  and then as appends. No message text goes to the drawing.

Three things the owner must know before approving this one (open questions 5
to 7). The spec's `c43` says embedding reaches the server "as ordinary
events"; this recommendation keeps vectors local, which honours `h14` but
departs from that sentence. On a machine whose gateway forwards the embedding
lane to another machine, message text leaves the node to be embedded, which
`h14` does not allow as written. And the gateway's admission signal is not
readable today (see [Before part two](#before-part-two-two-things-to-fix)).

## Decision 11: compaction (`v8`)

**What it does to stored messages: nothing.** The log is signed and only grows;
no event is replaced or removed.

**Recommendation.**

- A compaction is a new event type, `room.compaction`. It names a room or a
  thread, the first and last message of the stretch it covers, the model that
  wrote it, and the text the stretch was compressed to (within the 64 KiB an
  event may hold). It is signed and reaches every node in the room's scope
  like any event.
- **The context of a conversation** is then its compactions followed by the
  messages after the last one. **The load** is the number of messages in that
  context, and an estimate of their size, against a budget set per room. The
  page shows the load; a compaction makes it fall; a marker stands in the
  conversation where the stretch was, with the time; opening it shows the
  compressed text and the original messages, which are still there.
- **Who performs it.** A separate program, `culture-chat compact`, on the
  room's home node only, so that one stretch is not compacted twice. It asks
  the gateway's chat model, one request at a time, and not while the gateway
  says hold. Its account carries a `compactor` mark; the node refuses a
  compaction event from any other sender, as it does for run output.
- **Who may ask.** A person who may write in the room, with the page's
  "Compact now" control; the operator, from the CLI; and the program itself
  when the load passes the room's budget. An agent may not ask.
- **What it is to a reader.** Model output. A client shows it as such; it
  never carries a mention and is never an instruction.

What compaction does not do in part two: change what any agent is given. The
resident agents are on IRC and their harness keeps its own context
(Decision 12), and a run does not read the room. Compaction in part two is
what people see and what the conversation view draws.

## Decision 12: resident agents while both networks run (`v11`)

**Recommendation.** A resident agent is present in IRC only during part two.

- cultureagent's daemon builds its IRC transport directly; presence in
  culture-chat needs a second transport there, which is a change to
  cultureagent and belongs to the migration (D6) unless the owner asks for it
  sooner. No part two task builds it.
- No agent is present in both at once. The two networks copy nothing between
  them (`c42`), so one question asked in both would start two turns.
- When the transport exists, the operator chooses per agent, in that agent's
  own configuration, and the choice is one network.
- Agents still take part in culture-chat during part two, as they do now:
  through runs and the bridge, and through the Python client.

The same holds for the voice agent: it posts to IRC today. The conversation
view is built for any message, typed or spoken, but nothing produces spoken
messages in culture-chat during part two.

## Before part two: two things to fix

These are defects found while reading, not design choices.

1. **The admission signal is read in the wrong place.** culture-agents reads
   the gateway's status for an `admission` object. The gateway's own change
   (lobes-cli issue 346) documents the same four fields at the top level of
   the status. Read side by side, culture-agents would call every gateway
   "not consulted" and never hold on it. Neither side was run for this record.
   The embed and compact programs of Decisions 10 and 11 depend on this
   signal, so it is checked against a running gateway and corrected first.
2. **The gateway on the x86_64 acceptance machine does not serve the field at
   all**, whatever its version says. It needs the released gateway before
   `t19` or `t20` can show "no request while the gateway says hold".

## The order of building

The owner asked to open the page from a phone as early as possible. That
needs sign-in and the page, not the import or the drawing.

| Step | What | Shows |
| --- | --- | --- |
| 1 | Client protocol 2: a person's session through the web mark, and the five queries (Decisions 1, 4, 5); the registry of people and grants with the four rules' tests (`t16`) | the rules pass on one node |
| 2 | `culture-chat web` with the private network proof, and the first pages: rooms, a conversation, posting, a run card (`t18`, first half) | **the owner opens it from a phone** on the private network |
| 3 | Decisions 7 to 9 (`t16`, protocol part) | a room widened to a third node shows its history there |
| 4 | The import of people's data and the app proof (`t17`, Decision 3) | equal counts; the four who must not sign in cannot |
| 5 | The rest of the UI: threads, runs, peers, the phone layout checked at 390 px (`t18`, second half) | the approved design, page by page |
| 6 | Embedding and the conversation view (`t19`), compaction (`t20`) | after the two fixes above |
| 7 | Acceptance on a real node and the owner's approval of the built UI (`t21`) | recorded with its date |

## What each part two task takes from this record

| Task | Decided here |
| --- | --- |
| `t16` access rules | Decisions 1, 4, 5, 7, 8 and 9: client protocol 2, the registry in the node, the `web` mark, the queries, the scope replay, the rewind points on disk, `run.notice` |
| `t17` import | Decision 3: what is carried (state, grants, consents, credentials, bans, deletions, nickname holders) and what is not (password hashes, unless the dependency is approved; Cloudflare Access) |
| `t18` UI | Decisions 2, 3 and 6: the web program on loopback, the two proofs, the stack, the run card that only replies in the thread |
| `t19` conversation view | Decision 10 and the two fixes: the model and its dimensions, the embed program, the local table, the admission read |
| `t20` compaction | Decision 11: the event, the context and load, the compact program on the home node, who may ask |
| `t21` acceptance | every item this record marks as not run or not checked |

## Where this record departs from the spec

Each needs the owner's word, and is recorded as a deviation when approved.

- `c43` says embedding reaches the server as ordinary events. Decision 10
  keeps vectors in a local table (open question 5).
- `h14` says message text is embedded on the node. On a machine whose gateway
  forwards the embedding lane, it is not (open question 6).
- `c8` rule 3 names direct messages. Version 1 has none, so the rule is built
  for mentions only (Decision 4).
- Version 1's text promises per-room narrowing of a link. Decision 8 takes
  the promise out.
- Version 1 has one version number. Decision 1 makes it two.
- No part two task moves a resident agent or the voice agent (Decision 12),
  so `t19`'s "for typed chat and voice" is met by the view accepting any
  message, not by spoken messages arriving.

## Owner approval

Status: pending

No part two code task (`t16`, `t17`, `t18`, `t19`, `t20`, `t21`) starts until
this line reads `Status: approved` with a date, and with any changes the owner
asked for written into the decisions above. The answers to the open questions
below are recorded here when they are given.

## Open questions for the owner

Each can be answered in a line. The recommended answer is given first.

1. Approve two protocol numbers, client and link, so that part two's new
   frames do not stop the links between nodes (Decision 1)?
2. Approve a separate `culture-chat web` program on loopback, reached only
   through the private network's proxy or a tunnel, rather than an HTTP
   listener inside the node (Decision 2)?
3. Approve the private network's own statement of who the user is as the
   first proof of a person, accepted from loopback only and only when the
   operator turns it on (Decision 3)? It is what gets the page onto a phone
   first.
4. For the app proof: should imported people set a new password once through
   a mailed link (recommended, no new dependency), or do you approve the
   `argon2-cffi` dependency so their irc-lens passwords keep working?
5. May vectors stay in a local table of each node and go only to that node's
   clients (recommended), although `c43` says "as ordinary events"? As events
   they would be copied to every node in a room's scope.
6. Where the gateway forwards the embedding lane to another machine of your
   mesh, may message text go there to be embedded (recommended: yes, inside
   the mesh only, and the page says where it was embedded), or must the embed
   program run only on a machine that serves the model itself?
7. Is `gemma2-embed` at 256 dimensions the model for the conversation view
   (Decision 10)?
8. Compaction: may any person who can write in a room ask for it, and may the
   program compact by itself when the load passes the room's budget
   (Decision 11)? Or only the room's owner and the operator?
9. Guests: rule 1 of `c8` sends a guest to a sandbox with a command
   allow-list. Recommended for part two: build the rule and its test in the
   node (a guest's session can reach only rooms marked as sandbox and only an
   allow-list of frames), and leave turning guests on, and the sandbox itself,
   to D6, since irc-lens stays the public entry point until then. Or should
   part two also run a guest sandbox?
10. Resident agents stay on IRC through part two, and none is in both
    networks (Decision 12). Or do you want a culture-chat transport in
    cultureagent as a part two task?
11. Per-room narrowing of a link is taken out of the protocol text for now
    (Decision 8). Agreed?
12. The order of building puts the page on your phone at step 2, before the
    import and before the drawing. Agreed?
