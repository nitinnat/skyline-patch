import pytest

from tests.tla import conform, replays

# A lamp with a switch and a fuse: on and off toggle, blowing the fuse ends it, and nothing follows.
GRAPH = {
    "spec": "Lamp",
    "init": [0],
    "states": [{"lit": False, "blown": False}, {"lit": True, "blown": False}, {"lit": False, "blown": True}],
    "transitions": [
        [0, {"type": "toggle"}, 1],
        [1, {"type": "toggle"}, 0],
        [0, {"type": "blow"}, 2],
        [1, {"type": "blow"}, 2],
    ],
}


def sound(lamp: dict, press: dict) -> dict:
    if lamp["blown"]:
        return lamp
    return {"lit": False, "blown": True} if press["type"] == "blow" else {**lamp, "lit": not lamp["lit"]}


def relit(lamp: dict, press: dict) -> dict:
    return {**lamp, "lit": not lamp["lit"]} if lamp["blown"] and press["type"] == "toggle" else sound(lamp, press)


def stuck(lamp: dict, press: dict) -> dict:
    return {**lamp, "blown": True} if press["type"] == "blow" else sound(lamp, press)


def run(step) -> dict:
    return conform(GRAPH, lambda state: state, step, lambda lamp: lamp)


def test_code_that_matches_the_spec_replays_every_transition_and_ignores_the_rest():
    assert run(sound) == {"states": 3, "transitions": 4, "ignored": 2}


def test_a_step_that_lands_on_the_wrong_state_fails():
    with pytest.raises(AssertionError, match="allows"):
        run(stuck)


def test_a_step_the_spec_leaves_out_fails_when_the_code_takes_it():
    with pytest.raises(AssertionError, match="ignores that action there"):
        run(relit)


def test_replays_cover_every_state_and_action_from_a_fresh_start():
    found = list(replays(GRAPH))

    assert len(found) == 6
    assert sum(replay.ignored for replay in found) == 2
    for replay in found:
        lamp = replay.start
        for press in replay.path:
            lamp = sound(lamp, press)
        assert sound(lamp, replay.action) in replay.allowed
