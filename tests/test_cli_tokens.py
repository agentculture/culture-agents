"""Run tokens on the CLI side (API 4.0): the store, the verbs that need it, and secrecy."""

from __future__ import annotations

import os
import shutil
import stat
from pathlib import Path

import pytest

from culture_agents.cli import _tokens
from culture_agents.cli._errors import EXIT_USER_ERROR, CliError
from tests.cli_support import assert_valid, run
from tests.conftest import TOKEN
from tests.fake_core import RUN_ID, fixture
from tests.test_cli_runs import SUBMIT

OTHER = "T" * 43
QID = "thor-culture-agents.qst.01JDQ5X0000000000000000001"
ALIAS_SUBMIT = [*SUBMIT[:-4], "--alias", "culture-agents", "--task", "x", "--no-base"]
ALIAS_SUBMIT = [a for a in ALIAS_SUBMIT if a not in ("--repo", "/srv/repos/demo")]


@pytest.fixture
def no_token(core) -> None:
    _tokens.forget(RUN_ID)


# --- the store ------------------------------------------------------------------------


def test_the_store_is_private_to_the_user_and_under_the_state_home(state_home: Path) -> None:
    _tokens.save(RUN_ID, OTHER)
    directory = state_home / "culture-agents" / "tokens"
    assert _tokens.token_dir() == str(directory)
    assert stat.S_IMODE(directory.stat().st_mode) == 0o700
    assert stat.S_IMODE((directory / RUN_ID).stat().st_mode) == 0o600
    assert (directory / RUN_ID).read_text(encoding="ascii") == OTHER
    assert _tokens.load(RUN_ID) == OTHER


def test_a_relative_state_home_is_ignored_for_the_home_state_dir(monkeypatch) -> None:
    monkeypatch.setenv("XDG_STATE_HOME", "tmp/state")
    monkeypatch.setenv("HOME", "/srv/user-home")
    assert _tokens.token_dir() == "/srv/user-home/.local/state/culture-agents/tokens"


def test_the_store_defaults_to_the_state_dir_never_tmp(monkeypatch) -> None:
    monkeypatch.delenv("XDG_STATE_HOME")
    monkeypatch.setenv("HOME", "/home/someone")
    assert _tokens.token_dir() == "/home/someone/.local/state/culture-agents/tokens"


def test_saving_again_replaces_the_token(state_home: Path) -> None:
    _tokens.save(RUN_ID, OTHER)
    _tokens.save(RUN_ID, "R" * 43)
    assert _tokens.load(RUN_ID) == "R" * 43
    assert [p.name for p in (state_home / "culture-agents" / "tokens").iterdir()] == [RUN_ID]


@pytest.mark.parametrize("bad", ["../x", "a/b", "", "thor-x.run.short", "x" * 400])
def test_an_id_that_is_not_a_run_id_never_becomes_a_path(bad: str, state_home: Path) -> None:
    with pytest.raises(CliError) as loaded:
        _tokens.load(bad)
    assert loaded.value.code == EXIT_USER_ERROR
    assert "no token is stored" in loaded.value.message
    with pytest.raises(CliError) as saved:
        _tokens.save(bad, OTHER)
    assert saved.value.code == EXIT_USER_ERROR
    assert "could not be stored" in saved.value.message
    _tokens.forget(bad)
    assert not state_home.exists() or list(state_home.rglob("*")) == [], "nothing was written"


def test_forget_swallows_a_failed_removal_and_leaves_the_file(state_home: Path) -> None:
    _tokens.forget(RUN_ID)  # nothing stored: no error
    _tokens.save(RUN_ID, OTHER)
    directory = state_home / "culture-agents" / "tokens"
    directory.chmod(0o500)  # the file cannot be removed
    try:
        if os.access(directory, os.W_OK):  # running as root: cannot test this
            pytest.skip("directory permissions are not enforced")
        _tokens.forget(RUN_ID)
        _tokens.forget_if_terminal({"id": RUN_ID, "terminal": True})
        assert (directory / RUN_ID).exists(), "the removal failed, quietly"
    finally:
        directory.chmod(0o700)
    _tokens.forget_if_terminal({"id": RUN_ID, "terminal": False})
    _tokens.forget_if_terminal("not a run")
    assert _tokens.load(RUN_ID) == OTHER, "a run that is not terminal keeps its token"
    _tokens.forget_if_terminal({"id": RUN_ID, "terminal": True})
    assert not (directory / RUN_ID).exists()


