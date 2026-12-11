"""D4 acceptance: the step waits on the run's terminal state without owning the session (c18).

The node object is stopped while the run is active and the run goes on in the core; a new node
over the same store delivers the result once. An operator's cancel of the workflow's run, made
with the real CLI and without the token, fails the step with the run's ``cancelled`` state.
"""

from __future__ import annotations

import time

from tests.acceptance.d1.support import record
from tests.acceptance.d4.world import (
    HISTORY,
    LONG_FILES,
    RECORDS,
    RUN_ID,
    STATE,
    STATUS,
    WORK,
    World,
    delivered,
    events_of,
)

RUNNING, CANCELLED = "running", "cancelled"
CONTROL = "run.control"


def test_a_stopped_node_leaves_the_run_running_and_a_new_node_delivers_it_once(
    world: World,
) -> None:
    world.setup_rules()
    run_id = world.begin(f"files: {LONG_FILES}")[RUN_ID]
    agent_run = world.wait_record(run_id)
    world.wait_running(agent_run)

    # the run id is on the waiting step through culture-rules' read model, before the run ends
    waiting = world.show(run_id)
    assert waiting[WORK][STATUS] == "waiting"
    assert waiting["view_work"]["agent_run"]["agent_run_id"] == agent_run
    assert world.core.show(agent_run)["terminal"] is False

    world.rules.call("stop_node")
    time.sleep(1.0)
    assert world.core.show(agent_run)[STATE] == RUNNING  # no node, and the run goes on
    world.rules.call("new_node")

    done = world.wait_workflow(run_id, 90)
    assert done[STATUS] == "succeeded"
    assert done[WORK]["outputs"][RUN_ID] == agent_run
    assert delivered(done[HISTORY]) == 1
    controls = [e for e in world.core.events(agent_run) if e["kind"] == CONTROL]
    assert controls == []  # culture-rules never steered, answered or cancelled the run
    record("mock.d4.node_stopped", run=agent_run, step_events=events_of(done[HISTORY]))


def test_an_operators_cancel_without_the_token_fails_the_step_as_cancelled(world: World) -> None:
    world.setup_rules()
    run_id = world.begin("hang")[RUN_ID]
    agent_run = world.wait_record(run_id)
    world.wait_running(agent_run)

    ran = world.core.cli("runs", "cancel", agent_run, "--without-token", "--json")
    assert ran.rc == 0, ran.err
    done = world.wait_workflow(run_id, 60)
    assert world.core.show(agent_run)[STATE] == CANCELLED
    work = done[WORK]
    assert work[STATUS] == "failed"
    assert CANCELLED in str(work.get("error"))
    (rec,) = done[RECORDS]
    assert rec["terminal_state"] == CANCELLED
    assert done[STATUS] == "failed"
    assert world.rules.token_files() == []
    record("mock.d4.operator_cancel", run=agent_run, error=work.get("error"))
