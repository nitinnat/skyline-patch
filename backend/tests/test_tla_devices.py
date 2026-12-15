"""Conformance with specs/devices: a paired phone's life after pairing, replayed against the real gate with its
lifetimes shrunk to a few clock ticks of SEEN_EVERY. A refusal deletes the cookie, and a phone that keeps it sends the
old token again. The laptop removing the device between the gate's read and its write is played in
tests/test_pairing.py."""

from pathlib import Path

import pytest
from sqlalchemy import delete, select

from app.models import PairedDevice
from app.pairing import access
from app.pairing.access import COOKIE, SEEN_EVERY, token_hash
from tests.conftest import DEFAULT_NOW
from tests.test_pairing import new_code, pair, phone  # noqa: F401
from tests.tla import load
from tests.tla_requests import follow, whole_requests

GRAPH = Path(__file__).parent / "devices.tla.json"
IDLE, LIFE = 2, 3
TICK = SEEN_EVERY
ANSWERS = {200: "admitted", 401: "refused"}


class Phone:
    def __init__(self, laptop, phone, session, set_now) -> None:  # noqa: F811  # a fixture imported from another test module
        self.laptop, self.phone, self.session, self.set_now = laptop, phone, session, set_now
        self.now = DEFAULT_NOW
        self.answer = "none"

    async def reset(self, _start: dict) -> None:
        await self.session.execute(delete(PairedDevice))
        await self.session.commit()
        self.phone.cookies.clear()
        self.now = DEFAULT_NOW
        self.answer = "none"
        self.set_now(self.now)

    async def step(self, action: dict) -> None:
        if action["type"] == "pair":
            assert (await pair(self.phone, await new_code(self.laptop))).status_code == 201
        elif action["type"] == "remove":
            for device in (await self.laptop.get("/api/pairing/devices")).json():
                assert (await self.laptop.delete(f"/api/pairing/devices/{device['id']}")).status_code == 204
        elif action["type"] == "tick":
            self.now += TICK
            self.set_now(self.now)
        else:
            sent = [cookie for cookie in self.phone.cookies.jar if cookie.name == COOKIE]
            r = await self.phone.get("/api/pairing/devices")
            self.answer = ANSWERS[r.status_code]
            assert ("set-cookie" in r.headers) == (self.answer == "refused" and bool(sent))
            assert (COOKIE in self.phone.cookies) == (self.answer == "admitted")
            if action["kept"]:
                for cookie in sent:
                    self.phone.cookies.jar.set_cookie(cookie)

    async def view(self) -> dict:
        token = self.phone.cookies.get(COOKIE)
        seen = select(PairedDevice.created_at, PairedDevice.last_seen)
        row = token and (await self.session.execute(seen.where(PairedDevice.token_hash == token_hash(token)))).one_or_none()
        if not row:
            return {"paired": False, "age": 0, "since": 0, "answer": self.answer}
        created_at, last_seen = row
        age, since = (self.now - created_at) // TICK, (self.now - last_seen) // TICK
        return {"paired": True, "age": min(age, LIFE), "since": min(since, IDLE), "answer": self.answer}


@pytest.fixture
def shrunk_lifetimes(monkeypatch):
    monkeypatch.setattr(access, "IDLE_LIFETIME", IDLE * TICK)
    monkeypatch.setattr(access, "DEVICE_LIFETIME", LIFE * TICK)


async def test_a_paired_device_follows_the_spec(client, phone, session, set_now, shrunk_lifetimes):  # noqa: F811  # a fixture imported from another test module
    device = Phone(client, phone, session, set_now)

    replayed = await follow(whole_requests(load(GRAPH)), device.reset, device.step, device.view)

    assert replayed["states"] >= 20 and replayed["transitions"] >= 77 and replayed["replays"] >= 100 and replayed["ignored"] >= 23
