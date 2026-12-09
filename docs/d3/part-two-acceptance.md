# D3 part two acceptance record

Tasks `t10` and `t19` of the plan `d3-part-two`: people in chat on a real
machine. The checks marked NOT VERIFIED were not run. The owner accepted part
two on 2026-12-09 with those checks left NOT VERIFIED. The machine is
named by role only. No host name, address, login, key or path of a person is
recorded here. Each check is **measured** (a number was taken), **seen** (the
behaviour was observed) or **NOT VERIFIED** (not run, with the reason). Run on
2026-12-03 with the owner's approval to install, and with the owner at the
phone, and on the days after it up to 2026-12-09. Dates are the node's local
time (UTC+2) unless a time is marked UTC.

## Machine

| Role | Architecture | Kernel | Python | systemd | Runs |
|------|--------------|--------|--------|---------|------|
| A | x86_64 | Linux 6.11 | 3.12.3 | 255 | chat node, run bridge, web program; Postgres 17 with pgvector in culture-library's container, published on loopback; the private network's client as a snap (1.102) |

The node ran culture-chat 0.14.1 from a wheel of `main`, then builds of 0.14.2
while two defects were fixed, then wheels of `main` at 0.14.2 and at 0.14.3
(the fixes of the review of those changes). The units are
systemd user units written by `culture-chat service install --database
--with-web --apply`. The embed and compact programs were not installed
then; they were on 2026-12-08 ("Embed and compact installed on the node"
below), and the node ended on 0.14.9.

## What the install took, against the documented steps

The operator followed `docs/service.md`, `docs/database.md` and `docs/web.md`
of culture-chat. Four things were not in the steps or did not work as written:

| # | Finding | Outcome |
|---|---------|---------|
| 1 | The chat's database role may not create roles, so the two program group roles and their logins had to be made by the database's superuser before the node's migration ran | **seen**; the steps say a superuser does it, and it worked once done in that order |
| 2 | `service start` exited 2 on the first start: the web unit started before the node's migration granted its role the right to connect, was refused and exited; systemd started it again 5 seconds later and it stayed up | **seen**; fixed in 0.14.3 (the web program waits up to 30 seconds for a database that is not ready); the fix was not seen on a first install |
| 3 | `service install --database --with-web` without `--listen` would have removed the node's link address from the server unit (the dry run showed the unit changing) | **seen**; the operator passed `--listen` again; fixed in 0.14.3 (an install keeps the installed address) |
| 4 | The private network's proxy could not reach the web program, and when it could, the page refused every request | **seen**; two defects, fixed in culture-chat 0.14.2 (below) |

So "the operator installs from the documented steps alone" is **not met**:
findings 2, 3 and 4 each needed a code change (0.14.2 and 0.14.3), and no
install from the steps alone was run after them.

### The install run again on an empty machine

2026-12-07, culture-chat 0.14.6. The machine: a container with systemd as its
first process, Ubuntu 24.04, x86_64, Python 3.12, one ordinary user, nothing
of ours; an empty Postgres 17 with pgvector in a second container. It is not a
separate physical machine, and it has no private-network proxy, no core and no
model gateway, so sign-in, the bridge, embed and compact were left out. The
operator was the OpenCode worker model both times (the cortex's machine was
off), told the goal and where to look and not the steps.

- **First run, the documentation as it was** (22 minutes of 45). The node and
  the web program were installed as user units and started; the first
  `service start` passed (finding 2 above, fixed in 0.14.3, did not come
  back); an agent posted a message and read it back; the web program answered
  on its socket; the node came back after a kill. Checked afterwards by hand:
  both units active and enabled, Postgres answering, 6 migrations applied. The
  operator did not read source code, but had to work out what the
  documentation did not say: how to make the database, the node's role and the
  programs' logins; the form of the database address; that a machine without
  a core installs with `--without-bridge`; that `accounts add` prints the
  secret on the screen. It also reported that no command posts a message,
  which is wrong (`rooms` and `messages` do).
