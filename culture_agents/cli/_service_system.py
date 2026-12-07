"""The machine side of ``agents service``: systemctl, loginctl, the unit file, the socket wait.

``systemctl`` and ``loginctl`` are found on PATH and run with a list of arguments, never a
shell. A plan is a list of described steps: a dry run prints the descriptions, ``--apply``
runs them in order and stops at the first that fails.
"""

from __future__ import annotations

import os
import shutil
import socket
import subprocess  # nosec B404 - systemctl and loginctl with fixed arguments, no shell
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

from culture_agents.cli._errors import EXIT_ENV_ERROR, CliError
from culture_agents.cli._service_unit import UNIT_NAME

#: Seconds one systemctl or loginctl call may take.
CALL_TIMEOUT = 30.0
#: Seconds a read-only query (is-enabled, is-active, show-user) may take before it reads unknown.
QUERY_TIMEOUT = 5.0
#: Seconds between two connection attempts while waiting for the socket.
POLL_INTERVAL = 0.2
JOURNAL_HINT = (
    f"see why with: journalctl --user -u {UNIT_NAME} (and systemctl --user status {UNIT_NAME})"
)
#: Said with a failed step: a plan has no roll back.
NOT_UNDONE = (
    "the steps before it were done and are not undone: run the command again once the cause "
    "is fixed, or remove the unit with 'agents service uninstall --apply'"
)
UNKNOWN = "unknown"
SYSTEMCTL = "systemctl"


class StepError(RuntimeError):
    """A step of a plan that failed; the message says which and why."""


@dataclass
class Plan:
    steps: list[tuple[str, Callable[[], None]]] = field(default_factory=list)

    def add(self, description: str, action: Callable[[], None]) -> None:
        self.steps.append((description, action))

    def descriptions(self) -> list[str]:
        return [description for description, _ in self.steps]

    def run(self) -> None:
        """Run every step in order; a failure is an exit 2 naming the step and the journal."""
        for description, action in self.steps:
            try:
                action()
            except (StepError, OSError) as err:
                raise CliError(
                    code=EXIT_ENV_ERROR,
                    message=f"step failed: {description}: {_why(err)}",
                    remediation=f"{NOT_UNDONE}; {JOURNAL_HINT}",
                ) from None


def _why(err: BaseException) -> str:
    if isinstance(err, OSError) and err.strerror:
        return err.strerror
    return str(err) or type(err).__name__


def _tool(name: str) -> str | None:
    return shutil.which(name)


def require_systemctl() -> None:
    """Refuse up front, before anything is written, when there is no systemctl to run."""
    if _tool(SYSTEMCTL) is None:
        raise CliError(
            code=EXIT_ENV_ERROR,
            message="systemctl is not on PATH: this machine has no systemd to install a unit into",
            remediation="run the core by hand: node <core>/dist/src/daemon/main.js",
        )


def systemctl(*args: str) -> None:
    """``systemctl --user <args>``; a non-zero exit is a :class:`StepError`."""
    binary = _tool(SYSTEMCTL)
    if binary is None:
        raise StepError("systemctl is not on PATH")
    try:
        done = subprocess.run(  # nosec B603 - a list, no shell; args are fixed verbs and the unit
            [binary, "--user", *args],
            capture_output=True,
            text=True,
            check=False,
            timeout=CALL_TIMEOUT,
        )
    except subprocess.TimeoutExpired:
        raise StepError(f"systemctl did not answer within {CALL_TIMEOUT:g} s") from None
    if done.returncode != 0:
        said = (done.stderr or done.stdout).strip().splitlines()
        tail = f": {said[0]}" if said else ""
        raise StepError(f"systemctl exited {done.returncode}{tail}")


def query(tool: str, *args: str) -> str:
    """The first line a read-only query prints; ``unknown`` when it cannot be run or answer."""
    binary = _tool(tool)
    if binary is None:
        return UNKNOWN
    try:
        done = subprocess.run(  # nosec B603 - a list, no shell; fixed read-only queries
            [binary, *args],
            capture_output=True,
            text=True,
            check=False,
            timeout=QUERY_TIMEOUT,
        )
    except (OSError, subprocess.TimeoutExpired):
        return UNKNOWN
    lines = done.stdout.strip().splitlines()
    return lines[0].strip() if lines else UNKNOWN


