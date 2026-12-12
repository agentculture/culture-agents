"""steer, answer, list_runs and the event read against the contract's fixtures (a fake core)."""

from __future__ import annotations

import pytest
from refclient_support import CALLER

from tests import contract_support as cs
from tests.fake_core import RUN_ID, error_body, fixture

STEER_ROUTE = f"/v1/runs/{RUN_ID}/steer"
ANSWER_ROUTE = f"/v1/runs/{RUN_ID}/answer"
EVENTS_ROUTE = f"/v1/runs/{RUN_ID}/events"
QUESTION = "thor-culture-agents.qst.01JDQ5X0000000000000000001"
TOKEN = "-".join(["tok"] * 11)[:43]  # built at run time; never a literal credential
VALIDATORS = {}


def assert_valid(target: str, payload) -> None:
    if target not in VALIDATORS:
        VALIDATORS[target] = cs.validator_for(target)
    assert [e.message for e in VALIDATORS[target].iter_errors(payload)] == []


# -- steer ------------------------------------------------------------------------------------


def test_steer_sends_a_valid_request_with_the_token_and_a_key(client, fake) -> None:
    done = client.steer(RUN_ID, "write the file", run_token=TOKEN)
    body = fake.seen("POST", STEER_ROUTE)[0]["body"]
    assert_valid("control-action.json#/$defs/steer_request", body)
    assert body["run_token"] == TOKEN
    assert body["idempotency_key"].startswith("ref-")
    assert body["caller"] == CALLER
    assert done["action"]["kind"] == "steer"


def test_steer_matches_the_contracts_minimal_fixture(client, fake) -> None:
    sample = fixture("control-action", "steer_request.minimal")
    client.steer(RUN_ID, sample["message"], run_token=sample["run_token"])
    body = fake.seen("POST", STEER_ROUTE)[0]["body"]
    assert {k: v for k, v in body.items() if k != "idempotency_key"} == sample


def test_steer_refuses_a_missing_token_and_sends_nothing(client, fake) -> None:
    with pytest.raises(ValueError, match="run_token"):
        client.steer(RUN_ID, "x", run_token="")
    assert fake.seen("POST", STEER_ROUTE) == []


def test_steer_refuses_an_empty_key_and_sends_nothing(client, fake) -> None:
    with pytest.raises(ValueError, match="idempotency_key"):
        client.steer(RUN_ID, "x", run_token=TOKEN, idempotency_key="")
    assert fake.seen("POST", STEER_ROUTE) == []


def test_a_lost_steer_answer_is_retried_with_the_same_key(client, fake) -> None:
    fake.post_stalls = [0.8]
    client.steer(RUN_ID, "x", run_token=TOKEN, idempotency_key="s-1")
    posts = fake.seen("POST", STEER_ROUTE)
    assert posts[0]["body"] == posts[1]["body"]
    assert fake.effects(STEER_ROUTE) == 1


def test_a_replayed_steer_is_returned_as_the_core_sent_it(client, fake) -> None:
    fake.respond(
        "POST /v1/runs/{id}/steer",
        202,
        fixture("control-action", "accepted_response.replayed-steer"),
    )
    assert client.steer(RUN_ID, "x", run_token=TOKEN)["replayed"] is True


def test_a_steer_refusal_carries_the_cores_code(cc, client, fake) -> None:
    fake.respond("POST /v1/runs/{id}/steer", 403, error_body("root.denied"))
    with pytest.raises(cc.CoreRefused) as caught:
        client.steer(RUN_ID, "x", run_token=TOKEN)
    assert caught.value.code == "denied"
    assert TOKEN not in str(caught.value)


# -- answer -----------------------------------------------------------------------------------


def test_answer_with_a_choice_matches_the_contracts_fixture(client, fake) -> None:
    sample = fixture("control-action", "answer_request.choice")
    client.answer(
        RUN_ID,
        sample["question_id"],
        run_token=sample["run_token"],
        choice_ids=sample["choice_ids"],
        idempotency_key=sample["idempotency_key"],
    )
    body = fake.seen("POST", ANSWER_ROUTE)[0]["body"]
    assert body == sample
    assert_valid("control-action.json#/$defs/answer_request", body)