# --- the verbs use the stored token ----------------------------------------------------


def test_submit_stores_the_token_and_steer_cancel_answer_send_it(core, capsys) -> None:
    _tokens.forget(RUN_ID)
    r = run(capsys, *SUBMIT, "--json")
    assert r.rc == 0, r.err
    assert _tokens.load(RUN_ID) == TOKEN
    for args, route in (
        (["steer", RUN_ID, "go on"], "steer"),
        (["cancel", RUN_ID], "cancel"),
        (["answer", RUN_ID, "--question", QID, "--answer", "a"], "answer"),
    ):
        assert run(capsys, "runs", *args, "--json").rc == 0
        body = core.seen("POST", f"/v1/runs/{RUN_ID}/{route}")[0]["body"]
        assert body["run_token"] == TOKEN
        assert_valid(f"control-action.json#/$defs/{route}_request", body)


@pytest.mark.parametrize(
    "args",
    [
        ["steer", RUN_ID, "x"],
        ["cancel", RUN_ID],
        ["answer", RUN_ID, "--question", QID, "--answer", "a"],
    ],
)
@pytest.mark.parametrize("flags", [[], ["--json"]])
def test_without_a_stored_token_the_verb_is_a_user_error_and_never_calls_the_core(
    core, capsys, no_token, args, flags
) -> None:
    r = run(capsys, "runs", *args, *flags)
    assert r.rc == 1
    assert r.out == ""
    assert "only the submitter can" in r.err
    assert "Traceback" not in r.err
    assert core.requests == [], "nothing was sent, not even the version check"


@pytest.mark.parametrize("flags", [[], ["--json"]])
def test_a_replayed_submit_carries_no_token_and_keeps_the_stored_one(core, capsys, flags) -> None:
    _tokens.save(RUN_ID, OTHER)
    core.respond("POST /v1/runs", 201, fixture("control-action", "submit_response.replayed"))
    r = run(capsys, *SUBMIT, "--idempotency-key", "k", *flags)
    assert r.rc == 0, r.err
    assert _tokens.load(RUN_ID) == OTHER
    assert OTHER not in r.out + r.err


def test_a_replayed_remote_submit_keeps_the_stored_token(core, capsys) -> None:
    _tokens.save(RUN_ID, OTHER)
    core.respond("POST /v1/fleet/runs", 201, fixture("remote", "submit_response.replayed"))
    r = run(capsys, *ALIAS_SUBMIT, "--idempotency-key", "k")
    assert r.rc == 0, r.err
    assert _tokens.load(RUN_ID) == OTHER


def test_a_replay_with_print_token_says_plainly_that_no_token_came(core, capsys) -> None:
    _tokens.save(RUN_ID, OTHER)
    core.respond("POST /v1/runs", 201, fixture("control-action", "submit_response.replayed"))
    text = run(capsys, *SUBMIT, "--idempotency-key", "k", "--print-token")
    assert text.rc == 0, text.err
    assert "run token:" not in text.out
    assert "a replayed submit carries no run token" in text.err
    j = run(capsys, *SUBMIT, "--idempotency-key", "k", "--print-token", "--json")
    assert j.rc == 0, j.err
    assert "run_token" not in j.json()
    assert "a replayed submit carries no run token" in j.err
    assert OTHER not in text.out + text.err + j.out + j.err


