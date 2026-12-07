"""What ``agents service install`` writes: the user unit of the core, and the checks on its inputs.

The unit runs the built core (``node <core-main>``) as a systemd user unit,
``culture-agents-core.service``, restarted 5 s after a failure and wanted by
``default.target`` (it starts with the machine when lingering is on for the user).

Every value that goes into the unit is checked first, because systemd reads some characters
differently than they were meant (``%`` is a specifier, ``$`` a variable, whitespace and quotes
split words): such a value is refused, never escaped. An environment file is checked by its
metadata only; its content is never read, and no message quotes anything but its path and mode.
"""

from __future__ import annotations

import os
import re
import shutil
import stat
from pathlib import Path

from culture_agents.cli._errors import EXIT_ENV_ERROR, EXIT_USER_ERROR, CliError

UNIT_NAME = "culture-agents-core.service"
RESTART_SEC = 5
CORE_MAIN_ENV = "CULTURE_AGENTS_CORE_MAIN"
ENV_PREFIX = "CULTURE_AGENTS_"
#: A name holding one of these words is treated as a secret: it belongs in an env file.
SECRET_WORDS = ("KEY", "TOKEN", "SECRET", "PASSWORD")
DOC_URL = "https://github.com/agentculture/culture-agents/blob/main/docs/core-service.md"

#: Characters systemd reads as something else, or that hide what a line says: whitespace and
#: control characters, quotes, a backslash, a specifier, a variable, a separator, a comment
#: mark, and the wildcards an ``EnvironmentFile=`` path would be expanded by.
_UNSAFE = re.compile(r"[ %$\"'\\;#*?\[\]]")
#: A setting that names a place: a relative value would mean one place to this CLI and another
#: to the core, which the user manager starts in another directory.
_PLACES = ("_SOCKET", "_DIR", "_BIN", "_MAIN")
_SETTING = re.compile(r"^(Environment|EnvironmentFile)=(.*)$", re.MULTILINE)
_NAME = re.compile(r"CULTURE_AGENTS_[A-Z0-9_]+", re.ASCII)
_PATH_HINT = "use a value without whitespace, quotes, backslashes or any of % $ ; # * ? [ ]"


def unit_dir(env: dict[str, str] | None = None) -> Path:
    """``$XDG_CONFIG_HOME/systemd/user``, else ``~/.config/systemd/user``."""
    env = os.environ if env is None else env
    config = env.get("XDG_CONFIG_HOME", "")
    if not config.startswith("/"):
        config = os.path.join(env.get("HOME") or os.path.expanduser("~"), ".config")
    return Path(config) / "systemd" / "user"


def unit_path() -> Path:
    return unit_dir() / UNIT_NAME


def _safe(label: str, value: str) -> str:
    # Not printable covers control and invisible characters, and every whitespace but a space.
    if _UNSAFE.search(value) or not value.isprintable():
        raise CliError(
            code=EXIT_USER_ERROR,
            message=f"{label} {value!r} cannot go in a unit: systemd would read it differently",
            remediation=_PATH_HINT,
        )
    return value


def core_main(given: str | None) -> Path:
    """The built daemon entry: ``--core-main``, else ``CULTURE_AGENTS_CORE_MAIN``; a file."""
    raw = given or os.environ.get(CORE_MAIN_ENV, "")
    if not raw:
        raise CliError(
            code=EXIT_USER_ERROR,
            message="no core to run: no --core-main, and CULTURE_AGENTS_CORE_MAIN is unset",
            remediation=(
                "install and build the core yourself, then pass --core-main "
                "<path>/dist/src/daemon/main.js (see 'agents explain service install')"
            ),
        )
    path = Path(raw).expanduser().absolute()
    if not path.is_file():
        raise CliError(
            code=EXIT_USER_ERROR,
            message=f"the core entry {path} is not a file",
            remediation="point --core-main at the built daemon, <core>/dist/src/daemon/main.js",
        )
    return Path(_safe("the core entry", str(path)))


def node_binary(given: str | None) -> Path:
    """``--node``, else the ``node`` found on PATH; an executable file, as an absolute path."""
    if given:
        path = Path(given).expanduser().absolute()
        if not (path.is_file() and os.access(path, os.X_OK)):
            raise CliError(
                code=EXIT_USER_ERROR,
                message=f"--node {path} is not an executable file",
                remediation="pass the Node.js binary (22 or newer), e.g. --node /usr/bin/node",
            )
    else:
        found = shutil.which("node")
        if found is None:
            raise CliError(
                code=EXIT_ENV_ERROR,
                message="no Node.js binary: 'node' is not on PATH",
                remediation="install Node.js 22 or newer, or pass --node <path to node>",
            )
        path = Path(found).absolute()
    return Path(_safe("the Node.js binary", str(path)))


