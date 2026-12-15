# Reference client of the control API (Python, standard library only)

`control_client.py` talks to the culture-agents core over its Unix socket, and
`control_events.py` beside it follows a run's events and resumes. Neither imports
anything but the Python standard library (Python 3.12 or newer), so a project
with no third-party runtime dependencies can use them. **The two files are cited
together**: copy both, and keep a drift test for each cited part. They do not
import each other: `follow_events` takes any client that has `read_events` and
`show`.

**Contract version: 4.2** (`contract/api.json`). The module checks the core's
version when it connects and refuses a core of another major version, or of an
older minor version than 4.2.

## What it does

- Finds the socket: the `path` argument of `ControlClient(caller, path=...)`
  when you give one (a filesystem path of the socket, used as it is). Without
  it, `CULTURE_AGENTS_SOCKET`, else `$XDG_RUNTIME_DIR/culture-agents/core.sock`,
  else `${XDG_STATE_HOME:-$HOME/.local/state}/culture-agents/core.sock`.
  `socket_path()` follows that whole chain and returns the path the client uses
  when no `path` is given. Nothing connects until the first request.
- `submit`: queues a run, with an optional base commit, deadline, idempotency
  key and caller reference. It returns a `Submission` holding the run, the key
  that was sent and the run token (once).
- `show`, `result`: read a run and its result (`final_message` is there when the
  core sends one).
