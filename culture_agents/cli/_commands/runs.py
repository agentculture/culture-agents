"""``agents runs submit|list|show|attach|steer|cancel|answer|logs|result``.

Every verb is one or two calls on the core's control socket. The CLI never
decides what the core may do: ``pause``, ``resume``, sessions and
delegation are not verbs here, and a request the core refuses
(``unsupported``, ``denied``, ``limit_reached``) surfaces as that typed error.

A run on another fleet member (API 3.2): ``submit --alias`` sends the run to
the member that the node of ``--agent`` names, through this core, which calls
it over the fleet transport. The caller chooses the member; nothing schedules.
The repository is the alias that member defines, the deadline a duration
(``--deadline-in``), and the base commit the HEAD of the checkout the CLI runs
in unless ``--base`` or ``--no-base`` says otherwise. ``show``, ``attach``,
``steer``, ``cancel`` and (API 3.3) ``logs`` and ``result`` reach the member
that a run id's node names; ``result`` also brings the run's branch into the
caller's checkout from a git bundle (``_fetch``).

API 4.0: the core returns a run's token once, at submit, and never on a replayed submit. The
CLI stores it for the submitting user (``_tokens``: a 0600 file in a 0700 directory) and
``steer``, ``cancel`` and ``answer`` send it; it is a secret and is printed only when
``submit --print-token`` asks. One exception (deviation d1): ``cancel --without-token``
sends no token, for the core's socket owner.

API 4.1: ``answer`` on a run on another member goes through this core's fleet route to the
member that executes it, with the stored token, and ``show`` lists that run's pending questions.

API 4.2: ``submit --base-commit`` (alias ``--base``) names the commit a run on this core starts
from, and ``result`` shows the run's ``final_message`` apart from its ``summary``.

Task text and steer messages are data sent verbatim, never interpreted.
"""

from __future__ import annotations

import os
import sys
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from culture_agents.cli import _caller_ref, _fetch, _mode, _render, _stream, _text, _tokens
from culture_agents.cli._client import CoreClient
from culture_agents.cli._commands._runs_flags import (  # noqa: F401 - the registry reads them here
    ANSWER_FLAGS,
    ATTACH_FLAGS,
    CALLER_FLAGS,
    CANCEL_FLAGS,
    LIST_FLAGS,
    LOGS_FLAGS,
    RESULT_FLAGS,
    SUBMIT_FLAGS,
)
from culture_agents.cli._commands._runs_tokens import kept as _kept
from culture_agents.cli._commands._runs_tokens import with_token as _with_token
from culture_agents.cli._errors import EXIT_ENV_ERROR, EXIT_USER_ERROR, CliError, CoreError
from culture_agents.cli._remote import check_submit, named_base, remote_base, usage
from culture_agents.cli._render import Rendered


def _principal(client: CoreClient, caller: str | None, kind: str | None) -> dict[str, str]:
    return {"kind": kind or "operator", "id": caller or f"{client.node}-operator"}


def _key(given: str | None) -> tuple[str, bool]:
    """The idempotency key to send, and whether the CLI generated it."""
    return (given, False) if given else (f"cli-{uuid.uuid4().hex}", True)


def _keyed(done: Rendered, key: str, generated: bool) -> Rendered:
    """Show the key: always in ``--json``, and in text when the CLI made it up."""
    text = f"{done}\nidempotency key: {key} (generated; repeat the verb with it to retry)"
    return Rendered(dict(done, idempotency_key=key), text if generated else str(done))


def _drop_none(body: dict[str, Any]) -> dict[str, Any]:
    """Optional request fields are omitted, never null (contract)."""
    return {k: v for k, v in body.items() if v is not None}


def _submit_remote(
    client: CoreClient, body: dict[str, Any], key: str, generated: bool, print_token: bool
) -> Rendered:
    """``POST /v1/fleet/runs``: this core sends the submit to the member the agent id names."""
    sent = client.post_keyed("/v1/fleet/runs", "remote_submit_response", _drop_none(body))
    shown = _kept(sent, print_token, key, generated)
    done = _render.submitted(shown)
    text = f"{done}\nbase commit: {_text.visible(sent['run']['base_commit'])}"
    return _keyed(_with_token(Rendered(dict(done), text), sent, print_token), key, generated)


