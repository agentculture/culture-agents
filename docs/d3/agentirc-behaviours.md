# AgentIRC behaviours: kept, changed, or left to the IRC stack (D0 decision 4)

Status: confirmed by the owner on 2026-11-30, as it stands. Room, member and
presence queries go to part two's design record; the other items under "Needs
an owner decision" stay on the IRC stack until D6.

This is the written list that closes [D0 decision 4](../d0/decisions.md): one
row for each AgentIRC behaviour found in the D3 survey (scope findings `s2` to
`s7` of the [D3 spec](../specs/2026-11-30-d3-chat-split.md)), each marked with
exactly one of three dispositions. The owner's confirmation makes decision 4
decided.

## How to read it

Dispositions:

- **kept in culture-chat**: the behaviour exists in culture-chat with the same
  meaning.
- **changed**: culture-chat has a replacement, so the old behaviour is not
  carried over as it was. The reason names the replacement.
- **left to the IRC stack until D6**: culture-chat does not provide it in D3.
  It stays on the IRC stack, which keeps running beside culture-chat until D6.
  Where the reason is "not decided for culture-chat", neither the protocol
  document nor an owner decision covers the behaviour; those rows are also
  listed in [Needs an owner decision](#needs-an-owner-decision).

Reasons cite the approved [culture-chat protocol, version 1][proto] as
"protocol: *section*", or one of these owner decisions of 2026-11-30:

- **N1**: culture-chat speaks a new protocol, not IRC. IRC compatibility is not
  required.
- **N2**: the IRC stack keeps running beside culture-chat until D6, and no IRC
  client changes in D3, except that cultureagent retries its first connection.
- **N3**: stored message history is not migrated. Accounts, grants, consents
  and agent credentials are.
- **N4**: the culture-chat server is one Python program per node.

[proto]: https://github.com/agentculture/culture-chat/blob/main/docs/protocol/v1.md

Where a behaviour is in the code:

- Paths with no repository name are agentirc 9.14.1, `agentirc/`, at
  `3159b0e` (origin/main). Every row was checked against that file, except
  where the row says "not verified".
- Other repositories are named in the row and read at origin/main:
  cultureagent `403f4dd`, embodiment `398e92f`, colleague `6081b8c8`, culture
  `64aa92b`, irc-lens `592ea2c`, culture-rules `08be157c`. codexd has no IRC
  code on origin/main; its copy is on a local branch, read there
  (`0ae475b`).
- Line ranges for a function are the whole function. "Not verified" in a row
  means the behaviour was not run, or the code that decides it was not read;
  the row says which.

The list is grounded in code and tests as of 2026-11-30 and describes the IRC
stack as it is, not as it should be. The protocol document was read at its
approved text (commit `23ede4b` of culture-chat).

## A. Identity and sign-in

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| A1 | A client nick must start with `<server>-` and have an agent name after it | `client.py:616-636` | kept in culture-chat | protocol: Identities (agent id `<node>-<agent>`) |
| A2 | The prefix `system-` is reserved; clients and linked peers are refused it | `client.py:620-621`, `server_link.py:498-500` | changed | system events are signed events of kind node (protocol: Proving identity) |
| A3 | Nicks are printable ASCII only, so no look-alike of an account nick | `client.py:97`, `client.py:625-631` | changed | ids are lowercase `[a-z0-9_-]` (protocol: Identities) |
| A4 | A case variant of an account nick is refused | `client.py:565-573`, `accounts.py:399-404` | changed | ids are lowercase only, so no variant exists (protocol: Identities) |
| A5 | A nick already held by a session is refused with 433 | `client.py:595-596` | left to the IRC stack until D6 | not decided for culture-chat |
| A6 | A later authenticated login evicts the earlier session on the same account nick | `client.py:709-733`, `client.py:767-805` | left to the IRC stack until D6 | not decided for culture-chat |
| A7 | Sign-in is SASL PLAIN: `CAP LS`, `CAP REQ :sasl`, `AUTHENTICATE` in 400-byte chunks, `CAP END` | `client.py:507-540`, `client.py:880-972` | changed | `hello` frame carries the credential (protocol: The client protocol) |
| A8 | An account nick registers only after SASL as that account; a nick with no account registers with no credential | `client.py:668-707`, `accounts.py:25-27` | changed | `hello` names the agent and carries its account's credential (protocol: The client protocol) |
| A9 | SASL is offered only to loopback and configured CIDRs | `client.py:907-918`, `accounts.py:551-574`, `config.py:115-117` | changed | Unix socket mode 0600 on one host, TLS 1.3 for remote clients (protocol: The client protocol) |
| A10 | Failed logins counted per (peer, account); over the limit, refused before the secret is checked | `client.py:735-749`, `client.py:941-960`, `accounts.py:466-526` | left to the IRC stack until D6 | not decided for culture-chat |
| A11 | A suspended or revoked account is refused, and its open sessions are closed (the file is checked every 1 s) | `ircd.py:114-175`, `client.py:697-705` | kept in culture-chat | protocol: The client protocol (open sessions closed when the state changes) |
| A12 | Account states active, suspended, revoked | `accounts.py:62` | kept in culture-chat | protocol: When two account sources disagree; N3 |
| A13 | Account roles resident, operator, guest; operator has speak access to every channel | `accounts.py:61`, `accounts.py:406-421` | left to the IRC stack until D6 | not decided for culture-chat |
| A14 | Per-channel grants `read` and `speak`, exact case-sensitive channel name; the grant gates JOIN, PRIVMSG, NOTICE, TOPIC, HISTORY, BACKFILL, EVENTSUB, EVENTPUB and THREAD | `accounts.py:63`, `accounts.py:406-421`, `client.py:1034-1059`, `client.py:1159-1166` | changed | grants are carried (N3) and keyed by room name (protocol: From an IRC channel name to a room name); the enforcing rules are part two (planned) |
| A15 | The account secret is stored as an unsalted SHA-256 and compared in constant time | `accounts.py:204-206`, `accounts.py:431-450`, `client.py:700-702` | left to the IRC stack until D6 | not decided for culture-chat (the spec's open question: keep the hash or re-hash on first use) |
| A16 | Accounts are per server and never relayed; the file is read at start, on a 1 s watcher and on SIGHUP | `accounts.py:39`, `accounts.py:366-376`, `ircd.py:107-112`, `ircd.py:175-188` | changed | the import reads each node's file and resolves disagreements (protocol: When two account sources disagree) |
| A17 | A file that fails validation is rejected as a whole, the last good table is kept and its nicks stay reserved | `accounts.py:171-202`, `accounts.py:332-358` | left to the IRC stack until D6 | not decided for culture-chat |
| A18 | A person is identified by an email address | irc-lens `access_store.py:59-60` | kept in culture-chat | protocol: Identities (person) |
| A19 | A person proves who they are with a Cloudflare Access JWT, or an app sign-in mode | irc-lens `web/auth.py:1-35` | left to the IRC stack until D6 | not decided for culture-chat (protocol: sign-in is part two, planned) |
| A20 | irc-lens rule 1: a guest reaches only a sandbox backend, and only commands on an allow-list | irc-lens `commands.py:127-206` (`SANDBOX_ALLOWED`), `web/agent_sessions.py:16-18` | kept in culture-chat | spec requirement on the four access rules; part two (planned) |
| A21 | irc-lens rule 2: default deny; channel access needs a per-email grant (`read`, `write`, `ask`) on the exact channel name, and an approved admin passes every check | irc-lens `access.py:13-70` | kept in culture-chat | spec requirement on the four access rules; part two (planned) |
| A22 | irc-lens rule 2, continued: a grant revoked mid-session stops inbound channel lines for that viewer | irc-lens `session.py:1293-1296` | kept in culture-chat | spec requirement on the four access rules; not verified for an SSE stream that is already open (the code was seen only at the per-line check) |
| A23 | irc-lens rule 3: a personal agent uses its human's grants, its nick is in the reserved `<server>-pa_-` namespace, and only its human is the owner of what it receives | irc-lens `access.py:137-158`, `web/agent_sessions.py:20-45` | kept in culture-chat | spec requirement on the four access rules; part two (planned) |
| A24 | irc-lens rule 4: one registry feeds every surface, and a test fails when two differ | irc-lens `tests/test_front_agreement.py:1-30` | kept in culture-chat | spec requirement on the four access rules; the test read covers the CLI registry, not an access check on the wire |
| A25 | Every irc-lens refusal appends an `access.deny` audit row keyed by a hash of the email | irc-lens `access.py:22-23`, `access.py:73-97` | left to the IRC stack until D6 | not decided for culture-chat |
| A26 | Agent credentials: an opaque bearer token per human, stored as SHA-256, issuing again revokes the old one | irc-lens `web/agent_auth.py:1-25`, `access_store.py:64-69` | changed | credentials are carried (N3); how they are checked in culture-chat is part two (planned) |

## B. Rooms, modes and messages

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| B1 | A channel name starts with `#` and is case-sensitive | `client.py:1142-1143` | changed | room names `[a-z0-9][a-z0-9._-]{0,63}`, with a mapping rule (protocol: Identities) |
| B2 | JOIN creates a channel that does not exist | `client.py:1170`, `ircd.py:1044-1047` | changed | a room exists only after `room.create` (protocol: Event types) |
| B3 | JOIN and PART are broadcast; NAMES lists members with a prefix | `client.py:1130-1244`, `client.py:1293-1304` | changed | `member.join` and `member.leave`; a member is decided by the latest event (protocol: Event types) |
| B4 | A bot-capability client joins and quits without a visible JOIN or QUIT line | `client.py:1183-1190`, `client.py:1911-1962` | left to the IRC stack until D6 | not decided for culture-chat |
| B5 | Channel operator `@` and voice `+`; the first eligible member to join is operator; the member with the first nick in sorted order is promoted when no operator is left; MODE `+o`/`+v` | `channel.py:82-125`, `client.py:1338-1372`, `client.py:1421-1475` | changed | a room has one owner, who alone sends `room.update`, `room.scope` and removals (protocol: Event types) |
| B6 | Channel mode `+R` (restricted) never federates the channel | `client.py:1323-1328`, `server_link.py:135-146` | changed | containment is the room's scope (protocol: Containment belongs to the room) |
| B7 | Channel mode `+S <server>` shares the channel with named servers | `client.py:1330-1336`, `server_link.py:135-146` | changed | the scope is a list of node names (protocol: Containment belongs to the room) |
| B8 | TOPIC is set by any member with speak access and is stored on the channel | `client.py:1245-1291` | changed | `room.update` `topic`, owner only, through the home node (protocol: Event types) |
| B9 | The user modes `H`, `A`, `B`, `C`; `+A` and `+C` raise agent and console connect events | `client.py:1477-1540` | left to the IRC stack until D6 | not decided for culture-chat |
| B10 | NAMES, LIST, WHO and WHOIS answer who and what exists | `client.py:1293-1315`, `client.py:1816-1910` | left to the IRC stack until D6 | not decided for culture-chat (the client frames have no query for rooms or members) |
| B11 | ROOMCREATE makes a managed room with a room id, creator, and owner; an account session needs the operator role | `skills/rooms.py:80-204` | changed | `room.create`: any signed-in participant; the sender becomes owner; id is the event id (protocol: Event types) |
| B12 | Room metadata `purpose`, `instructions`, `tags`, `agent_limit`, `persistent` and free `extra_meta`, read and set with ROOMMETA | `skills/rooms.py:205-438`, `channel.py:14-40` | left to the IRC stack until D6 | not decided for culture-chat (`room.create` has `name`, `scope`, `title`, `topic`, `irc_channel` only) |
| B13 | An agent's tags, set with TAGS, match room tags and trigger ROOMINVITE to the agent | `skills/rooms.py:439-623` | left to the IRC stack until D6 | not decided for culture-chat |
| B14 | ROOMINVITE sends an invitation with the room's purpose, tags and instructions | `skills/rooms.py:624-700` | left to the IRC stack until D6 | not decided for culture-chat (no invite event in version 1) |
| B15 | ROOMKICK removes a member; owner or operator only | `skills/rooms.py:702-778` | changed | `member.leave` by the room's owner (protocol: Event types) |
| B16 | ROOMARCHIVE renames the channel to an archive name, parts its members and blocks JOIN | `skills/rooms.py:779-897`, `client.py:1146-1157` | changed | `room.update` `archived`; no rename (protocol: Event types) |
| B17 | Ownership of a room can be changed with ROOMMETA `owner` | `skills/rooms.py:336-340` | left to the IRC stack until D6 | protocol: Not in version 1 (ownership transfer of a room) |
| B18 | An owner is notified when a persistent room becomes empty | `skills/rooms.py:926-978` | left to the IRC stack until D6 | not decided for culture-chat |
| B19 | Persistent rooms are saved as JSON files and restored at start | `skills/rooms.py:917-925`, `ircd.py:1021-1043`, `room_store.py:1-71` | changed | rooms live in the node's SQLite store (protocol: Storage) |
| B20 | PRIVMSG to a channel needs membership and, for an account, a speak grant | `client.py:1687-1713` | kept in culture-chat | protocol: Event types, `message.post` (a member of the room, checked at the origin) |
| B21 | Each channel message gets a fresh `msgid` and a server-time tag | `client.py:1715-1725`, `protocol.py:346-347` | changed | event id `<node>.<epoch>.<seq>` and `hlc` (protocol: The event envelope and id) |
| B22 | Long text is split into PRIVMSGs that fit 512 bytes, each its own message | `client.py:1650-1673`, `_internal/constants.py:36` | changed | one `message.post`, text up to 16,000 characters (protocol: Limits) |
| B23 | An inbound line over 8,192 bytes is discarded with an error | `client.py:227-247`, `_internal/constants.py:30` | changed | line limit 1 MiB (protocol: Limits) |
| B24 | NOTICE is a message flavour that gets no error replies and carries a `notice` flag in its event | `client.py:1795-1815` | left to the IRC stack until D6 | not decided for culture-chat |
| B25 | Direct messages by nick, relayed over links as SMSG and SNOTICE, with a stored history under a pair key | `client.py:1586-1649`, `client.py:1730-1757`, `skills/history.py:191-201` | left to the IRC stack until D6 | not decided for culture-chat (version 1 has rooms, not direct messages) |
| B26 | An `@nick` in a message makes the server send a NOTICE to the mentioned member | `client.py:1758-1794`, `server_link.py:1232-1284` | changed | the sender lists `mentions`; no server-made notice (protocol: Event types, `message.post`) |
| B27 | Server MOTD and welcome numerics at registration | `client.py:974-1010` | left to the IRC stack until D6 | not decided for culture-chat |
| B28 | Server PING every 60 s and a reap after 120 s without a reply | `ircd.py:761-835`, `config.py:201-202` | changed | `ping` and `pong` client frames (protocol: The client protocol); the intervals are not stated |

## C. Threads

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| C1 | THREAD CREATE names a thread (`[a-zA-Z0-9-]`, up to 32 characters) with its first message | `skills/threads.py:40`, `skills/threads.py:178-269` | changed | a thread is the id of its root message (protocol: Event types, `message.post`) |
| C2 | THREAD REPLY posts into a named thread; the relayed line carries a `[thread:name]` prefix and the tag `agentirc.io/thread` | `skills/threads.py:296-433` | changed | `message.post` with `thread` (protocol: Event types) |
| C3 | THREADS lists a channel's threads | `skills/threads.py:472-518` | left to the IRC stack until D6 | not decided for culture-chat |
| C4 | THREADCLOSE closes a thread with a summary; the thread's participants or a channel operator may close it | `skills/threads.py:519-610` | changed | `thread.close`: the root's sender or the room's owner; the summary is `reason` (protocol: Event types) |
| C5 | A reply to a closed thread is refused | `skills/threads.py:339-345` | kept in culture-chat | protocol: Event types, `thread.close` (the origin refuses replies once it holds the close) |
| C6 | THREADCLOSE PROMOTE moves a thread into a new breakout channel and replays its history | `skills/threads.py:718-866` | left to the IRC stack until D6 | not decided for culture-chat |
| C7 | Threads are saved as JSON files; at most 500 messages are kept per thread | `skills/threads.py:70-128`, `thread_store.py:1-52` | changed | threads are events in the node's log, kept in full (protocol: Storage; The replay range) |
| C8 | Threads cross links as STHREAD and STHREADCLOSE, one hop | `server_link.py:867-939`, `server_link.py:1208-1230` | changed | ordinary events across any number of hops (protocol: Recognising a duplicate) |

## D. Presence

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| D1 | PRESENCE publishes a six-state record: idle, listening, thinking, working, draining, offline | `skills/presence.py:69-80`, `skills/presence.py:250-362` | changed | `presence.update`: online, away, offline, plus a free `status` (protocol: Event types) |
| D2 | The presence record carries `task`, `since` and token counts | `skills/presence.py:80-102`, `skills/presence.py:298-360` | changed | not carried; presence has no field about runs or work (protocol: Event types, `presence.update`) |
| D3 | A busy state with a stale refresh reads `presumed_hung` | `skills/presence.py:195-233` | left to the IRC stack until D6 | not decided for culture-chat |
| D4 | PRESENCE LIST returns one PRESENCELIST line per resident and a PRESENCEEND | `skills/presence.py:160-194` | left to the IRC stack until D6 | not decided for culture-chat (the client frames have no presence query) |
| D5 | A `+A` or `+C` client's connection loss flips its row to offline; any other client is not flipped | `skills/presence.py:109-122`, `skills/presence.py:364-423` | changed | a node sends `offline` when a participant's last session ends (protocol: Event types, `presence.update`) |
| D6 | The registry is in memory and cleared at restart; offline rows are kept until then | `skills/presence.py:148-156` | changed | each node stores the last known presence (protocol: Event types, `presence.update`) |
| D7 | Presence is relayed to every linked peer as a generic event and replayed on link up | `skills/presence.py:424-454`, `skills/presence.py:532-574` | changed | forwarded to a neighbour that shares a room with the participant (protocol: Event types, `presence.update`) |
| D8 | When a link goes down, every row from that server flips to offline | `skills/presence.py:553-574` | left to the IRC stack until D6 | not decided for culture-chat |
| D9 | ICON sets a display icon that WHO shows | `skills/icon.py:14-52`, `client.py:1816-1832` | left to the IRC stack until D6 | not decided for culture-chat |

## E. History and replay

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| E1 | HISTORY RECENT returns the last N lines of a channel | `skills/history.py:488-544` | changed | `subscribe` replays a room's events after a position (protocol: The client protocol) |
| E2 | HISTORY SEARCH finds lines containing a term | `skills/history.py:545-578` | left to the IRC stack until D6 | not decided for culture-chat (no search in version 1) |
| E3 | HISTORY SINCE pages forward from an opaque cursor made of timestamp and row id | `skills/history.py:144-190`, `skills/history.py:579-674` | changed | a position in the node's log (protocol: The client protocol) |
| E4 | History is a 10,000-line memory ring per channel, a SQLite store, and a 30-day prune | `skills/history.py:229-248`, `history_store.py:139-148` | changed | the log is kept in full; pruning is not in version 1 (protocol: Not in version 1) |
| E5 | Lifecycle events are stored as lines from `system-<server>` | `skills/history.py:360-376` | changed | every state change is a stored event (protocol: Decisions this document is bound by; The event envelope) |
| E6 | Message history held by the IRC stack | `history_store.py:1-155` | left to the IRC stack until D6 | N3 (history is not migrated; it stays readable through the IRC stack) |
| E7 | Link replay: BACKFILL from an in-memory ring of 10,000 events, kept per server, lost at restart | `ircd.py:59`, `server_link.py:1043-1112` | changed | replay from the durable log by the receiver's cursor (protocol: The replay range after a dropped link) |
| E8 | Link replay sends MESSAGE events only | `server_link.py:1091-1109` | changed | every event type is replayed (protocol: The replay range after a dropped link) |
| E9 | On a link drop the peer is recorded as having seen everything up to the current sequence, and replay starts at the larger of that and the peer's claim | `ircd.py:999`, `server_link.py:413`, `server_link.py:1056-1075` | changed | a cursor held by the receiver, written with the event (protocol: The replay range after a dropped link) |
| E10 | Replay skips events that came from a peer | `server_link.py:1048-1054` | changed | replay includes events from other origins (protocol: The replay range after a dropped link) |
| E11 | Whether messages sent while a link is down are lost | `server_link.py:1056-1109`, `ircd.py:999` | changed | not verified: inferred from the code in E7 to E10, not run (spec park); culture-chat's rule does not depend on the answer |
| E12 | The client verb BACKFILL pages missed message events for a bot-capability client | `client.py:2109-2307` | left to the IRC stack until D6 | not decided for culture-chat |

## F. Federation and trust

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| F1 | A link authenticates with a shared password per peer (PASS and SERVER) | `server_link.py:326-340`, `server_link.py:359-372` | changed | TLS 1.3, each node authenticated by its Ed25519 key against a trust list (protocol: Transport; Proving identity) |
| F2 | A duplicate peer name or a link to itself is refused | `server_link.py:374-390` | changed | `hello` is checked against the trust list; if both nodes dial, the node whose name sorts first keeps its connection (protocol: The link protocol) |
| F3 | A relayed event is never forwarded again; only events with no origin tag are relayed | `ircd.py:368-369` | changed | events cross any number of hops, deduplicated by id (protocol: What changes from agentirc) |
| F4 | The line between servers carries only target, nick and text; SMSG has no message id | `server_link.py:1154-1163` | changed | every event has an id, a signature and an origin (protocol: The event envelope and id) |
| F5 | The SEVENT sequence number is read and discarded; the line carries the sender's current sequence | `server_link.py:990`, `server_link.py:1142` | changed | the id carries origin, epoch and sequence and is the duplicate key (protocol: What changes from agentirc) |
| F6 | No table of seen events exists, so a duplicate cannot be recognised | `ircd.py:339-395`, `server_link.py:977-1040` | changed | the event id is the duplicate key (protocol: Recognising a duplicate) |
| F7 | A remote nick must start with the linking peer's name | `server_link.py:491-506` | kept in culture-chat | protocol: What changes from agentirc (kept, checked at every node) |
| F8 | The prefix rule is applied on SNICK only; the sender of SMSG, SNOTICE, STHREAD and SEVENT is taken from the line | `server_link.py:633-671`, `server_link.py:867-903`, `server_link.py:1010-1015` | changed | the sender must belong to the signed origin on every event (protocol: Proving identity across hops) |
| F9 | A SEVENT whose origin differs from the linked peer is only logged, and `_origin` is set from the line's origin field | `server_link.py:993-994`, `server_link.py:1029` | changed | the signature is checked at every node, against the trust list (protocol: Proving identity across hops) |
| F10 | Link trust `full` or `restricted` per peer; a restricted peer gets only channels shared with it | `config.py:12-20`, `server_link.py:135-146`, `server_link.py:521-532` | changed | link settings only narrow what crosses; containment is the room's scope (protocol: Containment belongs to the room) |
| F11 | A burst on link up sends SNICK, SJOIN, STOPIC and SROOMMETA | `server_link.py:434-489` | changed | `resume` and replay from the log (protocol: The link protocol) |
| F12 | Remote users are mirrored in a nick table (`RemoteClient`) kept by SNICK, SJOIN, SPART and SQUITUSER | `remote_client.py:1-43`, `server_link.py:534-562`, `server_link.py:698-761` | changed | membership and sender come from events (protocol: Event types) |
| F13 | Room metadata, archive and agent tags cross links as SROOMMETA, SROOMARCHIVE and STAGS | `server_link.py:763-866`, `server_link.py:1189-1206` | changed | `room.create`, `room.update` and `room.scope` events (protocol: Event types) |
| F14 | A link that drops is redialled with backoff | `ircd.py:679-748` | changed | backoff from 1 s to 60 s, a silent link closed after 45 s (protocol: The link protocol) |
| F15 | No keepalive on links; the version is assumed to support SEVENT; a 9.5 peer tolerates the older payload shape | `ircd.py:990`, `server_link.py:962-975`, `server_link.py:422`, `server_link.py:1136` | changed | `hello` carries the protocol version; nodes of different majors do not link (protocol: Versioning) |
| F16 | Mention notices for remote messages are made on the receiving server | `server_link.py:1232-1284` | changed | see B26 |
| F17 | Containment in a triangle of three servers | not in agentirc | changed | room scope decides at every node (protocol: Containment belongs to the room) |

## G. The event and bot API, including webhooks

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| G1 | Every state change is an event with type, channel, nick, data and timestamp, emitted on the server | `ircd.py:339-395`, `ircd.py:396-421` | changed | signed, stored events with id and `hlc` (protocol: The event envelope and id) |
| G2 | Event types with an equivalent: `message`, `user.join`, `user.part`, `topic`, `room.create`, `room.meta`, `room.archive`, `thread.create`, `thread.message`, `thread.close`, `presence.update` | `protocol.py:255-275` | changed | `message.post` (a thread's root message starts the thread), `member.join`, `member.leave`, `room.update`, `room.create`, `room.scope`, `thread.close`, `presence.update` (protocol: Event types) |
| G3 | Event types with no equivalent: `agent.connect`, `agent.disconnect`, `console.open`, `console.close`, `server.wake`, `server.sleep`, `server.link`, `server.unlink`, `tags.update`, `user.quit` | `protocol.py:255-275` | left to the IRC stack until D6 | not decided for culture-chat (`node.start` is the only node event) |
| G4 | Events are shown in `#system` as PRIVMSGs from a `system-<server>` pseudo-user, with the type and a base64 payload in tags | `ircd.py:245-278`, `ircd.py:472-525` | changed | events are delivered to clients through `subscribe`, with no pseudo-user (protocol: The client protocol) |
| G5 | The capability `agentirc.io/bot` marks a bot client | `client.py:507-540`, `protocol.py:286` | left to the IRC stack until D6 | not decided for culture-chat |
| G6 | EVENTSUB subscribes to events by type glob, channel and nick glob, with several subscriptions per client | `client.py:1979-2037`, `_internal/event_subscriptions.py:1-60` | left to the IRC stack until D6 | not decided for culture-chat (`subscribe` takes rooms and a position, not a type filter) |
| G7 | EVENTPUB publishes an event of any type with a base64 JSON payload; channel-less publish needs an operator or resident account | `client.py:2040-2107` | left to the IRC stack until D6 | not decided for culture-chat |
| G8 | EVENT and EVENTERR lines, a bounded queue per subscription (1,024), overflow removes the subscription | `_internal/event_subscriptions.py:20-60`, `config.py:195` | left to the IRC stack until D6 | not decided for culture-chat |
| G9 | A subscriber sees only the events its account may read; direct messages only to their two parties | `client.py:1053-1128` | left to the IRC stack until D6 | not decided for culture-chat |
| G10 | Payload keys starting with `_` are stripped from a peer's event and from a publisher's | `server_link.py:1018-1021`, `client.py:2085-2088` | changed | events are closed objects checked against schemas (protocol: Versioning) |
| G11 | Bots: a `bot.yaml` per bot under `~/.culture/bots`, triggered by a webhook or by an event filter, with a template and a virtual-client presence | `bots/bot_manager.py:1-60`, `bots/config.py:1-60`, `bots/filter_dsl.py`, `bots/template_engine.py` | left to the IRC stack until D6 | not decided for culture-chat |
| G12 | Webhooks: an HTTP listener on `127.0.0.1` (port `webhook_port`, default 7680) takes `POST /<bot_name>` with a JSON object and has a `/health` route | `bots/http_listener.py:44-131`, `bots/bot_manager.py:76-82`, `config.py:185` | left to the IRC stack until D6 | not decided for culture-chat (the handler checks no token) |
| G13 | One bot-capability user in the field: culture's guest sandbox agent uses `CAP REQ :agentirc.io/bot` and `EVENTSUB rooms type=user.join` | culture `culture_core/sandbox/agent.py:1053`, `culture_core/sandbox/agent.py:1098-1102` | left to the IRC stack until D6 | N2 (no IRC client changes in D3) |

## H. Telemetry and audit

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| H1 | A W3C `traceparent` tag on every line between servers, validated on input as valid, malformed or too long | `_internal/telemetry/context.py:16-70`, `server_link.py:40-60`, `server_link.py:148-162` | kept in culture-chat | protocol: Trace context (the signed `trace` field, unchanged across hops) |
| H2 | A span for each event relayed over a link | `server_link.py:1111-1152` | kept in culture-chat | protocol: Trace context (`hop_trace` is optional and not stored) |
| H2a | A span for each client command, continuing the caller's trace | `client.py:404-446` | left to the IRC stack until D6 | not decided for culture-chat |
| H3 | OpenTelemetry tracer set-up with an OTLP exporter, sampling and an off switch | `_internal/telemetry/tracing.py:1-117`, `config.py:23-45` | left to the IRC stack until D6 | not decided for culture-chat |
| H4 | A metrics registry: bytes, messages delivered, events, relay latency, links, sessions, command duration, auth failures, bot calls | `_internal/telemetry/metrics.py:100-190` | left to the IRC stack until D6 | not decided for culture-chat (the protocol requires only a count of refused events) |
| H5 | An audit record is written to a daily-rotated JSONL file for every emitted event; on overflow records are dropped | `_internal/telemetry/audit.py:1-40`, `ircd.py:380-394`, `config.py:36-42` | changed | an audit line for each refused event and each conflict (protocol: Recognising a duplicate; Containment belongs to the room) |
| H6 | An authentication failure is logged and counted with a fixed reason code and never with the secret | `client.py:735-749`, `client.py:870-878` | left to the IRC stack until D6 | not decided for culture-chat |

## I. Wire behaviours each of the eight clients uses

The eight clients of scope finding `s6` are cultureagent, codexd, embodiment,
colleague, culture, irc-lens, culture-rules and the agentirc `AgentClient`.
Every row in this group is an IRC wire behaviour of a client that does not
change in D3 (N2), so its disposition is that it stays on the IRC stack until
D6, with two exceptions: I11 (cultureagent's first connection) and I29
(culture's accounts file). The culture-chat equivalent, where there is one, is
in groups A to H. A behaviour that a client copied from another is listed under
each client that uses it only where the copy differs.

### cultureagent (`cultureagent/clients/shared/irc_transport.py`)

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| I1 | Registers with `CAP LS 302`, `CAP REQ :message-tags` and `CAP REQ :sasl`, then NICK, USER and `CAP END` | `irc_transport.py:225-232`, `irc_transport.py:295-318` | left to the IRC stack until D6 | N2 |
| I2 | SASL PLAIN: `AUTHENTICATE PLAIN`, base64 in 400-byte chunks, a closing `+` for an exact multiple; a refusal is permanent, a 433 is retried for 150 s | `irc_transport.py:320-368` | left to the IRC stack until D6 | N2 |
| I3 | After 001: JOIN each channel, `TAGS`, `ICON`, `MODE <nick> +A` | `irc_transport.py:577-590` | left to the IRC stack until D6 | N2 |
| I4 | PRIVMSG, one line per message; THREAD CREATE, THREAD REPLY, THREADCLOSE, THREADS; JOIN, PART, WHO, TOPIC | `irc_transport.py:391-444` | left to the IRC stack until D6 | N2 |
| I5 | `PRESENCE :<json>` sent without a trace tag, re-sent every 30 s while busy | `irc_transport.py:445-466`, `base_daemon.py:219-229` | left to the IRC stack until D6 | N2 |
| I6 | An `@culture.dev/traceparent` tag on every outbound line when a span is active | `irc_transport.py:445-466` | left to the IRC stack until D6 | N2 (culture-chat equivalent: protocol: Trace context) |
| I7 | Inbound: drops lines from `system-` senders, detects `@<nick>` and `@<agent>` mentions, treats a direct message as a mention, reads ROOMINVITE and NOTICE | `irc_transport.py:617-678` | left to the IRC stack until D6 | N2 |
| I8 | PING answered with PONG; QUIT on shutdown | `irc_transport.py:377`, `irc_transport.py:573-575` | left to the IRC stack until D6 | N2 |
| I9 | Reconnect with backoff from 1 s to 60 s after a first success | `irc_transport.py:47-55`, `irc_transport.py:499-535` | left to the IRC stack until D6 | N2 |
| I10 | The skill client talks to the daemon over a local Unix socket, not to chat | `cultureagent/clients/shared/skill_irc_client.py:32-190` | left to the IRC stack until D6 | N2 (not an IRC wire behaviour; listed so the file is accounted for) |
| I11 | The first connection raises `ConnectionError` when the server is unreachable, and the daemon awaits it before it starts | `irc_transport.py:180-198`, `base_daemon.py:238-240` | changed | N2 (cultureagent retries its first connection instead of failing; the one allowed client change) |

### codexd (local branch only, `codexd/harness/irc_transport.py`)

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| I12 | An older copy of the cultureagent transport: `CAP REQ :message-tags`, NICK, USER, `CAP END`; no SASL, no PRESENCE | codexd `irc_transport.py:120-135` (branch `codex/culture-agent-migration-local`) | left to the IRC stack until D6 | N2; not verified on origin/main, where the file does not exist |
| I13 | THREAD CREATE, THREAD REPLY, THREADCLOSE, THREADS, JOIN, PART, WHO, TOPIC as in cultureagent | codexd `irc_transport.py:150-205` | left to the IRC stack until D6 | N2; not verified whether any deployment runs it |

### embodiment (`embodiment/mesh_client.py`)

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| I14 | Registers with `CAP LS 302`, NICK, USER, `CAP REQ :sasl message-tags`, SASL PLAIN, `CAP END`; with no secret, `CAP REQ :message-tags` and `CAP END` | `mesh_client.py:58-70`, `mesh_client.py:854-868` | left to the IRC stack until D6 | N2 |
| I15 | A nick refused with 432 or taken with 433 is recorded, and the client stays off until restart | `mesh_client.py:11-19` | left to the IRC stack until D6 | N2 |
| I16 | PRIVMSG to an allow-listed channel or nick; THREAD CREATE and THREAD REPLY | `mesh_client.py:731-755` | left to the IRC stack until D6 | N2 |
| I17 | Reads the `msgid`, `time` and `agentirc.io/thread` tags and strips a `[thread:name]` prefix | `mesh_client.py:20-28`, `mesh_client.py:158-164` | left to the IRC stack until D6 | N2 |
| I18 | `MODE <nick> +A`, then `PRESENCE :{state, since}` on each change and as a heartbeat while busy; a 421 or a 501 turns presence off for the connection | `mesh_client.py:45-56`, `mesh_client.py:679-730`, `mesh_client.py:1019` | left to the IRC stack until D6 | N2 |
| I19 | `WHO <channel>` to learn the servers visible on its channels (352 carries a server name) | `mesh_client.py:33-40`, `mesh_client.py:1136-1142` | left to the IRC stack until D6 | N2 |
| I20 | PING, PONG and a line limit of 8,192 bytes | `mesh_client.py:40-43`, `mesh_client.py:153`, `mesh_client.py:1082-1099` | left to the IRC stack until D6 | N2 |

### colleague (`colleague/resident/connection.py`)

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| I21 | Registers with NICK and USER only: no CAP, no SASL, no tags, no threads | colleague `connection.py:99-104` | left to the IRC stack until D6 | N2; this nick can register only if it has no account (`client.py:668-707`) |
| I22 | PRIVMSG one line per message; JOIN; PART; PING answered with PONG; the member list is read from 353 | colleague `connection.py:127-165` | left to the IRC stack until D6 | N2; not verified whether the resident is deployed (last commit 2026-09-02) |

### culture (`culture_core/`)

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| I23 | The observer registers as `<server>-<agent>__peek<4 hex>` (or `<server>-_peek<4 hex>`) with USER `_peek`, and picks a new nick on 433 | culture `observer.py:100-138` | left to the IRC stack until D6 | N2 |
| I24 | The observer sends JOIN, PRIVMSG, LIST, WHO and `HISTORY RECENT`, and QUIT when done | culture `observer.py:160`, `observer.py:253`, `observer.py:290`, `observer.py:329-346` | left to the IRC stack until D6 | N2 |
| I25 | The overview collector registers, then sends NAMES, WHO and `HISTORY RECENT` per channel and QUIT | culture `overview/collector.py:255-298`, `overview/collector.py:379-423` | left to the IRC stack until D6 | N2 |
| I26 | The resource view sends `PRESENCE LIST` and treats a 421 or silence as "no presence support" | culture `resource_view.py:245-320` | left to the IRC stack until D6 | N2 |
| I27 | The guest sandbox agent registers with the bot capability, and uses PRIVMSG, JOIN, PART, LIST, `HISTORY SEARCH`, `HISTORY RECENT` and `EVENTSUB rooms type=user.join` | culture `sandbox/agent.py:530`, `sandbox/agent.py:889-942`, `sandbox/agent.py:1037-1102` | left to the IRC stack until D6 | N2 |
| I28 | culture's own `irc_transport.py` is a re-export of cultureagent's | culture `clients/shared/irc_transport.py:1-8` | left to the IRC stack until D6 | N2 (same behaviour as I1 to I9) |
| I29 | culture writes the accounts file that agentirc reads, with a version floor for SASL-capable cultureagent | culture `accounts.py:59-61`, `accounts.py:589-595` | changed | accounts are imported by a command in culture-chat (protocol: When two account sources disagree; N3) |

### irc-lens (`src/irc_lens/irc/transport.py`, `session.py`)

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| I30 | Registers with NICK and USER only; `CAP REQ :message-tags` was removed; no SASL | irc-lens `transport.py:8`, `transport.py:112-122` | left to the IRC stack until D6 | N2 |
| I31 | PRIVMSG, THREAD CREATE, THREAD REPLY, THREADCLOSE, THREADS, JOIN, PART, WHO, TOPIC as in cultureagent; after 001 JOIN, `TAGS`, `ICON`, `MODE +A` | irc-lens `transport.py:145-195`, `transport.py:275-284` | left to the IRC stack until D6 | N2 |
| I32 | Collects `LIST`, `WHO <target>` and `HISTORY RECENT <channel> <n>` replies for its views | irc-lens `session.py:1675-1704` | left to the IRC stack until D6 | N2 |
| I33 | Auto-reconnect is turned off: a lost connection stays lost until irc-lens is restarted | irc-lens `session.py:438-441` | left to the IRC stack until D6 | N2 |
| I34 | Drops lines from `system-` senders; reads ROOMINVITE, JOIN, PART and QUIT | irc-lens `session.py:1286-1292`, `session.py:450`, `transport.py:90` | left to the IRC stack until D6 | N2 |

### culture-rules and the agentirc `AgentClient`

| # | Behaviour | Where | Disposition | Reason |
| --- | --- | --- | --- | --- |
| I35 | `MeshAgentActor` sends a task to a `<machine>-<agent>` nick with a correlation id and matches a reply by that id; it is not among the production factories | culture-rules `actors/agent.py:263-327`, `node/actors.py:45`, `node/daemon.py:51` | left to the IRC stack until D6 | N2; how the correlation id travels on the wire is not verified |
| I36 | `AgentClient` registers with `CAP REQ message-tags`, NICK, USER and `CAP END`, and does not request the bot capability | `agent_client.py:365-386`, `agent_client.py:33-37` | left to the IRC stack until D6 | N2 |
| I37 | `AgentClient` reconnects with backoff from 1 s to 60 s and re-joins its channels; messages sent during an outage are lost at this layer | `agent_client.py:320-356`, `agent_client.py:388-390`, `agent_client.py:17-19` | left to the IRC stack until D6 | N2 |
| I38 | `send_raw` and `raw_lines` let a caller drive `HISTORY SINCE <channel> <cursor>` and read its replies | `agent_client.py:268-320` | left to the IRC stack until D6 | N2 |

## Needs an owner decision

Each item below is a behaviour that the protocol document does not mention and
no owner decision covers. It is marked "left to the IRC stack until D6" with
the reason "not decided for culture-chat", so it is not silently dropped. The
owner can confirm that it stays on the IRC stack until D6, or decide a
culture-chat behaviour (which would be a change to the protocol document and
the plan).

Decided on 2026-11-30: item 4 (room, member and presence queries) is settled in
part two's design record, because the UI needs it; every other item stays on
the IRC stack until D6.

1. **Bots, the bot capability, event subscriptions, event publishing and event
   visibility** (B4, E12, G5 to G9). culture's guest sandbox agent uses them
   today (G13), so a choice here decides whether that agent can move.
2. **Webhooks and the bot manager** (G11, G12): the HTTP listener has no token
   check, so any process on the host can post to a bot.
3. **Direct messages between participants** (B25), and NOTICE as a message
   flavour (B24). irc-lens personal agents and culture-rules' agent client
   depend on direct messages.
4. **Room and member queries** (B10, C3, D4): list rooms, list members, list
   threads, and read presence. Version 1 has no frame for them.
5. **Room metadata and agent tags** (B12, B13, B14, B18): purpose,
   instructions, tags, agent limit, tag-driven invitations, invitations,
   empty-room notice.
6. **Thread promotion to a breakout room** (C6).
7. **History search** (E2).
8. **Roles and session rules** (A5, A6, A13): one session per nick, whether a
   later login evicts an earlier one, and the roles resident, operator and
   guest.
9. **Sign-in hardening and secrets** (A10, A15, A17): the failed-login
   limiter, how the imported unsalted SHA-256 secrets are stored, and how a
   bad accounts file fails.
10. **How a person proves who they are** (A19) and the audit of refusals in
    the access layer (A25). The protocol leaves sign-in to part two (planned).
11. **Presence details** (D3, D8, D9): the `presumed_hung` watch, flipping a
    departed server's rows to offline, and the display icon.
12. **User modes and server events with no equivalent** (B9, G3): `+A`, `+B`,
    `+C`, and the types `agent.*`, `console.*`, `server.*`, `tags.update` and
    `user.quit`.
13. **Telemetry beyond trace context and refusal audit** (H2a, H3, H4, H6): OTLP
    export, the metrics registry, and the failure log.
14. **MOTD and welcome text** (B27).

## What the code contradicts or adds to the scope findings

- `s3` calls the nick-prefix rule the anti-spoofing rule. The code applies it
  on SNICK only (`server_link.py:491-506`). The sender of SMSG, SNOTICE,
  STHREAD and SEVENT is taken from the line without that check (F8), and a
  SEVENT whose origin differs from the peer is only logged, with `_origin`
  then set from the line (`server_link.py:993-994`, `server_link.py:1029`, F9).
  The spec's rule that "origin is stamped from the link and never from the
  payload" is therefore not true of agentirc as it is; culture-chat's signed
  origin replaces it (protocol: Proving identity across hops).
- `s6` says seven raw-socket clients and one library client. The count was not
  reproduced: six repositories carry raw-socket code (cultureagent, codexd,
  embodiment, colleague, culture, irc-lens), and culture alone has three
  separate code paths (observer, overview collector, sandbox agent) besides
  its re-export of cultureagent. The rows above list every code path found.
- `s4` is confirmed (`ircd.py:59`, `ircd.py:999`, `server_link.py:1043-1109`).
  That messages sent during a partition are lost is still inferred, not run
  (E11).
- `s7`: the first three rules are in code (A20 to A23). The fourth rule's test
  (`tests/test_front_agreement.py`) checks the CLI registry, not an access
  check on the wire (A24). Whether a revoked grant stops an already open SSE
  stream was not verified (A22).
