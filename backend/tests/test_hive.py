from datetime import timedelta

import pytest
from sqlalchemy import select

from app.hive.models import Hive
from app.hive.service import HOLDS, flying, made
from app.models import AreaKind, Garden, OwnedDecoration, Plant, Stage, WeatherDay
from app.weather.client import DayWeather
from tests.conftest import DEFAULT_NOW

TODAY = DEFAULT_NOW.date()


def day(high: float, rain: float = 0) -> DayWeather:
    return DayWeather(TODAY, high - 15, high, rain, 5)


@pytest.mark.parametrize(
    ("high", "rain", "flies"),
    [(54, 0, True), (53.9, 0, False), (75, 0.25, True), (75, 0.26, False), (40, 0.5, False)],
)
def test_bees_fly_from_54_f_and_sit_out_a_wet_day(high, rain, flies):
    assert flying(day(high, rain)) is flies


def test_each_bloom_adds_a_tenth_of_a_jar_up_to_a_jar_a_day():
    assert [made(n) for n in (0, 1, 4, 10, 30)] == [0, 0.1, 0.4, 1, 1]


async def weather(session, garden, days: dict[int, tuple[float, float]]) -> None:
    for back, (high, rain) in days.items():
        session.add(WeatherDay(garden_id=garden.id, day=TODAY - timedelta(days=back), temp_min_f=high - 15,
                               temp_max_f=high, precip_in=rain, wind_gust_mph=5, fetched_at=DEFAULT_NOW))
    await session.commit()


@pytest.fixture
async def hive(session, garden):
    session.add(OwnedDecoration(garden_id=garden.id, item_key="beehive", x=10, y=20))
    await session.commit()


@pytest.fixture
async def blooming(session, plant):
    plant.stage = Stage.blooming
    await session.commit()


async def started(session, garden, back: int) -> None:
    session.add(Hive(garden_id=garden.id, since=TODAY - timedelta(days=back)))
    await session.commit()


async def test_no_hive_until_one_is_placed(client, session, garden):
    session.add(OwnedDecoration(garden_id=garden.id, item_key="beehive"))
    await session.commit()

    assert (await client.get("/api/farm/hive")).status_code == 404
    assert (await client.post("/api/farm/hive/collect")).status_code == 404


async def test_a_new_hive_starts_empty_today(client, session, garden, hive, blooming):
    await weather(session, garden, {1: (70, 0), 0: (70, 0)})

    read = (await client.get("/api/farm/hive")).json()

    assert read == {"honey": 0, "holds": HOLDS, "jars": 0, "blooms": 1, "daily": 0.1, "flying_today": True,
                    "flight_f": 54, "source": "https://extension.umaine.edu/ipm/?p=15134"}
    assert await session.scalar(select(Hive.since)) == TODAY


async def test_honey_builds_on_the_flying_days_only_and_once(client, session, garden, hive, blooming):
    await started(session, garden, 4)
    await weather(session, garden, {4: (70, 0), 3: (45, 0), 2: (70, 1.0), 1: (60, 0.1), 0: (40, 0)})

    first = (await client.get("/api/farm/hive")).json()
    again = (await client.get("/api/farm/hive")).json()

    assert first["honey"] == pytest.approx(0.2) and again["honey"] == pytest.approx(0.2)
    assert first["flying_today"] is False
    assert await session.scalar(select(Hive.since)) == TODAY


async def test_a_day_not_yet_measured_is_added_when_it_arrives(client, session, garden, hive, blooming):
    await started(session, garden, 3)
    await weather(session, garden, {3: (70, 0)})
    await client.get("/api/farm/hive")
    await weather(session, garden, {2: (70, 0), 1: (70, 0)})

    assert (await client.get("/api/farm/hive")).json()["honey"] == pytest.approx(0.3)


async def test_a_day_stored_after_a_later_one_was_read_still_counts_once(client, session, garden, hive, blooming):
    await started(session, garden, 3)
    await weather(session, garden, {3: (70, 0), 1: (70, 0)})
    assert (await client.get("/api/farm/hive")).json()["honey"] == pytest.approx(0.1)
    await weather(session, garden, {2: (70, 0)})

    assert (await client.get("/api/farm/hive")).json()["honey"] == pytest.approx(0.3)
    assert (await client.get("/api/farm/hive")).json()["honey"] == pytest.approx(0.3)


async def test_a_gap_no_forecast_can_fill_any_more_is_passed_over(client, session, garden, hive, blooming):
    await started(session, garden, 40)
    await weather(session, garden, {40: (70, 0), 2: (70, 0), 1: (70, 0)})

    assert (await client.get("/api/farm/hive")).json()["honey"] == pytest.approx(0.1)
    assert await session.scalar(select(Hive.since)) == TODAY - timedelta(days=30)


async def test_blooms_indoors_are_out_of_the_bees_reach(client, session, garden, hive, area, blooming):
    area.kind = AreaKind.indoor
    await session.commit()

    assert (await client.get("/api/farm/hive")).json()["blooms"] == 0


async def test_the_hive_fills_to_its_cap_and_never_loses_honey(client, session, garden, hive, pot, plant):
    for _ in range(12):
        session.add(Plant(pot_id=pot.id, care_profile_id=plant.care_profile_id, name="basil", stage=Stage.blooming))
    await started(session, garden, 30)
    await weather(session, garden, {back: (75, 0) for back in range(1, 31)})

    assert (await client.get("/api/farm/hive")).json()["honey"] == HOLDS


async def test_collecting_takes_whole_jars_and_pays_nothing(client, session, garden, hive, blooming):
    await started(session, garden, 25)
    await weather(session, garden, {back: (75, 0) for back in range(1, 26)})

    collected = (await client.post("/api/farm/hive/collect")).json()
    again = (await client.post("/api/farm/hive/collect")).json()

    assert (collected["taken"], collected["jars"]) == (2, 2)
    assert collected["honey"] == pytest.approx(0.5)
    assert (again["taken"], again["jars"]) == (0, 2)
    assert await session.scalar(select(Garden.coins)) == 0
