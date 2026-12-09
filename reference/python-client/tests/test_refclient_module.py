"""What the module is: standard library only, one cited part, a version, no leaked token."""

from __future__ import annotations

import ast
import json
import sys
from pathlib import Path

import pytest
from refclient_support import MODULE_PATH, REPO_ROOT

SOURCE = MODULE_PATH.read_text(encoding="utf-8")
BEGIN = "# --- cited: begin ---"
END = "# --- cited: end ---"


def _imported_roots() -> set[str]:
    roots = set()
    for node in ast.walk(ast.parse(SOURCE)):
        if isinstance(node, ast.Import):
            roots.update(alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            assert node.level == 0
            roots.add((node.module or "").split(".")[0])
    return roots


def test_it_imports_nothing_outside_the_standard_library() -> None:
    assert _imported_roots() <= set(sys.stdlib_module_names)


def test_it_does_not_import_this_repository_or_read_its_contract() -> None:
    assert "culture_agents" not in _imported_roots()
    assert "contract/" not in SOURCE.replace("``contract/api.json``", "")


def test_the_cited_part_is_marked_once_and_in_order() -> None:
    assert SOURCE.count(BEGIN) == 1
    assert SOURCE.count(END) == 1
    assert SOURCE.index(BEGIN) < SOURCE.index(END)


def test_the_header_gives_the_contract_version_and_says_cite_not_import() -> None:
    header = SOURCE[: SOURCE.index(BEGIN)]
    assert "CONTRACT VERSION 4.2" in header
    assert "CITE THIS FILE, DO NOT IMPORT IT" in header


def test_the_version_constant_is_the_contracts_version(cc) -> None:
    api = json.loads((REPO_ROOT / "contract" / "api.json").read_text(encoding="utf-8"))
    assert cc.CONTRACT_VERSION == api["api_version"]


def test_the_module_stays_under_the_line_cap() -> None:
    assert len(SOURCE.splitlines()) <= 400


def test_the_module_never_prints_or_logs() -> None:
    calls = [
        ast.unparse(node.func) for node in ast.walk(ast.parse(SOURCE)) if isinstance(node, ast.Call)
    ]
    assert not [c for c in calls if c == "print" or c.startswith(("logging.", "logger."))]
    assert "import logging" not in SOURCE


@pytest.mark.parametrize(
    ("env", "expected"),
    [
        ({"CULTURE_AGENTS_SOCKET": "/x/own.sock", "XDG_RUNTIME_DIR": "/run/u"}, "/x/own.sock"),
        ({"XDG_RUNTIME_DIR": "/run/u"}, "/run/u/culture-agents/core.sock"),
        ({"XDG_STATE_HOME": "/st", "HOME": "/h"}, "/st/culture-agents/core.sock"),
        ({"XDG_STATE_HOME": "rel", "HOME": "/h"}, "/h/.local/state/culture-agents/core.sock"),
        ({"HOME": "/h"}, "/h/.local/state/culture-agents/core.sock"),
    ],
)
def test_socket_path_resolution(cc, env, expected) -> None:
    assert cc.socket_path(env) == expected


@pytest.mark.parametrize(
    ("client_version", "server_version", "ok"),
    [
        ("4.2", "4.2", True),
        ("4.2", "4.9", True),
        ("4.2", "4.1", False),
        ("4.2", "5.0", False),
        ("4.2", "3.3", False),
    ],
)
def test_version_rule(cc, client_version, server_version, ok) -> None:
    assert cc.versions_compatible(client_version, server_version) is ok


def test_a_malformed_version_is_rejected(cc) -> None:
    with pytest.raises(ValueError):
        cc.parse_api_version("4")


def test_the_module_file_is_the_one_under_the_directory() -> None:
    assert Path(MODULE_PATH).name == "control_client.py"