def test_answer_with_text_and_a_decision_sends_only_what_is_given(client, fake) -> None:
    client.answer(RUN_ID, QUESTION, run_token=TOKEN, answer="blue")
    client.answer(RUN_ID, QUESTION, run_token=TOKEN, decision="deny", answer="no")
    first, second = (p["body"] for p in fake.seen("POST", ANSWER_ROUTE))
    assert "choice_ids" not in first
    assert "decision" not in first
    assert second["decision"] == "deny"
    assert_valid("control-action.json#/$defs/answer_request", second)


def test_answer_needs_something_to_answer_with(client, fake) -> None:
    with pytest.raises(ValueError, match="answer"):
        client.answer(RUN_ID, QUESTION, run_token=TOKEN)
    assert fake.seen("POST", ANSWER_ROUTE) == []


def test_answer_refuses_a_missing_token_and_sends_nothing(client, fake) -> None:
    with pytest.raises(ValueError, match="run_token"):
        client.answer(RUN_ID, QUESTION, run_token="", answer="x")
    assert fake.seen("POST", ANSWER_ROUTE) == []


def test_a_lost_answer_answer_is_retried_with_the_same_key(client, fake) -> None:
    fake.post_stalls = [0.8]
    client.answer(RUN_ID, QUESTION, run_token=TOKEN, answer="x", idempotency_key="a-1")
    keys = [p["body"]["idempotency_key"] for p in fake.seen("POST", ANSWER_ROUTE)]
    assert keys == ["a-1", "a-1"]


def test_an_answer_the_question_already_has_is_a_conflict_with_the_core_code(
    cc, client, fake
) -> None:
    fake.respond(
        "POST /v1/runs/{id}/answer", 409, error_body("root.conflict-question-already-answered")
    )
    with pytest.raises(cc.CoreRefused) as caught:
        client.answer(RUN_ID, QUESTION, run_token=TOKEN, answer="x")
    assert caught.value.code == "conflict"
    assert len(fake.seen("POST", ANSWER_ROUTE)) == 1


def test_an_unsupported_answer_is_refused_with_the_cores_code(cc, client, fake) -> None:
    fake.respond("POST /v1/runs/{id}/answer", 501, error_body("root.unsupported"))
    with pytest.raises(cc.CoreRefused) as caught:
        client.answer(RUN_ID, QUESTION, run_token=TOKEN, answer="x")
    assert caught.value.code == "unsupported"


# -- list -------------------------------------------------------------------------------------


def test_list_runs_returns_the_contracts_run_list(client, fake) -> None:
    listed = client.list_runs()
    assert_valid("run.json#/$defs/run_list", listed)
    assert len(listed["runs"]) == 2
    assert fake.seen("GET", "/v1/runs")[0]["query"] == {}


def test_list_runs_sends_the_filters_it_is_given(client, fake) -> None:
    client.list_runs(state="running", agent_id="thor-culture-agents", limit=5)
    assert fake.seen("GET", "/v1/runs")[0]["query"] == {
        "state": "running",
        "agent_id": "thor-culture-agents",
        "limit": "5",
    }


def test_list_runs_refusal_carries_the_cores_code(cc, client, fake) -> None:
    fake.respond("GET /v1/runs", 400, error_body("root.invalid-with-field"))
    with pytest.raises(cc.CoreRefused) as caught:
        client.list_runs(limit=9999)
    assert caught.value.code == "invalid"


# -- the event read ---------------------------------------------------------------------------


def test_read_events_returns_the_page_after_a_cursor(client, fake) -> None:
    fake.page_events = True
    page = client.read_events(RUN_ID, after=2, limit=3)
    assert_valid("event.json#/$defs/event_page", page)
    assert [e["cursor"] for e in page["events"]] == [3, 4, 5]
    assert page["more"] is True
    assert fake.seen("GET", EVENTS_ROUTE)[0]["query"] == {"after": "2", "limit": "3"}


def test_read_events_past_the_end_is_empty(client, fake) -> None:
    fake.page_events = True
    page = client.read_events(RUN_ID, after=999)
    assert page["events"] == []
    assert page["more"] is False


def test_read_events_refusal_carries_the_cores_code(cc, client, fake) -> None:
    fake.respond("GET /v1/runs/{id}/events", 404, error_body("root.not-found"))
    with pytest.raises(cc.CoreRefused) as caught:
        client.read_events(RUN_ID)
    assert caught.value.code == "not_found"


def test_the_pages_fixture_is_what_the_client_returns(client, fake) -> None:
    assert client.read_events(RUN_ID) == fixture("event", "event_page.first-page")
