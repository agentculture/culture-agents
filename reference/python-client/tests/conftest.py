"""Fixtures for the reference client's tests.

The module under test is loaded from its file, never imported by package name: it is a file
to cite, and the directory name has a hyphen. The fake core and the contract helpers belong
to this repository's own test suite (``tests/``), which the client's tests may use; the
module itself imports none of it.
"""

from __future__ import annotations

import importlib.util
import shutil
import sys
import tempfile
from collections.abc import Iterator
from pathlib import Path
from types import ModuleType

import pytest
from refclient_support import CALLER, MODULE_PATH, REPO_ROOT

if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from tests.acceptance.d1.support import Core, require_core_build  # noqa: E402
from tests.fake_core import FakeCore  # noqa: E402

#: The stub harness only: no sandbox, no model, nothing of the operator's (as the D1 mock stage).
HERMETIC = {
    "stub": True,
    "dockerBin": "/nonexistent/docker",
    "openshellBin": "/nonexistent/openshell",
}


if str(MODULE_PATH.parent) not in sys.path:  # the second cited file sits beside the first
    sys.path.insert(0, str(MODULE_PATH.parent))


def load_module() -> ModuleType:
    spec = importlib.util.spec_from_file_location("control_client_under_test", MODULE_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # dataclasses look the module up by name
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="session")
def cc() -> ModuleType:
    """The reference client module."""
    return load_module()


@pytest.fixture(scope="session")
def ce() -> ModuleType:
    """The event-follow module, cited together with the client."""
    import control_events

    return control_events


@pytest.fixture
def fake() -> Iterator[FakeCore]:
    """A fake core serving the contract's fixtures on a short temporary socket."""
    directory = Path(tempfile.mkdtemp(prefix="rc-"))
    core = FakeCore(directory / "core.sock")
    try:
        yield core
    finally:
        core.close()
        shutil.rmtree(directory, ignore_errors=True)


@pytest.fixture
def client(cc: ModuleType, fake: FakeCore):
    """A client of the fake core with a short timeout and no pause between attempts."""
    return cc.ControlClient(CALLER, path=str(fake.socket_path), timeout=0.3, pause=0.0)


@pytest.fixture
def real_core() -> Iterator[Core]:
    """A real core daemon with the stub harness on its own temporary socket."""
    require_core_build()
    instance = Core(["stub"], HERMETIC)
    try:
        instance.start()
        yield instance
    finally:
        instance.close()


@pytest.fixture
def real_client(cc: ModuleType, real_core: Core):
    """A client of the real core."""
    return cc.ControlClient(CALLER, path=str(real_core.socket), timeout=10.0)
