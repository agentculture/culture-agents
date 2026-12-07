"""``agents service install`` over an installed unit, and inputs a unit must not carry."""

from __future__ import annotations

import pytest

from tests.cli_support import run
from tests.service_support import Machine
from tests.test_cli_service import _install

OLD_UNIT = (
    "[Service]\nExecStart=/old\nEnvironment=CULTURE_AGENTS_STATE_DIR=/srv/state\n"
    "EnvironmentFile=/srv/core.env\n"
)


def test_settings_of_the_installed_unit_are_not_dropped_silently(capsys, machine) -> None:
    machine.unit_path.parent.mkdir(parents=True)
    machine.unit_path.write_text(OLD_UNIT, encoding="utf-8")
    machine.start()
    dry = _install(capsys, machine)
    assert dry.json()["drops"] == [
        "Environment=CULTURE_AGENTS_STATE_DIR=/srv/state",
        "EnvironmentFile=/srv/core.env",
    ]
    refused = _install(capsys, machine, "--apply")
    assert refused.rc == 1
    assert "would drop" in refused.err_json()["message"]
    assert "--drop-settings" in refused.err_json()["remediation"]
    assert machine.unit_path.read_text(encoding="utf-8") == OLD_UNIT
    kept = _install(capsys, machine, "--env", "CULTURE_AGENTS_STATE_DIR=/srv/state")
    assert kept.json()["drops"] == ["EnvironmentFile=/srv/core.env"]


def test_drop_settings_replaces_the_unit_anyway(capsys, machine, core_starts) -> None:
    machine.unit_path.parent.mkdir(parents=True)
    machine.unit_path.write_text(OLD_UNIT, encoding="utf-8")
    machine.start()
    out = _install(capsys, machine, "--apply", "--drop-settings")
    assert out.rc == 0, out.err
    assert "/srv/state" not in machine.unit_path.read_text(encoding="utf-8")


def test_the_dry_run_text_names_what_would_be_dropped(capsys, machine: Machine) -> None:
    machine.unit_path.parent.mkdir(parents=True)
    machine.unit_path.write_text(OLD_UNIT, encoding="utf-8")
    out = run(capsys, "service", "install", "--core-main", str(machine.core_main))
    assert "drops settings of the installed unit (--apply needs --drop-settings)" in out.out


@pytest.mark.parametrize("name", ["core*.env", "core?.env", "core[1].env"])
def test_an_env_file_path_systemd_would_expand_is_refused(capsys, machine, name: str) -> None:
    """``EnvironmentFile=`` takes a wildcard: files nobody checked would be loaded with it."""
    private = machine.base / "private"
    private.mkdir(mode=0o700)
    path = private / name
    path.write_text("", encoding="utf-8")
    path.chmod(0o600)
    out = _install(capsys, machine, "--env-file", str(path))
    assert out.rc == 1
    assert "cannot go in a unit" in out.err_json()["message"]


def test_an_env_file_in_a_directory_others_may_write_is_refused(capsys, machine) -> None:
    shared = machine.base / "shared"
    shared.mkdir()
    shared.chmod(0o777)
    path = shared / "core.env"
    path.write_text("", encoding="utf-8")
    path.chmod(0o600)
    out = _install(capsys, machine, "--env-file", str(path))
    assert out.rc == 1
    assert "in a directory that others may write" in out.err_json()["message"]


@pytest.mark.parametrize("value", ["a#b", "a\x01b", "a*b"])
def test_a_value_that_hides_or_changes_a_line_is_refused(capsys, machine, value: str) -> None:
    out = _install(capsys, machine, "--env", f"CULTURE_AGENTS_RUN_IMAGE={value}")
    assert out.rc == 1
    assert "cannot go in a unit" in out.err_json()["message"]


def test_a_place_must_be_an_absolute_path(capsys, machine: Machine) -> None:
    out = _install(capsys, machine, "--env", "CULTURE_AGENTS_SOCKET=rel/core.sock")
    assert out.rc == 1
    assert "must be an absolute path" in out.err_json()["message"]