def env_pairs(given: list[str] | None) -> dict[str, str]:
    """``--env NAME=VALUE`` values: ``CULTURE_AGENTS_*`` names only, never a secret."""
    pairs: dict[str, str] = {}
    for item in given or []:
        name, sep, value = item.partition("=")
        if not sep or not _NAME.fullmatch(name):
            raise CliError(
                code=EXIT_USER_ERROR,
                message=f"--env takes NAME=VALUE with a name starting {ENV_PREFIX}, got {name!r}",
                remediation="the unit carries the core's own settings only, e.g. "
                "--env CULTURE_AGENTS_HARNESS_STUB=1",
            )
        if any(word in name for word in SECRET_WORDS):
            raise CliError(
                code=EXIT_USER_ERROR,
                message=f"{name} looks like a secret and is not written into the unit",
                remediation="put it in a file of yours with mode 0600 and pass --env-file <path>",
            )
        if name.endswith(_PLACES) and not value.startswith("/"):
            raise CliError(
                code=EXIT_USER_ERROR,
                message=f"{name} names a place and must be an absolute path, got {value!r}",
                remediation="the core runs in the user manager's directory, not this one",
            )
        pairs[name] = _safe(f"the value of {name}", value)
    return pairs


def settings(text: str) -> list[str]:
    """The ``Environment=`` and ``EnvironmentFile=`` lines of a unit's text, as written."""
    return [found.group(0) for found in _SETTING.finditer(text)]


def socket_setting(text: str) -> str | None:
    """The control socket a unit's text gives the core with ``Environment=``, if it does."""
    prefix = "Environment=CULTURE_AGENTS_SOCKET="
    found = [line[len(prefix) :] for line in settings(text) if line.startswith(prefix)]
    return found[-1] if found else None


def env_files(given: list[str] | None) -> list[Path]:
    """``--env-file`` paths: each a plain file of this user with no group or other bits."""
    found: list[Path] = []
    for raw in given or []:
        path = Path(raw).expanduser().absolute()
        _check_env_file(path)
        found.append(Path(_safe("the env file", str(path))))
    return found


def _check_env_file(path: Path) -> None:
    problem = _env_file_problem(path)
    if problem:
        hint = f"make it a plain file of yours, in a directory only you may write: chmod 600 {path}"
        raise CliError(EXIT_USER_ERROR, f"the env file {path} {problem}", hint)


def _env_file_problem(path: Path) -> str | None:
    """Why the env file is refused, from its metadata only (the content is never read)."""
    try:
        info = path.lstat()
    except FileNotFoundError:
        return "does not exist"
    except OSError as err:
        return f"cannot be read ({err.strerror})"
    mode = stat.S_IMODE(info.st_mode)
    if not stat.S_ISREG(info.st_mode):
        return "must be a plain file, not a link or directory"
    if info.st_uid != os.getuid():
        return "belongs to another user"
    if mode & 0o077:
        return f"has mode {mode:04o}; it must be 0600 or stricter"
    return _parent_problem(path)


def _parent_problem(path: Path) -> str | None:
    """A directory others may write lets them put another file under the checked name."""
    try:
        parent = path.parent.stat()
    except OSError as err:
        return f"is in a directory that cannot be read ({err.strerror})"
    if parent.st_uid not in (os.getuid(), 0):
        return "is in a directory that belongs to another user"
    if stat.S_IMODE(parent.st_mode) & 0o022:
        return "is in a directory that others may write"
    return None


def render(node: Path, main: Path, env: dict[str, str], files: list[Path]) -> str:
    """The unit text. Every value was checked by the functions above."""
    lines = [
        f"# Written by 'agents service install'; the next install replaces it ({DOC_URL}).",
        "[Unit]",
        "Description=culture-agents core (the agent control plane daemon)",
        f"Documentation={DOC_URL}",
        "",
        "[Service]",
        "Type=simple",
        f"ExecStart={node} {main}",
        # A run's worker is the core's child and stays in this unit's control group. Without
        # this line a stop or restart of the unit would end every running run; with it only
        # the core is stopped, and the next core takes the workers back.
        "KillMode=process",
    ]
    lines += [f"Environment={name}={value}" for name, value in env.items()]
    lines += [f"EnvironmentFile={path}" for path in files]
    lines += [
        "Restart=on-failure",
        f"RestartSec={RESTART_SEC}",
        "",
        "[Install]",
        "WantedBy=default.target",
    ]
    return "\n".join(lines) + "\n"
