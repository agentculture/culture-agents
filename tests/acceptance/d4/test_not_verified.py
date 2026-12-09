"""The D4 stage reads NOT VERIFIED, never a pass, when culture-rules' code cannot run.

These need neither a core nor a culture-rules checkout, so they run everywhere (CI included).
"""

from __future__ import annotations

from pathlib import Path

import pytest

from tests.acceptance.d4 import rules

NOT_VERIFIED = "NOT VERIFIED"


def _skip_reason(call) -> str:
    with pytest.raises(pytest.skip.Exception) as caught:
        call()
    return str(caught.value)


def test_no_checkout_variable_is_not_verified(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv(rules.CHECKOUT_ENV, raising=False)
    assert _skip_reason(rules.rules_checkout).startswith(NOT_VERIFIED)


def test_a_checkout_without_the_d4_code_is_not_verified(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(rules.CHECKOUT_ENV, str(tmp_path))
    reason = _skip_reason(rules.rules_checkout)
    assert reason.startswith(NOT_VERIFIED)
    assert "D4 code" in reason


def test_a_checkout_that_does_not_import_is_not_verified(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for name in rules.D4_FILES:  # the files are there, the package is not importable
        (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / name).write_text("")
    monkeypatch.setenv(rules.CHECKOUT_ENV, str(tmp_path))
    monkeypatch.delenv(rules.PYTHON_ENV, raising=False)
    driver = rules.Rules(rules.rules_checkout(), tmp_path)
    try:
        reason = _skip_reason(lambda: driver.setup(tmp_path / "none.sock", "thor-tester", {}))
    finally:
        driver.close()
    assert reason.startswith(NOT_VERIFIED)
