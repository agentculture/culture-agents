"""All five prompt files state the control API version and the run-token rule (API 4.0)."""

from __future__ import annotations

from pathlib import Path

import pytest

from culture_agents.cli import _client

ROOT = Path(__file__).resolve().parent.parent
PROMPTS = ("CLAUDE.md", "AGENTS.md", "AGENTS.override.md", "AGENTS.colleague.md", "QWEN.md")


@pytest.mark.parametrize("name", PROMPTS)
def test_the_prompt_file_states_the_version_and_the_token_rule(name: str) -> None:
    text = (ROOT / name).read_text(encoding="utf-8")
    assert f"The control API is version {_client.CLIENT_API_VERSION}" in text
    assert "**Token rule:**" in text
    assert "run_token" in text
    assert "never prints, logs" in text
    assert "docs/d3/upgrade-to-4.md" in text
    assert "version 3.3" not in text


@pytest.mark.parametrize("name", PROMPTS)
def test_the_token_rule_states_the_socket_owners_cancel_without_the_token(name: str) -> None:
    """Deviation d1: the paragraph names the exception, its limits and the CLI flag."""
    text = (ROOT / name).read_text(encoding="utf-8")
    rule = text[text.index("**Token rule:**") :].split("\n\n", 1)[0]
    assert "without_token" in rule
    assert "--without-token" in rule
    assert "socket's owner" in rule
    assert "only cancel" in rule
    assert "never over the fleet transport" in rule
    assert "steer" in rule
    assert "answer" in rule


@pytest.mark.parametrize("name", PROMPTS)
def test_the_prompt_file_names_the_runs_trace_context(name: str) -> None:
    """Deviation d3: the 4.0 list names the trace context in the same words in all five."""
    text = (ROOT / name).read_text(encoding="utf-8")
    assert "(4.0) the caller reference, the run token and the run's trace context" in text
    assert "Only API 4.0, the caller reference, the run token and the run's trace context" in text


def test_the_upgrade_steps_name_the_runs_trace_context() -> None:
    text = (ROOT / "docs/d3/upgrade-to-4.md").read_text(encoding="utf-8")
    assert "`trace`" in text
    assert "traceparent" in text


def test_the_upgrade_steps_say_mixed_versions_are_refused() -> None:
    text = (ROOT / "docs/d3/upgrade-to-4.md").read_text(encoding="utf-8")
    assert "Versions cannot be mixed" in text
    assert "Every core, CLI and fleet member moves together" in text
    assert "agents doctor --json" in text
    assert "/v1/version" in text
    assert "cannot be controlled afterwards" in text


def test_the_upgrade_steps_say_what_a_lost_token_leaves() -> None:
    """Deviation d1: the local cancel without the token, and the honest remote limit."""
    text = (ROOT / "docs/d3/upgrade-to-4.md").read_text(encoding="utf-8")
    assert "agents runs cancel <run_id> --without-token" in text
    assert "the operator of that member" in text
    assert "own socket" in text


#: The D3 gap line about a remote run's question, as API 4.1 makes it true (same words in all five).
REMOTE_ANSWER_GAP = (
    "  - A question asked by a run on another member is answered from the member that submitted "
    "the run (API 4.1): `agents runs show` there lists it and `agents runs answer` sends the "
    "answer with the run's token; the executing member's operator holds no token for the run "
    "and cannot answer it. Under API 4.0 nobody could answer such a question. The remote "
    "answer was run on 3 real machines with the stub harness "
    "(`docs/d3/part-one-acceptance.md`).\n"
)


@pytest.mark.parametrize("name", PROMPTS)
def test_the_prompt_file_states_the_remote_answer_of_api_4_1(name: str) -> None:
    text = (ROOT / name).read_text(encoding="utf-8")
    assert REMOTE_ANSWER_GAP in text
    assert "cannot be answered by anyone" not in text
    assert "remote answer route" not in text
    assert "`steer`, `cancel` and `answer` on remote runs too" in text
    assert "API 4.1 is a MINOR addition" in text
