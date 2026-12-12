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

- Finds the socket: `CULTURE_AGENTS_SOCKET`, else
  `$XDG_RUNTIME_DIR/culture-agents/core.sock`, else
  `${XDG_STATE_HOME:-$HOME/.local/state}/culture-agents/core.sock`.
- `submit`: queues a run, with an optional base commit, deadline, idempotency
  key and caller reference. It returns a `Submission` holding the run, the key
  that was sent and the run token (once).
- `show`, `result`: read a run and its result (`final_message` is there when the
  core sends one).
- `list_runs`: `GET /v1/runs`, with the optional `state`, `agent_id` and `limit`
  filters; it returns `{"runs": [...]}`, newest first.
- `steer(run_id, message, run_token=...)`: a mid-run instruction. It lands in the
  running turn; it is not preemption.
- `answer(run_id, question_id, run_token=..., answer=... | choice_ids=... |
  decision=...)`: answers one pending question (`show` lists them in
  `pending_questions`). The stub harness asks, and so do Claude Code and
  OpenCode (D5 task t4; their live runs are recorded in
  `docs/d5/ask-path-live.md`); a harness that cannot ask answers `unsupported`,
  which is raised as `CoreRefused` with that code.
- `read_events(run_id, after=0, limit=None)`: one page of the stored events with
  cursor greater than `after`, oldest first (`events`, `last_cursor`, `more`).
  Read again with the last cursor you got to resume.
- `control_events.follow_events(client, run_id, after=0)`: yields the events
  after a cursor, each once and in order, until the terminal `run.state` event,
  by reading pages and waiting while a live run has nothing new. A cursor that
  skips raises `EventGap`. Any break (the core did not answer, your own stop) is
  resumed by calling it again with `after` set to the cursor of the last event
  you got. It polls the events route; it does not use the SSE stream.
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
  (`cd core && npm ci && npm run build` first; CI builds it). The checks that
  need the core's own 4.2 behaviour are skipped with a reason naming the plan
  task that builds it.
