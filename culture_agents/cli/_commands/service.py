"""``agents service install|status|uninstall`` — the core as a systemd user unit.

``install`` and ``uninstall`` are dry runs unless ``--apply`` is given: they print the unit
and the steps, and change nothing. ``install --apply`` writes
``$XDG_CONFIG_HOME/systemd/user/culture-agents-core.service``, enables and starts it, and waits
until the core's control socket accepts a connection. A user unit starts with the machine only
when lingering is on for the user; the verbs say so and print the command, and never run it.
See ``docs/core-service.md``.
"""

from __future__ import annotations

import argparse
import os
from dataclasses import asdict, dataclass
from pathlib import Path

from agentfront import Flag

from culture_agents.cli import _mode
from culture_agents.cli import _service_system as system
from culture_agents.cli import _service_unit as unit
from culture_agents.cli._client import SOCKET_ENV, socket_path
from culture_agents.cli._errors import EXIT_ENV_ERROR, EXIT_USER_ERROR, CliError
from culture_agents.cli._output import emit_result
from culture_agents.cli._render import Rendered

#: Seconds ``install --apply`` waits for the control socket by default, and at most.
DEFAULT_WAIT = 15.0
MAX_WAIT = 600.0
_UNIT = unit.UNIT_NAME
_RELOAD = "systemctl --user daemon-reload"
_ACTIVE = "active"
_ENABLED = "enabled"


def _seconds(text: str) -> float:
    try:
        value = float(text)
    except ValueError:
        raise argparse.ArgumentTypeError(f"not a number of seconds: {text!r}") from None
    if not 0 <= value <= MAX_WAIT:
        raise argparse.ArgumentTypeError(f"seconds must be 0 to {MAX_WAIT:g}, got {text}")
    return value


APPLY_FLAG = Flag(
    names=("--apply",),
    dest="apply",
    action="store_true",
    help="change this machine (default: a dry run that prints what would be done)",
)
INSTALL_FLAGS = (
    Flag(
        names=("--core-main",),
        dest="core_main",
        help="the built daemon entry, <core>/dist/src/daemon/main.js "
        "(default: $CULTURE_AGENTS_CORE_MAIN)",
    ),
    Flag(names=("--node",), dest="node", help="the Node.js binary (default: node on PATH)"),
    Flag(
        names=("--env",),
        dest="env",
        action="append",
        help="NAME=VALUE written as Environment= (CULTURE_AGENTS_* names only; repeatable)",
    ),
    Flag(
        names=("--env-file",),
        dest="env_file",
        action="append",
        help="a file of yours, mode 0600, written as EnvironmentFile= (repeatable)",
    ),
    Flag(
        names=("--wait",),
        dest="wait",
        type=_seconds,
        help=f"seconds to wait for the control socket after the start (default {DEFAULT_WAIT:g})",
    ),
    Flag(
        names=("--drop-settings",),
        dest="drop_settings",
        action="store_true",
        help="replace an installed unit although this one lacks settings that one carries",
    ),
    APPLY_FLAG,
)
UNINSTALL_FLAGS = (APPLY_FLAG,)


@dataclass
class _Facts:
    """What ``status`` reads; ``--json`` prints it as keys."""

    unit: str
    unit_path: str
    unit_file: bool
    enabled: str
    active: str
    socket: str
    socket_accepts: bool
    linger: str
    enable_linger: str | None
    #: Enabled and lingering on: the two things a start with the machine needs.
    starts_with_machine: bool = False


def _linger() -> tuple[str, str | None]:
    """Lingering (``yes``, ``no``, ``unknown``) and, unless on, the command that turns it on."""
    user = system.user_name()
    state = system.linger(user)
    return state, None if state == "yes" else f"loginctl enable-linger {user}"


def _linger_line(state: str, command: str | None, enabled: bool = True) -> str:
    if command is None and enabled:
        return "lingering: on (the unit starts with the machine)"
    if command is None:
        return "lingering: on, but the unit is not enabled: it does not start with the machine"
    return (
        f"lingering: {state} (the unit starts at login, not with the machine); "
        f"to start it with the machine, run once: {command}"
    )


def _head(apply: bool) -> str:
    return "applied:" if apply else "dry run, nothing changed (add --apply to do this):"