def runs_submit(
    agent: str | None = None,
    harness: str | None = None,
    repo: str | None = None,
    alias: str | None = None,
    task: str | None = None,
    deadline: str | int | None = None,
    base: str | None = None,
    no_base: bool = False,
    caller: str | None = None,
    caller_kind: str | None = None,
    idempotency_key: str | None = None,
    extra: dict[str, Any] | None = None,
) -> Rendered:
    """Submit a task to an agent; returns the queued run.

    ``extra`` holds ``--caller-ref``, ``--print-token``, ``--session-id`` and ``--parent-run-id``
    (one parameter: SonarCloud S107 caps the function at 13).

    ``deadline`` is a str from --deadline (an absolute time) or an int from --deadline-in
    (seconds); both flags set this one parameter, and giving both is refused at parse time.
    """
    extra = extra or {}
    session_id, parent_run_id = extra.get("session_id"), extra.get("parent_run_id")
    print_token = extra.get("print_token") is True
    check_submit(repo, alias, {"--no-base": no_base})
    deadline_in = deadline if isinstance(deadline, int) else None
    deadline = deadline if isinstance(deadline, str) else None
    if deadline_in is not None and deadline_in < 1:
        raise usage("--deadline-in must be a number of seconds of 1 or more")
    reference = _caller_ref.build(extra.get("caller_ref"))
    client = CoreClient()
    key, generated = _key(idempotency_key)
    common = {
        "caller_ref": reference,
        "agent_id": agent,
        "harness": harness,
        "task": task,
        "caller": _principal(client, caller, caller_kind),
        "idempotency_key": key,
    }
    if alias is not None:
        if deadline is not None or session_id or parent_run_id:
            raise usage(
                "a run on another member takes --deadline-in (a duration on that member's clock), "
                "and no --deadline, --session-id or --parent-run-id"
            )
        remote = {
            "alias": alias,
            "deadline_ms": deadline_in * 1000 if deadline_in is not None else None,
            "base_commit": remote_base(base, no_base),
        }
        return _submit_remote(client, {**common, **remote}, key, generated, print_token)
    if deadline_in is not None:  # this core's host is this host: one clock
        at = datetime.now(timezone.utc) + timedelta(seconds=deadline_in)
        deadline = at.strftime("%Y-%m-%dT%H:%M:%SZ")
    local = {
        "repo": os.path.abspath(repo) if repo else repo,
        "deadline": deadline,
        "session_id": session_id,
        "parent_run_id": parent_run_id,
        "base_commit": named_base(base),
    }
    sent = client.post_keyed("/v1/runs", "submit_response", _drop_none({**common, **local}))
    shown = _kept(sent, print_token, key, generated)
    return _keyed(_with_token(_render.submitted(shown), sent, print_token), key, generated)


def runs_list(
    state: str | None = None, agent: str | None = None, limit: int | None = None
) -> Rendered:
    """List runs, newest first."""
    query = {"state": state, "agent_id": agent, "limit": limit}
    client = CoreClient()
    runs = client.get("/v1/runs", "run_list", query)
    for run in runs["runs"]:
        _tokens.forget_if_terminal(run)
    return _render.run_list(runs, client.get("/v1/runs/unreadable", "unreadable_list"))


def runs_unreadable() -> Rendered:
    """List the run directories the core cannot read, with the reason for each."""
    return _render.unreadable_list(CoreClient().get("/v1/runs/unreadable", "unreadable_list"))


def runs_show(run_id: str) -> Rendered:
    """Show one run (on another member: its view without the path, or unreachable)."""
    client = CoreClient()
    if client.is_remote(run_id):
        view = client.get(client.run_view_route(run_id), "run_view")
        if view["view"] == "reachable":  # an unreachable view says nothing of the run: kept
            _tokens.forget_if_terminal(view["run"])
        return _render.run_view(view)
    run = client.get(*client.run_route(run_id))
    _tokens.forget_if_terminal(run)
    return _render.run_detail(run)


def runs_logs(run_id: str, after: int | None = None, limit: int | None = None) -> Rendered:
    """Read a page of a run's stored events."""
    query = {"after": after, "limit": limit}
    client = CoreClient()
    route = client.run_route(run_id)[0] + "/events"
    return _render.event_page(client.get(route, "event_page", query))


def runs_result(run_id: str, into: str | None = None, no_fetch: bool = False) -> Rendered:
    """Show the outcome of a finished run; on another member, also fetch its branch here."""
    client = CoreClient()
    route, shape = client.run_route(run_id)
    if shape == "run" and into is not None:
        raise CliError(
            code=EXIT_USER_ERROR,
            message="--into goes with a run on another member; this run's branch is on this host",
            remediation="see 'agents explain runs result'",
        )
    result = client.get(route + "/result", "run_result")
    _tokens.forget(run_id)  # a result is only served for a finished run
    done = _render.run_result(result)
    if shape == "run" or no_fetch or result["branch"] is None:
        return done
    if result["run_id"] != run_id or result["branch"] != f"runs/{run_id}":
        raise CliError(
            code=EXIT_ENV_ERROR,
            message=f"the member answered {_text.visible(str(result['branch']))}, "
            "not this run's branch",
            remediation="nothing was fetched; see 'agents explain runs result'",
        )
    return _fetch.with_branch(done, client, route, result["branch"], into)


def runs_steer(
    run_id: str,
    message: str,
    caller: str | None = None,
    caller_kind: str | None = None,
    idempotency_key: str | None = None,
) -> Rendered:
    """Send a mid-run instruction to a running run."""
    token = _tokens.load(run_id)  # before anything is sent: no token, no call
    client = CoreClient()
    key, generated = _key(idempotency_key)
    body = {
        "caller": _principal(client, caller, caller_kind),
        "message": message,
        "idempotency_key": key,
        "run_token": token,
    }
    route = client.run_route(run_id)[0] + "/steer"
    return _keyed(
        _render.accepted(client.post_keyed(route, "accepted_response", body)), key, generated
    )