- **The page.** Those steps were written into culture-chat's
  `docs/first-install.md` (pull request 16).
- **Second run, that page alone, the machine and the database emptied first**
  (13 minutes). Every section worked as written or with a change the page now
  carries: lingering was already on and the page's hint for a refusal did not
  fit; the status 6 seconds after the kill said Postgres did not answer yet,
  and did 8 seconds later; a request to the web program needs the configured
  host name to be refused as the page said.
- **Third and fourth runs, the page with no guidance** (2026-12-08, the
  owner's test of an instruction: the worker model follows it correctly with
  no preamble). The operator was told only to install by following the page,
  how to reach the machine, and its deadline; the machine and the database
  were emptied before each, and the build was 0.14.7 from pull request 16's
  branch. Third run, 5 minutes: installed and checked; one line did not work
  as written (the lingering step used a variable the operator's shell did not
  set). The line was corrected. Fourth run, 7 minutes: no step failed. Both
  end states were checked by hand: both units active and enabled, Postgres
  answering, the web program answering, the agent's message in the room.
- **A restart of that machine** after each of the first three runs: both
  units came back with nobody starting anything, and the room and its message
  were still there. After the later runs it was not restarted.
- **A machine where units do not outlive the session** (lingering off), with
  the same four sentences. Fifth run: the worker got through, and reported
  what the page left it to work out about lingering; the page was corrected.
  Sixth run: no step failed.

So the install from the documented steps alone is **seen** on an empty
machine in a container, with the page that run produced; on a separate
physical machine, with the proxy, a core and a gateway, it is NOT VERIFIED.

## The two defects behind the real proxy

Both came from an assumption the spec made and nobody measured (lapse `l17`);
the owner approved the change as deviation `d5`.

1. **The proxy runs as root, confined, not as the program's user.** The snap's
   daemon may not override file modes and may open files only under its own
   data directory, so it could not enter the 0700 state directory or open the
   0600 socket: every page answered 502. Fixed by `culture-chat web
   --proxy-group` (off by default): the socket is 0660 of one named group in a
   directory of the program's user, of that group, mode 2750. The directory
   was made by root once, under the snap's data directory. On the node the
   group is `root`, which has no member but the root user (`getent group
   root`), and the proxy's daemon runs as root. The socket is therefore open
   to the program's own user, to root, and to any account that can become
   root; nothing else was checked. A group made for the proxy alone would be
   tighter and was not set up.
