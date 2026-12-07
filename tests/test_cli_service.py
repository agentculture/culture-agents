"""``agents service install|uninstall``: the unit, the dry run, the systemctl calls, the wait."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

from tests.cli_support import run
from tests.service_support import UNIT, Machine, listening

ENABLE_NOW = f"--user enable --now {UNIT}"
RELOAD = "--user daemon-reload"


def _install(capsys, m: Machine, *extra: str):
    return run(capsys, "service", "install", "--core-main", str(m.core_main), *extra, "--json")


def test_install_is_a_dry_run_by_default_and_changes_nothing(capsys, machine: Machine) -> None:
    out = _install(capsys, machine)
    assert out.rc == 0, out.err
    report = out.json()
    assert report["dry_run"] is True
    assert not machine.unit_path.exists()
    assert _state_calls(machine) == []  # nothing but read-only queries
    assert f"systemctl --user enable --now {UNIT}" in report["steps"]
    assert report["steps"][-1] == f"check {UNIT} is active"


def test_the_unit_runs_the_core_with_node_and_restarts_on_failure(capsys, machine) -> None:
    text = _install(capsys, machine, "--env", "CULTURE_AGENTS_HARNESS_STUB=1").json()["unit_text"]
    lines = text.splitlines()
    assert f"ExecStart={machine.bin / 'node'} {machine.core_main}" in lines
    assert "Type=simple" in lines
    assert "Restart=on-failure" in lines
    assert "RestartSec=5" in lines
    assert "WantedBy=default.target" in lines
    assert any(line.startswith("Description=") for line in lines)
    assert "Environment=CULTURE_AGENTS_HARNESS_STUB=1" in lines


def test_the_dry_run_text_shows_the_unit_and_the_steps(capsys, machine: Machine) -> None:
    out = run(capsys, "service", "install", "--core-main", str(machine.core_main))
    assert out.rc == 0, out.err
    assert out.out.startswith("dry run, nothing changed (add --apply to do this):")
    assert "  Restart=on-failure" in out.out
    assert f"  write {machine.unit_path}" in out.out


def _state_calls(m: Machine) -> list[str]:
    """The calls that change something (the read-only queries left out)."""
    return [c for c in m.calls() if "is-active" not in c and "show" not in c]


def test_install_apply_writes_enables_starts_and_waits(capsys, machine, core_starts) -> None:
    out = _install(capsys, machine, "--apply")
    assert out.rc == 0, out.err
    report = out.json()
    assert report["dry_run"] is False
    assert machine.unit_path.read_text(encoding="utf-8") == report["unit_text"]
    assert _state_calls(machine) == [RELOAD, ENABLE_NOW]
    assert report["socket"] == str(machine.socket)


def test_the_unit_leaves_the_workers_of_running_runs_alone(capsys, machine) -> None:
    """Without KillMode=process a stop or restart of the unit ends every process the core
    started, the workers of running runs included."""
    assert "KillMode=process" in _install(capsys, machine).json()["unit_text"].splitlines()


def test_a_core_that_is_not_the_unit_and_holds_the_socket_stops_the_install(
    capsys, machine: Machine
) -> None:
    """Started by hand, say: the unit's core would exit at once and be restarted without end,
    while the socket still answered."""
    with listening(machine.socket):
        out = _install(capsys, machine, "--apply")
    assert out.rc == 2
    assert f"a core that is not {UNIT} already answers" in out.err_json()["message"]
    assert not machine.unit_path.exists()
    assert _state_calls(machine) == []


def test_a_unit_that_is_not_active_after_the_wait_fails_the_install(
    capsys, machine, core_starts, monkeypatch
) -> None:
    monkeypatch.setenv("FAKE_ACTIVE", "activating")
    out = _install(capsys, machine, "--apply")
    assert out.rc == 2
    assert f"{UNIT} is activating, not active" in out.err_json()["message"]


def test_a_unit_the_manager_did_not_load_from_this_file_fails_the_install(
    capsys, machine, monkeypatch
) -> None:
    """XDG_CONFIG_HOME of the shell is not the manager's: the file is where it never looks."""
    monkeypatch.setenv("FAKE_FRAGMENT", "/elsewhere/culture-agents-core.service")
    out = _install(capsys, machine, "--apply")
    assert out.rc == 2
    message = out.err_json()["message"]
    assert "the user manager loaded /elsewhere/culture-agents-core.service" in message
    assert "are not undone" in out.err_json()["remediation"]
    assert ENABLE_NOW not in machine.calls()


def test_the_same_unit_text_again_does_not_restart_a_running_core(capsys, machine) -> None:
    text = _install(capsys, machine).json()["unit_text"]
    machine.unit_path.parent.mkdir(parents=True)
    machine.unit_path.write_text(text, encoding="utf-8")
    machine.start()
    with listening(machine.socket):
        out = _install(capsys, machine, "--apply")
    assert out.rc == 0, out.err
    assert _state_calls(machine) == [RELOAD, f"--user enable {UNIT}"]