def test_a_replay_with_no_stored_token_says_how_to_stop_the_run(core, capsys, no_token) -> None:
    core.respond("POST /v1/runs", 201, fixture("control-action", "submit_response.replayed"))
    r = run(capsys, *SUBMIT, "--idempotency-key", "k")
    assert r.rc == 0, r.err
    assert f"no token is stored for {RUN_ID}" in r.err
    assert f"agents runs cancel {RUN_ID} --without-token" in r.err


def test_a_remote_submit_stores_the_members_token(core, capsys) -> None:
    _tokens.forget(RUN_ID)
    core.respond("POST /v1/fleet/runs", 202, fixture("remote", "submit_response.queued"))
    r = run(capsys, "runs", "submit", "--agent", "thor-culture-agents", "--harness", "claude-code",
            "--alias", "culture-agents", "--task", "x", "--no-base", "--json")  # fmt: skip
    assert r.rc == 0, r.err
    assert _tokens.load(RUN_ID) == fixture("remote", "submit_response.queued")["run_token"]


def test_a_core_refusal_of_the_token_surfaces_as_denied(core, capsys) -> None:
    core.respond("POST /v1/runs/{id}/cancel", 403, fixture("error", "root.denied"))
    r = run(capsys, "runs", "cancel", RUN_ID, "--json")
    assert r.rc == 1
    assert r.err_json()["error_code"] == "denied"
    assert TOKEN not in r.err


# --- the token is a secret ---------------------------------------------------------------


@pytest.mark.parametrize("flags", [[], ["--json"]])
def test_the_token_is_never_in_the_output_of_a_submit(core, capsys, flags) -> None:
    r = run(capsys, *SUBMIT, *flags)
    assert r.rc == 0
    assert TOKEN not in r.out + r.err
    assert "run_token" not in r.out


def test_print_token_adds_it_in_text_and_in_json(core, capsys) -> None:
    text = run(capsys, *SUBMIT, "--print-token")
    assert f"run token: {TOKEN}" in text.out
    j = run(capsys, *SUBMIT, "--print-token", "--json")
    assert j.json()["run_token"] == TOKEN
    assert _tokens.load(RUN_ID) == TOKEN, "the CLI still stores it"


def test_no_other_verb_prints_it(core, capsys) -> None:
    for args in (
        ["runs", "steer", RUN_ID, "x"],
        ["runs", "cancel", RUN_ID],
        ["runs", "show", RUN_ID],
        ["runs", "list"],
    ):
        for flags in ([], ["--json"]):
            r = run(capsys, *args, *flags)
            assert TOKEN not in r.out + r.err


def test_an_unstorable_token_fails_the_submit_unless_the_caller_holds_it(
    core, capsys, state_home: Path
) -> None:
    shutil.rmtree(state_home)
    state_home.parent.chmod(0o500)  # the state directory cannot be made
    try:
        if os.access(state_home.parent, os.W_OK):  # running as root: cannot test this
            pytest.skip("directory permissions are not enforced")
        bad = run(capsys, *SUBMIT, "--json")
        assert bad.rc == 1
        assert "could not be stored" in bad.err
        assert TOKEN not in bad.out + bad.err
        key = core.seen("POST", "/v1/runs")[0]["body"]["idempotency_key"]
        assert key.startswith("cli-")
        assert RUN_ID in bad.err
        assert key in bad.err, "the generated key, so the caller can find the run again"
        assert "the run exists" in bad.err
        assert f"agents runs cancel {RUN_ID} --without-token" in bad.err
        given = run(capsys, *SUBMIT, "--idempotency-key", "mine-1")
        assert given.rc == 1
        assert RUN_ID in given.err
        assert "--without-token" in given.err
        held = run(capsys, *SUBMIT, "--print-token", "--json")
        assert held.rc == 0
        assert held.json()["run_token"] == TOKEN
        assert "warning:" in held.err
        assert TOKEN not in held.err
    finally:
        state_home.parent.chmod(0o700)


# --- removal when a run is terminal ----------------------------------------------------


def _stored() -> bool:
    return os.path.exists(os.path.join(_tokens.token_dir(), RUN_ID))


