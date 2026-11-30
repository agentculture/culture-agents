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
    assert "run_token" in text and "never prints, logs" in text
    assert "docs/d3/upgrade-to-4.md" in text
    assert "version 3.3" not in text


def test_the_upgrade_steps_say_mixed_versions_are_refused() -> None:
    text = (ROOT / "docs/d3/upgrade-to-4.md").read_text(encoding="utf-8")
    assert "Versions cannot be mixed" in text
    assert "Every core, CLI and fleet member moves together" in text
    assert "agents doctor --json" in text and "/v1/version" in text
    assert "cannot be controlled afterwards" in text
