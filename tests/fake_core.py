"""A fake core for CLI tests: a stdlib HTTP server on a temporary Unix socket.

It serves the contract's own fixtures (``contract/fixtures/valid``), including
an SSE stream built from ``fixtures/streams/valid``, so the CLI is exercised
against exactly what the contract says the wire looks like. It records every
request, so tests can validate what the CLI *sent* against the schemas.

Per-route behaviour can be replaced with :meth:`FakeCore.respond`; stream
behaviour with ``attach_cutoffs``. :meth:`FakeCore.stop` and
:meth:`FakeCore.start` take the core away and bring it back on the same socket.
"""

from __future__ import annotations

import json
import re
import socketserver
import threading
import time
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

from tests import contract_support as cs

VALID = cs.FIXTURES / "valid"
RUN_ID = "thor-culture-agents.run.01JDQ5V7M2K8X9Y0Z1A2B3C4D5"
AGENT_ID = "thor-culture-agents"


def fixture(schema: str, name: str) -> Any:
    return cs.load_json(VALID / schema / f"{name}.json")


def error_body(name: str) -> dict:
    return fixture("error", name)


#: route key -> (status, fixture payload). ``{...}`` segments match one path part.
DEFAULTS: dict[str, tuple[int, Any]] = {
    "GET /v1/version": (200, fixture("version", "root.current")),
    "GET /v1/agents": (200, fixture("agent", "agent_list.two-agents")),
    "GET /v1/agents/{id}": (200, fixture("agent", "root.running")),
    "GET /v1/harnesses/{id}": (200, fixture("capabilities", "root.opencode-no-steer")),
    "POST /v1/runs": (201, fixture("control-action", "submit_response.queued")),
    "GET /v1/runs": (200, fixture("run", "run_list.two-runs")),
    "GET /v1/runs/unreadable": (200, fixture("unreadable", "root.empty")),
    "GET /v1/runs/{id}": (200, fixture("run", "root.running")),
    "GET /v1/runs/{id}/events": (200, fixture("event", "event_page.first-page")),
    "GET /v1/runs/{id}/result": (200, fixture("run", "run_result.succeeded")),
    "POST /v1/runs/{id}/steer": (202, fixture("control-action", "accepted_response.steer")),
    "POST /v1/runs/{id}/cancel": (202, fixture("control-action", "accepted_response.cancel")),
    "POST /v1/runs/{id}/answer": (202, fixture("control-action", "accepted_response.answer")),
    "GET /v1/branches": (200, fixture("branches", "root.two-branches")),
    "POST /v1/branches/remove": (200, fixture("branches", "remove_response.mixed")),
    "GET /v1/fleet/members": (200, fixture("fleet", "root.one-member-one-refusal")),
    "POST /v1/fleet/runs": (201, fixture("remote", "submit_response.queued")),
    "GET /v1/fleet/runs/{id}": (200, fixture("remote", "root.queued")),
    "GET /v1/fleet/runs/{id}/view": (200, fixture("reachability", "root.reachable")),
    "POST /v1/fleet/runs/{id}/steer": (202, fixture("control-action", "accepted_response.steer")),
    "POST /v1/fleet/runs/{id}/cancel": (202, fixture("control-action", "accepted_response.cancel")),
    "POST /v1/fleet/runs/{id}/answer": (202, fixture("control-action", "accepted_response.answer")),
    "GET /v1/fleet/aliases": (200, fixture("remote", "alias_list.two")),
    "GET /v1/fleet/runs/{id}/events": (200, fixture("event", "event_page.first-page")),
    "GET /v1/fleet/runs/{id}/result": (200, fixture("run", "run_result.succeeded")),
    #: A run's bundle (3.3) is bytes; tests that fetch one put a real bundle here.
    "GET /v1/fleet/runs/{id}/bundle": (404, error_body("root.not-found")),
}

_PATTERNS = [
    (key, re.compile("^" + re.sub(r"\{id\}", "[^/]+", key.split(" ", 1)[1]) + "$"))
    for key in DEFAULTS
]


def stream_events(name: str = "succeeded") -> list[dict]:
    return cs.read_stream(cs.FIXTURES / "streams" / "valid" / f"{name}.jsonl")


def sse_frame(event: dict) -> bytes:
    """One event as the contract frames it on the attach stream."""
    frame = f"id: {event['cursor']}\nevent: {event['kind']}\ndata: {json.dumps(event)}\n\n"
    return frame.encode("utf-8")


