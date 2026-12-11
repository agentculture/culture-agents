"""API 4.2 in the CLI: a base commit on the local submit and the final message in a result."""

from __future__ import annotations

import pytest

from tests.cli_support import assert_valid, run
from tests.fake_core import RUN_ID, fixture

SUBMIT = [
    "runs", "submit", "--agent", "thor-culture-agents", "--harness", "claude-code",
    "--repo", "/srv/repos/demo", "--task", "Add a unit test for the parser's empty-input case.",
]  # fmt: skip


def test_result_shows_the_final_message_apart_from_the_summary(core, capsys) -> None:
    sent = fixture("run", "run_result.succeeded-with-final-message")
    core.respond("GET /v1/runs/{id}/result", 200, sent)
    out = run(capsys, "runs", "result", RUN_ID).out
    assert f"final message: {sent['final_message']}" in out.splitlines()
    assert f"summary: {sent['summary']}" in out.splitlines()
    assert run(capsys, "runs", "result", RUN_ID, "--json").json() == sent


def test_result_without_a_final_message_prints_no_line_for_it(core, capsys) -> None:
    out = run(capsys, "runs", "result", RUN_ID).out
    assert "final message" not in out
    assert "summary:" in out
    j = run(capsys, "runs", "result", RUN_ID, "--json").json()
    assert "final_message" not in j


def test_result_final_message_shows_control_characters_escaped(core, capsys) -> None:
    sent = {**fixture("run", "run_result.succeeded-with-final-message")}
    sent["final_message"] = "done\x1b[31m red\nsecond line"
    core.respond("GET /v1/runs/{id}/result", 200, sent)
    out = run(capsys, "runs", "result", RUN_ID).out
    assert "\x1b" not in out
    assert "final message: done\\x1b[31m red\\nsecond line" in out.splitlines()


def test_submit_base_commit_is_sent_on_a_local_run(core, capsys) -> None:
    named = fixture("control-action", "submit_request.with-base-commit")
    r = run(capsys, *SUBMIT, "--base-commit", named["base_commit"])
    assert r.rc == 0, r.err
    sent = core.seen("POST", "/v1/runs")[0]["body"]
    assert_valid("control-action.json#/$defs/submit_request", sent)
    assert sent["base_commit"] == named["base_commit"]


def test_submit_without_a_base_commit_sends_none(core, capsys) -> None:
    assert run(capsys, *SUBMIT).rc == 0
    assert "base_commit" not in core.seen("POST", "/v1/runs")[0]["body"]


@pytest.mark.parametrize("bad", ["abc123", "3F786850E387550FDAB836ED7E6DC881DE23001B", "main"])
def test_submit_base_commit_must_be_40_lower_case_hex(core, capsys, bad) -> None:
    r = run(capsys, *SUBMIT, "--base-commit", bad)
    assert r.rc == 1
    assert "40" in r.err
    assert core.seen("POST", "/v1/runs") == []


def test_submit_no_base_stays_remote_only(core, capsys) -> None:
    r = run(capsys, *SUBMIT, "--no-base")
    assert r.rc == 1
    assert "--no-base goes with --alias" in r.err


def test_explain_resolves_the_changed_verbs(capsys) -> None:
    submit = run(capsys, "explain", "runs", "submit").out
    assert "--base-commit" in submit
    result = run(capsys, "explain", "runs", "result").out
    assert "final_message" in result
