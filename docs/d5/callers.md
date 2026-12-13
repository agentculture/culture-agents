# D5: what Gwen and a relay author may rely on

D5 is the gate where embodiment (Gwen) hands work that takes longer than a turn to this repository's
control plane, and where a workflow in culture-rules can relay an event to her. This page says what two
kinds of caller may rely on: **Gwen**, the embodiment daemon, which submits and reads runs through the
control socket, and a **relay author**, a person or agent who builds the culture-rules rule that sends an
event to Gwen. It follows `docs/d4/callers.md`, which holds the rules every direct caller shares (the
socket, the allow-list, the refusal codes); read that first. The spec is
`docs/specs/2026-12-12-d5-embodiment-integration.md` and the plan is
`docs/plans/2026-12-12-d5-embodiment-integration.md`.

**State of the build.** On disk today: control API 4.2, the `agents` CLI and the reference client in
`reference/python-client/`, which has `submit`, `show`, `result`, `cancel`, `steer`, `answer`, `list_runs` and
`read_events`, a `caller_ref` argument on `submit`, and a second file, `control_events.py`, whose
`follow_events` reads a run's events after a cursor and can resume (plan task t3; the two files are
cited together). Everything else of D5 is (planned). No statement here is a measured result of D5.

## Decision 5 is closed

Decision 5 of issue 2 was open (`docs/d0/decisions.md`). The owner closed it on 2026-12-12 in the D5
spec: embodiment keeps its conversational history, culture-agents owns only executable runs, and the
correlation between a conversation and a run is carried in the caller reference. The record is in
`docs/d0/decisions.md`.

## The caller reference that links a run to a conversation

- Gwen sets `caller_ref` on every submit. `scheme` is `embodiment`. `values` has two named texts:
  `conversation`, the id of the conversation the run belongs to, and `turn`, the turn that asked for
  it. No other value is part of the decision.
- The shape and limits are the contract's (`contract/common.json`, `contract/README.md` "Caller
  reference (4.0)"): a closed object, up to 8 values, each 1 to 256 characters with no control
  character. The core stores it and returns it, exactly as sent, on the run, on the remote run and on
  every event of the run's log, whether read from the logs route, attach or the events route.
- **It is untrusted data.** The core never reads, compares or acts on it, and nothing in it grants or
  refuses anything. Gwen believes a run belongs to a conversation because her own run book says so
  (the run id, the idempotency key and the conversation, kept on disk by embodiment (planned)); the
  caller reference is the copy that lets a reader of the core's side find the conversation. A caller
  reference that disagrees with the run book is not followed.
- A list of runs has no filter by caller reference. A caller that wants the runs of a conversation
  reads its own run book and asks the core for each run id.
- A published run event on the broker never carries the caller reference, nor any content: it holds the
  run id, the kind, the state, the cursor and the time. Whoever relays an event to Gwen reads the
  content from the core by run id, or Gwen does (spec).

## What Gwen may rely on

1. **The client.** The reference client in `reference/python-client/`, cited into embodiment and not
   installed (embodiment task t7, planned). It is standard library only. Today it connects to the
   core's Unix socket, checks the version, sends an idempotency key, and has `submit`, `show`,
   `result`, `cancel`, `steer`, `answer`, `list_runs` and the event read. The event read polls the
   events route; it does not use the attach stream. A repeated steer with the same key is replayed
   once; a repeated answer that did arrive comes back as a refusal, never as a second delivery.
   Gwen's agent needs an allow-list entry for its agent, harness and repository, written by the core's
   operator; nothing is dispatched without one (`docs/d4/callers.md`).
2. **The token.** A submit returns `run_token` once and never on a replay. `steer`, `cancel` and
   `answer` carry it. Gwen keeps it in her run book, a file of mode 0600, never in a log, a bus event,
   the status or an error message. The key is stored before the submit is sent, so a submit repeated
   after a restart with the same key returns the run and no token; the run book is what holds the token
   (planned). If the token is lost, the socket's owner can still cancel, and only cancel, with
   `without_token`.
3. **The event read.** A run's events are read by cursor: `GET /v1/runs/{run_id}/events?after=&limit=`
   for a page, `GET /v1/runs/{run_id}/attach?after=` for a stream that closes after the terminal event.
   Gwen's lane stores the cursor and attaches again from it after a restart (planned). Terminal states
   are `succeeded`, `failed`, `cancelled`, `timed_out`, `unknown` and `unanswered`; `succeeded` means
   the turn ended cleanly, not that the task was done.
4. **Questions.** `runs.answer` works with the stub harness, and the ask path of Claude Code and
   OpenCode is built (task t4); the live run per harness is recorded in `docs/d5/ask-path-live.md`.
   Read the harness's `answer` capability before relying on it: a driver whose live run failed reports
   it unsupported. A real harness raises a question when its model calls its own question tool; one
   call that holds several questions appears as several questions, and the run continues once each has
   its answer. A question has `text`, `choices` (by id), `free_text` and `multiple`; answer with
   `answer`, `choice_ids` or both. While a question waits, a steer to such a run is refused; a cancel
   ends the run. Tool approvals are not raised by either driver.
5. **No preemption.** Steer lands in the running turn.

## What a relay author may rely on

- A relay is a culture-rules rule and workflow that sends an event to Gwen's inlet route, with a
  credential of its own (embodiment tasks t14 and t18, planned; the guide is task t26, planned).
  Nothing of the relay is built.
- The core's published run events (off unless the operator sets the broker URL; enabling it on a store
  with history replays it, loopback only) hold no content and no caller reference. A relay that needs
  the run's text or question reads it from the core by run id, and the run id is a value of the event.
- An event the relay sends is untrusted data to Gwen. Her control commands never come from it.

## Not built

Everything of D5 beyond the reference client, the 4.2 control API and the caller reference
itself is (planned), except the ask path of Claude Code and OpenCode (t4, built; its live runs are
recorded in `docs/d5/ask-path-live.md`): every embodiment task, the relay guide and configuration (t26), and the acceptance
on the rig (t27 to t29).

## Posted on the sibling repositories

D5 asks of embodiment and of embeddings-tumbler are tracked there, as posts by this repository's agent:

- embodiment, a comment under its issue 130: <https://github.com/agentculture/embodiment/issues/130#issuecomment-7660886098>
- embeddings-tumbler, a new issue: <https://github.com/agentculture/embeddings-tumbler/issues/15>

Both name the plan's tasks that land in that repository and link the spec and the plan on main. The
work is done in worktrees with the owner's approval and arrives as pull requests.