@dataclass
class _Before:
    """What is on the machine before an install: the installed unit's text and its state."""

    text: str | None
    active: bool

    def dropped(self, new_text: str) -> list[str]:
        """The settings the installed unit carries that the new one lacks."""
        kept = set(unit.settings(new_text))
        return [line for line in unit.settings(self.text or "") if line not in kept]


def _start_steps(plan: system.Plan, before: _Before, same: bool) -> None:
    """Enable, and start or restart as the unit's state needs. A core that runs the same unit
    text is left running: a restart would serve nobody."""
    if before.text is None:
        plan.add(
            f"systemctl --user enable --now {_UNIT}",
            lambda: system.systemctl("enable", "--now", _UNIT),
        )
        return
    plan.add(f"systemctl --user enable {_UNIT}", lambda: system.systemctl("enable", _UNIT))
    if same and before.active:
        return
    if before.active:
        plan.add(
            f"systemctl --user restart {_UNIT} (the core restarts; the workers of running "
            "runs are left running and the new core takes them back)",
            lambda: system.systemctl("restart", _UNIT),
        )
    else:
        plan.add(f"systemctl --user start {_UNIT}", lambda: system.systemctl("start", _UNIT))


def _install_plan(path: Path, text: str, sock: str, seconds: float, before: _Before) -> system.Plan:
    """Write, reload, check the manager loaded this file, enable and start, wait for the socket,
    check the unit is what is active."""
    plan = system.Plan()
    same = before.text == text
    plan.add(system.unit_step(path, text), lambda: system.write_unit(path, text))
    plan.add(_RELOAD, lambda: system.systemctl("daemon-reload"))
    plan.add(
        f"check the user manager loaded {path}",
        lambda: system.check_loaded(path),
    )
    _start_steps(plan, before, same)
    plan.add(
        f"wait up to {seconds:g} s for the control socket {sock} to accept a connection",
        lambda: system.wait_for_socket(sock, seconds),
    )
    plan.add(f"check {_UNIT} is active", system.check_active)
    return plan


def _refuse_unsafe_apply(before: _Before, dropped: list[str], drop: bool, sock: str) -> None:
    """What ``--apply`` will not do: silently drop an installed unit's settings, or start the
    unit while a core that is not the unit holds the socket (the unit's core would exit at
    once, be restarted every few seconds without end, and the install would still see a socket
    that answers)."""
    if dropped and not drop:
        raise CliError(
            code=EXIT_USER_ERROR,
            message="the installed unit carries settings this install would drop: "
            + ", ".join(dropped),
            remediation="pass them again (--env, --env-file), or add --drop-settings to drop them",
        )
    if not before.active and system.accepts(sock):
        raise CliError(
            code=EXIT_ENV_ERROR,
            message=f"a core that is not {_UNIT} already answers on {sock}",
            remediation="stop that core first (it was started by hand or by another unit), "
            "then run the install again",
        )


def service_install(
    core_main: str | None = None,
    node: str | None = None,
    env: list[str] | None = None,
    env_file: list[str] | None = None,
    wait: float | None = None,
    drop_settings: bool = False,
    apply: bool = False,
) -> Rendered:
    """Install the core as the user unit culture-agents-core.service and start it."""
    main = unit.core_main(core_main)
    binary = unit.node_binary(node)
    pairs = unit.env_pairs(env)
    files = unit.env_files(env_file)
    text = unit.render(binary, main, pairs, files)
    path = unit.unit_path()
    sock = socket_path({**os.environ, **pairs}) if SOCKET_ENV in pairs else socket_path()
    existed = system.present(path)
    before = _Before(
        text=system.read_unit(path) if existed else None,
        active=system.unit_state("is-active") == _ACTIVE,
    )
    if existed and before.text is None:
        before.text = ""  # there, but unreadable: replaced, and nothing known to be dropped
    dropped = before.dropped(text)
    plan = _install_plan(path, text, sock, DEFAULT_WAIT if wait is None else wait, before)
    if apply:
        system.require_systemctl()
        _refuse_unsafe_apply(before, dropped, drop_settings, sock)
        plan.run()
    steps = plan.descriptions()
    linger, command = _linger()
    report = {
        "unit": _UNIT,
        "unit_path": str(path),
        "unit_text": text,
        "replaces": existed,
        "drops": dropped,
        "socket": sock,
        "dry_run": not apply,
        "steps": steps,
        "linger": linger,
        "enable_linger": command,
    }
    lines = [_head(apply), f"unit {path}:"]
    lines += [f"  {line}" if line else "" for line in text.splitlines()]
    lines += ["steps:", *(f"  {step}" for step in steps)]
    if dropped:
        lines.append(
            "drops settings of the installed unit (--apply needs --drop-settings): "
            + ", ".join(dropped)
        )
    lines.append(_linger_line(linger, command))
    return Rendered(report, "\n".join(lines))


