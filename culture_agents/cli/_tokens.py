"""The per-run tokens of runs this user submitted (API 4.0).

A run's token is what makes ``steer``, ``cancel`` and ``answer`` possible, and it
is a secret: the core returns it once, at submit, and keeps only its hash. The CLI
keeps it in a file only this user can read, one file per run id, under
``${XDG_STATE_HOME:-$HOME/.local/state}/culture-agents/tokens`` (directory mode 0700,
file mode 0600; never under ``/tmp``). It is never printed, logged or put in an
error message here. Removing a token never fails a command: a stale file is harmless.
"""

from __future__ import annotations

import os
import re
from typing import Any

from culture_agents.cli._errors import EXIT_USER_ERROR, CliError

TOKEN_DIR_NAME = "tokens"  # nosec B105
_RUN_ID = re.compile(r"^[a-z0-9]{1,32}-[a-z0-9][a-z0-9._-]*\.run\.[0-9A-Z]{26}$")
_TOKEN = re.compile(r"^[A-Za-z0-9_-]{43}$")


def token_dir(env: dict[str, str] | None = None) -> str:
    """The directory of the token files, by the same state rule as the socket's fallback."""
    env = os.environ if env is None else env
    state_home = env.get("XDG_STATE_HOME", "")
    if not state_home.startswith("/"):
        state_home = os.path.join(env.get("HOME") or os.path.expanduser("~"), ".local", "state")
    return os.path.join(state_home, "culture-agents", TOKEN_DIR_NAME)


def _path(run_id: str) -> str | None:
    """The file of a run's token, or None for an id that is not a run id (never a path)."""
    return os.path.join(token_dir(), run_id) if _RUN_ID.fullmatch(run_id) else None


def save(run_id: str, token: str) -> None:
    """Store the token of a run (a new run's submit response; a replayed one carries none)."""
    path = _path(run_id)
    if path is None or not _TOKEN.fullmatch(token):
        raise _unstorable()
    directory = os.path.dirname(path)
    tmp = f"{path}.{os.getpid()}.tmp"
    try:
        os.makedirs(directory, mode=0o700, exist_ok=True)
        os.chmod(directory, 0o700)
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="ascii") as handle:
            handle.write(token)
        os.replace(tmp, path)
    except OSError as exc:
        _quiet_remove(tmp)
        raise _unstorable(exc.__class__.__name__) from None


_CANCEL_HINT = (
    "; the owner of the core's socket may cancel without the token: "
    "'agents runs cancel <run_id> --without-token' (recorded as such)"
)


def load(run_id: str, cancel: bool = False) -> str:
    """The stored token of a run, or a user error that says only the submitter controls it.

    ``cancel`` adds the one way left without the token (deviation d1) to the hint.
    """
    path = _path(run_id)
    token = None
    if path is not None:
        try:
            with open(path, encoding="ascii") as handle:
                token = handle.read().strip()
        except (OSError, ValueError):
            token = None
    if token is None or not _TOKEN.fullmatch(token):
        raise CliError(
            code=EXIT_USER_ERROR,
            message=f"no token is stored for {run_id}: this user did not submit it with this CLI",
            remediation=(
                "only the submitter can steer, cancel or answer a run: run the verb as the user "
                "who submitted it, or from the process that kept the token ('runs submit "
                "--print-token'); a run recorded before API 4.0 has no token and cannot be "
                "controlled" + (_CANCEL_HINT if cancel else "")
            ),
        )
    return token


def _quiet_remove(path: str) -> None:
    try:
        os.remove(path)
    except OSError:
        pass


def forget(run_id: str) -> None:
    """Remove the token of a run that ended. Never raises: a failed cleanup is harmless."""
    try:
        path = _path(run_id)
        if path is not None:
            _quiet_remove(path)
    except Exception:  # noqa: BLE001  # nosec B110
        pass


def forget_if_terminal(run: Any) -> None:
    """Remove the token when a run payload says the run is terminal."""
    try:
        if isinstance(run, dict) and run.get("terminal") is True:
            forget(str(run.get("id")))
    except Exception:  # noqa: BLE001  # nosec B110
        pass


def _unstorable(why: str = "") -> CliError:
    return CliError(
        code=EXIT_USER_ERROR,
        message="the run's token could not be stored" + (f" ({why})" if why else ""),
        remediation=(
            "the run was submitted; fix the permissions of the state directory "
            f"({token_dir()}); without the stored token the run cannot be steered or cancelled"
        ),
    )