class _Server(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    daemon_threads = True
    core: FakeCore


class _Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args: Any) -> None:  # keep test output clean
        pass

    def _route(self, method: str) -> None:
        core = self.server.core  # type: ignore[attr-defined]
        parts = urlsplit(self.path)
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b""
        body = json.loads(raw) if raw else None
        query = {k: v[0] for k, v in parse_qs(parts.query).items()}
        core.requests.append(
            {
                "method": method,
                "path": parts.path,
                "query": query,
                "body": body,
                "version_header": self.headers.get("Agents-Api-Version"),
            }
        )
        if method == "POST" and isinstance(body, dict):
            core.keyed.setdefault((parts.path, body.get("idempotency_key")), 0)
            core.keyed[(parts.path, body.get("idempotency_key"))] += 1
        if method == "POST" and core.post_stalls:
            time.sleep(core.post_stalls.pop(0))  # past the client's timeout: no answer in time
            return
        if parts.path.endswith("/attach") and method == "GET":
            return self._attach(core, query)
        if core.page_events and parts.path.endswith("/events") and method == "GET":
            return self._json(200, core.event_page(parts.path, query))
        if (
            parts.path.startswith("/v1/harnesses/")
            and "GET /v1/harnesses/{id}" not in core.overrides
        ):
            name = parts.path.rsplit("/", 1)[1]
            docs = {"claude-code": "root.claude-code", "opencode": "root.opencode-no-steer"}
            if name not in docs:
                return self._json(404, error_body("root.not-found"))
            return self._json(200, fixture("capabilities", docs[name]))
        for key, pattern in _PATTERNS:
            if key.split(" ", 1)[0] == method and pattern.match(parts.path):
                status, payload = core.overrides.get(key, DEFAULTS[key])
                return self._json(status, payload)
        self._json(404, error_body("root.not-found"))

    def _json(self, status: int, payload: Any) -> None:
        binary = isinstance(payload, bytes)  # a run's bundle (3.3)
        data = payload if binary else json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header(
            "Content-Type", "application/x-git-bundle" if binary else "application/json"
        )
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _attach(self, core: FakeCore, query: dict[str, str]) -> None:
        if "attach" in core.overrides_by_name:
            status, payload = core.overrides_by_name["attach"]
            return self._json(status, payload)
        after = int(query.get("after", 0))
        pending = [e for e in core.events if e["cursor"] > after]
        raw = None
        if core.attach_cutoffs:
            cutoff = core.attach_cutoffs.pop(0)
            if isinstance(cutoff, tuple):
                return self._json(*cutoff)
            if isinstance(cutoff, bytes):
                raw = cutoff
            elif cutoff is not None:
                pending = pending[:cutoff]
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True
        self.wfile.write(b": keepalive\n\n")
        if raw is not None:
            self.wfile.write(raw)
            return self.wfile.flush()
        for event in pending:
            self.wfile.write(sse_frame(event))
        self.wfile.flush()
        if core.stop_after_attach:
            core.stop_after_attach = False
            core.stop()

    def do_GET(self) -> None:  # noqa: N802 - http.server API
        self._route("GET")

    def do_POST(self) -> None:  # noqa: N802
        self._route("POST")


class FakeCore:
    """Serve the contract fixtures on ``socket_path`` until :meth:`close`."""

    def __init__(self, socket_path: Path) -> None:
        self.socket_path = socket_path
        self.requests: list[dict[str, Any]] = []
        self.overrides: dict[str, tuple[int, Any]] = {}
        self.overrides_by_name: dict[str, tuple[int, Any]] = {}
        self.events = stream_events()
        #: One entry per attach connection. An int: send at most N events, then
        #: close. ``None``: send them all. ``bytes``: send exactly these bytes as
        #: the stream body. A ``(status, payload)`` tuple: answer with that JSON.
        self.attach_cutoffs: list[int | None | bytes | tuple[int, Any]] = []
        #: Stop the core right after the next attach stream has been sent.
        self.stop_after_attach = False
        #: Serve the events route from ``events`` (honouring ``after`` and ``limit``) instead of
        #: the contract's one fixed page.
        self.page_events = False
        #: One entry per POST: sleep this long before answering (the request was recorded
        #: and, as in a real core, took effect). Used to make the client time out.
        self.post_stalls: list[float] = []
        #: (path, idempotency key) -> how many times it arrived.
        self.keyed: dict[tuple[str, Any], int] = {}
        self._server: _Server | None = None
        self.start()

    def start(self) -> None:
        """Listen on the socket (again, after :meth:`stop`)."""
        server = _Server(str(self.socket_path), _Handler)
        server.core = self
        self._server = server
        threading.Thread(
            target=lambda: server.serve_forever(poll_interval=0.01), daemon=True
        ).start()

    def stop(self) -> None:
        """Go away as a stopped core does: nothing listens and the socket file is gone."""
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()
            self._server = None
        self.socket_path.unlink(missing_ok=True)

    def event_page(self, path: str, query: dict[str, str]) -> dict[str, Any]:
        """One page of ``events`` as the contract's ``event_page``: cursor > after, up to limit."""
        after, limit = int(query.get("after", 0)), int(query.get("limit", 50))
        later = [e for e in self.events if e["cursor"] > after]
        run_id = path.split("/")[-2]
        last = self.events[-1]["cursor"] if self.events else 0
        return {
            "run_id": run_id,
            "events": later[:limit],
            "last_cursor": last,
            "more": len(later) > limit,
        }

    def respond(self, key: str, status: int, payload: Any) -> None:
        """Replace one route's answer (``key`` like ``"POST /v1/runs"``, or ``attach``)."""
        if key == "attach":
            self.overrides_by_name[key] = (status, payload)
        else:
            self.overrides[key] = (status, payload)

    def seen(self, method: str, path: str) -> list[dict[str, Any]]:
        return [r for r in self.requests if r["method"] == method and r["path"] == path]

    def effects(self, path: str) -> int:
        """Distinct keys seen on *path*: what a core that honours keys would have done."""
        return len([k for k in self.keyed if k[0] == path])

    def close(self) -> None:
        self.stop()
