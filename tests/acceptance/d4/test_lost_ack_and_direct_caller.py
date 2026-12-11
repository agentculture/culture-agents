"""D4 acceptance: a lost acknowledgement, and a direct caller beside the workflow (c18).

The lost acknowledgement is cut at the socket (``answer_cut.py``): the core receives and acts
on every submit, and the answers the test chooses never reach culture-rules' actor.
"""

from __future__ import annotations

from tests.acceptance.d1.support import AGENT, record
from tests.acceptance.d4.answer_cut import AnswerCut
from tests.acceptance.d4.world import (
    AGENT_RUN_ID,
    DIRECT_CALLER,
    HISTORY,
    OUTPUTS,
    RECORDS,
    RULES_CALLER,
    RUN_ID,
    STATE,
    STATUS,
    WORK,
    World,
    delivered,
    events_of,
)

SUCCEEDED, CANCELLED, RUNNING = "succeeded", "cancelled", "running"
HANG = "hang"
EVERY_SUBMIT = 1000


def test_a_lost_acknowledgement_retried_with_the_same_key_gives_one_run_and_one_advance(
    world: World,
) -> None:
    cut = AnswerCut(world.core.root / "cut.sock", world.core.socket)
    try:
        world.setup_rules(cut.path)
        cut.cut_submits = EVERY_SUBMIT  # every keyed try of the first invoke loses its answer
        run_id = world.begin("files: acked.txt")[RUN_ID]
        cut.cut_submits = 0
        first = world.show(run_id)
        assert cut.answers_cut >= 1
        (rec,) = first[RECORDS]
        assert rec[AGENT_RUN_ID] is None  # the actor heard nothing back
        in_core = world.runs_for(run_id)
        assert len(in_core) == 1  # yet the core made the run

        done = world.wait_workflow(run_id, 90)  # the executor asks again after its back-off
    finally:
        cut.close()
    assert done[STATUS] == SUCCEEDED
    (rec,) = done[RECORDS]  # one record: the same attempt was repeated, not a new one
    assert rec["attempt"] == 1
    runs = world.runs_for(run_id)
    assert len(runs) == 1
    assert runs[0]["id"] == in_core[0]["id"]
    assert rec[AGENT_RUN_ID] == runs[0]["id"]
    assert done[WORK][OUTPUTS][RUN_ID] == runs[0]["id"]
    assert delivered(done[HISTORY]) == 1
    assert cut.submits_seen == cut.answers_cut + 1
    assert world.rules.token_files() == []  # the replay carried no token: none was kept
    record(
        "mock.d4.lost_ack",
        answers_cut=cut.answers_cut,
        submits_seen=cut.submits_seen,
        core_runs=len(runs),
        deliveries=delivered(done[HISTORY]),
        step_events=events_of(done[HISTORY]),
    )
    print(f"answers cut {cut.answers_cut}, submits {cut.submits_seen}, core runs {len(runs)}")


def test_a_direct_caller_beside_the_workflow_keeps_its_own_run(world: World) -> None:
    world.setup_rules()
    client = world.direct_client()
    direct = client.submit(AGENT, "stub", str(world.checkout), HANG)
    direct_id = direct.run["id"]
    world.wait_running(direct_id)

    ended = world.begin("files: beside.txt")[RUN_ID]
    finished = world.wait_workflow(ended)
    assert finished[STATUS] == SUCCEEDED
    first_agent_run = finished[WORK][OUTPUTS][RUN_ID]
    assert world.core.show(direct_id)[STATE] == RUNNING  # the step's end left it alone

    held = world.begin(HANG)[RUN_ID]
    held_agent_run = world.wait_record(held)
    held_token = world.rules.read_token(held_agent_run)
    world.wait_running(held_agent_run)
    ids = {ended, held, WORK, first_agent_run, held_agent_run, direct_id}
    assert len(ids) == 6

    world.rules.call("cancel_workflow", run_id=held)
    world.cycle_until("the held step's run to be cancelled", lambda: _record(world, held))
    assert world.wait_core_state(held_agent_run, {CANCELLED})[STATE] == CANCELLED
    assert world.core.show(direct_id)[STATE] == RUNNING  # the cancel stage left it alone
    rec = _record(world, held)
    assert rec["cancel_without_token"] is False  # cancelled with the token the actor kept

    assert world.core.show(direct_id)["owner"] == DIRECT_CALLER
    assert world.core.show(held_agent_run)["owner"] == RULES_CALLER
    assert world.core.show(direct_id).get("caller_ref") is None
    world.cycle_until("the held run's token file to go", lambda: not world.rules.token_files())
    assert world.secrets_seen([held_token, direct.run_token]) == []

    client.cancel(direct_id, run_token=direct.run_token, reason="d4 acceptance")
    assert world.core.wait_terminal(direct_id, 30)[STATE] == CANCELLED
    record(
        "mock.d4.direct_caller",
        workflow_runs=[ended, held],
        agent_runs=[first_agent_run, held_agent_run],
        direct_run=direct_id,
    )


def _record(world: World, run_id: str) -> dict | None:
    """The agent step's record once its cancel was sent, else None."""
    (rec,) = world.show(run_id)[RECORDS]
    return rec if rec.get("cancel_sent_at") else None
