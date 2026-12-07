"""``agents service status``, the explain entries, and the machine-side helpers."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from culture_agents.cli import _service_system as system
from tests.cli_support import run
from tests.service_support import UNIT, Machine, listening


def _installed(m: Machine) -> None:
    m.unit_path.parent.mkdir(parents=True)
    m.unit_path.write_text("[Service]\n", encoding="utf-8")


def test_status_is_0_when_installed_active_and_answering(capsys, machine: Machine) -> None:
    _installed(machine)
    with listening(machine.socket):
        out = run(capsys, "service", "status", "--json")
    assert out.rc == 0, out.err
    facts = out.json()
    assert facts["healthy"] is True
    assert (facts["unit_file"], facts["enabled"], facts["active"]) == (True, "enabled", "active")
    assert (facts["socket_accepts"], facts["linger"]) == (True, "yes")
    assert machine.calls() == [f"--user is-enabled {UNIT}", f"--user is-active {UNIT}"]


def test_status_of_a_unit_not_installed_is_2_with_the_facts(capsys, machine, monkeypatch):
    monkeypatch.setenv("FAKE_ACTIVE", "inactive")
    out = run(capsys, "service", "status", "--json")
    assert out.rc == 2
    assert out.json()["unit_file"] is False
    assert "agents service install" in out.err_json()["remediation"]


def test_status_of_an_inactive_unit_names_the_journal(capsys, machine, monkeypatch) -> None:
    _installed(machine)
    monkeypatch.setenv("FAKE_ACTIVE", "failed")
    out = run(capsys, "service", "status")
    assert out.rc == 2
    assert "active: failed" in out.out
    assert f"journalctl --user -u {UNIT}" in out.err


def test_status_of_an_active_unit_whose_socket_is_silent_is_2(capsys, machine) -> None:
    _installed(machine)
    out = run(capsys, "service", "status", "--json")
    assert out.rc == 2
    assert out.json()["socket_accepts"] is False
    assert "accepts no connection" in out.err_json()["message"]


def test_status_of_an_active_unit_with_no_file_here_says_so(capsys, machine) -> None:
    out = run(capsys, "service", "status", "--json")
    assert out.rc == 2
    assert "installed another way" in out.err_json()["message"]


def test_status_lingering_off_keeps_exit_0_and_prints_the_command(capsys, machine, monkeypatch):
    _installed(machine)
    monkeypatch.setenv("FAKE_LINGER", "no")
    with listening(machine.socket):
        out = run(capsys, "service", "status")
    assert out.rc == 0, out.err
    assert "run once: loginctl enable-linger " in out.out


def test_status_without_systemctl_reads_unknown(capsys, machine: Machine) -> None:
    (machine.bin / "systemctl").unlink()
    facts = run(capsys, "service", "status", "--json").json()
    assert (facts["enabled"], facts["active"]) == ("unknown", "unknown")


@pytest.mark.parametrize("path", [("service",), ("service", "install"), ("service", "status")])
def test_every_service_path_has_an_explain_entry(capsys, path: tuple[str, ...]) -> None:
    out = run(capsys, "explain", *path)
    assert out.rc == 0
    assert out.out.startswith(f"# agents {' '.join(path)}")


def test_learn_lists_the_service_noun(capsys) -> None:
    out = run(capsys, "learn")
    assert "agents explain service" in out.out


def test_a_query_that_hangs_reads_unknown(machine: Machine, monkeypatch) -> None:
    def hang(*args, **kwargs):
        raise subprocess.TimeoutExpired(cmd="systemctl", timeout=0)

    monkeypatch.setattr(system.subprocess, "run", hang)
    assert system.unit_state("is-active") == "unknown"


def test_a_systemctl_that_hangs_is_a_step_error(machine: Machine, monkeypatch) -> None:
    def hang(*args, **kwargs):
        raise subprocess.TimeoutExpired(cmd="systemctl", timeout=0)

    monkeypatch.setattr(system.subprocess, "run", hang)
    with pytest.raises(system.StepError, match="did not answer"):
        system.systemctl("daemon-reload")


def test_systemctl_missing_at_a_step_is_a_step_error(machine: Machine) -> None:
    (machine.bin / "systemctl").unlink()
    with pytest.raises(system.StepError, match="not on PATH"):
        system.systemctl("daemon-reload")


def test_the_wait_polls_until_its_time_is_up(machine: Machine) -> None:
    with pytest.raises(system.StepError, match="accepted no connection"):
        system.wait_for_socket(str(machine.socket), 0.05)


def test_an_unreadable_unit_is_described_as_replaced(tmp_path: Path) -> None:
    directory = tmp_path / "unit.service"
    directory.mkdir()  # reading a directory fails with an OSError other than not-found
    assert system.unit_step(directory, "x") == f"replace {directory} (it cannot be read)"
    same = tmp_path / "same.service"
    same.write_text("x", encoding="utf-8")
    assert system.unit_step(same, "x") == f"replace {same} (same text)"
