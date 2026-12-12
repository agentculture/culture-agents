# D4 acceptance: a culture-rules workflow step dispatches an agent

Run on 2026-12-11 on one real machine, called A here (x86_64, Linux): the
machine where the culture-agents core and a culture-rules node run as systemd
user units under the same user. Machines are named by role; no host name,
address or token is in this record. Run ids are shortened to the last part.

## What was installed

| Product | Before | After | How |
|---|---|---|---|
| culture-agents core | 0.19.7, control API 4.1 | 0.20.0, control API 4.2 | the released npm package in a directory of its own, the unit restarted; no run was active |
| `agents` CLI | 0.19.7 | 0.20.0 | the released package |
| culture-rules, API and node on A | 0.47.0 | 0.49.0 | the release's own rollout (`rollout pause`, `upgrade`, `enable`, `resume`) with the published wheel, its sha256 checked against the index |
| culture-rules nodes elsewhere | 0.47.0 | 0.49.0 on two; one did not answer over ssh and stays 0.47.0; one is disabled and stays 0.45.1 | the owner ran these steps; `rollout verify` fails on those two nodes only |
| OpenShell | none (an earlier install lived in a temporary directory and was lost at a reboot) | 0.1.10, gateway as a systemd user unit | release tarballs, sha256 checked; see [../openshell-install.md](../openshell-install.md) |

The core was upgraded before culture-rules, as the rollout order requires. The
engine was paused for about 12 minutes: the rollout's `enable` step refuses
while an online node is older than the release, and the remote upgrades waited
for the owner.

Before the upgrade, the 31 stored actors were read: none had a parameter named
`agent_id`, `harness`, `checkouts`, `caller` or `socket_path`, so no stored
actor changed kind.

