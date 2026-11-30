"""D3 acceptance: no chat in the core's source, no chat type in the contract. Needs no chat.

The core serves runs without chat. Its source holds no chat address, chat client or chat mesh
configuration, and the control API's schemas define no room, thread or presence type. A caller's
reference to a conversation (``caller_ref``) is opaque text the core never reads, so it names no
such type either: the words may appear in descriptions, never as a definition, property, enum
value or file name.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[3]
CORE_SRC = REPO_ROOT / "core" / "src"
CONTRACT = REPO_ROOT / "contract"
#: What the core must never carry: a chat product, its settings, its address or an IRC endpoint.
CHAT_SOURCE = re.compile(
    r"culture[-_ ]?chat|agentirc|\bircd?\b|irc[s]?://|link[-_ ]?password|CULTURE_CHAT|"
    r"CULTURE_SERVER_LINK|\.culture/(?:chat|mesh|link)|(?:^|[^\d])66(?:67|97)\b",
    re.IGNORECASE,
)
#: Generated from the contract's descriptions, which name a chat bridge as an example caller.
GENERATED = CORE_SRC / "contract" / "generated"
CHAT_TYPE_WORDS = {"room", "thread", "presence", "participant"}


#: A comment may state the rule (``fleet/config.ts`` does); only code is held to it.
COMMENT = ("*", "//", "/*")


def _source_files() -> list[Path]:
    return [p for p in CORE_SRC.rglob("*.ts") if GENERATED not in p.parents]


def test_core_source_names_no_chat_address_client_or_mesh_configuration() -> None:
    files = _source_files()
    assert len(files) > 50, "the scan found the core's source"
    found = [
        f"{p.relative_to(REPO_ROOT)}:{n}: {line.strip()}"
        for p in files
        for n, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1)
        if CHAT_SOURCE.search(line) and not line.strip().startswith(COMMENT)
    ]
    assert found == []


def test_core_depends_on_no_chat_or_irc_package() -> None:
    package = json.loads((REPO_ROOT / "core" / "package.json").read_text(encoding="utf-8"))
    names = {**package.get("dependencies", {}), **package.get("devDependencies", {})}
    assert [n for n in names if re.search(r"chat|irc|slack|discord", n, re.IGNORECASE)] == []


def _type_names(node: Any, path: str = "") -> list[tuple[str, str]]:
    """Every name a schema defines: ``$defs``/``definitions``/``properties`` keys, enum values."""
    found: list[tuple[str, str]] = []
    if isinstance(node, dict):
        for key, value in node.items():
            here = f"{path}/{key}"
            if key in ("$defs", "definitions", "properties") and isinstance(value, dict):
                found += [(f"{here}/{name}", name) for name in value]
            if key == "enum" and isinstance(value, list):
                found += [(here, v) for v in value if isinstance(v, str)]
            if key == "const" and isinstance(value, str):
                found.append((here, value))
            found += _type_names(value, here)
    elif isinstance(node, list):
        for i, value in enumerate(node):
            found += _type_names(value, f"{path}/{i}")
    return found


def test_contract_defines_no_room_thread_or_presence_type() -> None:
    schemas = sorted(CONTRACT.glob("*.json"))
    assert len(schemas) >= 10, "the scan found the contract's schemas"
    names = [(p.name, where, name) for p in schemas for where, name in _all(p)]
    assert len(names) > 100, "the scan found the contract's definitions"
    hits = [
        f"{file} {where}: {name}"
        for file, where, name in names
        if CHAT_TYPE_WORDS & set(re.split(r"[^a-z]+", name.lower()))
    ]
    assert hits == []
    assert not [p.name for p in schemas if CHAT_TYPE_WORDS & set(re.split(r"[^a-z]+", p.stem))]


def _all(path: Path) -> list[tuple[str, str]]:
    return _type_names(json.loads(path.read_text(encoding="utf-8")))


def test_the_scans_can_fail() -> None:
    """The patterns and the walk do catch what they are for (so a clean scan means something)."""
    for line in (
        "import x from 'culture-chat'",
        "const url = 'irc://h:6667'",
        "CULTURE_CHAT_SOCKET",
    ):
        assert CHAT_SOURCE.search(line), line
    schema = {"$defs": {"room_state": {}}, "properties": {"kind": {"enum": ["presence", "run"]}}}
    assert {n for _, n in _type_names(schema)} >= {"room_state", "presence"}
