"""The client against the contract's fixtures: what it sends and how it reads answers."""

from __future__ import annotations

import threading
import time

import pytest
from refclient_support import CALLER

from tests import contract_support as cs
from tests.fake_core import RUN_ID, fixture

REPO = "/srv/repos/demo"
BASE = "3f786850e387550fdab836ed7e6dc881de23001b"
REF = {"scheme": "culture-rules", "values": {"workflow": "w-1", "step": "s-2"}}
VALIDATORS = {}


def assert_valid(target: str, payload) -> None:
    if target not in VALIDATORS:
        VALIDATORS[target] = cs.validator_for(target)
    errors = [e.message for e in VALIDATORS[target].iter_errors(payload)]
    assert errors == []


def submit(client, **extra):
    return client.submit("thor-culture-agents", "claude-code", REPO, "do the thing", **extra)


# -- connect and the version check ------------------------------------------------------------


def test_connect_sends_the_version_header_and_caches(client, fake) -> None:
    client.connect()
    client.connect()
    seen = fake.seen("GET", "/v1/version")
    assert len(seen) == 1
    assert seen[0]["version_header"] == "4.2"


@pytest.mark.parametrize("version", ["5.0", "3.3", "4.1"])
def test_a_core_of_another_major_or_an_older_minor_is_refused(cc, client, fake, version) -> None:
    fake.respond(
        "GET /v1/version", 200, {**fixture("version", "root.current"), "api_version": version}
    )
    with pytest.raises(cc.IncompatibleVersion) as caught:
        client.show(RUN_ID)
    assert caught.value.server_version == version
    assert fake.seen("GET", f"/v1/runs/{RUN_ID}") == []


def test_a_malformed_core_version_is_a_bad_answer(cc, client, fake) -> None:
    fake.respond("GET /v1/version", 200, {**fixture("version", "root.current"), "api_version": "x"})
    with pytest.raises(cc.BadAnswer):
        client.connect()


# -- submit ---------------------------------------------------------------------------------


def test_submit_sends_every_field_and_the_body_is_a_valid_request(client, fake) -> None:
    done = submit(
        client,
        base_commit=BASE,
        deadline="2030-01-01T00:00:00Z",
        idempotency_key="k-1",
        caller_ref=REF,
    )
    body = fake.seen("POST", "/v1/runs")[0]["body"]
    assert_valid("control-action.json#/$defs/submit_request", body)
    assert body["base_commit"] == BASE
    assert body["deadline"] == "2030-01-01T00:00:00Z"
    assert body["caller_ref"] == REF
    assert body["caller"] == CALLER
    assert done.idempotency_key == "k-1"


def test_submit_omits_optional_fields_instead_of_sending_null(client, fake) -> None:
    submit(client)
    body = fake.seen("POST", "/v1/runs")[0]["body"]
    assert_valid("control-action.json#/$defs/submit_request", body)
    assert set(body) == {"agent_id", "harness", "repo", "task", "caller", "idempotency_key"}


def test_submit_makes_a_valid_key_when_none_is_given(client, fake) -> None:
    done = submit(client)
    assert_valid("common.json#/$defs/idempotency_key", done.idempotency_key)


def test_the_contracts_base_commit_fixture_is_what_the_client_sends(client, fake) -> None:
    sample = fixture("control-action", "submit_request.with-base-commit")
    client.submit(
        sample["agent_id"],
        sample["harness"],
        sample["repo"],
        sample["task"],
        base_commit=sample["base_commit"],
        idempotency_key="k-2",
    )
    body = fake.seen("POST", "/v1/runs")[0]["body"]
    assert body == {**sample, "idempotency_key": "k-2"}


def test_submit_returns_the_run_and_the_token_once(client) -> None:
    done = submit(client)
    expected = fixture("control-action", "submit_response.queued")
    assert done.run == expected["run"]
    assert done.run_token == expected["run_token"]


def test_a_replayed_submit_has_no_token(client, fake) -> None:
    fake.respond("POST /v1/runs", 201, fixture("control-action", "submit_response.replayed"))
    assert submit(client, idempotency_key="k-3").run_token is None


def test_the_token_is_in_no_repr_or_str(client) -> None:
    done = submit(client)
    assert done.run_token is not None
    assert done.run_token not in repr(done)
    assert done.run_token not in str(done)


# -- show and result -------------------------------------------------------------------------


def test_show_returns_the_run(client) -> None:
    assert client.show(RUN_ID) == fixture("run", "root.running")


def test_result_returns_the_result(client, fake) -> None:
    assert client.result(RUN_ID) == fixture("run", "run_result.succeeded")


def test_a_final_message_in_the_result_is_passed_on(client, fake) -> None:
    sample = fixture("run", "run_result.succeeded-with-final-message")
    fake.respond("GET /v1/runs/{id}/result", 200, sample)
    assert client.result(RUN_ID)["final_message"] == sample["final_message"]


# -- cancel ----------------------------------------------------------------------------------


def test_cancel_with_the_token_sends_it_and_a_valid_request(client, fake) -> None:
    token = fixture("control-action", "cancel_request.minimal")["run_token"]
    client.cancel(RUN_ID, run_token=token, reason="wrong repository", idempotency_key="c-1")
    body = fake.seen("POST", f"/v1/runs/{RUN_ID}/cancel")[0]["body"]
    assert_valid("control-action.json#/$defs/cancel_request", body)
    assert body["run_token"] == token
    assert "without_token" not in body


def test_cancel_without_the_token_sends_the_marker_only(client, fake) -> None:
    client.cancel(RUN_ID, without_token=True, idempotency_key="c-2")
    body = fake.seen("POST", f"/v1/runs/{RUN_ID}/cancel")[0]["body"]
    assert_valid("control-action.json#/$defs/cancel_request", body)
    assert body["without_token"] is True
    assert "run_token" not in body


