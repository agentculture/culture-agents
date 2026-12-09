"""Contract 4.2: a base commit on the local submit, and the final message in a run's result.

A MINOR addition to 4.1 (D4, spec c14 and c21; README, "Changes in 4.2"). The fixtures
themselves are checked by ``test_contract.py``; these tests check the version, that the local
``base_commit`` is the remote submit's shape, and that a result without ``final_message`` (the
4.1 shape) stays valid.
"""

from __future__ import annotations

from tests import contract_support as cs

API = cs.api_index()
README = (cs.CONTRACT / "README.md").read_text(encoding="utf-8")
RESULT = cs.validator_for("run.json#/$defs/run_result")
SUBMIT = cs.validator_for("control-action.json#/$defs/submit_request")
SUCCEEDED = "run_result.succeeded"
ACTIONS = "control-action"


def _fixture(stem: str, name: str) -> dict:
    return cs.load_json(cs.FIXTURES / "valid" / stem / f"{name}.json")


def _section() -> str:
    return README[README.index("## Changes in 4.2") : README.index("## Routes")]


def test_the_api_is_4_2() -> None:
    assert API["api_version"] == "4.2"


def test_the_local_base_commit_is_the_remote_submits_shape() -> None:
    local = cs.resolve_target("control-action.json#/$defs/submit_request")
    remote = cs.resolve_target("remote.json#/$defs/submit_request")
    local_ref = local["properties"]["base_commit"]["$ref"]
    assert local_ref == remote["properties"]["base_commit"]["$ref"]
    assert "base_commit" not in local["required"]


def test_a_submit_with_and_without_a_base_commit_validates() -> None:
    named = _fixture(ACTIONS, "submit_request.with-base-commit")
    assert len(named["base_commit"]) == 40
    assert not list(SUBMIT.iter_errors(named))
    assert not list(SUBMIT.iter_errors(_fixture(ACTIONS, "submit_request.minimal")))


def test_a_result_with_a_final_message_keeps_its_summary() -> None:
    result = _fixture("run", "run_result.succeeded-with-final-message")
    assert result["final_message"]
    assert result["summary"] != result["final_message"], "summary stays the joined text"
    assert not list(RESULT.iter_errors(result))


def test_a_result_without_a_final_message_is_the_4_1_shape() -> None:
    result = _fixture("run", SUCCEEDED)
    assert "final_message" not in result
    assert not list(RESULT.iter_errors(result))


def test_a_final_message_is_never_empty_or_null() -> None:
    base = _fixture("run", SUCCEEDED)
    for bad in ("", None):
        errors = list(RESULT.iter_errors({**base, "final_message": bad}))
        assert errors, repr(bad)


def test_the_readme_states_the_minor_addition_and_the_rules() -> None:
    section = _section()
    assert "MINOR addition" in section
    assert "`base_commit`" in section
    assert "`final_message`" in section
    assert "4.2 or later" in section
    assert "last tool output" in section
    assert "(planned" in section
