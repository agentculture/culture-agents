"""D3 acceptance, mock stage: stopping the chat server leaves runs to finish (stub harness).

A real core, a real culture-chat node and the run bridge run on one host. Runs are submitted
through the bridge, so it holds their tokens and serves them. The node is then stopped (SIGTERM,
and SIGKILL in a second case). Steer, cancel and answer must still be accepted, the runs must reach
their terminal states, and the runs' event logs must show no state change the stop caused.
"""

from __future__ import annotations

import signal
import time
from collections.abc import Iterator

import pytest

from tests.acceptance.d1.support import AGENT, Core, record, require_core_build, states
from tests.acceptance.d2.conftest import HERMETIC
from tests.acceptance.d3.chat import Chat, chat_executable

GRACE = 2.0  # seconds the stopped node is given to (wrongly) change a run


@pytest.fixture
def rig() -> Iterator[tuple[Core, Chat]]:
    """A core and a chat node on one host; the core's own environment names the chat socket.

    Giving the core (and so its workers) the chat socket is the hostile case: anything in the core
    that wanted the chat connection would find it.
    """
    exe = chat_executable()
    require_core_build()
    core = Core(["stub"], HERMETIC)
    chat = Chat(core, exe)
    core.env.update(chat.chat_env())
    try:
        core.start()
        chat.start()
        yield core, chat
    finally:
        chat.close()
        core.close()


def _controls(core: Core, run_id: str) -> list[str]:
    return [e["kind"] for e in core.events(run_id) if e["kind"] == "run.control"]


@pytest.mark.parametrize("sig", [signal.SIGTERM, signal.SIGKILL], ids=["sigterm", "sigkill"])
def test_stopping_the_chat_server_leaves_the_runs_to_finish_and_control_accepted(
    rig: tuple[Core, Chat], sig: signal.Signals
) -> None:
    core, chat = rig
    repo = core.add_repo()
    held = chat.submit(repo, AGENT, "hang")
    asking = chat.submit(repo, AGENT, "ask: which colour?\nfiles: named.txt")
    for run_id in (held, asking):
        core.wait_run(run_id, lambda r: r["state"] == "running", "running", 10)
    chat.wait_post(asking, "question")  # the bridge is attached and talking to the node
    asked = core.wait_run(asking, lambda r: bool(r.get("pending_questions")), "asking", 10)
    question = asked["pending_questions"][0]["id"]
    workers = {core.show(r)["worker_pid"] for r in (held, asking)}
    before = {r: states(core.events(r)) for r in (held, asking)}

    chat.stop_node(sig)
    time.sleep(GRACE)
    bridge_exit = chat.bridge_exit()  # the bridge may exit or retry; the runs must not care
    after = {r: states(core.events(r)) for r in (held, asking)}
    assert after == before, "stopping the chat server changed no state of any run"
    assert workers <= set(core.worker_pids()), "both workers are still alive"
    for run_id in (held, asking):
        shown = core.show(run_id)
        assert shown["state"] == "running"
        assert not shown["terminal"]

    steer = core.ok("runs", "steer", held, "still there without chat?")
    assert steer["action"]["outcome"] == "accepted"
    cancel = core.ok("runs", "cancel", held, "--reason", "acceptance")
    assert cancel["action"]["outcome"] == "accepted"
    assert core.wait_terminal(held, 15)["state"] == "cancelled"

    answer = core.ok("runs", "answer", asking, "--question", question, "--answer", "blue")
    assert answer["action"]["outcome"] == "accepted"
    assert core.wait_terminal(asking, 20)["state"] == "succeeded"

    assert states(core.events(asking)) == before[asking] + ["succeeded"]
    assert set(states(core.events(held))) - set(before[held]) <= {"cancelling", "cancelled"}
    assert _controls(core, asking) == [], "nothing but our answer touched the asking run"
    record("mock.d3.chat_stop", signal=signal.Signals(sig).name, bridge_exit=bridge_exit)