def unit_state(verb: str) -> str:
    """``systemctl --user is-enabled|is-active`` of the unit: what it prints, or ``unknown``."""
    return query(SYSTEMCTL, "--user", verb, UNIT_NAME)


def show(prop: str) -> str:
    """One property of the unit as the user manager holds it (``systemctl --user show``); an
    empty answer, or none, reads ``unknown``."""
    said = query(SYSTEMCTL, "--user", "show", UNIT_NAME, "-p", prop, "--value")
    return said or UNKNOWN


def user_name() -> str:
    """The user's name. ``pwd`` exists on Unix only and is imported here, so that the CLI's
    other verbs start on a platform without it."""
    try:
        import pwd

        return pwd.getpwuid(os.getuid()).pw_name
    except (ImportError, KeyError, AttributeError):
        return os.environ.get("USER") or os.environ.get("USERNAME") or UNKNOWN


def present(path: Path) -> bool:
    """Whether the unit file is there; a directory that cannot be searched is an environment
    error (exit 2), not a fault of the program."""
    try:
        return path.exists()
    except OSError as err:
        raise CliError(
            code=EXIT_ENV_ERROR,
            message=f"cannot look for the unit {path}: {_why(err)}",
            remediation="make the systemd user directory one you may read, or fix XDG_CONFIG_HOME",
        ) from None


def read_unit(path: Path) -> str | None:
    """The installed unit's text; ``None`` when there is none or it cannot be read."""
    try:
        return path.read_text(encoding="utf-8")
    except OSError:
        return None


def linger(user: str) -> str:
    """``yes``, ``no`` or ``unknown``, from ``loginctl show-user <user> -p Linger``."""
    said = query("loginctl", "show-user", user, "-p", "Linger")
    value = said.partition("=")[2] if "=" in said else said
    return value if value in ("yes", "no") else UNKNOWN


def write_unit(path: Path, text: str) -> None:
    """Write the unit through a temporary file and a rename, so no half unit is ever read."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.new")
    tmp.unlink(missing_ok=True)  # a leftover, or a link someone put there: never written through
    # Made new, never through a link, and private from its first byte (the user's own manager
    # reads it; nobody else needs to).
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as out:
            out.write(text)
            out.flush()
            os.fsync(out.fileno())
        os.replace(tmp, path)
    except OSError:
        tmp.unlink(missing_ok=True)
        raise


def unit_step(path: Path, text: str) -> str:
    """How writing the unit is described: new, replaced, or the same text again."""
    try:
        found = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return f"write {path}"
    except OSError:
        why = "it cannot be read"
    else:
        why = "same text" if found == text else "its text differs"
    return f"replace {path} ({why})"


def check_loaded(path: Path) -> None:
    """The user manager must have loaded the file just written. It reads
    ``$XDG_CONFIG_HOME/systemd/user`` only when that variable is in its own environment; a value
    set in this shell alone puts the file where the manager never looks."""
    loaded = show("FragmentPath")
    if loaded != str(path):
        raise StepError(
            f"the user manager loaded {loaded} for {UNIT_NAME}, not {path}: XDG_CONFIG_HOME "
            "of this shell is not the manager's, or another unit of that name comes first"
        )


def check_active() -> None:
    state = unit_state("is-active")
    if state != "active":
        raise StepError(f"{UNIT_NAME} is {state}, not active: something else answered the socket")


def accepts(path: str) -> bool:
    """Whether the control socket accepts a connection now (a plain connect, closed at once)."""
    sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    sock.settimeout(1.0)
    try:
        sock.connect(path)
    except OSError:
        return False
    finally:
        sock.close()
    return True


def wait_for_socket(path: str, seconds: float) -> None:
    """Poll until the socket accepts a connection; a :class:`StepError` after ``seconds``."""
    deadline = time.monotonic() + seconds
    while not accepts(path):
        left = deadline - time.monotonic()
        if left <= 0:
            raise StepError(f"the control socket {path} accepted no connection in {seconds:g} s")
        time.sleep(min(POLL_INTERVAL, left))