def test_an_installed_unit_that_is_stopped_is_started(capsys, machine, core_starts) -> None:
    machine.unit_path.parent.mkdir(parents=True)
    machine.unit_path.write_text("[Service]\nExecStart=/old\n", encoding="utf-8")
    out = _install(capsys, machine, "--apply")
    assert out.rc == 0, out.err
    assert _state_calls(machine) == [RELOAD, f"--user enable {UNIT}", f"--user start {UNIT}"]


def test_install_over_an_installed_unit_replaces_it_and_restarts(capsys, machine) -> None:
    machine.unit_path.parent.mkdir(parents=True)
    machine.unit_path.write_text("[Service]\nExecStart=/old\n", encoding="utf-8")
    machine.start()
    with listening(machine.socket):
        out = _install(capsys, machine, "--apply")
    assert out.rc == 0, out.err
    assert out.json()["replaces"] is True
    assert _state_calls(machine) == [RELOAD, f"--user enable {UNIT}", f"--user restart {UNIT}"]
    assert "ExecStart=/old" not in machine.unit_path.read_text(encoding="utf-8")
    assert any("the core restarts" in step for step in out.json()["steps"])
    assert any("left running" in step for step in out.json()["steps"])


def test_a_socket_that_never_answers_is_exit_2_naming_the_journal(capsys, machine) -> None:
    out = _install(capsys, machine, "--apply", "--wait", "0")
    assert out.rc == 2
    error = out.err_json()
    assert "accepted no connection in 0 s" in error["message"]
    assert f"journalctl --user -u {UNIT}" in error["remediation"]


def test_a_failing_systemctl_stops_the_install_at_that_step(capsys, machine, monkeypatch) -> None:
    monkeypatch.setenv("FAKE_FAIL", "enable")
    out = _install(capsys, machine, "--apply")
    assert out.rc == 2
    assert "step failed: systemctl --user enable --now" in out.err_json()["message"]
    assert "Failed to enable: fake" in out.err_json()["message"]


def test_apply_without_systemctl_is_exit_2_and_writes_nothing(capsys, machine) -> None:
    (machine.bin / "systemctl").unlink()
    out = _install(capsys, machine, "--apply")
    assert out.rc == 2
    assert not machine.unit_path.exists()


def test_the_core_main_comes_from_the_flag_or_the_environment(capsys, machine, monkeypatch):
    missing = run(capsys, "service", "install", "--json")
    assert missing.rc == 1
    assert "--core-main" in missing.err_json()["message"]
    monkeypatch.setenv("CULTURE_AGENTS_CORE_MAIN", str(machine.core_main))
    found = run(capsys, "service", "install", "--json")
    assert found.rc == 0, found.err
    assert str(machine.core_main) in found.json()["unit_text"]


def test_a_core_main_that_is_not_a_file_is_refused(capsys, machine: Machine) -> None:
    out = run(capsys, "service", "install", "--core-main", str(machine.core_main.parent))
    assert out.rc == 1
    assert "is not a file" in out.err


def test_no_node_on_path_is_exit_2(capsys, machine: Machine) -> None:
    (machine.bin / "node").unlink()
    out = _install(capsys, machine)
    assert out.rc == 2
    assert "--node" in out.err_json()["remediation"]


def test_a_given_node_must_be_an_executable_file(capsys, machine: Machine) -> None:
    plain = machine.base / "node.txt"
    plain.write_text("", encoding="utf-8")
    out = _install(capsys, machine, "--node", str(plain))
    assert out.rc == 1
    given = machine.plant("node22", "#!/bin/sh\n")
    assert (
        f"ExecStart={given} " in _install(capsys, machine, "--node", str(given)).json()["unit_text"]
    )


@pytest.mark.parametrize(
    "pair",
    ["HARNESS_STUB=1", "PATH=/bin", "CULTURE_AGENTS_STUB", "culture_agents_x=1"],
)
def test_env_takes_only_culture_agents_names(capsys, machine: Machine, pair: str) -> None:
    out = _install(capsys, machine, "--env", pair)
    assert out.rc == 1
    assert "CULTURE_AGENTS_" in out.err_json()["message"]


@pytest.mark.parametrize(
    "name",
    [
        "CULTURE_AGENTS_FLEET_KEY",
        "CULTURE_AGENTS_X_TOKEN",
        "CULTURE_AGENTS_SECRET",
        "CULTURE_AGENTS_DB_PASSWORD",
    ],
)
def test_a_secret_looking_name_points_at_env_file(capsys, machine: Machine, name: str) -> None:
    out = _install(capsys, machine, "--env", f"{name}=v")
    assert out.rc == 1
    assert "--env-file" in out.err_json()["remediation"]


@pytest.mark.parametrize("value", ["a b", "50%", "$HOME", "a;b", "it's"])
def test_a_value_systemd_would_misread_is_refused(capsys, machine: Machine, value: str) -> None:
    out = _install(capsys, machine, "--env", f"CULTURE_AGENTS_X={value}")
    assert out.rc == 1
    assert "systemd would read it differently" in out.err_json()["message"]


