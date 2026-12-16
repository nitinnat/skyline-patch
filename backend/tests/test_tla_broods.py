"""Conformance with specs/broods: a cabbage white's brood on one kale over five days, replayed against the real brood
and plant routes with each day's weather stored as it passes."""

from dataclasses import replace
from datetime import timedelta
from pathlib import Path

import pytest
from sqlalchemy import delete, func, select, update

from app.clock import garden_today
from app.farm import broods
from app.farm.broods import Brood
from app.models import CareLog, Plant, Stage, WeatherDay
from tests.conftest import DEFAULT_NOW
from tests.test_broods import kale
from tests.tla import load
from tests.tla_requests import follow

GRAPH = Path(__file__).parent / "broods.tla.json"
KIND, NEED, MAX_DAY = "cabbage_white", 3, 5


@pytest.fixture
def quick(monkeypatch):
    # One warm day for each stage, so the spec's three warm days raise a brood.
    monkeypatch.setitem(broods.DEVELOPMENT, KIND, replace(broods.DEVELOPMENT[KIND], days=(1, 1, 1)))


class Broods:
    """The plant, the days and their weather are the test's to play; the broods are the code's. Each request comes a
    minute after the one before, so the code sees the day's steps in their order."""

    def __init__(self, client, session, set_now, garden, plant) -> None:
        self.client, self.session, self.set_now = client, session, set_now
        self.garden, self.plant = garden.id, plant.id
        self.first = garden_today(garden.timezone, DEFAULT_NOW)

    def tick(self) -> None:
        self.minutes += 1
        self.set_now(DEFAULT_NOW + timedelta(days=self.day - 1, minutes=self.minutes))

    async def reset(self, _: dict) -> None:
        self.day, self.minutes, self.host, self.newest = 1, 0, "leaf", None
        self.warm, self.warm_at_left = 0, -1
        self.tick()
        for table in (Brood, CareLog, WeatherDay):
            await self.session.execute(delete(table))
        await self.session.execute(update(Plant).values(stage=Stage.growing, removed_at=None))
        await self.session.commit()

    async def growing(self) -> bool:
        return self.newest is not None and await self.session.scalar(
            select(func.count()).where(Brood.id == self.newest, Brood.emerged_on.is_(None))
        ) == 1

    async def step(self, action: dict) -> None:
        self.session.expire_all()
        match action["type"]:
            case "day" if self.day < MAX_DAY:
                high = 100 if action["warm"] else 40
                self.session.add(WeatherDay(garden_id=self.garden, day=self.first + timedelta(days=self.day - 1),
                                            temp_min_f=high - 20, temp_max_f=high, precip_in=0, wind_gust_mph=5,
                                            fetched_at=DEFAULT_NOW))
                await self.session.commit()
                if action["warm"] and self.warm < NEED and await self.growing():
                    self.warm += 1
                self.day, self.minutes = self.day + 1, 0
            case "host" if self.host not in ("gone", action["to"]):
                if self.warm_at_left == -1 and await self.growing():
                    self.warm_at_left = self.warm
                self.host = action["to"]
                if self.host == "dormant":
                    await self.client.patch(f"/api/plants/{self.plant}", json={"stage": "dormant"})
                else:
                    await self.client.delete(f"/api/plants/{self.plant}", params={"reason": "removed"})
            case "wake" if self.host == "dormant":
                self.host = "leaf"
                await self.client.patch(f"/api/plants/{self.plant}", json={"stage": "growing"})
            case "lay":
                await self.client.post("/api/farm/broods", json={"kind": KIND, "plant_id": self.plant})
                laid = await self.session.scalar(select(func.max(Brood.id)))
                if (laid or 0) > (self.newest or 0):
                    self.newest, self.warm, self.warm_at_left = laid, 0, -1
            case "list":
                await self.client.get("/api/farm/broods")
        self.tick()

    async def view(self) -> dict:
        self.session.expire_all()
        rows = {brood.id: brood for brood in (await self.session.scalars(select(Brood))).all()}
        newest = rows.get(self.newest)
        return {
            "day": self.day,
            "host": self.host,
            "brood": "none" if self.newest is None else "ended" if newest is None else
            "growing" if newest.emerged_on is None else "emerged",
            "warm": self.warm,
            "warmAtLeft": self.warm_at_left,
            "raised": sum(brood.emerged_on is not None for brood in rows.values()),
        }


async def test_broods_follow_the_spec(quick, client, session, set_now, garden, pot):
    plant = await kale(session, pot)
    played = Broods(client, session, set_now, garden, plant)

    replayed = await follow(load(GRAPH), played.reset, played.step, played.view)

    assert (replayed["states"], replayed["transitions"]) == (242, 819)