def test_show_of_a_running_run_keeps_the_token_and_a_finished_run_removes_it(core, capsys) -> None:
    core.respond("GET /v1/runs/{id}", 200, fixture("run", "root.running"))
    assert run(capsys, "runs", "show", RUN_ID).rc == 0
    assert _stored()
    core.respond("GET /v1/runs/{id}", 200, fixture("run", "root.succeeded"))
    assert run(capsys, "runs", "show", RUN_ID).rc == 0
    assert not _stored()


def test_result_removes_the_token(core, capsys) -> None:
    assert run(capsys, "runs", "result", RUN_ID).rc == 0
    assert not _stored()


def test_list_removes_the_tokens_of_finished_runs_only(core, capsys) -> None:
    done, live = fixture("run", "root.succeeded"), fixture("run", "root.running")
    live_id = live["id"]
    core.respond("GET /v1/runs", 200, {"runs": [done, live]})
    _tokens.save(done["id"], OTHER)
    if live_id != done["id"]:
        _tokens.save(live_id, OTHER)
    assert run(capsys, "runs", "list").rc == 0
    assert not os.path.exists(os.path.join(_tokens.token_dir(), done["id"]))
    if live_id != done["id"]:
        assert os.path.exists(os.path.join(_tokens.token_dir(), live_id))


def test_attach_to_the_terminal_event_removes_the_token(core, capsys) -> None:
    assert run(capsys, "runs", "attach", RUN_ID).rc == 0
    assert not _stored()


def test_a_failed_cleanup_never_fails_the_command(core, capsys, monkeypatch) -> None:
    def boom(path: str) -> None:
        raise PermissionError(path)

    monkeypatch.setattr(os, "remove", boom)
    assert run(capsys, "runs", "result", RUN_ID).rc == 0


# --- the caller reference ----------------------------------------------------------------


def test_the_caller_reference_is_sent_validated(core, capsys) -> None:
    r = run(capsys, *SUBMIT, "--caller-ref", "culture-chat", "room=#dev", "thread=t1", "--json")
    assert r.rc == 0, r.err
    body = core.seen("POST", "/v1/runs")[0]["body"]
    assert body["caller_ref"] == {
        "scheme": "culture-chat",
        "values": {"room": "#dev", "thread": "t1"},
    }
    assert_valid("control-action.json#/$defs/submit_request", body)


def test_the_caller_reference_goes_on_a_remote_submit_too(core, capsys) -> None:
    core.respond("POST /v1/fleet/runs", 202, fixture("remote", "submit_response.queued"))
    r = run(capsys, "runs", "submit", "--agent", "thor-culture-agents", "--harness", "claude-code",
            "--alias", "a", "--task", "x", "--no-base", "--caller-ref", "s", "n=v")  # fmt: skip
    assert r.rc == 0, r.err
    body = core.seen("POST", "/v1/fleet/runs")[0]["body"]
    assert body["caller_ref"] == {"scheme": "s", "values": {"n": "v"}}
    assert_valid("remote.json#/$defs/submit_request", body)


def test_no_caller_reference_means_none_is_sent(core, capsys) -> None:
    assert run(capsys, *SUBMIT).rc == 0
    assert "caller_ref" not in core.seen("POST", "/v1/runs")[0]["body"]


@pytest.mark.parametrize(
    "given",
    [
        ["Bad Scheme", "a=b"],  # scheme is a lowercase word
        ["s"],  # no value
        ["s", "novalue"],  # not NAME=VALUE
        ["s", "a=b", "a=c"],  # a name twice
        ["s", "Upper=x"],  # name pattern
        ["s", "a="],  # empty value
        ["s", *[f"n{i}=v" for i in range(9)]],  # more than 8
        ["s", "a=bad\x07"],  # control character
        ["s", "a=bad\x85"],  # C1 control character
    ],
)
def test_a_bad_caller_reference_is_a_user_error_before_anything_is_sent(
    core, capsys, given
) -> None:
    r = run(capsys, *SUBMIT, "--caller-ref", *given)
    assert r.rc == 1
    assert core.requests == []