@pytest.mark.parametrize("kwargs", [{}, {"run_token": "x", "without_token": True}])
def test_cancel_needs_exactly_one_authority(client, fake, kwargs) -> None:
    with pytest.raises(ValueError) as caught:
        client.cancel(RUN_ID, **kwargs)
    assert caught.value.args
    assert fake.seen("POST", f"/v1/runs/{RUN_ID}/cancel") == []


def test_cancel_returns_the_accepted_record(client) -> None:
    done = client.cancel(RUN_ID, without_token=True)
    assert done == fixture("control-action", "accepted_response.cancel")


# -- refusals are data -----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("name", "status", "code"),
    [
        ("root.denied", 403, "denied"),
        ("root.not-found", 404, "not_found"),
        ("root.invalid-with-field", 400, "invalid"),
        ("root.conflict-idempotency-key", 409, "conflict"),
        ("root.limit-reached", 429, "limit_reached"),
    ],
)
def test_a_refusal_carries_the_cores_code_and_fields(cc, client, fake, name, status, code) -> None:
    body = fixture("error", name)
    fake.respond("POST /v1/runs", status, body)
    with pytest.raises(cc.CoreRefused) as caught:
        submit(client, idempotency_key="k-4")
    refused = caught.value
    assert (refused.status, refused.code) == (status, code)
    assert refused.message == body["error"]["message"]
    assert refused.detail == {
        k: v for k, v in body["error"].items() if k not in ("code", "message")
    }
    assert len(fake.seen("POST", "/v1/runs")) == 1


def test_an_untyped_error_answer_is_a_bad_answer(cc, client, fake) -> None:
    fake.respond("GET /v1/runs/{id}", 500, {"oops": True})
    with pytest.raises(cc.BadAnswer):
        client.show(RUN_ID)


def test_a_core_that_does_not_answer_is_not_a_refusal(cc, tmp_path) -> None:
    client = cc.ControlClient({"kind": "operator", "id": "thor-operator"}, str(tmp_path / "n.sock"))
    with pytest.raises(cc.CoreUnavailable) as caught:
        client.show(RUN_ID)
    assert not isinstance(caught.value, cc.CoreRefused)
    assert "no such socket" in caught.value.reason


# -- the keyed retry -------------------------------------------------------------------------


def test_a_lost_answer_is_retried_with_the_same_body_and_key(client, fake) -> None:
    fake.post_stalls = [0.8]  # the first request takes effect; its answer comes too late
    done = submit(client, idempotency_key="k-5", base_commit=BASE)
    posts = fake.seen("POST", "/v1/runs")
    assert len(posts) == 2
    assert posts[0]["body"] == posts[1]["body"]
    assert fake.effects("/v1/runs") == 1
    assert done.run["id"] == fixture("control-action", "submit_response.queued")["run"]["id"]


def test_a_lost_cancel_answer_is_retried_with_the_same_key(client, fake) -> None:
    fake.post_stalls = [0.8]
    client.cancel(RUN_ID, without_token=True, idempotency_key="c-3")
    posts = fake.seen("POST", f"/v1/runs/{RUN_ID}/cancel")
    assert [p["body"]["idempotency_key"] for p in posts] == ["c-3", "c-3"]


def test_the_retries_stop_after_three_attempts(cc, client, fake) -> None:
    fake.post_stalls = [0.5] * 3
    with pytest.raises(cc.CoreUnavailable):
        submit(client, idempotency_key="k-6")
    assert len(fake.seen("POST", "/v1/runs")) == 3


def test_a_key_the_client_made_is_named_when_no_answer_came_and_replays_the_run(
    cc, client, fake
) -> None:
    fake.post_stalls = [0.5] * 3  # every request takes effect once; no answer arrives in time
    with pytest.raises(cc.CoreUnavailable) as caught:
        submit(client)
    key = caught.value.idempotency_key
    assert key == fake.seen("POST", "/v1/runs")[0]["body"]["idempotency_key"]
    assert key not in str(caught.value)
    done = submit(client, idempotency_key=key)  # the caller repeats with the key it was told
    assert done.idempotency_key == key
    assert fake.effects("/v1/runs") == 1


def test_submit_refuses_an_empty_key_and_sends_nothing(client, fake) -> None:
    with pytest.raises(ValueError, match="idempotency_key"):
        submit(client, idempotency_key="")
    assert fake.seen("POST", "/v1/runs") == []


def test_cancel_refuses_an_empty_key_and_sends_nothing(client, fake) -> None:
    with pytest.raises(ValueError, match="idempotency_key"):
        client.cancel(RUN_ID, without_token=True, idempotency_key="")
    assert fake.seen("POST", f"/v1/runs/{RUN_ID}/cancel") == []


def test_post_keyed_refuses_a_body_without_a_key_and_sends_nothing(client, fake) -> None:
    body = fixture("control-action", "submit_request.with-base-commit")
    body.pop("idempotency_key", None)
    with pytest.raises(ValueError, match="idempotency_key"):
        client.post_keyed("/v1/runs", body)
    assert fake.seen("POST", "/v1/runs") == []


def test_an_unavailable_answer_is_retried_then_succeeds(client, fake) -> None:
    fake.respond("POST /v1/runs", 503, fixture("error", "root.unavailable-retry-shortly"))

    def recover() -> None:
        while not fake.seen("POST", "/v1/runs"):
            time.sleep(0.005)
        fake.respond("POST /v1/runs", 201, fixture("control-action", "submit_response.queued"))

    threading.Thread(target=recover, daemon=True).start()
    done = submit(client, idempotency_key="k-7")
    assert done.run["state"] == "queued"
    assert len(fake.seen("POST", "/v1/runs")) >= 2
