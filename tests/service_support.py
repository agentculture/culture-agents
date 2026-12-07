"""Helpers for the ``agents service`` tests: fake systemctl, loginctl and node, and a socket.

Nothing here touches the real systemd, the real ``~/.config`` or a socket of the user: PATH
holds only the fakes, and HOME, XDG_CONFIG_HOME, XDG_RUNTIME_DIR and CULTURE_AGENTS_SOCKET
point into a temporary directory.
"""

from __future__ import annotations

import shutil
import socket
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

import pytest

UNIT = "culture-agents-core.service"

FAKE_SYSTEMCTL = """#!/bin/sh
echo "systemctl $*" >> "$FAKE_LOG"
case "$*" in
  *"--user is-enabled"*) echo "${FAKE_ENABLED:-enabled}"; exit 0 ;;
  *"--user is-active"*) echo "${FAKE_ACTIVE:-active}"; exit 0 ;;
esac
if [ -n "$FAKE_FAIL" ]; then
  case "$*" in *"$FAKE_FAIL"*) echo "Failed to $FAKE_FAIL: fake" >&2; exit 1 ;; esac
fi
exit 0
"""

FAKE_LOGINCTL = """#!/bin/sh
echo "loginctl $*" >> "$FAKE_LOG"
echo "Linger=${FAKE_LINGER:-yes}"
"""


@dataclass
class Machine:
    """The temporary machine a service test runs on."""

    base: Path
    bin: Path
    log: Path
    config: Path
    socket: Path
    core_main: Path

    @property
    def unit_path(self) -> Path:
        return self.config / "systemd" / "user" / UNIT

    def calls(self, tool: str = "systemctl") -> list[str]:
        """The arguments each call of ``tool`` got, in order."""
        if not self.log.exists():
            return []
        prefix = f"{tool} "
        lines = self.log.read_text(encoding="utf-8").splitlines()
        return [line[len(prefix) :] for line in lines if line.startswith(prefix)]

    def plant(self, name: str, text: str) -> Path:
        path = self.bin / name
        path.write_text(text, encoding="utf-8")
        path.chmod(0o755)
        return path


@pytest.fixture
def machine(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Machine]:
    # Unix socket paths are limited to ~108 bytes; keep the socket's directory short.
    short = Path(tempfile.mkdtemp(prefix="cs-"))
    found = Machine(
        base=tmp_path,
        bin=tmp_path / "bin",
        log=tmp_path / "calls.log",
        config=tmp_path / "config",
        socket=short / "core.sock",
        core_main=tmp_path / "core" / "dist" / "src" / "daemon" / "main.js",
    )
    found.bin.mkdir()
    found.core_main.parent.mkdir(parents=True)
    found.core_main.write_text("// the built core\n", encoding="utf-8")
    found.plant("systemctl", FAKE_SYSTEMCTL)
    found.plant("loginctl", FAKE_LOGINCTL)
    found.plant("node", "#!/bin/sh\nexit 0\n")
    monkeypatch.setenv("PATH", str(found.bin))
    monkeypatch.setenv("HOME", str(tmp_path / "home"))
    monkeypatch.setenv("XDG_CONFIG_HOME", str(found.config))
    monkeypatch.setenv("XDG_RUNTIME_DIR", str(tmp_path / "run"))
    monkeypatch.setenv("CULTURE_AGENTS_SOCKET", str(found.socket))
    monkeypatch.setenv("FAKE_LOG", str(found.log))
    for name in ("CULTURE_AGENTS_CORE_MAIN", "FAKE_FAIL", "FAKE_ENABLED", "FAKE_ACTIVE"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.delenv("FAKE_LINGER", raising=False)
    try:
        yield found
    finally:
        shutil.rmtree(short, ignore_errors=True)


@contextmanager
def listening(path: Path) -> Iterator[None]:
    """A socket at ``path`` that accepts connections, as a started core's does.

    The kernel completes a connect into the listen queue, so nothing needs to accept.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    try:
        sock.bind(str(path))
        sock.listen(16)
        yield
    finally:
        sock.close()
        path.unlink(missing_ok=True)
