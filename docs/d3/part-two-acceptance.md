# D3 part two acceptance record

Tasks `t10` and `t19` of the plan `d3-part-two`: people in chat on a real
machine. **This record is not complete**: the checks marked NOT VERIFIED were
not run, and part two is not accepted until the owner says so. The machine is
named by role only. No host name, address, login, key or path of a person is
recorded here. Each check is **measured** (a number was taken), **seen** (the
behaviour was observed) or **NOT VERIFIED** (not run, with the reason). Run on
2026-12-03 with the owner's approval to install, and with the owner at the
phone.

## Machine

| Role | Architecture | Kernel | Python | systemd | Runs |
|------|--------------|--------|--------|---------|------|
| A | x86_64 | Linux 6.11 | 3.12.3 | 255 | chat node, run bridge, web program; Postgres 17 with pgvector in culture-library's container, published on loopback; the private network's client as a snap (1.102) |

The node ran culture-chat 0.14.1 from a wheel of `main`, then builds of 0.14.2
while two defects were fixed, then wheels of `main` at 0.14.2 and at 0.14.3
(the fixes of the review of those changes). The units are
systemd user units written by `culture-chat service install --database
--with-web --apply`. The embed and compact programs are **not installed**: the
machine has no gateway key file and no model gateway answered on it.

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

## The two defects behind the real proxy

Both came from an assumption the spec made and nobody measured (lapse `l17`);
the owner approved the change as deviation `d5`.

1. **The proxy runs as root, confined, not as the program's user.** The snap's
   daemon may not override file modes and may open files only under its own
   data directory, so it could not enter the 0700 state directory or open the
   0600 socket: every page answered 502. Fixed by `culture-chat web
   --proxy-group` (off by default): the socket is 0660 of one named group in a
   directory of the program's user, of that group, mode 2750. The directory
   was made by root once, under the snap's data directory.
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
| 5 | An agent's message is seen on the phone in under 2 seconds | NOT VERIFIED on the phone | The owner saw no answer on the phone. The log shows the phone's event streams ending after 15 to 150 seconds with no event written and none open when the agent answered; the cause on the phone is not known (the browser in the background is a guess) |
| 6 | The same through the proxy from a phone-sized browser on the machine | **measured** | Playwright 1.65 through the real proxy, Chromium at a Pixel 7's size and WebKit at an iPhone 14's: sign-in to the room shown 203 and 421 ms; the agent's answer on the page 134 and 143 ms after the person's send, without a reload; an agent's post after the page sat idle 35 seconds on the page 93 ms after the agent's command started (both). Log: each event written to the page 3 to 4 ms after the node accepted it. No sideways scroll at phone width |
| 7 | A sign-in from another site is refused | **seen** | `POST /api/session` with another Origin through the proxy: 403 |
| 8 | The event stream holds through the proxy | **measured** | A stream held 70 seconds through the proxy over HTTP/2: an event 22 ms after the node accepted it (log), 4 heartbeats |

## Checks of `t19`

| # | Check | Result | Evidence |
|---|-------|--------|----------|
| 1 | Sign-in | **seen** | Checks 1, 3, 6 and 7 above |
| 2 | Rooms under the access rules | **seen** in part | The person holds one grant and the page lists that one room. A room without a grant, and a read-only grant, were not tried on this machine |
| 3 | Threads and runs under the access rules | NOT VERIFIED | Not run on this machine |
| 4 | The drawing | **seen** empty | The page said 0 messages drawn: nothing embeds on this machine. Since 0.14.2 the page says so and why. A drawing with points is NOT VERIFIED on a real machine |
| 5 | Compaction | NOT VERIFIED | The compact program is not installed; the room's budget line is shown on the page |
| 6 | Stopping the web unit | **seen** | The page answers 502, an agent's post is accepted, the node stays active; after the start the page answers again and the person's session still holds (it is in Postgres) |
| 7 | Stopping the bridge unit | **seen** | The page answers and an agent's post is accepted |
| 8 | Stopping the node's unit | **seen** | The page answers 503 `node_unavailable`, `/health` answers, the web unit stays active; after the start the page and all three units answer |
| 9 | Stopping any of them changes no run | NOT VERIFIED | No run was active on the core during the stops |
| 10 | Postgres stopped 60 seconds: 0 agent messages lost or later than 2 seconds, 0 new person sessions accepted, open sessions still receive | NOT VERIFIED | Postgres is culture-library's container; stopping it stops culture-library too and waits for the owner's word |
| 11 | The IRC server and irc-lens answer as before | **seen** | Their units stayed active and their ports listened through every stop above; nothing of them was changed |
| 12 | The owner performs one item on a phone | **seen** | Checks 1 and 2 of `t10` |
| 13 | The operator installs from the documented steps alone | not met | "What the install took" above |
| 14 | OpenCode cortex and worker as live testers | NOT VERIFIED | Not run yet |
| 15 | The embed program against a real gateway | NOT VERIFIED | No gateway key file on the machine, and no gateway answered |
| 16 | The import of people from a real irc-lens copy | NOT VERIFIED | No copy was supplied |

## Upgrades seen

`service upgrade` moved the node 0.12.3 to 0.13.0, to 0.14.1 and through four
builds of 0.14.2, each time stopping and starting the three units and leaving
them active; it kept the web unit's socket path and `--proxy-group`. The
person's browser session held across each restart.

## What remains before part two can be accepted

- The phone: an agent's message seen on the phone without a reload (check 5),
  with the log saying whether a stream was open.
- Postgres stopped for 60 seconds (check 10), with the owner's word.
- Threads, runs, a room without a grant and a read-only grant on this machine.
- The embed and compact programs against a real gateway, and a drawing with
  points.
- The OpenCode live testers.
- An install from the documented steps alone, on a machine that has none of
  this yet.
