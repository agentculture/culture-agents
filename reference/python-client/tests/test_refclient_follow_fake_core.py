"""The resumable event read (control_events.follow_events) against the contract's streams."""

from __future__ import annotations

import pytest

from tests import contract_support as cs
from tests.fake_core import RUN_ID, fixture, stream_events

TERMINAL_STREAMS = ["succeeded", "cancelled", "timed-out", "question-answered"]


def cursors(events) -> list[int]:
    return [e["cursor"] for e in events]


@pytest.mark.parametrize("name", TERMINAL_STREAMS)
def test_every_event_of_a_contract_stream_arrives_once_in_order(ce, client, fake, name) -> None:
    fake.page_events = True
    fake.events = stream_events(name)
    got = list(ce.follow_events(client, RUN_ID, limit=2, poll=0.0))
    assert got == fake.events


def test_following_from_a_cursor_returns_only_later_events(ce, client, fake) -> None:
    fake.page_events = True
    got = list(ce.follow_events(client, RUN_ID, after=3, poll=0.0))
    assert cursors(got) == list(range(4, len(fake.events) + 1))


def test_a_follow_can_be_resumed_from_the_last_cursor_it_gave(ce, client, fake) -> None:
    fake.page_events = True
    first = []
    for event in ce.follow_events(client, RUN_ID, limit=2, poll=0.0):
        first.append(event)
        if len(first) == 3:
            break
    rest = list(ce.follow_events(client, RUN_ID, after=first[-1]["cursor"], poll=0.0))
    assert first + rest == fake.events


def test_a_terminal_run_read_from_its_end_ends_at_once(ce, client, fake) -> None:
    fake.page_events = True
    last = fake.events[-1]["cursor"]
    fake.respond("GET /v1/runs/{id}", 200, {**fixture("run", "root.succeeded"), "cursor": last})
    assert list(ce.follow_events(client, RUN_ID, after=last, poll=0.0)) == []


def test_a_gap_in_the_cursors_is_an_event_gap(ce, client, fake) -> None:
    fake.page_events = True
    fake.events = [e for e in fake.events if e["cursor"] != 3]
    with pytest.raises(ce.EventGap) as caught:
        list(ce.follow_events(client, RUN_ID, poll=0.0))
    assert caught.value.expected == 3


def test_the_core_going_away_raises_and_the_caller_resumes(cc, ce, client, fake) -> None:
    fake.page_events = True
    seen = []
    following = ce.follow_events(client, RUN_ID, limit=2, poll=0.0)
    with pytest.raises(cc.CoreUnavailable):
        for event in following:
            seen.append(event)
            if len(seen) == 2:
                fake.stop()
    fake.start()
    rest = list(ce.follow_events(client, RUN_ID, after=seen[-1]["cursor"], poll=0.0))
    assert seen + rest == fake.events


def test_the_follow_waits_while_a_live_run_has_nothing_new(ce, client, fake) -> None:
    fake.page_events = True
    fake.events = fake.events[:3]  # a live run: no terminal event yet
    fake.respond("GET /v1/runs/{id}", 200, fixture("run", "root.running"))
    waits = []
    got = ce.follow_events(client, RUN_ID, poll=0.0, sleep=waits.append, max_idle=2)
    assert cursors(list(got)) == [1, 2, 3]
    assert len(waits) == 2


def test_the_fixture_streams_are_valid_for_the_pages(ce, client, fake) -> None:
    fake.page_events = True
    for event in ce.follow_events(client, RUN_ID, poll=0.0):
        assert cs.validator_for("event.json").is_valid(event)
