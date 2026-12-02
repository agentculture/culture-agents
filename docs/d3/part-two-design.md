# D3 part two design record

Task `t15` of the plan `docs/plans/2026-11-30-d3-chat-split.md`. This is a
decision document for the owner and a human gate: no part two code task
(`t16` to `t21`) starts until the section [Owner approval](#owner-approval)
says approved. The owner approved it on 2026-12-02 with changes; the answers
are in [The owner's answers](#the-owners-answers) and are written into the
decisions. Nothing here is built. Every behaviour below is **(planned, part
two)**. No code was written for this record.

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
| 10. Embedding | The gateway's `gemma2-embed` lane at 256 dimensions. A separate program on the node, `culture-chat embed`, one request at a time, none while the gateway says hold. Vectors are stored in Postgres with pgvector and are not events. Message text may go to another machine of the owner's mesh to be embedded. | `t19` |
| 11. Compaction | The originals always stay. A compaction is a new signed event that names a stretch of a conversation and carries what it was compressed to. A separate program on the room's home node writes it. The operator, the program itself and an agent in the room may ask for it. | `t20` |
| 12. Resident agents | The owner approves resident agents for culture-chat one at a time. People are in chat, a few agents are in chat, and most repository agents are workers that take runs. An approved agent needs a culture-chat transport in cultureagent, a new part two task. No agent is in both networks at once. | `t22` (new) |
| 13. Storage | Postgres holds the registry of people, grants and sessions, and the vectors. The node's signed message log stays in its present store. `psycopg` is an approved dependency of culture-chat. | `t16`, `t19` |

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

**Which repository holds it.** The owner asked whether the web program
belongs in culture-chat or in a new repository, and accepted the
recommendation: culture-chat, in its own package that imports nothing from
the node, so that it can be moved out later. It speaks only the client
protocol, and a page and the frames it reads change together, so one
repository means one release for both.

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
   soonest, with no mail provider and no password store. Its weakness, which
   the owner accepted: any program on the same machine can connect to loopback
   and write that statement itself, so this mode is for machines where only
   the owner's own code runs. A device that joined the network without a user
   carries no statement and is refused.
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
passwords as argon2id, which the standard library cannot check. Decided:
password hashes are not imported; an imported person sets a password once
through a mailed link at first app sign-in. `argon2-cffi` is not added.

## Decision 4: who enforces the access rules

**Recommendation.** The node.

- The node keeps the registry: people with their state (approved, invited,
  removed, banned, deleted), grants per email and room, consents, personal
  agent credentials. It is kept in Postgres (Decision 13) and only the node
  reads and writes it. Agent accounts stay in `accounts.json` as today.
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
And the guest rule needs a sandbox to send guests to: the rule and its test
are built in the node (a guest's session can reach only rooms marked as
sandbox and only an allow-list of frames), and turning guests on, and the
sandbox itself, wait for D6 (the owner's answer 9).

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
- **Where vectors live.** In Postgres with pgvector (Decision 13), keyed by
  message id. They are not events and are not sent over links. The web program
  gives them to signed-in clients for rooms they may see, as a full set and
  then as appends. No message text goes to the drawing.
- **Where text is embedded.** The owner treats the mesh as one system: where
  the gateway forwards the embedding lane to another machine of the mesh,
  message text goes there. It never goes outside the mesh, and the page says
  where it was embedded.

Two departures from the spec, both approved. `c43` says embedding reaches the
server "as ordinary events"; vectors are rows in Postgres instead. `h14` says
text is embedded on the node; it may be embedded on another machine of the
mesh. One thing still stands in the way: the gateway's admission signal is not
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
- **Who may ask (the owner's answer).** The operator, from the CLI and with
  the page's "Compact now" control; the program itself when the load passes
  the room's budget; and an agent that is a member of the room and may write
  in it, for that room only. A person who is not the operator may not ask,
  and the page does not show them the control.
- **What it is to a reader.** Model output. A client shows it as such; it
  never carries a mention and is never an instruction.

What compaction changes for an agent. A run does not read the room, so a run
is not affected. A resident agent approved for culture-chat (Decision 12) is
given the room's context as defined above: its compactions, then the messages
after the last one. That is built with the transport in `t22`, not in `t20`.
For an agent still on IRC nothing changes; its harness keeps its own context.

## Decision 12: resident agents while both networks run (`v11`)

**The owner's answer.** People are in chat. A few resident agents are in chat,
each approved by the owner one at a time. Most repository agents are not
residents of a room: they are workers that take runs on their repository.

- cultureagent's daemon builds its IRC transport directly. Presence in
  culture-chat needs a second transport there. That is a new part two task,
  `t22`, built after the page is on the owner's phone. It is a change to
  cultureagent, tracked there as an issue.
- An agent is on one network only, set in that agent's own configuration. The
  two networks copy nothing between them (`c42`), so one question asked in
  both would start two turns.
- No agent moves without the owner naming it. Until one is named, every
  resident stays on IRC.
- An approved agent reads the room's context with its compactions
  (Decision 11) and may ask for a compaction of that room.
- Version 1 has no direct messages, so an agent in culture-chat is reached by
  a mention in a room.
- Worker agents take part as they do now: through runs and the bridge.

The voice agent posts to IRC today. Whether it is one of the approved agents
is the owner's choice like any other; until then nothing produces spoken
messages in culture-chat.

## Decision 13: storage (the owner's answer to questions 5 and 6)

- **Postgres** holds the registry of people, grants, consents and sessions
  (Decision 4), and the vectors with pgvector (Decision 10).
- **The node's signed message log stays in its present store.** Part one's
  storage and its acceptance results are not touched.
- **The driver.** `psycopg` is approved as a runtime dependency of
  culture-chat, an exact pin like the others.
- **Which database.** A new database for the chat, with its own user, in the
  Postgres with pgvector that already runs on the x86_64 machine for another
  product. Its password comes from an environment file with mode 0600, never
  from a tracked file.
- **The other nodes.** They use the same database over the mesh, which the
  owner treats as one system. What that costs: while that machine cannot be
  reached, sign-in and the conversation view stop on the other nodes. Message
  delivery and links do not, because they need only the node's own store. The
  node must keep delivering to open sessions on its last read of the registry
  and must refuse new sessions, never allow them, when it cannot read it.
- **Not checked.** That instance gives no port to its host today, so how a
  node reaches it is not set up. It is the operator's change to make, with the
  owner's go, before `t16` can be accepted on a real node.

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
| 6a | The culture-chat transport in cultureagent (`t22`) | one agent the owner names is present in a room and answers a mention |
| 7 | Acceptance on a real node and the owner's approval of the built UI (`t21`) | recorded with its date |

## What each part two task takes from this record

| Task | Decided here |
| --- | --- |
| `t16` access rules | Decisions 1, 4, 5, 7, 8, 9 and 13: client protocol 2, the registry in Postgres read by the node, the `web` mark, the queries, the scope replay, the rewind points on disk, `run.notice` |
| `t17` import | Decision 3: what is carried (state, grants, consents, credentials, bans, deletions, nickname holders) and what is not (password hashes, unless the dependency is approved; Cloudflare Access) |
| `t18` UI | Decisions 2, 3 and 6: the web program on loopback, the two proofs, the stack, the run card that only replies in the thread |
| `t19` conversation view | Decisions 10 and 13 and the two fixes: the model and its dimensions, the embed program, the pgvector table, the admission read |
| `t20` compaction | Decision 11: the event, the context and load, the compact program on the home node, who may ask |
| `t22` agents in chat (new) | Decisions 11 and 12: the transport in cultureagent, one network per agent, the room's context with its compactions |
| `t21` acceptance | every item this record marks as not run or not checked |

## Where this record departs from the spec

The owner approved each on 2026-12-02. They are deviations `d9` to `d15` of
the plan, all approved, and task `t22` is confirmed.

- `c43` says embedding reaches the server as ordinary events. Vectors are rows
  in Postgres with pgvector (Decisions 10 and 13).
- `h14` says message text is embedded on the node. It may be embedded on
  another machine of the owner's mesh (Decision 10).
- The spec says the server is one Python program per node with its own store.
  The registry of people and the vectors are in Postgres, shared by the nodes,
  and culture-chat gains the `psycopg` dependency (Decision 13).
- `c8` rule 3 names direct messages. Version 1 has none, so the rule is built
  for mentions only (Decision 4).
- Version 1's text promises per-room narrowing of a link. Decision 8 takes
  the promise out.
- Version 1 has one version number. Decision 1 makes it two.
- The plan has no task that puts a resident agent in culture-chat. Decision 12
  adds one, `t22`, and compaction then shapes what such an agent is given.
- `t19`'s "for typed chat and voice" is met by the view accepting any message.
  Spoken messages arrive only if the owner approves the voice agent for chat.

## Owner approval

Status: approved 2026-12-02

The owner approved this record on 2026-12-02 with the changes below, which are
written into the decisions above. No question is open.

## The owner's answers

| Question | Answer |
| --- | --- |
| 1. Two protocol numbers, client and link | Approved. |
| 2. A separate `culture-chat web` program on loopback | Approved, in culture-chat as its own package, not in a new repository (Decision 2). |
| 3. The private network's statement as the first proof of a person | Approved, after the weakness in Decision 3 was explained. |
| 4. Imported people's passwords | A new password once through a mailed link. `argon2-cffi` is not added. |
| 5. Where vectors live | In Postgres with pgvector, not in a local table and not as events. Postgres also holds the registry of people, grants and sessions. The message log stays in its present store. `psycopg` is approved. A new database in the instance that already runs (Decision 13). |
| 6. Text embedded on another machine of the mesh | Approved. The mesh is one system. |
| 7. `gemma2-embed` at 256 dimensions | Confirmed. |
| 8. Who may ask for a compaction | The operator, the system itself, and an agent. Not every person who may write. |
| 9. Guests | Approved as recommended: the rule and its test are built; guests stay off until D6. |
| 10. Resident agents | Approved for chat one at a time. People in chat, a few agents in chat, most repository agents as workers. A transport task is added after the page is on the phone, and compaction feeds such an agent's context. |
| 11. Per-room narrowing of a link | Taken out of the protocol text, as recommended. |
| 12. The page on the phone at step 2 | Approved. |

Two readings of the answers are this record's, not the owner's words, and are
to be corrected if wrong: "an agent" in answer 8 is an agent that is a member
of the room and may write in it, asking for that room only; and the other
nodes use the one database over the mesh (Decision 13).