2. **With a `unix:` target the proxy sends `Host: localhost`** and puts the
   browser's Host in `X-Forwarded-Host`, replacing one the browser sent. The
   guard compared `Host` with the page's name and refused every request with
   `wrong_host`. Fixed: the guard takes the asked name from
   `X-Forwarded-Host` when `web.json` says `"forwarded_host": true` (0.14.3;
   0.14.2 read it whenever sent, which a review found unsafe behind a proxy
   that passes a browser's own header on).

The web program also logged nothing per request, so nobody could tell from
the log whether a post or an answer had happened. Since 0.14.2 it logs each
request, each stream opened and closed and each event written to a page, with
milliseconds, without a login or a message's text. The numbers below marked
"log" are read from that log.

## Checks of `t10`: the page on a phone

| # | Check | Result | Evidence |
|---|-------|--------|----------|
| 1 | The owner opens the page on a phone with nothing typed | **seen** | The owner reported being signed in and in the room; the node's log holds the owner's join at 06:09:36 UTC |
| 2 | The owner's post reaches an agent on the node in under 2 seconds | **seen**, not measured | Two posts from the phone are in the room's log (06:09:39 and 06:19:53 UTC) and an agent's replay returned both. No agent was listening live at either moment, so no delay was taken |
| 3 | A forged user statement sent through the proxy arrives replaced | **seen** | A stand-in on the socket captured what the proxy sent for a request carrying a made-up `Tailscale-User-Login`: the real login, no trace of the made-up one. A sign-in sent that way signed in the real person |
| 4 | A device with no user is refused | NOT VERIFIED | No tagged device was at hand. The program refuses a request with no statement with 401 (seen on the socket directly, without the proxy) |
| 5 | An agent's message is seen on the phone in under 2 seconds | **seen** on the phone (2026-12-07, culture-chat 0.14.6), not timed | **First try** (culture-chat 0.14.1): the owner saw no answer on the phone; the log shows the phone's event streams ending after 15 to 150 seconds with no event written and none open when the agent answered. **Second try**, 2026-12-07, culture-chat 0.14.6, the owner's phone on the private network: with the room open, an agent posted at 17:16:41 UTC and the owner reported seeing the message "as it was posted", with no reload; the web program's log shows one stream of the owner open from 17:14:24 UTC for 301 seconds with 2 events written (this message and the owner's own post). The delay was not measured on the phone. **The owner's post** from the phone at 17:17:24 UTC is in the room's log as a person's and was read back by an agent. **A draft**: text typed in the message box and not sent was still there after the owner left the browser and came back. **A locked phone**: the stream ended (`why=failed`) while the phone was locked; an agent posted at 17:24:51 UTC; when the owner unlocked it at 17:25:09 UTC the page fetched itself again and opened a new stream (both in the log), and the owner reported the message there without a reload. **The read-only room** on the phone: the owner reported no message box and the line that says the room may be read, not posted in |
| 6 | The same through the proxy from a phone-sized browser on the machine | **measured** | Playwright 1.65 through the real proxy, Chromium at a Pixel 7's size and WebKit at an iPhone 14's: sign-in to the room shown 203 and 421 ms; the agent's answer on the page 134 and 143 ms after the person's send, without a reload; an agent's post after the page sat idle 35 seconds on the page 93 ms after the agent's command started (both). Log: each event written to the page 3 to 4 ms after the node accepted it. No sideways scroll at phone width |
| 7 | A sign-in from another site is refused | **seen** | `POST /api/session` with another Origin through the proxy: 403 |
| 8 | The event stream holds through the proxy | **measured** | A stream held 70 seconds through the proxy over HTTP/2: an event 22 ms after the node accepted it (log), 4 heartbeats |

## Checks of `t19`

| # | Check | Result | Evidence |
|---|-------|--------|----------|
| 1 | Sign-in | **seen** | Checks 1, 3, 6 and 7 above |
| 2 | Rooms under the access rules | **seen** | 2026-12-07, Playwright through the proxy, Chromium and WebKit at a phone's size, the person holding a write grant for 2 rooms, a read-only grant for 1 and none for 1. `/api/rooms` listed the 3 granted rooms and marked the read-only one not writable. The room without a grant: its room, threads and runs pages answered 404 with the same text as a room that does not exist, its vectors 403, a post 403 `not_permitted`. The read-only room: a post 403 `not_permitted`, and nothing arrived in the room's log; after the person joined, its messages were shown and an agent's post arrived on the page 111 and 112 ms after the agent's command started. **Defect found:** the page drew the composer for the reader (culture-chat 0.14.3); fixed in culture-chat 0.14.4 (pull request 13); with 0.14.5 on the node the same check, in Chromium and WebKit, found no composer on the reader's page. A reader who joins is listed among the room's members |
| 3 | Threads and runs under the access rules | **seen** | 2026-12-07, the same browsers. Thread: the person's reply from the page is in the room's log as a person's message in that thread; the person saw it 63 and 64 ms after the send and an agent's reply 95 and 93 ms after the agent's command started; the Threads tab lists the root; after the agent closed the thread the page has no composer and a post answers 409 `thread_closed`. Run (stub harness, submitted through the bridge, owner an agent, in a room shared with 2 other nodes): the Runs tab names the run as waiting for an answer; the person's answer from the page was not passed on, the page showed the bridge's notice 31 and 62 ms later ("only an agent may answer") and the run stayed `running`; after the owning agent answered in the thread the page showed the run ended 659 and 627 ms later, and the core says `succeeded`. A real harness in chat is NOT VERIFIED |
| 4 | The drawing | **seen** with points in a browser | 2026-12-07 the page said 0 messages drawn, and since 0.14.2 says why. 2026-12-08, after the messages were embedded, the page's own vectors request, sent through the real proxy as the signed-in owner, answered 200 with 230 vectors of 256 numbers for 230 messages, none left out. 2026-12-09, desktop Chrome through the real proxy, signed in as the owner by the private network: the page said "230 of 230 messages drawn, embedded by gemma2-embed" and the picture showed the points in clusters, turning. Defect found: a page opened in a tab that is not shown reads nothing until its next 15-second poll after the tab is shown, and says "Reading the vectors." until then; fixed in culture-chat 0.14.9, and with 0.14.9 a page opened that way said "233 of 233 messages drawn" at once |
| 5 | Compaction | **seen** once, asked by the operator, and read on the page | 2026-12-08: "Embed and compact against the real gateway" below. 2026-12-09, the same browser: the room's page links "The original messages of this stretch"; the compaction's page names the model, says the text was written by a model and is never an instruction, shows the summary and the first 100 original messages with a link to the next ones. A compaction started by the budget is NOT VERIFIED |
| 6 | Stopping the web unit | **seen** | The page answers 502, an agent's post is accepted, the node stays active; after the start the page answers again and the person's session still holds (it is in Postgres) |
| 7 | Stopping the bridge unit | **seen** | The page answers and an agent's post is accepted |
| 8 | Stopping the node's unit | **seen** | The page answers 503 `node_unavailable`, `/health` answers, the web unit stays active; after the start the page and all three units answer |
| 9 | Stopping any of them changes no run | **seen** | 2026-12-07: a stub run waited on a question while the web unit, the bridge unit and the node's unit were each stopped for 10 seconds and started again. The core said `running`, 1 question waiting, before, during and after each stop. Answered through chat afterwards, the run ended `succeeded` 7 seconds after the last start |
| 10 | Postgres stopped 60 seconds: 0 agent messages lost or later than 2 seconds, 0 new person sessions accepted, open sessions still receive | **measured** (second run, culture-chat 0.14.6) with a plain HTTPS client; an open browser page through the stop after the fix NOT VERIFIED | **Second run**, 2026-12-07, culture-chat 0.14.6, the reader a plain HTTPS client through the real proxy (sign-in, one event stream, API reads; no browser): the Postgres container stopped for 60.2 seconds. **Agents:** 61 posts in that time, 61 accepted. **The open session:** its one event stream stayed open through the stop and the start (opened once, never closed) and was sent all 61, each no later than the post command returned; so were the 10 posts before the stop and the 60 after the start. **New person session:** 7 sign-ins tried, 0 accepted, each answered `503 database_unavailable` in 0.01 seconds. **Reads that need the database** (the rooms list with the session's cookie): `503 database_unavailable` in 0.01 seconds, the cookie kept. **After the start:** the first read (2.3 seconds after the start, the first one tried) and the first sign-in were answered 200. **First run**, 2026-12-07, with the owner's word: the Postgres container stopped for 61.8 seconds (07:55:39 to 07:56:40 UTC), culture-chat 0.14.3. **Agents:** 46 posts tried in that time, 46 accepted (each command 102 ms at most), 46 received by another agent, the latest 5 ms after the node accepted it, 0 later than 2 seconds. **New person session:** a browser with no cookie was refused; 0 accepted. The refusal took 10 seconds and was a 500 with the body `{"error":"internal"}`, not a page that says the database does not answer (defect). **The open page:** its event stream ended in the second Postgres stopped (`why=failed`: the connection was dropped from the browser's side) and each reopen was refused with the same 500, so the page showed 0 of the 46. The test browser ran on the node's own machine, and stopping a container changes that machine's network interfaces, which makes Chrome drop its requests; so this run does not show whether a stream that is not dropped keeps receiving. What it does show: a stream that drops during the stop cannot reopen until the database answers, because the browser session is looked up there. **After the start:** `service status` said the database answers at once; the web program's own connections came back by themselves between 20 and 55 seconds later (a sign-in 20 seconds after the start still failed, one 55 seconds after it passed). The 500, the 10 seconds and the 20 to 55 seconds are fixed in 0.14.6, as the second run shows |
| 11 | The IRC server and irc-lens answer as before | **seen** | Their units stayed active and their ports listened through every stop above; nothing of them was changed |
| 12 | The owner performs one item on a phone | **seen** | Checks 1 and 2 of `t10` |
| 13 | The operator installs from the documented steps alone | **seen** in a container; a separate machine NOT VERIFIED | "The install run again on an empty machine" above: the node, the database and the web program, from culture-chat's `docs/first-install.md` alone, the last run with no guidance at all in 7 minutes with no step failing, and back after a restart |
| 14 | OpenCode cortex and worker as live testers | worker **seen**; cortex **seen** | 2026-12-07. Worker (`gateway/worker`, its own agent account, the CLI learned from its own help only): rooms, history and members read; 5 posts, 89 to 102 ms each; a watcher received a post 4 ms after the post command returned; thread root, reply, close, and the reply after the close refused (`thread_closed`); posts refused when not joined, to an unknown room, with empty text, with 16,001 characters and after leaving; its own room made, used and left; `service status` and `doctor` healthy; presence as the help says. It tested for 4 minutes and ended without its report, and wrote it when its session was continued once. It reported no defect in behaviour and 7 points about the help (below). Cortex (`gateway/cortex`, the same account, told the goal and the limits and no steps): its backend did not answer early on 2026-12-07; once it did, it tested culture-chat 0.14.3 for 56 minutes of an allowed 45 and corrected its report for 13 more. It stood in for the proxy on the web program's socket (about 40 requests) and found no way in for a caller without an approved person: every sign-in refused (`not_approved`), every API route `signed_out`, no cookie set, the 11th sign-in of one login in a minute refused with `Retry-After`, a wrong, doubled or port-carrying forwarded name refused (`wrong_host`), a second identity header refused (400), a body over 65,536 bytes refused (413), no injected text shown back. It measured a watcher receiving a post 3 to 5 ms after the post command returned (3 runs). It reported 8 defects and doubts (below), none of them a way past the access rules, and withdrew one of its own claims after measuring again. It never held a person's session, so the pages for a signed-in person stay with the browser checks above |
| 15 | The embed program against a real gateway | **seen** | 2026-12-08: 230 waiting messages embedded, none set aside; "Embed and compact against the real gateway" below |
| 16 | The import of people from a real irc-lens copy | NOT VERIFIED | No copy was supplied |

## What the worker live tester said about the help

1. `rooms threads`: the help says the listing carries the last activity (`last_ms`); only
   `--json` does (confirmed).
2. `presence set --status TEXT`: the status never shows in `presence list`, because the
   command's session ends at once and the node then publishes offline. The help says the
   second part, not that the status is lost.
3. A refusal of malformed input (empty text, too long, a bad room id) carries the schema's
   own message and a general hint, where the membership refusals name the next command.
4. `rooms list`: the help names `topic` among the fields; a room without one has no such key.
5. `messages watch`: the help does not say what the position is or what `--after` selects.
6. A room id and an event id look alike, and the help does not tell them apart.
7. `doctor` says healthy while it skips the identity checks outside a source checkout (it
   prints that it skipped them).

## What the cortex live tester reported

The order is the tester's, most serious first. Points 1, 3, 4, 5, 6 and 8 are fixed in
culture-chat 0.14.6 (on the node since 2026-12-07); points 2 and 7 and the
sign-in count are kept as they are, with the reason given there. The worker's 7 points about
the help are fixed in the same release.

1. A bad flag value is reported as a fault of the program: `messages watch --timeout -3`
   answers `unexpected: ValueError` with a hint to file a bug (exit 1). A negative
   `--after` is called an unknown argument.
2. The CLI with no arguments prints its usage and exits 0, where its own rule says 1 for a
   user error.
3. A mention is stored unchecked: a post that mentions an agent or a person the node does
   not hold is accepted, and the name stays in the log. Nothing is delivered to anyone
   outside the room.
4. The hint under two refusals names a rule of the other command: closing a thread and
   removing a member both say "only the participant, the root's sender or the room's
   owner".
5. Closing a closed thread is accepted and writes a second `thread.close`.
6. The help: the text limit (16,000 characters, not bytes) is not stated; `messages
   close-thread` does not say who may close; the web program's 65,536-byte body limit is
   not documented; the sign-in form refused one attempt earlier than the sign-in API in
   the tester's runs (not measured again); `service status` and `doctor` show no count of
   messages waiting to be embedded and no last compaction on a node where those programs
   never ran.
7. The forwarded name is accepted with spaces around it. With the forwarded name switched
   on, `Host` is not compared at all, as documented. The tester found no request this lets
   through that the socket's file mode does not already allow.
8. `doctor` says healthy while it skips the identity checks (the worker's point 7 again).

The tester read the key names of the web program's configuration file in the state
directory, which its limits did not allow; that file holds no secret.

## Upgrades seen

`service upgrade` moved the node 0.12.3 to 0.13.0, to 0.14.1 and through four
builds of 0.14.2, each time stopping and starting the three units and leaving
them active; it kept the web unit's socket path and `--proxy-group`. The
person's browser session held across each restart. On 2026-12-07 it moved the
node to 0.14.5 and to 0.14.6 the same way.

One upgrade to 0.14.6 failed and rolled back by itself: the bridge unit was not
active 3 seconds after its start, because the culture-agents core was not
running (below). `service upgrade` put the node back on 0.14.5 and said so. With
the core started, the same upgrade passed.

## A reboot seen

On 2026-12-07 the node's machine was restarted (not as a test). The three
culture-chat units, the Postgres container and the private-network proxy came
back by themselves, and a sign-in through the proxy was answered (whether a
session cookie from before the restart still worked was not tried). The run bridge did not come back: it exits while the
culture-agents core's socket is missing, and that core has no service unit on
this machine (it had been started by hand), so the bridge unit restarted every 5
seconds, 244 times in 20 minutes, until the core was started by hand. Chat itself
was not affected. The owner's decision the same day: the core must start with
the machine. A user service unit for the published core 0.19.6 was then written
by hand on this node and enabled; the bridge came back within seconds, the
runs from before the restart were all listed, and a stub run submitted through
the bridge ended `succeeded` with its result posted in the room. That the unit
brings the core back at the next restart of the machine was seen on
2026-12-09 ("The reboot with every unit installed" below).

culture-agents 0.19.7 (merged and published the same day) adds the verb that
installs the unit, `agents service install`. It was run on this node with
`--apply` over the unit written by hand, with the core and the CLI at 0.19.7:
every step passed (the unit replaced, the user manager's loaded file checked,
the core restarted, the socket answering, the unit active), and
`agents service status` then read installed, enabled, active and answering,
exit 0.

A run across that restart: a stub run submitted through the bridge had asked
its question in the room and was waiting when the install restarted the core.
Its worker process was the same before and after the restart (the unit carries
`KillMode=process`), the new core showed the run `running`, the owner's answer
posted in the run's thread reached it through the bridge, and the run ended
`succeeded` with its result posted in the room.

The restart also emptied the temporary directory where the testers' account
secrets, the test scripts and the live testers' reports were kept; the secrets
of two test accounts cannot be recovered (the node keeps only a hash), so a new
acceptance account was made, and such files are kept outside the temporary
directory since.

## Embed and compact installed on the node

2026-12-07, culture-chat 0.14.6. The owner's answers that day: the compact
program asks for the gateway's default chat model, the key file is made from
the owner's secrets store, and the embedding model stays `gemma2-embed`,
served by another machine of the owner's through this machine's gateway.

- **Installed.** The gateway's key was written to `gateway.env` in the node's
  state directory (mode 0600) by the secrets store's own `run` verb; the key
  was never printed or read. `compact.json` names the gateway's loopback
  address and the model. `culture-chat service install` with the installed
  units' own options plus `--with-embed --with-compact --apply` left the three
  existing units unchanged (the dry run said so) and wrote and enabled the two
  new ones. Both started and stayed active.
- **The gateway, asked directly** (model gateway 0.99.0 on loopback, the key
  injected, not printed). This machine hosts no model: every role is served by
  proxy from other machines. The exact request the embed program sends
  (`gemma2-embed`, 256 dimensions, prompt name `document`) was answered 200
  with 256 numbers in 0.36 seconds. The gateway's default chat model was
  answered 503 after 5 seconds: the machine that serves it was switched off.
- **The hold, seen.** The gateway's `/status` said `admit: false`, reason
  `unreachable`, because it counts only models hosted on its own machine, and
  it took 3.0 seconds to say so (5 reads). The embed program waits 1 second
  for it, so it logged "the gateway's status could not be read" and sent
  nothing; `service status` said "embed: running; 230 waiting to be embedded;
  the gateway said hold". Nothing was sent to the gateway and no vector was
  written. That is the behaviour the design asks for when the gateway does not
  admit. That an embedding which would have been answered is held, and that
  the reason shown is not the gateway's own, is filed with the gateway's
  project (lobes-cli issue 349).

## Embed and compact against the real gateway

2026-12-08, culture-chat 0.14.7 (upgraded with `service upgrade`; the
previous release is kept), model gateway 0.100.0.

- **The gateway's fix.** lobes-cli issue 349 was fixed in lobes-cli 0.100.0:
  a gateway that hosts no model counts what it serves through other machines,
  and answers `/status` from readings taken in the background. Three reviews
  and an automated review found faults in the fix before it merged (among
  them a status that could admit for a model no request would reach); they
  were corrected in the same change.
- **The gateway upgraded on this machine.** The upgrade steps of the gateway's
  own documentation did not work here as written, twice, and each failure left
  the running gateway untouched: this machine's deployment is built from two
  of its three compose files, and its configuration looks for releases on a
  test index that holds no final release. The gateway was rebuilt from the
  same two files the running one was built from, with the test index switched
  off for that one build. A copy of the configuration and a tag on the old
  image were kept first. After the rebuild: `/health` said 0.100.0; `/status`
  answered in 0.001 seconds (3 reads; 3.0 seconds before); 41 seconds after
  the rebuild it said `admit: true` and listed what other machines serve,
  among them the embedding model.
- **Embed.** The embed and compact programs were stopped for the rebuild and
  started after the gateway admitted. Within 40 seconds `service status` went
  from "230 waiting to be embedded" to "0 waiting", and the log has no
  message set aside.
- **Compaction.** `culture-chat rooms compact` on a test room: 7 seconds
  later the room's log held one `room.compaction` event covering 200
  messages, made by the model `compact.json` names, with a summary of the
  room that names its participants and what was tested on which day.
  `service status` said "1 in all".
- **Limit found.** The embed and compact programs treat a 404 from the
  gateway as a refusal of the message or the stretch itself. With a gateway
  that admits while one model has no route (the machine that serves it is
  away), waiting work would be set aside, not kept. It did not happen here.
  Fixed in culture-chat 0.14.9 and seen on the node: "The reboot with every
  unit installed" below.
- **The owner's other machines.** The owner ran the gateway's mesh upgrade
  for them. 2026-12-09, read from this machine: the gateways of the four other
  machines that serve models answer `/health` with 0.100.0, the mesh list
  shows each verified with its roles, and a chat request for the cortex role,
  one for the worker role and an embedding request each answered 200 through
  this machine's gateway. This machine's `/status` said `admit: true`. Two
  things are not as the upgrade's own journal would have them: it records the
  last check of one machine as failed (its probes of that machine's roles got
  an HTTP error) while that machine serves requests, and one more machine of
  the mesh, which serves no model and is not in the upgrade's plan, still
  answers 0.94.0.

## The reboot with every unit installed

2026-12-09, the owner restarted the node's machine at the builder's request
(culture-chat 0.14.7, the five culture-chat units and the core's unit enabled,
lingering on). Nothing was started by hand. Two minutes after the start:

- **Every unit was back by itself**: the five culture-chat units and the
  core's unit were active, the Postgres and gateway containers healthy,
  `service status` and `doctor` healthy, the page's `/health` answered 200
  through the proxy, and `agents agents list` answered. So the core's unit
  does bring the core back with the machine.
- **Two units started three times.** The node and the embed program each
  exited twice in the first 10 seconds (the node could not bind its link
  address before the private network was up; the embed program could not
  reach the database before its container was) and were started again by
  systemd, 5 seconds apart. The web, bridge and compact units and the core
  started once.
- **The first message posted after the restart was set aside.** After the
  restart this machine no longer reached three of the owner's other machines
  over the private network, among them the one that serves the embedding
  model (their gateways timed out from here; the cause is in the network, not
  in culture-chat, and was not found). The gateway still said `admit: true`
  for what it could reach, answered the embedding request 404, and the embed
  program (0.14.7) set the message aside at once: 231 messages, 230 vectors.
  A set-aside message is tried again after 6 hours and after a restart of the
  program. This is the limit written above, seen for real; culture-chat
  0.14.9 (pull request 18, reviewed, not merged) keeps the message waiting
  instead (seen on the node, below).
- **A second restart, the same day.** The owner updated the machine and
  restarted it again; afterwards this machine reached every other machine
  (their paths over the private network had changed). Again every unit came
  back by itself, with the same two units started three times. The embed
  program held while the gateway was not answering yet ("1 waiting": the
  message set aside before, tried again after the restart as documented),
  then embedded it and a new message: the page's vectors request answered
  232 vectors for 232 messages.

- **culture-chat 0.14.9 on the node.** After pull request 18 merged, the node
  was upgraded with `service upgrade` to a wheel of `main` at 0.14.9 (the
  previous release, 0.14.7, is kept); all five units active, `doctor` healthy.
  The embed program was then pointed at a model name the gateway does not
  know and restarted, and a message was posted. For 40 seconds `status` said
  1 waiting, `failing` with "the gateway answered 404 (no route for the model
  now, or the gateway does not know its name)", and nothing set aside; the
  log said it once. With the setting restored and the program restarted, the
  message was embedded: 233 vectors for 233 messages. The compact program's
  pause, and a 503 from a machine not verified yet, were not provoked on the
  node (their tests are in culture-chat): NOT VERIFIED here.

## What remains NOT VERIFIED after the acceptance

Nothing the builder can run. Still NOT VERIFIED, each with its reason in the
tables above: a device with no user at the proxy, an open browser page
through a database stop after the fix, a compaction started by the
budget, a real harness in chat, the install on a separate physical machine,
and the import of people
from a real irc-lens copy. The owner accepted part two on 2026-12-09; the acceptance
verifies none of these.