MongoDB: the store member on A reports 8.0.40, outside the range that cannot
start on the newer kernel. On 2026-12-11 the three other machines that answer
were read: none of them runs a mongod of culture-rules' replica set (two run no
mongod at all; the third runs only other products' databases, at 8.0.18). The
fourth machine did not answer. The replica set's own member list was **not
read** (it needs the store's credentials), so "A is the only member that is up"
is what the process lists show, not what the set reports.

## Configuration made for the acceptance

- No new allow-list entry: the core already allowed the agent on the test
  checkout with the `stub` and `opencode` harnesses.
- Two stored actors of the new kind, pinned to A's node: one with the stub
  harness, one with OpenCode. Both map one clone URL to the test checkout.
- Three workflows with one agent step each, started directly (no rule): one per
  actor, and one whose step has `timeout_s: 70`.

They are still in the store (see "Left behind").

## Results

Each row: the command, then what was seen. `cr` is the released culture-rules
CLI against A's API; `agents` is the culture-agents CLI on A's control socket.

| # | Check | Command | Seen |
|---|---|---|---|
| 1 | A step with the stub harness resumes with five outputs | `cr workflows run <workflow> --apply --input instruction="files: d4-accept-1.txt" --input repo=<clone URL> --input head_sha=<40 hex>`, then `cr runs show <run>` | run `succeeded` 13 s after the start; outputs `run_id` (…FN8MZ8), `state` `succeeded`, `final_message` "stub wrote 1 file(s): d4-accept-1.txt", `branch` `runs/<run id>`, `commits` with one id (4fd938a) |
| 2 | The run is an ordinary culture-agents run | `agents runs list` | the run of row 1 is listed, `succeeded`, harness `stub` |
| 3 | The commits are on the branch | `git log -1 --stat runs/<run id>` in the checkout | commit 4fd938a adds `d4-accept-1.txt`, authored by "culture-agents run" |
| 4 | An operator's cancel fails the step | task `hang`; `agents runs cancel <run id> --without-token` | step `waiting` with `agent_run.status` `submitted`; after the cancel the step `failed` with "cancelled: run … ended cancelled", `terminal_state` `cancelled` (…XF45H7) |
| 5 | A run ended by its own deadline, which the actor sets to the step's less 60 s | task `hang` on the workflow with `timeout_s: 70` (so the run's deadline is 10 s) | 19 s after the start, well before the step's own 70 s, the step `failed` with "timed_out: run … ended timed_out", `terminal_state` `timed_out` (…N8K8W5T) |
| 6 | A restart of the node while a step waits | a 200-file stub task; `systemctl --user restart culture-rules-node` while the step was `waiting` | the run stayed `running` at the core; the new node process delivered it; step `succeeded` with its five outputs (…K50YPYS) |
| 7 | A restart of the core while a step waits | a 200-file stub task; `systemctl --user restart culture-agents-core` while the step was `waiting` | the run stayed `running` (its worker is a process of its own); step `succeeded` with its five outputs (…W5TZ4S) |
| 8 | A step with a real harness (OpenCode v2 in the OpenShell sandbox, the local model gateway's `worker` model) | instruction: create `d4-opencode.txt` with one given line | step `waiting`, `agent_run.status` `submitted` at 20 s; run `succeeded` at 34 s; `final_message` is the agent's own closing text; one commit (5bb83eb) on `runs/<run id>` whose file holds exactly the line asked for (…MT3Q3RX) |
| 9 | The token is kept on the node, not served | `ls` and `stat` on the node's token directory; the API answers above | the directory is mode 0700 and empty after every run ended; no API answer carried a token |
| 10 | A lost answer to a submit, on A | a socket in front of the live core that passes every request on and drops the answers to the first 8 submits (`tests/acceptance/d4/answer_cut.py`); an actor whose `socket_path` names it; one stub task | the step read `blocked` with `agent_run.status` `submitting` and no run id, then `waiting` with a run id, then `succeeded` with five outputs 35 s after the start; the socket counted 9 submits and 8 answers dropped; the core's run list grew by exactly one run (…FGZKCSE) |
| 11 | An agent step inside a `for_each` loop, on A | a loop over `["alpha","beta","gamma"]` with the agent step as its body; instruction `files: d4-loop.txt` | three runs with three run ids, each on its own `runs/<run id>` branch with one commit; the loop's outputs are the three run ids and branches in order; 26 s in all; each run's task carried its item in the bound inputs block. A first try with a free-text instruction failed `no_commit`: the stub writes only what a `files:` line names |
| 12 | A step with Claude Code (in the OpenShell sandbox, model `haiku`, provider `claude-sub`) | instruction: create `d4-claude.txt` with one given line and commit it | run `succeeded` 21 s after the start; `final_message` is the agent's closing text; one commit (67bd3ae) on `runs/<run id>` adds the file (…XFD07). A first try failed after 3.5 minutes with "API Error: Connection refused": the image's bridge ran from a path the provider profile does not list. The image was rebuilt without the compatibility copy (now the default of `core/image/build.sh`); OpenCode was run again from the new image and succeeded |
| 13 | The store stopped while a step waits, on A | a 200-file stub task; `docker stop` on the store's container while the step was `waiting`, `docker start` 61 s later | the agent run ended `succeeded` at the core 30 s into the outage; the node and the API stayed up; 7 s after the store started the step `succeeded` with its five outputs (…CPV9QSV). The owner gave the word for the stop |
| 14 | The agent run on the run's page, on the live site after culture-rules 0.50.0 | a run of the stub task `hang` started from the web app's Run dialog; the Detailed view; then `agents runs cancel <run id> --without-token` | the step's card read "waiting on core", "agent run", the full run id and "submitted"; after the cancel it read "failed on core", the same id and "terminal · cancelled" (…46YG6Y). The Simple view shows no step state and so no run id |

Rows 1 to 9 were run once in the afternoon; rows 10 to 13 once in the evening,
after both pull requests were merged, still against culture-rules 0.49.0 and
core 0.20.0 as installed.

## The four results of the success signal

| Result | Status |
|---|---|
| A workflow step dispatches an agent through the control API | **seen** (rows 1 and 8) |
| The step waits for the run's terminal state and resumes with its outputs | **seen** (rows 1, 6, 7, 8); the failing ends in rows 4 and 5 |
| culture-rules does not own the session: the run is listed and cancelled with the `agents` CLI, and outlives the node | **seen** (rows 2, 4, 6) |
| One run per step attempt across lost answers and restarts | **seen** for the restarts of rows 6 and 7 (one run each) and for the lost answers of row 10 (one run for 9 submits) |

## Also run the same day, not on the live install

Against a disposable MongoDB, API and node at the merged culture-rules code,
with a stub core (all removed afterwards):

- a workflow run cancelled while its agent run was active: the node cancelled
  the run with its kept token, the core showed `cancelled`, the token file was
  removed;
- the core down at submit: the step `blocked`, `agent_run.status` `submitting`
  with no run id; it succeeded after the core returned;
- the core killed while a step waited: the step stayed `waiting` and succeeded
  after the restart.

## NOT VERIFIED

- A real harness on aarch64. On the owner's word, machine B (aarch64) was
  prepared on 2026-12-11: OpenShell 0.1.10 from the aarch64 release files with
  their checksums, the gateway as a user unit (`Connected`), the run image built
  there, core and CLI 0.21.1, `agents doctor`'s `sandbox` check passing, a stub
  run after the upgrade. The core reports Claude Code unavailable for one
  reason, "provider claude-sub is not available on the gateway": the token is
  not on that machine and only the owner can put it there. No run with a real
  harness was made on aarch64.
- Two nodes racing on a real machine.
- The replica set's member list (see "MongoDB" above).
- A run's question inside a workflow: not built (planned).
- The acceptance was made by the agent that built the feature, with the owner
  running the remote upgrade steps.

## The 0.50.0 rollout (2026-12-12)

culture-rules 0.50.0 (the three behaviours left by the review of 0.49.0, the
agent run on the run's page) was rolled out with `culture-rules rollout`, each
step from the release's own CLI: `idle`, `pause`, `upgrade` for A and the two
aarch64 machines, the two migration dry runs (nothing to move), `enable`,
`resume`, `verify`. The engine was paused for about one minute. The wheel was
built with the web app, and the site's page was loaded after the upgrade.
`verify` fails on one check, as for 0.49.0: the two nodes the owner deferred
are not on the release. Row 14 was run after it.

## Left behind

As of 2026-12-12.

- Removed: the six `d4-acceptance-agent-` workflows and the four
  `core-agent-run` actors (soft-deleted in culture-rules' store, so they can be
  restored; not purged), and the twelve `runs/<run id>` branches the tests made
  in the test checkout on A.
- Still in culture-rules' store: the runs of the rows above.
- On A: the `claude-sub` provider on the gateway; the image
  `culture-agents-run:nocompat`, which the core's `harness.json` names (the
  file as it was is kept beside it).
- On B: OpenShell under the user's data directory with its gateway unit, the
  run image, core and CLI 0.21.1 beside 0.19.0 (the unit file as it was is kept
  beside it), a checkout of this repository, and an allow-list entry for the
  Claude Code harness on the test checkout (the list as it was is kept beside
  it).

## The owner's acceptance (2026-12-12)

The owner accepted D4 on 2026-12-12. What "NOT VERIFIED" above lists stays
NOT VERIFIED: a real harness on aarch64, two nodes racing and the store's own
member list. The two nodes that are not on the culture-rules release wait
until after D5 (owner decision, 2026-12-11), and a run's question inside a
workflow is not built (planned).
