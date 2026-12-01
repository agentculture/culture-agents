"""``agents runs cancel --without-token`` (owner-approved deviation d1 on API 4.0).

"The socket's owner may cancel, and only cancel, a run without its run token; the cancel is
recorded in the run's events as made without the token. Steer and answer still require the token."
"""

from __future__ import annotations

import pytest

from culture_agents.cli import _render, _tokens
from culture_agents.explain import resolve
from tests.cli_support import assert_valid, run
from tests.conftest import TOKEN
from tests.fake_core import RUN_ID, fixture
from tests.test_cli_remote_runs import CALLER_NODE

QID = "thor-culture-agents.qst.01JDQ5X0000000000000000001"
WITHOUT = fixture("control-action", "accepted_response.cancel-without-token")


@pytest.fixture
def owner(core):
    """The fake core answers a cancel as the core answers one made without the token."""
    core.respond("POST /v1/runs/{id}/cancel", 202, WITHOUT)
    return core


def _sent(core, route: str = f"/v1/runs/{RUN_ID}/cancel") -> dict:
    return core.seen("POST", route)[0]["body"]


def test_without_a_stored_token_the_flag_sends_the_tokenless_cancel(owner, capsys) -> None:
    _tokens.forget(RUN_ID)
    r = run(capsys, "runs", "cancel", RUN_ID, "--without-token", "--reason", "token lost")
    assert r.rc == 0, r.err
    body = _sent(owner)
    assert body["without_token"] is True
    assert "run_token" not in body
    assert body["reason"] == "token lost"
    assert_valid("control-action.json#/$defs/cancel_request", body)
    notes = [line for line in r.err.splitlines() if "without the run token" in line]
    assert len(notes) == 1, r.err
    assert "(without the run token)" in r.out, "the accepted action says so too"


def test_the_flag_never_sends_a_stored_token_with_it(owner, capsys) -> None:
    assert _tokens.load(RUN_ID) == TOKEN  # this user submitted the run
    assert run(capsys, "runs", "cancel", RUN_ID, "--without-token").rc == 0
    body = _sent(owner)
    assert "run_token" not in body
    assert body["without_token"] is True
    assert TOKEN not in str(owner.requests)


def test_json_mode_keeps_stderr_clean_and_shows_the_marker(owner, capsys) -> None:
    _tokens.forget(RUN_ID)
    r = run(capsys, "runs", "cancel", RUN_ID, "--without-token", "--json")
    assert r.rc == 0, r.err
    assert r.err == ""
    assert r.json()["action"]["without_token"] is True


def test_idempotency_keys_still_go_with_it(owner, capsys) -> None:
    r = run(capsys, "runs", "cancel", RUN_ID, "--without-token", "--idempotency-key", "k-lost")
    assert r.rc == 0, r.err
    assert _sent(owner)["idempotency_key"] == "k-lost"


@pytest.mark.parametrize("flags", [[], ["--json"]])
def test_without_the_flag_a_missing_token_is_todays_error_and_its_hint_names_the_flag(
    core, capsys, flags
) -> None:
    _tokens.forget(RUN_ID)
    r = run(capsys, "runs", "cancel", RUN_ID, *flags)
    assert r.rc == 1
    assert "only the submitter can" in r.err
    assert "--without-token" in r.err
    assert core.requests == [], "nothing was sent"


@pytest.mark.parametrize(
    "args", [["steer", RUN_ID, "x"], ["answer", RUN_ID, "--question", QID, "--answer", "a"]]
)
def test_steer_and_answer_have_no_such_flag(core, capsys, args) -> None:
    _tokens.forget(RUN_ID)
    r = run(capsys, "runs", *args)
    assert r.rc == 1
    assert "--without-token" not in r.err, "their hint names no flag they lack"
    r = run(capsys, "runs", *args, "--without-token")
    assert r.rc != 0
    assert core.requests == []


def test_a_remote_run_refused_names_the_members_own_socket(core, capsys) -> None:
    core.respond(
        "GET /v1/version", 200, {**fixture("version", "root.current"), "node": CALLER_NODE}
    )
    core.respond("POST /v1/fleet/runs/{id}/cancel", 403, fixture("error", "root.denied"))
    _tokens.forget(RUN_ID)
    r = run(capsys, "runs", "cancel", RUN_ID, "--without-token")
    assert r.rc == 1
    assert _sent(core, f"/v1/fleet/runs/{RUN_ID}/cancel")["without_token"] is True
    assert "operator of thor" in r.err
    assert "own" in r.err


def test_logs_show_a_cancel_made_without_the_token() -> None:
    event = fixture("event", "root.control-cancel-without-token")
    assert "(without the run token)" in _render.event_line(event)
    plain = fixture("event", "root.control-steer")
    assert "without the run token" not in _render.event_line(plain)


def test_explain_runs_cancel_describes_the_flag() -> None:
    text = resolve(("runs", "cancel"))
    assert "--without-token" in text
    assert "only cancel" in text or "only to cancel" in text
