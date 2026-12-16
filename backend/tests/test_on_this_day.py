import logging
from datetime import UTC, date, datetime

from app.journal.on_this_day import same_day
from app.models import LogAction, Stage, WeatherDay
from tests.conftest import DEFAULT_NOW
from tests.test_almanac import spell, with_frosts
from tests.test_journal import at, log


def noon(day: date) -> datetime:
    return datetime(day.year, day.month, day.day, 18, tzinfo=UTC)


async def measured(session, garden, days) -> None:
    session.add_all(
        WeatherDay(garden_id=garden.id, day=day, temp_min_f=w.temp_min_f, temp_max_f=w.temp_max_f,
                   precip_in=w.precip_in, wind_gust_mph=w.wind_gust_mph, fetched_at=DEFAULT_NOW)
        for day, w in days.items()
    )
    await session.commit()


def test_a_28_february_with_no_29th_after_it_also_remembers_the_leap_day():
    assert same_day(date(2027, 2, 28)) == [(2, 28), (2, 29)]
    assert same_day(date(2028, 2, 28)) == [(2, 28)]
    assert same_day(date(2028, 2, 29)) == [(2, 29)]


async def test_this_year_s_records_are_not_memories(client, session, pot, plant):
    await log(session, pot, LogAction.picked, at(date(2026, 1, 15), 9), plant)

    r = await client.get("/api/on-this-day")

    assert r.status_code == 200, r.text
    assert r.json() == {"memories": []}


async def test_each_earlier_year_gives_a_plant_its_best_memory_of_the_day(client, session, set_now, pot, plant, caplog):
    caplog.set_level(logging.INFO, logger="app")
    await log(session, pot, LogAction.grew, at(date(2024, 6, 10)), plant, note=Stage.blooming)
    await log(session, pot, LogAction.grew, at(date(2025, 6, 10), 8), plant, note=Stage.blooming)
    await log(session, pot, LogAction.picked, at(date(2025, 6, 1)), plant)
    await log(session, pot, LogAction.photo, at(date(2025, 6, 10), 9), plant, photo="basil.jpg")
    await log(session, pot, LogAction.picked, at(date(2025, 6, 10), 10), plant, amount=3)
    await log(session, pot, LogAction.picked, at(date(2025, 6, 10), 11), plant, amount=2)
    await log(session, pot, LogAction.picked, at(date(2025, 6, 11)), plant)
    set_now(noon(date(2026, 6, 10)))

    memories = (await client.get("/api/on-this-day")).json()["memories"]

    assert [(m["years_ago"], m["kind"], m["day"], m["picked"]) for m in memories] == [
        (1, "picked", "2025-06-10", 5),
        (2, "first_flower", "2024-06-10", None),
    ]
    assert memories[0]["photo"].endswith("/basil.jpg") and memories[1]["photo"] is None
    assert (memories[0]["name"], memories[0]["place"]) == ("basil", "Balcony")
    assert "[on_this_day] garden=1 day=2026-06-10 logs=5 memories=2" in caplog.text


async def test_a_first_harvest_outranks_a_sowing_and_a_photo_the_same_day(client, session, set_now, pot, plant):
    await log(session, pot, LogAction.sown, at(date(2025, 3, 2), 8), plant)
    await log(session, pot, LogAction.picked, at(date(2025, 3, 2), 9), plant)
    await log(session, pot, LogAction.photo, at(date(2025, 3, 2), 10), plant, photo="first.jpg")
    set_now(noon(date(2026, 3, 2)))

    [memory] = (await client.get("/api/on-this-day")).json()["memories"]

    assert (memory["kind"], memory["photo"].rsplit("/", 1)[1]) == ("first_harvest", "first.jpg")


async def test_a_leap_day_sowing_comes_back_on_28_february(client, session, set_now, pot, plant):
    await log(session, pot, LogAction.sown, at(date(2024, 2, 29)), plant)
    set_now(noon(date(2027, 2, 28)))

    assert [(m["kind"], m["years_ago"]) for m in (await client.get("/api/on-this-day")).json()["memories"]] == [
        ("sown", 3)
    ]

    set_now(noon(date(2027, 3, 1)))
    assert (await client.get("/api/on-this-day")).json()["memories"] == []


async def test_only_the_first_frost_of_a_fully_measured_autumn_is_remembered(client, session, set_now, garden):
    await measured(
        session, garden, with_frosts(spell(date(2025, 7, 15), date(2025, 12, 1)), date(2025, 11, 4), date(2025, 11, 20))
    )

    set_now(noon(date(2026, 11, 4)))
    assert (await client.get("/api/on-this-day")).json()["memories"] == [
        {"kind": "first_frost", "day": "2025-11-04", "years_ago": 1, "name": None, "place": None, "picked": None,
         "low_f": 28.0, "photo": None}
    ]

    set_now(noon(date(2026, 11, 20)))
    assert (await client.get("/api/on-this-day")).json()["memories"] == []


async def test_a_first_frost_after_unmeasured_days_is_not_called_the_first(client, session, set_now, garden):
    await measured(session, garden, with_frosts(spell(date(2025, 9, 1), date(2025, 12, 1)), date(2025, 11, 4)))
    set_now(noon(date(2026, 11, 4)))

    assert (await client.get("/api/on-this-day")).json()["memories"] == []
