"""``agents doctor`` says when the sandbox a real harness needs is not set up."""

from __future__ import annotations

import json
import os
import stat
from pathlib import Path

import pytest

from culture_agents.cli._commands import doctor as doctor_mod
from culture_agents.cli._commands._doctor_sandbox import sandbox_check

TLS_FILES = ("ca.crt", "client/tls.crt", "client/tls.key")
CONFIG_ENV = "CULTURE_AGENTS_HARNESS_CONFIG"
BIN_ENV = "CULTURE_AGENTS_OPENSHELL_BIN"
TLS_ENV = "CULTURE_AGENTS_GATEWAY_TLS_DIR"
LOCAL_TLS_ENV = "OPENSHELL_LOCAL_TLS_DIR"


@pytest.fixture(autouse=True)
def clean_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    for name in (BIN_ENV, TLS_ENV, LOCAL_TLS_ENV, CONFIG_ENV):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path / "no-config"))
    monkeypatch.setenv("PATH", str(tmp_path / "empty-path"))


def _fake_bin(directory: Path, name: str = "openshell") -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / name
    path.write_text("#!/bin/sh\n", encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IXUSR)
    return path


def _tls_dir(root: Path, skip: str = "") -> Path:
    for rel in TLS_FILES:
        if rel == skip:
            continue
        target = root / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text("x", encoding="utf-8")
    return root


def test_binary_missing_and_tls_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    check = sandbox_check()
    assert check["id"] == "sandbox"
    assert check["passed"] is False
    assert check["severity"] == "warning"
    assert "OpenShell CLI not found" in check["message"]
    assert "no gateway TLS directory is configured" in check["message"]
    assert "docs/openshell-install.md" in check["remediation"]
    assert "gh release download v0.1.10" in check["remediation"]


def test_tls_dir_missing_a_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    binary = _fake_bin(tmp_path / "bin")
    monkeypatch.setenv(BIN_ENV, str(binary))
    monkeypatch.setenv(TLS_ENV, str(_tls_dir(tmp_path / "tls", skip="client/tls.key")))
    check = sandbox_check()
    assert check["passed"] is False
    assert "OpenShell CLI not found" not in check["message"]
    assert "client/tls.key" in check["message"]


def test_all_present_from_environment(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(BIN_ENV, str(_fake_bin(tmp_path / "bin")))
    monkeypatch.setenv(LOCAL_TLS_ENV, str(_tls_dir(tmp_path / "tls")))
    check = sandbox_check()
    assert check["passed"] is True
    assert check["severity"] == "info"
    assert check["remediation"] == ""


def test_binary_found_on_path(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_bin(tmp_path / "on-path")
    monkeypatch.setenv("PATH", str(tmp_path / "on-path"))
    monkeypatch.setenv(TLS_ENV, str(_tls_dir(tmp_path / "tls")))
    assert sandbox_check()["passed"] is True


def test_config_file_supplies_both(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    binary = _fake_bin(tmp_path / "bin")
    tls = _tls_dir(tmp_path / "tls")
    cfg = tmp_path / "harness.json"
    cfg.write_text(
        json.dumps({"gateway": {"tlsDir": str(tls)}, "openshellBin": str(binary)}),
        encoding="utf-8",
    )
    monkeypatch.setenv(CONFIG_ENV, str(cfg))
    assert sandbox_check()["passed"] is True


def test_default_config_path_under_xdg(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    home = tmp_path / "xdg"
    (home / "culture-agents").mkdir(parents=True)
    binary = _fake_bin(tmp_path / "bin")
    (home / "culture-agents" / "harness.json").write_text(
        json.dumps(
            {"openshellBin": str(binary), "gateway": {"tlsDir": str(_tls_dir(tmp_path / "t"))}}
        ),
        encoding="utf-8",
    )
    monkeypatch.setenv("XDG_CONFIG_HOME", str(home))
    assert sandbox_check()["passed"] is True


def test_environment_wins_over_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    cfg = tmp_path / "harness.json"
    cfg.write_text(json.dumps({"openshellBin": str(tmp_path / "nope")}), encoding="utf-8")
    monkeypatch.setenv(CONFIG_ENV, str(cfg))
    monkeypatch.setenv(BIN_ENV, str(_fake_bin(tmp_path / "bin")))
    monkeypatch.setenv(TLS_ENV, str(_tls_dir(tmp_path / "tls")))
    assert sandbox_check()["passed"] is True


def test_unreadable_config_file_is_not_a_crash(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cfg = tmp_path / "harness.json"
    cfg.write_text("{not json", encoding="utf-8")
    monkeypatch.setenv(CONFIG_ENV, str(cfg))
    assert sandbox_check()["passed"] is False


def test_healthy_stays_true_when_only_sandbox_warns(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cfg = tmp_path / "culture.yaml"
    cfg.write_text("agents:\n- suffix: x\n  backend: claude\n", encoding="utf-8")
    (tmp_path / "CLAUDE.md").write_text("x", encoding="utf-8")
    (tmp_path / ".claude" / "skills" / "a").mkdir(parents=True)
    monkeypatch.setattr(doctor_mod, "find_culture_yaml", lambda: cfg)
    monkeypatch.setattr(
        doctor_mod, "read_agent_fields", lambda: {"nick": "x", "backend": "claude", "model": "u"}
    )
    report = doctor_mod._diagnose()
    sandbox = next(c for c in report["checks"] if c["id"] == "sandbox")
    assert sandbox["passed"] is False
    assert report["healthy"] is True
    assert os.environ["PATH"].endswith("empty-path")


def test_text_output_marks_the_warning(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    from culture_agents.cli import main

    assert main(["doctor"]) == 0
    out = capsys.readouterr().out
    assert "[warn] sandbox:" in out
    assert "hint: " in out


def test_a_config_file_that_is_not_json_is_reported_even_when_all_else_is_present(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cfg = tmp_path / "harness.json"
    cfg.write_text("{not json", encoding="utf-8")
    monkeypatch.setenv(CONFIG_ENV, str(cfg))
    monkeypatch.setenv(BIN_ENV, str(_fake_bin(tmp_path / "bin")))
    monkeypatch.setenv(TLS_ENV, str(_tls_dir(tmp_path / "tls")))
    check = sandbox_check()
    assert check["passed"] is False
    assert "is not valid JSON" in str(check["message"])


def test_a_config_file_that_is_not_an_object_is_reported(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cfg = tmp_path / "harness.json"
    cfg.write_text("[]", encoding="utf-8")
    monkeypatch.setenv(CONFIG_ENV, str(cfg))
    assert "is not a JSON object" in str(sandbox_check()["message"])


def test_a_tls_directory_that_cannot_be_entered_reads_as_absent_not_a_crash(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def refuse(self: Path) -> bool:
        raise PermissionError(13, "Permission denied")

    monkeypatch.setenv(BIN_ENV, str(_fake_bin(tmp_path / "bin")))
    monkeypatch.setenv(TLS_ENV, str(_tls_dir(tmp_path / "tls")))
    monkeypatch.setattr(Path, "is_file", refuse)
    check = sandbox_check()
    assert check["passed"] is False
    assert "lacks ca.crt" in str(check["message"])
