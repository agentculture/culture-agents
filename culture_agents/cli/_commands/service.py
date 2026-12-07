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
from culture_agents.cli._errors import EXIT_ENV_ERROR, CliError
from culture_agents.cli._output import emit_result
from culture_agents.cli._render import Rendered

#: Seconds ``install --apply`` waits for the control socket by default, and at most.
DEFAULT_WAIT = 15.0
MAX_WAIT = 600.0
_UNIT = unit.UNIT_NAME
_RELOAD = "systemctl --user daemon-reload"
_ACTIVE = "active"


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


def _linger() -> tuple[str, str | None]:
    """Lingering (``yes``, ``no``, ``unknown``) and, unless on, the command that turns it on."""
    user = system.user_name()
    state = system.linger(user)
    return state, None if state == "yes" else f"loginctl enable-linger {user}"


def _linger_line(state: str, command: str | None) -> str:
    if command is None:
        return "lingering: on (the unit starts with the machine)"
    return (
        f"lingering: {state} (the unit starts at login, not with the machine); "
        f"to start it with the machine, run once: {command}"
    )


def _head(apply: bool) -> str:
    return "applied:" if apply else "dry run, nothing changed (add --apply to do this):"


def _install_plan(path: Path, text: str, sock: str, seconds: float) -> system.Plan:
    """Write, reload, enable and start (restart over an installed unit), wait for the socket."""
    plan = system.Plan()
    plan.add(system.unit_step(path, text), lambda: system.write_unit(path, text))
    plan.add(_RELOAD, lambda: system.systemctl("daemon-reload"))
    if path.exists():
        plan.add(f"systemctl --user enable {_UNIT}", lambda: system.systemctl("enable", _UNIT))
        plan.add(
            f"systemctl --user restart {_UNIT} (the unit was installed: the core restarts)",
            lambda: system.systemctl("restart", _UNIT),
        )
    else:
        plan.add(
            f"systemctl --user enable --now {_UNIT}",
            lambda: system.systemctl("enable", "--now", _UNIT),
        )
    plan.add(
        f"wait up to {seconds:g} s for the control socket {sock} to accept a connection",
        lambda: system.wait_for_socket(sock, seconds),
    )
    return plan


def service_install(
    core_main: str | None = None,
    node: str | None = None,
    env: list[str] | None = None,
    env_file: list[str] | None = None,
    wait: float | None = None,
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
    existed = path.exists()
    plan = _install_plan(path, text, sock, DEFAULT_WAIT if wait is None else wait)
    if apply:
        system.require_systemctl()
        plan.run()
    steps = plan.descriptions()
    linger, command = _linger()
    report = {
        "unit": _UNIT,
        "unit_path": str(path),
        "unit_text": text,
        "replaces": existed,
        "socket": sock,
        "dry_run": not apply,
        "steps": steps,
        "linger": linger,
        "enable_linger": command,
    }
    lines = [_head(apply), f"unit {path}:"]
    lines += [f"  {line}" if line else "" for line in text.splitlines()]
    lines += ["steps:", *(f"  {step}" for step in steps), _linger_line(linger, command)]
    return Rendered(report, "\n".join(lines))


def service_uninstall(apply: bool = False) -> Rendered:
    """Stop and disable the unit, remove its file and reload systemd."""
    path = unit.unit_path()
    plan = system.Plan()
    installed = path.exists()
    if installed:
        plan.add(
            f"systemctl --user disable --now {_UNIT}",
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
    return None


def service_status() -> Rendered:
    """Whether the unit is installed, enabled and active, lingers, and the socket answers."""
    path = unit.unit_path()
    sock = socket_path()
    linger, command = _linger()
    facts = _Facts(
        unit=_UNIT,
        unit_path=str(path),
        unit_file=path.exists(),
        enabled=system.unit_state("is-enabled"),
        active=system.unit_state("is-active"),
        socket=sock,
        socket_accepts=system.accepts(sock),
        linger=linger,
        enable_linger=command,
    )
    problem = _status_problem(facts)
    lines = [
        f"unit {path}: {'present' if facts.unit_file else 'absent'}",
        f"enabled: {facts.enabled}",
        f"active: {facts.active}",
        f"socket {sock}: {'accepts' if facts.socket_accepts else 'no answer'}",
        _linger_line(linger, command),
    ]
    rendered = Rendered({**asdict(facts), "healthy": problem is None}, "\n".join(lines))
    if problem is None:
        return rendered
    emit_result(rendered, json_mode=_mode.JSON_MODE.get())  # the facts, then the error
    raise CliError(code=EXIT_ENV_ERROR, message=problem[0], remediation=problem[1])
