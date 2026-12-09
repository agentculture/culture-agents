"""Fixtures: a real core with the stub harness, a checkout of a bare remote, culture-rules' code.

The culture-rules checkout is looked for first, so a run with no checkout (CI) reads NOT
VERIFIED before anything is started.
"""

from __future__ import annotations

from collections.abc import Iterator

import pytest

from tests.acceptance.d1.support import Core, require_core_build
from tests.acceptance.d2.conftest import HERMETIC
from tests.acceptance.d4.rules import rules_checkout
from tests.acceptance.d4.world import World


@pytest.fixture
def world() -> Iterator[World]:
    """The core, the remote and checkout, and an un-set-up culture-rules driver."""
    checkout = rules_checkout()
    require_core_build()
    core = Core(["stub"], HERMETIC)
    built: World | None = None
    try:
        core.start()
        built = World(core, checkout)
        yield built
    finally:
        if built is not None:
            built.close()
        core.close()
