"""The ``sandbox`` check of ``agents doctor``: is what a real harness needs installed?

A mirror of the core's own rules, for a report that needs no running core:
the resolution table in ``core/src/harness/config.ts`` (environment, then the harness
config file, then the default) and the TLS-directory rule in
``core/src/harness/availability.ts``. The core's own answer (``agents agents list``)
is authoritative; this check only says what is missing on this host, and never reads
a credential (it looks at file names, never at their contents).

Missing pieces are a warning, not a failure: the stub harness and a core on another
setup work without a sandbox.
"""

from __future__ import annotations

import json
import os
import shutil
from pathlib import Path

CHECK_ID = "sandbox"
DOC = "docs/openshell-install.md"
FIRST_COMMAND = (
    "gh release download v0.1.10 --repo NVIDIA/OpenShell "
    "-p openshell-x86_64-unknown-linux-musl.tar.gz"
)
#: Files the gateway's mutual-TLS directory must hold (availability.ts).
TLS_FILES = ("ca.crt", "client/tls.crt", "client/tls.key")


def _config_file() -> tuple[dict, str]:
    """The harness config file's object and, when it is there but unusable, why.

    A missing file is fine (the defaults apply). A file that cannot be read or is not
    a JSON object is a problem of its own: the core refuses to start on it.
    """
    explicit = os.environ.get("CULTURE_AGENTS_HARNESS_CONFIG")
    if explicit:
        path = Path(explicit)
    else:
        base = os.environ.get("XDG_CONFIG_HOME") or str(Path.home() / ".config")
        path = Path(base) / "culture-agents" / "harness.json"
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return {}, ""
    except OSError as exc:
        return {}, f"the harness config file {path} cannot be read ({type(exc).__name__})"
    try:
        data = json.loads(text)
    except ValueError:
        return {}, f"the harness config file {path} is not valid JSON"
    if not isinstance(data, dict):
        return {}, f"the harness config file {path} is not a JSON object"
    return data, ""


def _string(value: object) -> str:
    return value if isinstance(value, str) else ""


def _binary_found(config: dict) -> bool:
    configured = os.environ.get("CULTURE_AGENTS_OPENSHELL_BIN") or _string(
        config.get("openshellBin")
    )
    # shutil.which answers for a bare name on PATH and for a path alike.
    return shutil.which(configured or "openshell") is not None


def _tls_dir(config: dict) -> str:
    gateway = config.get("gateway")
    from_file = _string(gateway.get("tlsDir")) if isinstance(gateway, dict) else ""
    return (
        os.environ.get("CULTURE_AGENTS_GATEWAY_TLS_DIR")
        or from_file
        or os.environ.get("OPENSHELL_LOCAL_TLS_DIR", "")
    )


def _is_file(path: Path) -> bool:
    try:
        return path.is_file()
    except OSError:  # a directory this user cannot enter reads as absent, not as a crash
        return False


def _problems() -> list[str]:
    config, unreadable = _config_file()
    problems = [unreadable] if unreadable else []
    if not _binary_found(config):
        problems.append("the OpenShell CLI not found (openshellBin, or `openshell` on PATH)")
    tls = _tls_dir(config)
    if not tls:
        problems.append(
            "no gateway TLS directory is configured (gateway.tlsDir or OPENSHELL_LOCAL_TLS_DIR)"
        )
    else:
        absent = [f for f in TLS_FILES if not _is_file(Path(tls) / f)]
        if absent:
            problems.append(f"the gateway TLS directory {tls} lacks {', '.join(absent)}")
    return problems


def sandbox_check() -> dict[str, object]:
    problems = _problems()
    if not problems:
        return {
            "id": CHECK_ID,
            "passed": True,
            "severity": "info",
            "message": "the OpenShell CLI and the gateway TLS files are present (the core's own "
            "answer is `agents agents list`)",
            "remediation": "",
        }
    return {
        "id": CHECK_ID,
        "passed": False,
        "severity": "warning",
        "message": (
            "the sandbox the Claude Code and OpenCode harnesses need is not set up: "
            + "; ".join(problems)
            + " (the stub harness does not need it)"
        ),
        "remediation": f"follow {DOC}; the first command is `{FIRST_COMMAND}`",
    }
