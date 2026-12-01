"""Contract 4.1: the answer to a remote run's question, and its pending questions in the view.

A MINOR addition to 4.0: one new route that reuses ``answer_request`` and ``accepted_response``,
and ``pending_questions`` on the remote run, which the cores send only to a 4.1 caller (README,
"Changes in 4.1"). The fixtures themselves are checked by ``test_contract.py``.
"""

from __future__ import annotations

from tests import contract_support as cs

API = cs.api_index()
README = (cs.CONTRACT / "README.md").read_text(encoding="utf-8")
REMOTE = cs.validator_for("remote.json")


def _fixture(name: str) -> dict:
    return cs.load_json(cs.FIXTURES / "valid" / "remote" / f"{name}.json")


def test_the_remote_answer_route_reuses_the_local_answer_shapes() -> None:
    route = next(r for r in API["routes"] if r["id"] == "fleet.runs.answer")
    assert (route["method"], route["path"]) == ("POST", "/v1/fleet/runs/{run_id}/answer")
    assert route["request"] == "control-action.json#/$defs/answer_request"
    assert route["response"] == "control-action.json#/$defs/accepted_response"
    assert route["status"] == 202
    assert {"invalid", "denied", "conflict", "unsupported", "unavailable"} <= set(route["errors"])


def test_a_remote_run_may_carry_its_pending_questions_and_a_4_0_view_stays_valid() -> None:
    waiting = _fixture("root.waiting-for-answer")
    assert waiting["pending_questions"], "the 4.1 view lists the question"
    assert not list(REMOTE.iter_errors(waiting))
    older = {k: v for k, v in waiting.items() if k != "pending_questions"}
    assert not list(REMOTE.iter_errors(older)), "the 4.0 shape is still a valid remote run"


def test_a_terminal_remote_run_has_no_pending_question() -> None:
    ended = {**_fixture("root.cancelled-no-deadline")}
    ended["pending_questions"] = _fixture("root.waiting-for-answer")["pending_questions"]
    assert {e.validator for e in cs.walk_errors(REMOTE.iter_errors(ended))} >= {"maxItems"}


def test_the_readme_states_the_minor_rule_for_the_new_field() -> None:
    section = README[README.index("## Changes in 4.1") : README.index("## Routes")]
    assert "4.1 or later" in section
    assert "`fleet.runs.answer`" in section
    assert "`without_token`" in section
