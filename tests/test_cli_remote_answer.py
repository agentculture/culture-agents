"""``agents runs answer`` and ``runs show`` on a run on another fleet member (API 4.1).

The fake core reports node ``xxxxxxxx`` (filler that names no host), so the fixture run of
node ``thor`` is on another member: the CLI answers it through ``/v1/fleet/runs/{id}/answer``,
carrying the stored token, and ``runs show`` lists the pending questions of its view. A
member too old for the remote answer, or one that does not answer, is a clear typed error that
names neither ``not_found`` nor the token.
"""

from __future__ import annotations

import pytest

from culture_agents.cli import _client
from tests.cli_support import assert_valid, run
from tests.conftest import TOKEN
from tests.fake_core import RUN_ID, fixture

CALLER_NODE = "xxxxxxxx"
WAITING = fixture("remote", "root.waiting-for-answer")
QUESTION = WAITING["pending_questions"][0]
ANSWER = ["runs", "answer", RUN_ID, "--question", QUESTION["id"], "--answer", "blue"]


@pytest.fixture
def remote(core):
    core.respond(
        "GET /v1/version", 200, {**fixture("version", "root.current"), "node": CALLER_NODE}
    )
    return core


def test_the_cli_speaks_api_4_2_which_includes_the_4_1_answer() -> None:
    assert _client.CLIENT_API_VERSION == "4.2"


def test_answer_on_a_remote_run_goes_to_the_fleet_route_with_the_token(remote, capsys) -> None:
    r = run(capsys, *ANSWER, "--json")
    assert r.rc == 0, r.err
    assert r.json()["action"]["kind"] == "answer"
    assert remote.seen("POST", f"/v1/runs/{RUN_ID}/answer") == [], "never the local route"
    sent = remote.seen("POST", f"/v1/fleet/runs/{RUN_ID}/answer")
    assert len(sent) == 1, "an answer is sent once, never retried"
    assert sent[0]["version_header"] == "4.2"
    body = sent[0]["body"]
    assert_valid("control-action.json#/$defs/answer_request", body)
    assert body["run_token"] == TOKEN
    assert body["question_id"] == QUESTION["id"]
    assert "without_token" not in body
    assert TOKEN not in r.out + r.err, "the token is never printed"


def test_show_lists_a_remote_runs_pending_question_in_text_and_json(remote, capsys) -> None:
    view = {**fixture("reachability", "root.reachable"), "run": WAITING}
    remote.respond("GET /v1/fleet/runs/{id}/view", 200, view)
    text = run(capsys, "runs", "show", RUN_ID)
    assert text.rc == 0, text.err
    assert f"pending question: {QUESTION['id']} [question] {QUESTION['text']}" in text.out
    assert "  choice: red" in text.out.lower()
    shown = run(capsys, "runs", "show", RUN_ID, "--json")
    assert shown.rc == 0, shown.err
    assert shown.json()["pending_questions"] == [QUESTION]


def test_a_member_too_old_for_the_remote_answer_is_a_clear_error(remote, capsys) -> None:
    refusal = {
        "error": {
            "code": "unsupported",
            "message": "thor speaks API 4.0; answers to a remote run's questions need API 4.1 "
            "or later on that member. Upgrade it.",
            "retryable": False,
            "capability": "placement",
        }
    }
    remote.respond("POST /v1/fleet/runs/{id}/answer", 422, refusal)
    r = run(capsys, *ANSWER, "--json")
    assert r.rc == 1
    error = r.err_json()
    assert error["error_code"] == "unsupported"
    assert "4.1" in error["message"]
    assert "upgrade" in error["remediation"], error["remediation"]
    assert "harness" not in error["remediation"], "not the hint for a harness that cannot ask"
    assert TOKEN not in r.out + r.err


def test_a_member_that_does_not_answer_is_unavailable_not_not_found(remote, capsys) -> None:
    refusal = {
        "error": {
            "code": "unavailable",
            "message": "thor did not answer: no answer from the member within 5000 ms",
            "retryable": True,
        }
    }
    remote.respond("POST /v1/fleet/runs/{id}/answer", 503, refusal)
    r = run(capsys, *ANSWER, "--json")
    assert r.rc == 2
    error = r.err_json()
    assert error["error_code"] == "unavailable"
    assert "thor" in error["remediation"], error["remediation"]
    assert len(remote.seen("POST", f"/v1/fleet/runs/{RUN_ID}/answer")) == 1, "not retried"
    assert TOKEN not in r.out + r.err
