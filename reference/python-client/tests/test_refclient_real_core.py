"""The client against the built core with the stub harness (the D1 mock stage's setup)."""

from __future__ import annotations

import subprocess  # nosec B404 - the tests run git on their own temporary repositories
import time

import pytest
from refclient_support import CALLER

from tests.acceptance.d1.support import AGENT, Core

TERMINAL = {"succeeded", "failed", "cancelled", "timed_out", "unanswered", "unknown"}
FILES = "files: hello.txt"
HANG = "hang"


def submit(client, core: Core, task: str, **extra):
    repo = core.add_repo()
    return client.submit(AGENT, "stub", str(repo), task, **extra), repo


def git(repo, *args: str) -> str:
    done = subprocess.run(  # nosec B603 B607
        ["git", "-c", "user.name=t", "-c", "user.email=t@t.invalid", *args],
        cwd=repo,
        capture_output=True,
        text=True,
        check=True,
    )
    return done.stdout.strip()


def wait_for_state(client, run_id: str, states: set[str], seconds: float = 20.0) -> dict:
    deadline = time.monotonic() + seconds
    while True:
        run = client.show(run_id)
        if run["state"] in states or time.monotonic() > deadline:
            return run
        time.sleep(0.1)


def test_submit_show_and_result_of_a_finished_run(real_client, real_core) -> None:
    done, _ = submit(real_client, real_core, FILES, idempotency_key="real-1")
    assert done.run["state"] == "queued"
    assert done.run_token is not None
    assert wait_for_state(real_client, done.run["id"], TERMINAL)["state"] == "succeeded"
    result = real_client.result(done.run["id"])
    assert result["state"] == "succeeded"
    assert result["branch"] == f"runs/{done.run['id']}"


def test_the_core_records_the_caller_and_the_caller_reference(real_client, real_core) -> None:
    ref = {"scheme": "culture-rules", "values": {"workflow": "w-1"}}
    done, _ = submit(real_client, real_core, HANG, caller_ref=ref)
    shown = real_client.show(done.run["id"])
    assert shown["caller_ref"] == ref
    assert shown["owner"] == CALLER
    real_client.cancel(done.run["id"], without_token=True)


def test_cancel_with_the_token(real_client, real_core) -> None:
    done, _ = submit(real_client, real_core, HANG)
    wait_for_state(real_client, done.run["id"], {"running"})
    accepted = real_client.cancel(done.run["id"], run_token=done.run_token, reason="not needed")
    assert accepted["action"]["run_id"] == done.run["id"]
    assert wait_for_state(real_client, done.run["id"], TERMINAL)["state"] == "cancelled"


def test_cancel_without_the_token_on_the_cores_own_socket(real_client, real_core) -> None:
    done, _ = submit(real_client, real_core, HANG)
    wait_for_state(real_client, done.run["id"], {"running"})
    real_client.cancel(done.run["id"], without_token=True)
    assert wait_for_state(real_client, done.run["id"], TERMINAL)["state"] == "cancelled"


def test_cancel_with_a_wrong_token_is_denied(cc, real_client, real_core) -> None:
    done, _ = submit(real_client, real_core, HANG)
    wrong = "A" * 43
    with pytest.raises(cc.CoreRefused) as caught:
        real_client.cancel(done.run["id"], run_token=wrong)
    assert caught.value.code == "denied"
    assert wrong not in str(caught.value)
    real_client.cancel(done.run["id"], without_token=True)


def test_a_run_the_core_does_not_know_is_not_found(cc, real_client) -> None:
    with pytest.raises(cc.CoreRefused) as caught:
        real_client.show(f"{AGENT}.run.01JDQ5V7M2K8X9Y0Z1A2B3C4D5")
    assert caught.value.code == "not_found"


def test_a_repository_the_allow_list_does_not_name_is_denied(cc, real_client, real_core) -> None:
    real_core.add_repo()
    with pytest.raises(cc.CoreRefused) as caught:
        real_client.submit(AGENT, "stub", "/nowhere/else", FILES)
    assert caught.value.code in {"denied", "invalid"}


def test_the_same_key_twice_makes_one_run_and_no_second_token(real_client, real_core) -> None:
    first, repo = submit(real_client, real_core, HANG, idempotency_key="real-2")
    again = real_client.submit(AGENT, "stub", str(repo), HANG, idempotency_key="real-2")
    assert again.run["id"] == first.run["id"]
    assert again.run_token is None
    real_client.cancel(first.run["id"], without_token=True)


def test_the_same_key_with_another_task_is_a_conflict(cc, real_client, real_core) -> None:
    first, repo = submit(real_client, real_core, HANG, idempotency_key="real-3")
    with pytest.raises(cc.CoreRefused) as caught:
        real_client.submit(AGENT, "stub", str(repo), FILES, idempotency_key="real-3")
    assert caught.value.code == "conflict"
    real_client.cancel(first.run["id"], without_token=True)


def test_a_core_of_another_major_is_refused_before_any_request(cc, real_core) -> None:
    other = cc.ControlClient(CALLER, path=str(real_core.socket))
    cc.CONTRACT_VERSION, kept = "5.0", cc.CONTRACT_VERSION
    try:
        with pytest.raises(cc.IncompatibleVersion) as caught:
            other.connect()
    finally:
        cc.CONTRACT_VERSION = kept
    assert caught.value.client_version == "5.0"


def test_a_stopped_core_is_unavailable_not_refused(cc, real_client, real_core) -> None:
    real_core.proc.terminate()
    real_core.proc.wait(10)
    with pytest.raises(cc.CoreUnavailable):
        real_client.show(f"{AGENT}.run.01JDQ5V7M2K8X9Y0Z1A2B3C4D5")