def service_uninstall(apply: bool = False) -> Rendered:
    """Stop and disable the unit, remove its file and reload systemd."""
    path = unit.unit_path()
    plan = system.Plan()
    installed = system.present(path)
    if installed:
        plan.add(
            f"systemctl --user disable --now {_UNIT} (the core stops; the workers of running "
            "runs are left running, with no core until one is started)",
            lambda: system.systemctl("disable", "--now", _UNIT),
        )
        plan.add(f"remove {path}", path.unlink)
        plan.add(_RELOAD, lambda: system.systemctl("daemon-reload"))
        if apply:
            system.require_systemctl()
            plan.run()
    steps = plan.descriptions()
    report = {
        "unit": _UNIT,
        "unit_path": str(path),
        "installed": installed,
        "dry_run": not apply,
        "steps": steps,
    }
    if not installed:
        return Rendered(report, f"{_UNIT} is not installed (no {path}); nothing to do")
    return Rendered(report, "\n".join([_head(apply), *(f"  {step}" for step in steps)]))


def _status_problem(facts: _Facts) -> tuple[str, str] | None:
    """(message, hint) for the first thing that keeps the core from serving; None when healthy."""
    running = facts.active == _ACTIVE
    if not facts.unit_file and running:
        return (
            f"{_UNIT} is active, but its file is not {facts.unit_path}: "
            "it was installed another way (by hand, or under another XDG_CONFIG_HOME)",
            f"see where with: systemctl --user cat {_UNIT}; 'agents service install' "
            "writes the file above",
        )
    if not facts.unit_file:
        return (
            f"{_UNIT} is not installed (no {facts.unit_path})",
            "install it: agents service install --core-main <core>/dist/src/daemon/main.js --apply",
        )
    if not running:
        return (f"{_UNIT} is {facts.active}, not active", system.JOURNAL_HINT)
    if not facts.socket_accepts:
        return (
            f"the unit is active but the control socket {facts.socket} accepts no connection",
            f"{system.JOURNAL_HINT}; if the core uses another socket, set {SOCKET_ENV} here too",
        )
    if facts.enabled != _ENABLED:
        return (
            f"{_UNIT} is {facts.enabled}, not enabled: it runs now and will not start again "
            "with the machine",
            f"enable it: systemctl --user enable {_UNIT}",
        )
    return None


def service_status() -> Rendered:
    """Whether the unit is installed, enabled and active, lingers, and the socket answers."""
    path = unit.unit_path()
    there = system.present(path)
    # The socket the unit gives its core, when its text names one; else this CLI's own.
    sock = unit.socket_setting(system.read_unit(path) or "") if there else None
    sock = sock or socket_path()
    linger, command = _linger()
    enabled = system.unit_state("is-enabled")
    facts = _Facts(
        unit=_UNIT,
        unit_path=str(path),
        unit_file=there,
        enabled=enabled,
        active=system.unit_state("is-active"),
        socket=sock,
        socket_accepts=system.accepts(sock),
        linger=linger,
        enable_linger=command,
        starts_with_machine=enabled == _ENABLED and linger == "yes",
    )
    problem = _status_problem(facts)
    lines = [
        f"unit {path}: {'present' if facts.unit_file else 'absent'}",
        f"enabled: {facts.enabled}",
        f"active: {facts.active}",
        f"socket {sock}: {'accepts' if facts.socket_accepts else 'no answer'}",
        _linger_line(linger, command, enabled == _ENABLED),
    ]
    rendered = Rendered({**asdict(facts), "healthy": problem is None}, "\n".join(lines))
    if problem is None:
        return rendered
    emit_result(rendered, json_mode=_mode.JSON_MODE.get())  # the facts, then the error
    raise CliError(code=EXIT_ENV_ERROR, message=problem[0], remediation=problem[1])
