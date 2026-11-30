"""The run's trace context (API 4.0, deviation d3) through ``agents runs show``.

The core puts ``trace`` (a W3C ``traceparent``) on every run it serves, local
or remote. ``--json`` passes it through unchanged (the CLI validates it against
the contract first); text mode shows the trace id on one line, and whether the
run's core exports traces.
"""

from __future__ import annotations

import pytest

from tests.cli_support import assert_valid, run
from tests.fake_core import RUN_ID, fixture

TRACE_ID = "13f428bef4102043dd0bf91c9bdbae35"
EXPORTED = f"00-{TRACE_ID}-3cc3009494a455a1-01"
NOT_EXPORTED = f"00-{TRACE_ID}-3cc3009494a455a1-00"


def _run_with(traceparent: str) -> dict:
    return {**fixture("run", "root.running"), "trace": {"traceparent": traceparent}}


def test_the_fixtures_carry_a_valid_trace_context() -> None:
    assert_valid("run.json", fixture("run", "root.with-trace"))
    assert_valid("remote.json", fixture("remote", "root.with-trace"))
    assert fixture("run", "root.with-trace")["trace"] == {"traceparent": EXPORTED}


def test_show_json_passes_the_trace_context_through(core, capsys) -> None:
    core.respond("GET /v1/runs/{id}", 200, fixture("run", "root.with-trace"))
    shown = run(capsys, "runs", "show", RUN_ID, "--json")
    assert shown.rc == 0, shown.err
    assert shown.json()["trace"] == {"traceparent": EXPORTED}


def test_show_text_names_the_trace_id_on_one_line(core, capsys) -> None:
    core.respond("GET /v1/runs/{id}", 200, _run_with(EXPORTED))
    shown = run(capsys, "runs", "show", RUN_ID)
    assert shown.rc == 0, shown.err
    lines = [line for line in shown.out.splitlines() if line.startswith("trace id:")]
    assert lines == [f"trace id: {TRACE_ID} (exported)"]


def test_show_text_says_when_the_core_does_not_export_traces(core, capsys) -> None:
    core.respond("GET /v1/runs/{id}", 200, _run_with(NOT_EXPORTED))
    shown = run(capsys, "runs", "show", RUN_ID)
    assert f"trace id: {TRACE_ID} (not exported)" in shown.out.splitlines()


def test_show_text_has_no_trace_line_without_one(core, capsys) -> None:
    shown = run(capsys, "runs", "show", RUN_ID)
    assert shown.rc == 0, shown.err
    assert "trace id" not in shown.out


def test_a_malformed_trace_context_is_refused_as_internal(core, capsys) -> None:
    core.respond("GET /v1/runs/{id}", 200, _run_with(EXPORTED.upper()))
    shown = run(capsys, "runs", "show", RUN_ID, "--json")
    assert shown.rc == 2


def test_a_remote_run_shows_the_executing_members_trace_context(core, capsys) -> None:
    core.respond(
        "GET /v1/version", 200, {**fixture("version", "root.current"), "node": "xxxxxxxx"}
    )
    view = {
        "run_id": RUN_ID,
        "node": "thor",
        "view": "reachable",
        "run": fixture("remote", "root.with-trace"),
    }
    core.respond("GET /v1/fleet/runs/{id}/view", 200, view)
    shown = run(capsys, "runs", "show", RUN_ID, "--json")
    assert shown.rc == 0, shown.err
    assert shown.json()["trace"] == {"traceparent": EXPORTED}
    text = run(capsys, "runs", "show", RUN_ID)
    assert f"trace id: {TRACE_ID} (exported)" in text.out.splitlines()


@pytest.mark.parametrize(
    "value",
    [
        f"01-{TRACE_ID}-3cc3009494a455a1-01",
        f"00-{'0' * 32}-3cc3009494a455a1-01",
        f"00-{TRACE_ID}-{'0' * 16}-01",
        f"00-{TRACE_ID}-3cc3009494a455a1",
    ],
)
def test_the_contract_refuses_a_traceparent_that_is_not_w3c_version_00(value: str) -> None:
    with pytest.raises(AssertionError):
        assert_valid("run.json", _run_with(value))