def test_a_private_env_file_is_named_and_never_read(capsys, machine: Machine) -> None:
    env_file = machine.base / "core.env"
    env_file.write_text("CULTURE_AGENTS_FLEET_KEY=do-not-print\n", encoding="utf-8")
    env_file.chmod(0o600)
    out = _install(capsys, machine, "--env-file", str(env_file))
    assert out.rc == 0, out.err
    assert f"EnvironmentFile={env_file}" in out.json()["unit_text"].splitlines()
    assert "do-not-print" not in out.out + out.err


@pytest.mark.parametrize("mode", [0o640, 0o604, 0o660])
def test_an_env_file_others_may_read_is_refused(capsys, machine: Machine, mode: int) -> None:
    env_file = machine.base / "core.env"
    env_file.write_text("", encoding="utf-8")
    env_file.chmod(mode)
    out = _install(capsys, machine, "--env-file", str(env_file))
    assert out.rc == 1
    assert "0600 or stricter" in out.err_json()["message"]


def test_a_missing_or_linked_env_file_is_refused(capsys, machine: Machine) -> None:
    target = machine.base / "real.env"
    target.write_text("", encoding="utf-8")
    target.chmod(0o600)
    link = machine.base / "link.env"
    link.symlink_to(target)
    assert _install(capsys, machine, "--env-file", str(machine.base / "none.env")).rc == 1
    linked = _install(capsys, machine, "--env-file", str(link))
    assert linked.rc == 1
    assert "plain file" in linked.err_json()["message"]


def test_the_wait_uses_a_socket_given_with_env(capsys, machine, monkeypatch) -> None:
    monkeypatch.delenv("CULTURE_AGENTS_SOCKET")
    other = machine.socket.with_name("other.sock")
    out = _install(capsys, machine, "--env", f"CULTURE_AGENTS_SOCKET={other}")
    assert out.json()["socket"] == str(other)
    default = _install(capsys, machine).json()["socket"]
    assert default == os.path.join(os.environ["XDG_RUNTIME_DIR"], "culture-agents", "core.sock")


def test_without_xdg_config_home_the_unit_goes_under_home(capsys, machine, monkeypatch) -> None:
    monkeypatch.delenv("XDG_CONFIG_HOME")
    path = Path(_install(capsys, machine).json()["unit_path"])
    assert path == Path(os.environ["HOME"]) / ".config" / "systemd" / "user" / UNIT


def test_lingering_off_prints_the_command_and_does_not_run_it(capsys, machine, monkeypatch):
    monkeypatch.setenv("FAKE_LINGER", "no")
    report = _install(capsys, machine).json()
    assert report["linger"] == "no"
    assert report["enable_linger"].startswith("loginctl enable-linger ")
    assert [c.split()[0] for c in machine.calls("loginctl")] == ["show-user"]
    text = run(capsys, "service", "install", "--core-main", str(machine.core_main)).out
    assert f"run once: {report['enable_linger']}" in text


def test_lingering_on_or_unreadable(capsys, machine: Machine, monkeypatch) -> None:
    report = _install(capsys, machine).json()
    assert (report["linger"], report["enable_linger"]) == ("yes", None)
    (machine.bin / "loginctl").unlink()
    assert _install(capsys, machine).json()["linger"] == "unknown"


@pytest.mark.parametrize("wait", ["-1", "601", "soon"])
def test_a_wait_out_of_range_is_a_user_error(capsys, machine: Machine, wait: str) -> None:
    out = _install(capsys, machine, "--wait", wait)
    assert out.rc == 1
    assert "seconds" in out.err_json()["message"]


def test_uninstall_of_a_unit_not_installed_says_so(capsys, machine: Machine) -> None:
    out = run(capsys, "service", "uninstall", "--apply")
    assert out.rc == 0
    assert "is not installed" in out.out
    assert machine.calls() == []


def test_uninstall_is_a_dry_run_then_removes_with_apply(capsys, machine: Machine) -> None:
    machine.unit_path.parent.mkdir(parents=True)
    machine.unit_path.write_text("[Service]\n", encoding="utf-8")
    dry = run(capsys, "service", "uninstall", "--json")
    assert dry.json()["steps"][0].startswith(f"systemctl --user disable --now {UNIT} (")
    assert "left running" in dry.json()["steps"][0]
    assert machine.unit_path.exists()
    done = run(capsys, "service", "uninstall", "--apply")
    assert done.rc == 0, done.err
    assert not machine.unit_path.exists()
    assert _state_calls(machine) == [f"--user disable --now {UNIT}", RELOAD]


def test_an_env_file_that_cannot_be_looked_at_is_refused(capsys, machine: Machine) -> None:
    plain = machine.base / "plain"
    plain.write_text("", encoding="utf-8")
    out = _install(capsys, machine, "--env-file", str(plain / "core.env"))
    assert out.rc == 1
    assert "cannot be read" in out.err_json()["message"]
