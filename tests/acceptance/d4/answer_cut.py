"""A Unix socket in front of the core that can lose the core's answers to a submit.

Each connection carries one HTTP request (culture-rules' client opens a connection per
request). The request always reaches the core in full, so the core acts on it; while
``cut_submits`` is above zero, the answer to a ``POST /v1/runs`` (a submit, not a run's own
route) is read from the core and dropped, and the caller's connection is closed with nothing
sent: the caller cannot tell whether the submit took effect. Neither code base is changed.
"""

from __future__ import annotations

import socket
import threading
from pathlib import Path

HEAD_END = b"\r\n\r\n"
SUBMIT_LINE = b"POST /v1/runs "


def _read_message(sock: socket.socket) -> bytes:
    """One HTTP message with a Content-Length body (the core always sends one)."""
    data = b""
    while HEAD_END not in data:
        chunk = sock.recv(65536)
        if not chunk:
            return data
        data += chunk
    head, _, body = data.partition(HEAD_END)
    length = 0
    for line in head.split(b"\r\n")[1:]:
        name, _, value = line.partition(b":")
        if name.strip().lower() == b"content-length":
            length = int(value.strip())
    while len(body) < length:
        chunk = sock.recv(65536)
        if not chunk:
            break
        body += chunk
    return head + HEAD_END + body


class AnswerCut:
    """The proxy: ``path`` forwards to ``target``; counts submits seen and answers cut."""

    def __init__(self, path: Path, target: Path) -> None:
        self.path, self.target = path, target
        self.cut_submits = 0
        self.submits_seen = 0
        self.answers_cut = 0
        self._lock = threading.Lock()
        self._server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self._server.bind(str(path))
        self._server.listen(16)
        self._closed = threading.Event()
        self._thread = threading.Thread(target=self._serve, name="answer-cut", daemon=True)
        self._thread.start()

    def _serve(self) -> None:
        while not self._closed.is_set():
            try:
                conn, _ = self._server.accept()
            except OSError:
                return
            threading.Thread(target=self._handle, args=(conn,), daemon=True).start()

    def _cut_this(self, request: bytes) -> bool:
        if not request.startswith(SUBMIT_LINE):
            return False
        with self._lock:
            self.submits_seen += 1
            if self.cut_submits <= 0:
                return False
            self.cut_submits -= 1
            self.answers_cut += 1
            return True

    def _handle(self, conn: socket.socket) -> None:
        with conn:
            conn.settimeout(30)
            request = _read_message(conn)
            if not request:
                return
            cut = self._cut_this(request)
            with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as up:
                up.settimeout(30)
                up.connect(str(self.target))
                up.sendall(request)
                answer = _read_message(up)
            if not cut:
                conn.sendall(answer)

    def close(self) -> None:
        self._closed.set()
        try:  # wake a blocked accept(): closing from another thread does not, on Linux
            self._server.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        self._server.close()
        self._thread.join(5)
