"""culture-rules' real node code, driven in its own interpreter beside a real core.

culture-agents has no dependency on culture-rules. The checkout comes from
``CULTURE_RULES_CHECKOUT`` and its interpreter from ``CULTURE_RULES_PYTHON``, else the checkout's
``.venv/bin/python``, else this interpreter (culture-rules needs Python 3.12 or newer and no
third-party package). With the variable unset, the checkout missing or lacking the D4 code, or
the driver failing to import it, every test reads NOT VERIFIED (a skip, never a pass).

Why a subprocess and not an import by path: both repositories have a top-level ``tests`` package
and culture-rules keeps process-wide registries (extensions, mutating verbs, logging); a separate
interpreter keeps the two code bases' imports and globals apart, and runs culture-rules under the
interpreter its own checkout chose.
"""

from __future__ import annotations

import json
import os
import secrets
import selectors
import shutil
import subprocess  # nosec B404 - the suite's job is to run the real code
import sys
import time
from pathlib import Path
from typing import Any

from tests.acceptance.d1.support import not_verified

CHECKOUT_ENV = "CULTURE_RULES_CHECKOUT"
PYTHON_ENV = "CULTURE_RULES_PYTHON"
DRIVER = Path(__file__).resolve().parent / "rules_driver.py"
#: What the checkout must hold: culture-rules' D4 code (the run-agent actor, hooks, read model).
D4_FILES = (
    "culture_rules/actors/run_agent.py",
    "culture_rules/actors/run_agent_hooks.py",
    "culture_rules/node/actors.py",
    "culture_rules/server/run_view.py",
)
HOST = "thor"
ACTOR_ID = "thor-runs-agent"
CALLER = "thor-rules"


def rules_checkout() -> Path:
    """The culture-rules checkout with the D4 code, or NOT VERIFIED."""
    given = os.environ.get(CHECKOUT_ENV)
    if not given:
        not_verified(f"no culture-rules checkout: set {CHECKOUT_ENV} to one with its D4 code")
    root = Path(given).resolve()
    missing = [f for f in D4_FILES if not (root / f).is_file()]
    if missing:
        not_verified(f"{CHECKOUT_ENV} does not hold culture-rules' D4 code (missing {missing[0]})")
    return root


def rules_python(checkout: Path) -> str:
    given = os.environ.get(PYTHON_ENV)
    if given:
        return given
    venv = checkout / ".venv" / "bin" / "python"
    return str(venv) if venv.is_file() else sys.executable


def token_state_root() -> Path:
    """A throwaway state directory under the user's own (culture-rules refuses ``/tmp``).

    ``~/.local/state``, not ``XDG_STATE_HOME``: this suite's autouse fixture points that at a
    pytest temporary directory, which is under ``/tmp``."""
    base = Path.home() / ".local" / "state"
    base.mkdir(parents=True, exist_ok=True)
    root = Path(os.path.realpath(base)) / f"culture-agents-d4-acc-{secrets.token_hex(6)}"
    if root.is_relative_to("/tmp"):  # nosec B108 - the path refused, not one used
        not_verified("the user's state directory is under /tmp, which culture-rules refuses")
    root.mkdir(mode=0o700)
    return root


_UNUSABLE = (
    "ModuleNotFoundError",
    "ImportError",
    "SyntaxError",
    "Unknown option",
    "unknown option",
)
"""Marks in the driver's failure of a checkout or interpreter that cannot run it at all."""


class Rules:
    """One driver process: a store, the stored actor, and the node built over them."""

    def __init__(self, checkout: Path, workdir: Path) -> None:
        self.checkout = checkout
        self.state_root = token_state_root()
        self.token_dir = self.state_root / "culture-rules" / "run-tokens"
        self.log_path = workdir / "rules-driver.log"
        keep = {k: v for k, v in os.environ.items() if not k.startswith("CULTURE_AGENTS_")}
        env = {**keep, "PYTHONPATH": str(checkout), "XDG_STATE_HOME": str(self.state_root)}
        with open(self.log_path, "wb") as log:
            self.proc = subprocess.Popen(  # nosec B603
                [rules_python(checkout), "-P", str(DRIVER)],
                env=env,
                cwd=checkout,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=log,
            )
        self._buf = b""

    def setup(self, socket_path: Path, agent_id: str, checkouts: dict[str, str]) -> dict:
        """Store the run-agent actor (pinned to ``thor``) and build the first node."""
        params = {
            "agent_id": agent_id,
            "harness": "stub",
            "checkouts": checkouts,
            "caller": CALLER,
            "socket_path": str(socket_path),
        }
        try:
            found = self.call("setup", host=HOST, actor_id=ACTOR_ID, params=params)
        except DriverFailed as exc:
            text = str(exc)
            if any(mark in text for mark in _UNUSABLE):
                last = text.strip().splitlines()[-1]
                not_verified(f"the culture-rules checkout does not import ({last})")
            raise
        location = Path(found["culture_rules"]).resolve()
        assert location.is_relative_to(self.checkout), f"culture_rules came from {location}"
        return found

    def call(self, op: str, timeout: float = 60, **args: Any) -> Any:
        assert self.proc.stdin is not None
        try:
            self.proc.stdin.write((json.dumps({"op": op, **args}) + "\n").encode())
            self.proc.stdin.flush()
        except BrokenPipeError:
            raise DriverFailed(f"the driver exited before {op}: {self.log_tail()}") from None
        answer = json.loads(self._line(op, timeout))
        if not answer["ok"]:
            raise DriverFailed(f"{op} failed in the driver:\n{answer['error']}")
        return answer["result"]

    def _line(self, op: str, timeout: float) -> bytes:
        assert self.proc.stdout is not None
        sel = selectors.DefaultSelector()
        sel.register(self.proc.stdout, selectors.EVENT_READ)
        deadline = time.monotonic() + timeout
        while b"\n" not in self._buf:
            left = deadline - time.monotonic()
            if left <= 0 or not sel.select(left):
                raise DriverFailed(f"no answer to {op} within {timeout:.0f} s")
            chunk = os.read(self.proc.stdout.fileno(), 65536)
            if not chunk:
                raise DriverFailed(f"the driver exited during {op}: {self.log_tail()}")
            self._buf += chunk
        line, self._buf = self._buf.split(b"\n", 1)
        return line

    def log_text(self) -> str:
        return self.log_path.read_text(encoding="utf-8", errors="replace")

    def log_tail(self, lines: int = 40) -> str:
        return "\n".join(self.log_text().splitlines()[-lines:])

    def token_files(self) -> list[str]:
        return sorted(p.name for p in self.token_dir.iterdir()) if self.token_dir.is_dir() else []

    def read_token(self, run_id: str) -> str:
        """The run's token as the actor kept it (held in memory by the test, never printed)."""
        return (self.token_dir / run_id).read_text(encoding="ascii").strip()

    def close(self) -> None:
        if self.proc.poll() is None:
            try:
                self.call("quit", timeout=10)
            except (DriverFailed, OSError):
                pass
            try:
                self.proc.wait(10)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait(10)
        shutil.rmtree(self.state_root, ignore_errors=True)


class DriverFailed(AssertionError):
    """The driver answered an error, or did not answer."""
