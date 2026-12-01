"""``agents runs show`` on a run on another member: the unreachable view (API 3.3, task t25)."""

from __future__ import annotations

import os

import pytest

from culture_agents.cli import _tokens
from tests.cli_support import assert_valid, run
from tests.fake_core import RUN_ID, fixture

CALLER_NODE = "xxxxxxxx"


@pytest.fixture
def remote(core):
    core.respond(
        "GET /v1/version", 200, {**fixture("version", "root.current"), "node": CALLER_NODE}
    )
    return core


def test_an_unreachable_run_shows_unreachable_and_no_state(remote, capsys) -> None:
    remote.respond(
        "GET /v1/fleet/runs/{id}/view", 200, fixture("reachability", "root.unreachable-no-answer")
    )
    shown = run(capsys, "runs", "show", RUN_ID)
    assert shown.rc == 0, shown.err
    assert "state: unreachable (no_answer)" in shown.out
    assert "succeeded" not in shown.out
    assert "not known here" in shown.out
    as_json = run(capsys, "runs", "show", RUN_ID, "--json").json()
    assert as_json == fixture("reachability", "root.unreachable-no-answer")
    assert "state" not in as_json, "a caller that cannot read a run has no state to show"
    assert remote.seen("GET", f"/v1/fleet/runs/{RUN_ID}") == [], "only the view route was read"


def test_a_reachable_run_shows_the_members_answer_as_before(remote, capsys) -> None:
    shown = run(capsys, "runs", "show", RUN_ID)
    assert shown.rc == 0, shown.err
    assert "state: queued" in shown.out
    assert run(capsys, "runs", "show", RUN_ID, "--json").json() == fixture("remote", "root.queued")


OTHER = "T" * 43


def _token_stored() -> bool:
    return os.path.exists(os.path.join(_tokens.token_dir(), RUN_ID))


def test_a_finished_remote_run_shown_reachable_removes_its_token(remote, capsys) -> None:
    view = fixture("reachability", "root.reachable")
    view["run"] = fixture("remote", "root.cancelled-no-deadline")
    assert_valid("reachability.json", view)
    remote.respond("GET /v1/fleet/runs/{id}/view", 200, view)
    _tokens.save(RUN_ID, OTHER)
    assert run(capsys, "runs", "show", RUN_ID).rc == 0
    assert not _token_stored()


def test_a_live_remote_run_shown_reachable_keeps_its_token(remote, capsys) -> None:
    _tokens.save(RUN_ID, OTHER)
    assert run(capsys, "runs", "show", RUN_ID).rc == 0
    assert _token_stored()


def test_an_unreachable_remote_run_keeps_its_token(remote, capsys) -> None:
    remote.respond(
        "GET /v1/fleet/runs/{id}/view", 200, fixture("reachability", "root.unreachable-no-answer")
    )
    _tokens.save(RUN_ID, OTHER)
    assert run(capsys, "runs", "show", RUN_ID).rc == 0
    assert _token_stored()
