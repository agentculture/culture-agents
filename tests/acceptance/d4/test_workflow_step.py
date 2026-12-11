"""D4 acceptance: a culture-rules workflow step runs as a culture-agents run (c18, h12).

A stored ``agent`` actor document with the run-agent params, the real router and factory, a
real workflow run with one agent step, and real node cycles until the step ends, against the
built core with the stub harness.
"""

from __future__ import annotations

from tests.acceptance.d1.support import AGENT, record
from tests.acceptance.d4.world import (
    AGENT_RUN_ID,
    BRANCH,
    COMMITS,
    HISTORY,
    OUTPUTS,
    RECORDS,
    RULES_CALLER,
    RUN_ID,
    RUNS_PREFIX,
    STATE,
    STATUS,
    WORK,
    World,
    delivered,
)

SUCCEEDED = "succeeded"
HELLO = "files: hello.txt"
BASE_COMMIT = "base_commit"
FINAL = "final_message"


def test_a_workflow_step_resumes_with_the_runs_id_state_message_branch_and_commits(
    world: World,
) -> None:
    world.setup_rules()
    base = world.head()
    started = world.begin(HELLO, base)
    assert started["cycle"]["errors"] == []
    run_id = started[RUN_ID]
    (rec,) = world.show(run_id)[RECORDS]
    agent_run = rec[AGENT_RUN_ID]
    assert agent_run
    kept = world.rules.read_token(agent_run)  # the actor's copy; held here, never printed

    done = world.wait_workflow(run_id)
    assert done["errors"] == []
    assert done[STATUS] == SUCCEEDED
    work = done[WORK]
    assert work[STATUS] == SUCCEEDED
    out = work[OUTPUTS]
    assert out[RUN_ID] == agent_run
    assert out[STATE] == SUCCEEDED
    result = world.core.ok("runs", "result", agent_run)
    assert out[FINAL] == result[FINAL]
    assert out[FINAL].startswith("stub wrote 1 file(s)")
    assert out[BRANCH] == f"{RUNS_PREFIX}{agent_run}"
    assert out[COMMITS] == world.branch_commits(out[BRANCH], base)
    assert len(out[COMMITS]) == 1
    assert delivered(done[HISTORY]) == 1

    shown = world.core.show(agent_run)
    assert shown[BASE_COMMIT] == base
    assert shown["owner"] == RULES_CALLER
    ref = shown["caller_ref"]
    assert ref["scheme"] == "culture-rules"
    assert ref["values"]["workflow_run"] == run_id
    assert ref["values"]["step"] == WORK

    # the token: kept only while the run was active; nowhere in the store or the logs
    assert world.rules.token_files() == []
    assert world.secrets_seen([kept]) == []
    assert agent_run in world.dump()  # the search reads the real store

    branches = world.run_branches()
    assert out[BRANCH] in branches
    assert world.branches_listed() == sorted(branches)
    record("mock.d4.workflow_step", run=agent_run, branches=branches, outputs=out)
    print(f"runs branches left in the checkout: {branches}")


def test_a_branch_moved_after_the_submit_still_runs_the_named_commit(world: World) -> None:
    world.setup_rules()
    remote_before = world.remote_refs()
    named = world.head()
    run_id = world.begin("files: moved.txt", named)[RUN_ID]
    agent_run = world.wait_record(run_id)
    moved = world.commit_on_main("later.txt")  # main moves after the submit

    done = world.wait_workflow(run_id)
    assert done[STATUS] == SUCCEEDED
    out = done[WORK][OUTPUTS]
    assert world.core.show(agent_run)[BASE_COMMIT] == named
    assert world.parent_of(out[COMMITS][0]) == named
    assert not world.is_ancestor(moved, out[BRANCH])

    # the step names an older commit while main is already ahead: the run still starts there
    older_run = world.begin("files: older.txt", named)[RUN_ID]
    older = world.wait_workflow(older_run)
    assert older[STATUS] == SUCCEEDED
    older_out = older[WORK][OUTPUTS]
    assert world.core.show(older_out[RUN_ID])[BASE_COMMIT] == named
    assert world.parent_of(older_out[COMMITS][0]) == named

    # a local submit with no base commit takes HEAD, as in 4.1 (a caller that is not culture-rules)
    direct = world.direct_client().submit(AGENT, "stub", str(world.checkout), "files: d.txt")
    assert direct.run[BASE_COMMIT] == moved
    finished = world.core.wait_terminal(direct.run["id"], 30)
    assert finished[STATE] == SUCCEEDED

    remote_after = world.remote_refs()
    assert remote_after == remote_before
    branches = world.run_branches()
    assert len(branches) == 3
    assert world.branches_listed() == sorted(branches)
    record(
        "mock.d4.moved_branch",
        named=named,
        moved=moved,
        remote_refs=remote_after.splitlines(),
        branches=branches,
    )
    print(f"remote refs before and after: {remote_after.splitlines()}; branches: {branches}")
