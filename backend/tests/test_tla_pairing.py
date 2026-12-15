"""Conformance with specs/pairing: the pairing challenge, replayed against the real `PairingCodes`."""

import copy
from dataclasses import dataclass, field
from pathlib import Path

from app.pairing.access import CODE_LIFETIME, WRONG_GUESSES, PairingCodes
from tests.conftest import DEFAULT_NOW
from tests.tla import conform, load

GRAPH = Path(__file__).parent / "pairing.tla.json"
LIFE, MAX_TIME, MAX_CHALLENGES = 2, 4, 2
TICK = CODE_LIFETIME / LIFE


@dataclass
class Laptop:
    """The challenge with what the spec leaves to its reader: the clock, the secrets the laptop last showed, and
    which devices each challenge let in."""

    codes: PairingCodes = field(default_factory=PairingCodes)
    now: int = 0
    code: str = "000000"
    token: str = "never-issued"  # noqa: S105  # the model's placeholder, never a real token
    paired: list[set[str]] = field(default_factory=lambda: [set() for _ in range(MAX_CHALLENGES)])


def step(before: Laptop, action: dict) -> Laptop:
    laptop = copy.deepcopy(before)
    codes, at = laptop.codes, DEFAULT_NOW + laptop.now * TICK
    if action["type"] == "tick":
        laptop.now = min(laptop.now + 1, MAX_TIME)
    elif action["type"] == "issue":
        if codes.challenge < MAX_CHALLENGES and laptop.now + LIFE <= MAX_TIME:
            _, laptop.code, laptop.token, _ = codes.issue(at)
    elif action["type"] == "wrong_code":
        codes.redeem(f"{(int(laptop.code) + 1) % 10**6:06d}", at)
    elif codes.redeem(laptop.code, at) if action["type"] == "code" else codes.redeem_token(laptop.token, at):
        laptop.paired[codes.challenge - 1].add(action["device"])
    return laptop


def view(laptop: Laptop) -> dict:
    codes = laptop.codes
    return {
        "now": laptop.now,
        "challenge": codes.challenge,
        "codeLive": codes.code is not None,
        "tokenLive": codes.token is not None,
        "expires": round((codes.expires_at - DEFAULT_NOW) / TICK) if codes.expires_at else 0,
        "wrong": codes.wrong,
        "paired": [sorted(devices) for devices in laptop.paired],
    }


def test_the_pairing_challenge_follows_the_spec():
    graph = load(GRAPH)
    assert max(state["wrong"] for state in graph["states"]) == WRONG_GUESSES

    replayed = conform(graph, lambda _: Laptop(), step, view)

    assert replayed["states"] >= 533 and replayed["transitions"] >= 1135 and replayed["ignored"] >= 2500
