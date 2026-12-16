"""Conformance with specs/hive: the beehive's honey over four days, replayed against the real hive routes with each
day's weather stored then or later."""

from datetime import timedelta
from pathlib import Path

import pytest
from sqlalchemy import delete, select

from app.clock import garden_today
from app.hive import service
from app.hive.models import Hive, HoneyJar
from app.models import OwnedDecoration, Stage, WeatherDay
from app.weather.client import DayWeather
from tests.conftest import DEFAULT_NOW
from tests.tla import load
from tests.tla_requests import follow

GRAPH = Path(__file__).parent / "hive.tla.json"
MAX_DAY = 4


class Hives:
    def __init__(self, client, session, set_now, garden) -> None:
        self.client, self.session, self.set_now, self.garden = client, session, set_now, garden.id
        self.first = garden_today(garden.timezone, DEFAULT_NOW)
        self.today = 1

    def date(self, day: int):
        return self.first + timedelta(days=day - 1)

    def number(self, on) -> int:
        return (on - self.first).days + 1

    async def reset(self, _: dict) -> None:
        self.today = 1
        self.set_now(DEFAULT_NOW)
        for table in (Hive, HoneyJar, WeatherDay):
            await self.session.execute(delete(table))
        await self.session.commit()
        await self.client.get("/api/farm/hive")

    async def step(self, action: dict) -> None:
        match action["type"]:
            case "day" if self.today < MAX_DAY:
                self.today += 1
                self.set_now(DEFAULT_NOW + timedelta(days=self.today - 1))
            case "measure" if action["day"] < self.today and not await self.session.get(
                WeatherDay, (self.garden, self.date(action["day"]))
            ):
                high = 70 if action["flew"] else 40
                self.session.add(WeatherDay(garden_id=self.garden, day=self.date(action["day"]), temp_min_f=high - 15,
                                            temp_max_f=high, precip_in=0, wind_gust_mph=5, fetched_at=DEFAULT_NOW))
                await self.session.commit()
            case "read":
                await self.client.get("/api/farm/hive")
            case "collect":
                await self.client.post("/api/farm/hive/collect")

    async def view(self) -> dict:
        self.session.expire_all()
        hive = await self.session.scalar(select(Hive))
        days = (await self.session.scalars(select(WeatherDay))).all()
        assert hive.honey == int(hive.honey)
        return {
            "today": self.today,
            "measured": sorted(self.number(day.day) for day in days),
            "flying": sorted(
                self.number(day.day) for day in days
                if service.flying(DayWeather(day.day, day.temp_min_f, day.temp_max_f, day.precip_in, day.wind_gust_mph))
            ),
            "since": self.number(hive.since),
            "honey": int(hive.honey),
            "jars": hive.jars,
        }


@pytest.fixture
async def placed(monkeypatch, session, garden, plant):
    # The spec's day of honey is one blooming plant's, and its hive holds two.
    monkeypatch.setattr(service, "PER_BLOOM", 1.0)
    monkeypatch.setattr(service, "HOLDS", 2)
    plant.stage = Stage.blooming
    session.add(OwnedDecoration(garden_id=garden.id, item_key=service.HIVE, x=10, y=20))
    await session.commit()


async def test_the_hive_follows_the_spec(placed, client, session, set_now, garden):
    hives = Hives(client, session, set_now, garden)

    replayed = await follow(load(GRAPH), hives.reset, hives.step, hives.view)

    assert (replayed["states"], replayed["transitions"]) == (132, 316)
