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
    m.start()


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
    machine.start()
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


def test_status_of_a_unit_that_is_not_enabled_is_2_and_promises_no_start(
    capsys, machine, monkeypatch
) -> None:
    _installed(machine)
    monkeypatch.setenv("FAKE_ENABLED", "disabled")
    with listening(machine.socket):
        out = run(capsys, "service", "status")
    assert out.rc == 2
    assert "it does not start with the machine" in out.out
    assert "the unit starts with the machine" not in out.out
    assert f"systemctl --user enable {UNIT}" in out.err


def test_status_says_whether_the_unit_starts_with_the_machine(capsys, machine, monkeypatch):
    _installed(machine)
    with listening(machine.socket):
        assert run(capsys, "service", "status", "--json").json()["starts_with_machine"] is True
        monkeypatch.setenv("FAKE_LINGER", "no")
        assert run(capsys, "service", "status", "--json").json()["starts_with_machine"] is False


def test_status_probes_the_socket_the_unit_gives_its_core(capsys, machine: Machine) -> None:
    other = machine.socket.with_name("unit.sock")
    _installed(machine)
    machine.unit_path.write_text(
        f"[Service]\nEnvironment=CULTURE_AGENTS_SOCKET={other}\n", encoding="utf-8"
    )
    with listening(other):
        out = run(capsys, "service", "status", "--json")
    assert out.rc == 0, out.err
    assert out.json()["socket"] == str(other)


def test_a_unit_directory_that_cannot_be_searched_is_an_environment_error(
    capsys, machine: Machine
) -> None:
    locked = machine.config / "systemd"
    locked.mkdir(parents=True)
    locked.chmod(0o000)
    try:
        outs = [
            run(capsys, "service", "status", "--json"),
            run(capsys, "service", "uninstall", "--json"),
            run(capsys, "service", "install", "--core-main", str(machine.core_main), "--json"),
        ]
    finally:
        locked.chmod(0o700)
    assert [out.rc for out in outs] == [2, 2, 2]
    assert "cannot look for the unit" in outs[0].err_json()["message"]


def test_the_cli_starts_where_there_is_no_pwd_module(monkeypatch) -> None:
    """``pwd`` is Unix-only: nothing imports it when the CLI is loaded, and the user's name
    falls back to the environment without it."""
    import builtins

    real = builtins.__import__

    def no_pwd(name, *args, **kwargs):
        if name == "pwd":
            raise ImportError("no pwd here")
        return real(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", no_pwd)
    monkeypatch.setenv("USER", "someone")
    assert system.user_name() == "someone"
    source = Path(system.__file__).read_text(encoding="utf-8")
    assert "\nimport pwd" not in source


def test_the_unit_is_never_written_through_a_link(tmp_path: Path) -> None:
    victim = tmp_path / "victim.txt"
    victim.write_text("mine", encoding="utf-8")
    path = tmp_path / "units" / UNIT
    path.parent.mkdir()
    (path.parent / f".{UNIT}.new").symlink_to(victim)
    system.write_unit(path, "[Service]\n")
    assert victim.read_text(encoding="utf-8") == "mine"
    assert not path.is_symlink()
    assert path.read_text(encoding="utf-8") == "[Service]\n"
    assert path.stat().st_mode & 0o777 == 0o600
    assert list(path.parent.iterdir()) == [path]