- `list_runs(state=None, agent_id=None, limit=None)`: `GET /v1/runs`; it
  returns `{"runs": [...]}`, newest first. See [Listing runs](#listing-runs).
- `steer(run_id, message, run_token=...)`: a mid-run instruction. It lands in the
  running turn; it is not preemption.
- `answer(run_id, question_id, run_token=..., answer=... | choice_ids=... |
  decision=...)`: answers one pending question (`show` lists them in
  `pending_questions`; see [Questions and answers](#questions-and-answers)). The stub harness asks, and so do Claude Code and
  OpenCode (D5 task t4; their live runs are recorded in
  `docs/d5/ask-path-live.md`); a harness that cannot ask answers `unsupported`,
  which is raised as `CoreRefused` with that code.
- `read_events(run_id, after=0, limit=None)`: one page of the stored events with
  cursor greater than `after`, oldest first. See
  [Reading events](#reading-events).
- `control_events.follow_events(client, run_id, after=0)`: yields the events
  after a cursor, each once and in order, until the terminal `run.state` event,
  by reading pages and waiting while a live run has nothing new. A cursor that
  skips raises `EventGap`. Any break (the core did not answer, your own stop) is
  resumed by calling it again with `after` set to the cursor of the last event
  you got. It polls the events route; it does not use the SSE stream. See
  [Following events](#following-events).
- `cancel`: with the run token, or with `without_token=True` (the socket
  owner's cancel, which the run records).
- `post_keyed`: when the core does not answer (a timeout, a refused or reset
  connection, or an `unavailable` answer), the request is sent again, at most
  three times in all, with the same body and the same idempotency key.
  A body without a key is refused before anything is sent.
- `steer` and `answer` must carry the run token (a missing one is a `ValueError`
  and nothing is sent; a wrong one is the core's `denied`) and an idempotency
  key, and go through `post_keyed`, so a lost answer is retried with the same
  key. The core takes a steer's key once and replays the first result
  (`replayed: true`). It does not look an answer's key up: an answer repeated
  after the first one arrived is `conflict` (the question has its answer), so it
  still takes effect once.
- Keys: `submit`, `steer`, `answer` and `cancel` make a key when none is given
  (`None`); an empty key is refused. When no answer came after the last attempt, the
  `CoreUnavailable` names the key in `idempotency_key`, and the same call with
  that key returns the first result. A caller that must survive its own crash
  chooses the key itself and stores it before it submits.
- A refusal is raised as `CoreRefused` with the core's `code`, `message` and
  other fields (`field`, `retryable`, ...) as data, so a caller can map codes
  to its own outcomes. A core that does not answer is `CoreUnavailable`, never
  a refusal. A core of the wrong version is `IncompatibleVersion`; an answer
  that is not the contract's shape is `BadAnswer`.

```python
client = ControlClient({"kind": "agent", "id": "thor-rules"})
done = client.submit("thor-worker", "claude-code", "/srv/repos/demo", "do it",
                     base_commit="3f786850e387550fdab836ed7e6dc881de23001b")
token = done.run_token          # kept by the caller; the client never stores it
client.show(done.run["id"])
client.cancel(done.run["id"], run_token=token)
```

The client never prints, logs or stores the run token, and the token is in no
exception message and no `repr`. Where to keep it is the caller's decision. Do
not write a real token into a test, a log or a commit.

## Who may submit

- `caller` is `{"kind": "operator" | "agent", "id": "<node>-<agent>"}`. The `id`
  is a mesh id: a node name of 1 to 32 lowercase letters and digits, a hyphen,
  then the agent part (lowercase letters, digits and underscores, with single
  hyphens between groups), at most 96 characters in all. `thor-rules` is one.
  The core records `caller` as you send it and does not authenticate it; it
  checks the shape.
- The `agent_id`, `harness` and `repo` of a `submit` must match one entry of the
  core's allow-list exactly, or the core answers `denied` (raised as
  `CoreRefused`). The list is the file
  `${XDG_CONFIG_HOME:-$HOME/.config}/culture-agents/allowlist.json`, which only
  the operator edits; it ships empty, so every submit is `denied` until an entry
  is added. The file is `{"version": 1, "entries": [ ... ]}`, for example:

  ```json
  {
    "version": 1,
    "entries": [
      {"agent_id": "thor-worker", "harness": "stub", "repo": "/srv/repos/demo"}
    ]
  }
  ```

  A missing file is an empty list, and so is a file that does not validate
  against `contract/allowlist.json`: every submit is then `denied`. The `repo` is
  an absolute path on the core's host; the core resolves the submitted `repo` to
  its real path (symlinks followed) and matches that against the entry.
- The node part of `agent_id` must be the core's own node. The check comes after
  the allow-list, and after the harness is found to be known and available: an
  agent id on another node with no matching entry is `denied`; with a matching
  entry it is `unsupported`, and the refusal names the capability `placement`
  (this client does not submit to a remote member).

## Questions and answers

A run that needs its operator asks a question. It waits for the answer, and
`show(run_id)["pending_questions"]` lists the questions with no answer yet,
oldest first (an empty list when none). A question the harness withdrew is not
listed either. Each one is an object with these
fields:

| Field | Meaning |
| --- | --- |
| `id` | The question id, `<node>-<agent>.qst.<ULID>`. The core's worker makes it; pass it as `question_id`. |
| `kind` | `question` or `approval`. |
| `text` | What is asked. For an approval, the action that waits. Untrusted text. |
| `choices` | A list of `{"id": ..., "label": ...}` (and sometimes `description`). It may be empty. The harness chooses the choice ids. |
| `free_text` | True when an answer in your own words is accepted. |
| `multiple` | True when more than one choice may be given. |
| `tool` | Optional, approvals only: the name of the tool that waits. |
| `answer_by` | The question's own time limit, a UTC timestamp on the core's clock. |

What the answer must hold depends on `kind`. The core checks it and answers
`invalid` when it does not fit.

- A `question` takes `answer` (text, only when `free_text` is true),
  `choice_ids` (a list of ids from that question's `choices` and no others;
  more than one only when `multiple` is true; no id twice), or both. It never
  takes `decision`.
- An `approval` takes `decision`, which is `approve` or `deny`, and never
  `choice_ids`. `answer` is then an optional reason that the harness shows the
  model.
- `answer()` raises `ValueError` and sends nothing when you give none of
  `answer`, `choice_ids` and `decision`.

A question has a time limit. `answer_by` is 12 hours after it was asked, or less
when the operator set less. After it, the answer is `conflict` and the run ends
in the state `unanswered`. A question takes one answer: a second answer is
`conflict`, and so is an answer to a question the harness withdrew. An answer needs a `running` run, and the token from `submit`.
If the harness itself stopped waiting before your answer came (Claude Code's
own question wait, which the core sets past the 12 hours; see
`docs/d5/ask-path-live.md`), the answer is `conflict` too and is not recorded:
do not send it again. Its code is the same as for a second answer; tell them
apart by the run's events (`read_events`): no `run.answer` for that question
and a `run.output` line `question withdrawn: <question id>` mean the harness
stopped waiting, and a Claude Code run then ends `failed`. Two exceptions: a
question of the same call (several questions asked together) that you answered
before stays recorded as `run.answer`, accepted, although the model never got
it; and a Claude Code run may still end `failed` after an accepted answer, when
the harness's own error for that call shows up later in its stream. If the core's own
wait for the worker (8 seconds) passes first, the core answers `unavailable`
("the answer may still take effect") and `answer()` sends it again with the
same key, so what you see may be that `unavailable`, or a `conflict` that says
the answer "is being delivered", which is not an acceptance. In either case
read the run's events before you send it again, as above.

## Reading events

`read_events(run_id, after=0, limit=None)` returns
`{"run_id", "events", "last_cursor", "more"}`:

- `events` are the stored events with `cursor` greater than `after`, oldest
  first. At most `limit` of them (the core's default is 500, the most 5000).
  Each event has `run_id`, `cursor`, `time`, `kind` and `data`. The first
  cursor of a run is 1, and each next one is exactly 1 higher.
- `more` is true when `limit` cut the page and events after the last returned
  one exist.
- `last_cursor` is the run's newest cursor at the time of the read, not the end
  of this page. When `more` is true it is higher than the last event you got.
- To read on, pass the `cursor` of the last event in `events` as `after`
  (`page["events"][-1]["cursor"]`). Do not pass `last_cursor`: on a cut page
  that skips events. A page with no events changes nothing: keep your `after`.
  With `more` true, read again at once; with `more` false, wait before you ask
  again, or stop when you have read the terminal `run.state` event (its
  `data["to"]` is `succeeded`, `failed`, `cancelled`, `timed_out`, `unanswered`
  or `unknown`).

## Following events

`follow_events(client, run_id, after=0, *, limit=50, poll=0.5, max_idle=None,
sleep=time.sleep)` is a generator.

| Parameter | Default | Meaning |
| --- | --- | --- |
| `after` | `0` | Yield events with a cursor greater than this. |
| `limit` | `50` | The page size of each read. |
| `poll` | `0.5` | Seconds to wait when a live run has nothing new. |
| `max_idle` | `None` | End after this many empty reads in a row. `None` never ends for that reason. |
| `sleep` | `time.sleep` | The function that waits `poll` seconds; replace it in a test. |

- It ends after it yields the terminal `run.state` event. When the run is
  already terminal at the start, it yields the events after `after` up to that
  event and ends; when `after` is already at or past it, it yields nothing and
  ends.
- While a question waits for an answer the run writes no events of its own, so the
  follow keeps reading empty pages. (A refused answer or steer is written as a
  `run.refused` event, which ends a stretch of empty reads and resets the
  idle count.) With `max_idle=None` it waits until the run
  ends, which for an unanswered question is the question's own limit
  (`answer_by`, 12 hours at most). Set `max_idle` to stop sooner, or answer the
  question from another thread. About `max_idle * poll` seconds pass before it
  ends. When `max_idle` ends the follow, the run is not terminal: call `show` to
  see its state.
- `EventGap` (an event cursor that skips) and the client's own errors, such as
  `CoreUnavailable`, end the generator by raising. Resume with `after` set to
  the cursor of the last event you got.

## Listing runs

`list_runs(state=None, agent_id=None, limit=None)` returns `{"runs": [...]}`,
newest first by `created_at`.

- `state` is one of `queued`, `running`, `cancelling`, `succeeded`, `failed`,
  `cancelled`, `timed_out`, `unknown`, `unanswered`. Another value is `invalid`.
  Without it, the list holds runs in every state: finished runs are included.
- `agent_id` is a mesh id. `limit` is 1 to 500 and defaults to 50, so a core
  with more runs needs a `limit`; the call has no way to page past it.
- Each run in the list is the same object `show` returns. It always has `id`,
  `agent_id`, `session_id`, `harness`, `repo`, `task`, `owner`,
  `idempotency_key`, `deadline`, `state`, `state_reason`, `terminal`,
  `created_at`, `updated_at`, `started_at`, `ended_at`, `cursor` (the newest
  event cursor), `live_control`, `worker_pid` and `branch`. It may also have
  `base_commit`, `submitter`, `caller_ref`, `trace`, `extension` and
  `pending_questions`.
  Times are UTC timestamps; `terminal` is true for the six final states.

## A whole flow

Submit, wait for the question, answer it, follow the events, read the result.
The order matters:

1. `submit` first: it returns the run token once, and every answer needs it.
2. Poll `show` until `pending_questions` is not empty. A run is `queued` and
   then `running` before it can ask, so the first reads can be empty. Also stop
   when `terminal` is true: a run that never asks ends without a question.
3. `answer` before `answer_by`, with the question's own `id`.
4. `follow_events` after the answer, so the follow does not sit idle on a
   waiting run. It ends at the terminal event.
5. `result` last: it is served only for a terminal run, which the follow has
   just shown. If `max_idle` ended the follow first, the run is not terminal and
   `client.result` raises `CoreRefused`; check `client.show(run_id)["terminal"]`
   before you read the result, as the script does.

The stub harness (used in tests, no model) asks when a line of the task starts
with `ask:` (any letter case, spaces before it allowed). The rest of the line
is the question text; the question accepts free text and has no choices. A line
`choices: red, blue` adds the choices with the ids `c1`, `c2`; an answer may
then name one of them. A line
starting with `approval:` asks an approval instead (the answer is a
`decision`; `deny` skips the writes). The stub writes the files named by a
`files:` line after the answer; with no `files:` line the run writes nothing,
makes no commit, and its result has no branch. The script below needs:

- a core with the stub harness enabled: the environment variable
  `CULTURE_AGENTS_HARNESS_STUB=1` (or `true`) when the core starts, or
  `"stub": true` in `harness.json` (`core/src/harness/config.ts`). Without it
  the core does not list `stub`, and the submit is `not_found`;
- a core whose node is `thor` (`server.name` in its `server.yaml`), because the
  script submits for `thor-worker` as the caller `thor-rules`. On another node,
  replace `thor` in both ids (and in the allow-list entry) with your node's
  name;
- an allow-list entry for `thor-worker`, `stub` and the git repository you pass,
  and the two cited files beside the script.

A script of this shape was run
against a core with the stub harness on 2026-12-13.

```python
import sys
import time

from control_client import ControlClient
from control_events import follow_events

repo = sys.argv[1]  # an absolute path that the allow-list names
client = ControlClient({"kind": "agent", "id": "thor-rules"})  # path=... for a socket

task = "ask: which colour?\nchoices: red, blue\nfiles: colour.txt"
done = client.submit("thor-worker", "stub", repo, task)
run_id, token = done.run["id"], done.run_token  # never print the token

deadline = time.monotonic() + 30
while True:
    run = client.show(run_id)
    if run.get("pending_questions") or run["terminal"]:
        break
    if time.monotonic() > deadline:
        sys.exit("no question within 30 seconds")
    time.sleep(0.2)

for question in run.get("pending_questions", []):
    if question["kind"] == "approval":
        client.answer(run_id, question["id"], run_token=token, decision="approve")
    elif question["choices"]:
        pick = question["choices"][0]["id"]  # ids come from the harness
        client.answer(run_id, question["id"], run_token=token, choice_ids=[pick])
    else:
        client.answer(run_id, question["id"], run_token=token, answer="blue")

for event in follow_events(client, run_id, max_idle=240):
    print(event["cursor"], event["kind"])

final = client.show(run_id)
print(final["state"])
if final["terminal"]:  # max_idle can end the follow before the run is terminal
    result = client.result(run_id)
    print(result["summary"], result.get("final_message"), result.get("branch"))
print([r["state"] for r in client.list_runs(limit=5)["runs"]])
```

## What it does not do

No SSE `attach` (use `follow_events`), no remote runs (a run on another fleet member), no fetching of a run's commits.
It reads what it needs from an answer and does not validate answers against the
contract's JSON Schemas. A caller that needs one of these adds it to its own
copy, from `culture_agents/cli/_client.py` in this repository, which has them.

## How to cite it

This file is cited, not imported: do not add this repository as a dependency.

1. Copy `control_client.py` and `control_events.py` into the project that calls the core.
2. Record the culture-agents commit it was copied from, in the copy's header or
   beside it.
3. Keep a test that fails when the cited part differs from this file's. The
   cited part is the text between the `# --- cited: begin ---` and
   `# --- cited: end ---` lines; the module docstring above and anything below
   them is the original's own.
4. When the contract version changes, copy the new file, record the new commit,
   and run your tests.

Own your copy: you may add to it, outside the markers or with the drift test
updated in the same change.

## Tests

`tests/` runs in this repository's CI (`uv run pytest -n auto` collects it
through `testpaths`):

- `test_refclient_module.py`: standard library only, the markers, the header,
  the version constant against `contract/api.json`, no print or logging, the
  socket path and the version rule.
- `test_refclient_fake_core.py`: against a fake core that serves the contract's
  own fixtures; the bodies the client sends are validated against the
  contract's schemas, and the keyed retry is tested with an answer that is lost.
- `test_refclient_verbs_fake_core.py`, `test_refclient_follow_fake_core.py`:
  steer, answer, list, the event page and `follow_events`, against the same fake
  core and the contract's fixtures and event streams.
- `test_refclient_real_core.py`: against the built core with the stub harness
  (`cd core && npm ci && npm run build` first; CI builds it). Every test in it
  needs Node on `PATH` and `core/dist/src/daemon/main.js`. When either is
  missing, the tests are skipped with a reason that starts `NOT VERIFIED`
  (naming what is missing), unless `CULTURE_AGENTS_ACCEPTANCE_REQUIRE=1` is set,
  as CI does: then the missing build fails the run. No test in the file is
  skipped for any other reason.