def runs_cancel(
    run_id: str,
    reason: str | None = None,
    without_token: bool = False,
    caller: str | None = None,
    caller_kind: str | None = None,
    idempotency_key: str | None = None,
) -> Rendered:
    """Cancel a run; it moves to cancelling, then a terminal state.

    ``--without-token`` (deviation d1) sends ``without_token: true`` and no token, stored or not:
    the core takes it only from the owner of its own control socket and records it on the action.
    """
    if without_token:
        authority: dict[str, Any] = {"without_token": True}  # nosec B105 - a marker, not a secret
    else:
        authority = {"run_token": _tokens.load(run_id, True)}
    client = CoreClient()
    key, generated = _key(idempotency_key)
    body = _drop_none(
        {
            "caller": _principal(client, caller, caller_kind),
            "reason": reason,
            "idempotency_key": key,
            **authority,
        }
    )
    route = client.run_route(run_id)[0] + "/cancel"
    try:
        sent = client.post_keyed(route, "accepted_response", body)
    except CoreError as exc:
        if without_token and exc.error_code == "denied" and client.is_remote(run_id):
            node = _text.visible(run_id.split("-", 1)[0])
            exc.remediation = (
                f"a run on another member is not cancelled without its token from here: the "
                f"operator of {node} can run 'agents runs cancel <run_id> --without-token' on "
                f"{node}'s own core socket"
            )
        raise
    if without_token and not _mode.JSON_MODE.get():
        sys.stderr.write("note: the cancel was made without the run token; the run records it\n")
    return _keyed(_render.accepted(sent), key, generated)


def runs_answer(
    run_id: str,
    question: str | None = None,
    answer: str | None = None,
    choice: str | None = None,
    decision: str | None = None,
    caller: str | None = None,
    caller_kind: str | None = None,
    idempotency_key: str | None = None,
) -> Rendered:
    """Answer one pending question of a run. Sent once: the core does not replay an answer."""
    if answer is None and not choice and decision is None:
        raise CliError(
            code=EXIT_USER_ERROR,
            message="give --answer, --choice or --decision",
            remediation="see 'agents explain runs answer'; pending questions are in 'runs show'",
        )
    token = _tokens.load(run_id)
    client = CoreClient()
    body = _drop_none(
        {
            "caller": _principal(client, caller, caller_kind),
            "question_id": question,
            "answer": answer,
            "choice_ids": [c for c in choice.split(",") if c] if choice else None,
            "decision": decision,
            "idempotency_key": idempotency_key,
            "run_token": token,
        }
    )
    remote = client.is_remote(run_id)
    try:
        sent = client.post(client.run_route(run_id)[0] + "/answer", "accepted_response", body)
    except CoreError as exc:
        exc.remediation = _answer_hint(exc, run_id if remote else None)
        raise
    done = _render.accepted(sent)
    return _keyed(done, idempotency_key, False) if idempotency_key else done


_ANSWER_HINTS = {
    "conflict": (
        "an answer is never retried or replayed: the question already has its answer, or its "
        "time limit passed, or the harness stopped waiting for it (the run's events then show "
        "'question withdrawn' and no run.answer for it; a question of the same call answered "
        "before it stays recorded, though the model never got it), or the run is not running; see "
        "'agents runs logs <run_id>'"
    ),
    "unsupported": (
        "this run's harness reports that it cannot ask or take answers; "
        "see 'agents agents status <agent_id>'"
    ),
    "not_found": "check the run id and the question id: 'agents runs show <run_id>' lists them",
    "unavailable": (
        "the answer may or may not have been delivered: check 'agents runs show <run_id>' "
        "before answering again; it is not retried"
    ),
}


def _answer_hint(exc: CoreError, remote_run: str | None) -> str:
    """What to do about a refused answer; for a run on another member, name that member."""
    if remote_run is not None:
        node = _text.visible(remote_run.split("-", 1)[0])
        if exc.error_code == "unsupported" and exc.detail.get("capability") == "placement":
            return (
                f"the run is on {node}: an answer to it needs API 4.1 or later on {node} and on "
                f"this core, and the fleet transport on here; upgrade {node} (and this core), or "
                "see 'agents agents list' for the version each member announced"
            )
        if exc.error_code == "unavailable":
            return (
                f"the run is on {node}, which this core could not reach or which did not confirm "
                f"the answer: check 'agents runs show <run_id>' (it lists the question while it "
                "is still pending) before answering again; it is not retried"
            )
    return _ANSWER_HINTS.get(exc.error_code, exc.remediation)


def runs_attach(run_id: str, after: int | None = None) -> None:
    """Follow a run's events live until it reaches a terminal state."""
    json_mode = _mode.JSON_MODE.get()
    for event in CoreClient().attach(run_id, after or 0):
        line = _text.json_line(event) if json_mode else _render.event_line(event)
        sys.stdout.write(line + "\n")
        sys.stdout.flush()
        if _stream._is_terminal(event):
            _tokens.forget(run_id)