# -- what needs the core's tasks t2 and t3 (shapes are in the contract; behaviour is not yet) --


def test_a_run_starts_from_the_base_commit_named(real_client, real_core) -> None:
    repo = real_core.add_repo()
    first = git(repo, "rev-parse", "HEAD")
    (repo / "later.txt").write_text("a later commit\n")
    git(repo, "add", "later.txt")
    git(repo, "commit", "-q", "-m", "two")
    done = real_client.submit(AGENT, "stub", str(repo), FILES, base_commit=first)
    assert done.run["base_commit"] == first


def test_a_base_commit_the_repository_lacks_is_invalid_at_that_field(
    cc, real_client, real_core
) -> None:
    repo = real_core.add_repo()
    with pytest.raises(cc.CoreRefused) as caught:
        real_client.submit(AGENT, "stub", str(repo), FILES, base_commit="0" * 40)
    assert caught.value.detail["field"] == "/base_commit"


def test_the_result_of_a_run_that_wrote_text_has_a_final_message(real_client, real_core) -> None:
    done, _ = submit(real_client, real_core, FILES)
    wait_for_state(real_client, done.run["id"], TERMINAL)
    final = real_client.result(done.run["id"]).get("final_message")
    assert isinstance(final, str)
    assert final != ""


# -- steer, answer, list and the event read against the real core (D5) -------------------------

ASK = "ask: which name?\nfiles: named.txt"
STEERED = "files: late.txt"


def wait_for_question(client, run_id: str, seconds: float = 20.0) -> dict:
    deadline = time.monotonic() + seconds
    while True:
        pending = client.show(run_id).get("pending_questions") or []
        if pending or time.monotonic() > deadline:
            return pending[0]
        time.sleep(0.1)


def test_steer_with_the_token_is_accepted_and_a_repeated_key_takes_effect_once(
    real_client, real_core
) -> None:
    done, _ = submit(real_client, real_core, HANG)
    wait_for_state(real_client, done.run["id"], {"running"})
    first = real_client.steer(
        done.run["id"], STEERED, run_token=done.run_token, idempotency_key="steer-1"
    )
    again = real_client.steer(
        done.run["id"], STEERED, run_token=done.run_token, idempotency_key="steer-1"
    )
    assert first["action"]["kind"] == "steer"
    assert again["replayed"] is True
    assert again["action"]["id"] == first["action"]["id"]
    real_client.cancel(done.run["id"], without_token=True)


def test_steer_with_a_wrong_token_is_denied_with_the_cores_code(cc, real_client, real_core) -> None:
    done, _ = submit(real_client, real_core, HANG)
    wrong = "B" * 43
    with pytest.raises(cc.CoreRefused) as caught:
        real_client.steer(done.run["id"], "x", run_token=wrong)
    assert caught.value.code == "denied"
    assert wrong not in str(caught.value)
    real_client.cancel(done.run["id"], without_token=True)


def test_answer_a_question_of_the_stub_and_the_run_succeeds(real_client, real_core) -> None:
    done, _ = submit(real_client, real_core, ASK)
    asked = wait_for_question(real_client, done.run["id"])
    accepted = real_client.answer(
        done.run["id"], asked["id"], run_token=done.run_token, answer="blue"
    )
    assert accepted["action"]["kind"] == "answer"
    assert wait_for_state(real_client, done.run["id"], TERMINAL)["state"] == "succeeded"


def test_a_second_answer_to_the_same_question_is_a_conflict(cc, real_client, real_core) -> None:
    done, _ = submit(real_client, real_core, ASK)
    asked = wait_for_question(real_client, done.run["id"])
    real_client.answer(
        done.run["id"], asked["id"], run_token=done.run_token, answer="blue", idempotency_key="a-9"
    )
    with pytest.raises(cc.CoreRefused) as caught:
        real_client.answer(
            done.run["id"],
            asked["id"],
            run_token=done.run_token,
            answer="blue",
            idempotency_key="a-9",
        )
    assert caught.value.code in {"conflict", "invalid"}


def test_list_runs_names_the_run_and_filters(real_client, real_core) -> None:
    done, _ = submit(real_client, real_core, FILES)
    wait_for_state(real_client, done.run["id"], TERMINAL)
    listed = real_client.list_runs(state="succeeded", agent_id=AGENT, limit=10)
    assert done.run["id"] in [run["id"] for run in listed["runs"]]
    assert real_client.list_runs(state="cancelled")["runs"] == []


def test_the_events_after_a_cursor_resume_from_the_last_one(ce, real_client, real_core) -> None:
    done, _ = submit(real_client, real_core, FILES)
    wait_for_state(real_client, done.run["id"], TERMINAL)
    everything = list(ce.follow_events(real_client, done.run["id"], poll=0.05))
    cursors = [e["cursor"] for e in everything]
    assert cursors == list(range(1, len(everything) + 1))
    assert everything[-1]["data"]["to"] == "succeeded"
    middle = cursors[len(cursors) // 2]
    rest = list(ce.follow_events(real_client, done.run["id"], after=middle, limit=2, poll=0.05))
    assert [e["cursor"] for e in rest] == cursors[middle:]
    page = real_client.read_events(done.run["id"], after=middle, limit=1)
    assert [e["cursor"] for e in page["events"]] == [middle + 1]


def test_the_follow_of_a_live_run_ends_when_the_run_is_cancelled(
    ce, real_client, real_core
) -> None:
    done, _ = submit(real_client, real_core, HANG)
    wait_for_state(real_client, done.run["id"], {"running"})
    real_client.cancel(done.run["id"], run_token=done.run_token)
    events = list(ce.follow_events(real_client, done.run["id"], poll=0.05))
    assert events[-1]["data"]["to"] == "cancelled"
