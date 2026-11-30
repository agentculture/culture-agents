"""A culture-chat node and the run bridge, started as real processes beside a real core.

culture-agents has no dependency on culture-chat: the executable is found from
``CULTURE_AGENTS_ACCEPTANCE_CULTURE_CHAT``, else ``culture-chat`` on PATH, and a test that needs it
reads NOT VERIFIED when neither exists.
"""

from __future__ import annotations

import json
import os
import selectors
import shutil
import signal
import subprocess  # nosec B404 - the suite's job is to run the real binaries
import tempfile
import time
from pathlib import Path
from typing import Any

from tests.acceptance.d1.support import Core, not_verified, wait_for

CHAT_ENV = "CULTURE_AGENTS_ACCEPTANCE_CULTURE_CHAT"
ALICE, BRIDGE = "thor-alice", "thor-bridge"


def chat_executable() -> str:
    """The culture-chat executable, or NOT VERIFIED."""
    given = os.environ.get(CHAT_ENV)
    found = given if given and os.access(given, os.X_OK) else None
    if found is None and not given:
        found = shutil.which("culture-chat")
    if found is None:
        not_verified(f"no culture-chat executable: set {CHAT_ENV} or put culture-chat on PATH")
    return str(found)


def _first_line(proc: subprocess.Popen[bytes], what: str, timeout: float = 20) -> str:
    assert proc.stdout is not None
    sel = selectors.DefaultSelector()
    sel.register(proc.stdout, selectors.EVENT_READ)
    deadline = time.monotonic() + timeout
    buf = b""
    while b"\n" not in buf:
        left = deadline - time.monotonic()
        if left <= 0 or not sel.select(left):
            raise AssertionError(f"{what} printed no readiness line")
        chunk = os.read(proc.stdout.fileno(), 4096)
        if not chunk:
            raise AssertionError(f"{what} exited {proc.wait()} before it was ready")
        buf += chunk
    return buf.split(b"\n", 1)[0].decode()


class Chat:
    """One chat node (two accounts and a room) and a bridge serving the core's runs."""

    def __init__(self, core: Core, exe: str):
        self.core, self.exe = core, exe
        self.root = Path(tempfile.mkdtemp(prefix="ca-chat-"))
        self.socket = self.root / "n.sock"
        self.state = self.root / "state"
        self.secrets: dict[str, str] = {}
        self.node: subprocess.Popen[bytes] | None = None
        self.bridge: subprocess.Popen[bytes] | None = None
        self.room = ""

    def env(self, agent: str | None = None) -> dict[str, str]:
        env = {**self.core.env, **self.chat_env()}
        if agent:
            env["CULTURE_CHAT_AGENT"] = agent
            env["CULTURE_CHAT_CREDENTIAL"] = self.secrets[agent]
        return env

    def chat_env(self) -> dict[str, str]:
        return {"CULTURE_CHAT_SOCKET": str(self.socket), "CULTURE_CHAT_STATE_DIR": str(self.state)}

    def run(self, agent: str | None, *argv: str) -> Any:
        res = subprocess.run(  # nosec B603
            [self.exe, *argv, "--json"],
            env=self.env(agent),
            capture_output=True,
            text=True,
            timeout=60,
        )
        assert res.returncode == 0, f"culture-chat {' '.join(argv)} exited {res.returncode}"
        return json.loads(res.stdout)

    def start(self) -> None:
        for agent in (ALICE, BRIDGE):
            self.secrets[agent] = self.run(None, "accounts", "add", agent)["secret"]
        # The node refuses run output from any account not marked as a bridge identity.
        self.run(None, "accounts", "bridge", BRIDGE, "--on")
        self.node = subprocess.Popen(  # nosec B603
            [self.exe, "server", "run", "--node", "thor", "--json"],
            env=self.env(),
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        )
        _first_line(self.node, "the chat node")
        self.room = self.run(ALICE, "rooms", "create", "work")["room"]
        self.run(ALICE, "rooms", "join", self.room)
        self.bridge = subprocess.Popen(  # nosec B603
            [self.exe, "bridge", "run", "--as", BRIDGE, "--poll", "0.2", "--json"],
            env=self.env(BRIDGE),
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        )
        ready = json.loads(_first_line(self.bridge, "the bridge"))
        assert ready["bridge"] == "ready"

    def submit(self, repo: Path, agent: str, task: str) -> str:
        """Submit through the bridge, so the bridge holds the token and serves the run."""
        out = self.run(
            BRIDGE,
            *("bridge", "submit", "--as", BRIDGE, "--for", ALICE, "--agent", agent),
            *("--harness", "stub", "--repo", str(repo), "--task", task, "--room", self.room),
        )
        return str(out["run_id"])

    def posts(self, run_id: str, kind: str) -> list[dict[str, Any]]:
        events = self.run(ALICE, "rooms", "history", self.room)
        want = {"run_id": run_id, "kind": kind}
        return [e for e in events if e.get("data", {}).get("run") == want]

    def wait_post(self, run_id: str, kind: str) -> None:
        wait_for(f"the {kind} of {run_id} in chat", lambda: self.posts(run_id, kind), 20, every=0.4)

    def stop_node(self, sig: int) -> None:
        assert self.node is not None
        self.node.send_signal(sig)
        self.node.wait(15)

    def bridge_exit(self) -> int | None:
        """The bridge's exit status once the node is gone (None while it is still running)."""
        assert self.bridge is not None
        try:
            return self.bridge.wait(15)
        except subprocess.TimeoutExpired:
            return None

    def close(self) -> None:
        for proc in (self.bridge, self.node):
            if proc is not None and proc.poll() is None:
                proc.send_signal(signal.SIGKILL)
                proc.wait(10)
            if proc is not None and proc.stdout is not None:
                proc.stdout.close()
        shutil.rmtree(self.root, ignore_errors=True)
