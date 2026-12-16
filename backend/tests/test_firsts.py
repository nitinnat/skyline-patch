import logging
from datetime import date

from sqlalchemy import func, select

from app.journal.firsts import DueFirst, cold_season, due_firsts, weather_firsts
from app.models import FirstKind, LogAction, Stage, WeatherDay, YearFirst
from app.weather.client import DayWeather
from tests.conftest import DEFAULT_NOW
from tests.test_almanac import NORTH, SOUTH, spell, with_frosts
from tests.test_journal import at, log


def snowed(days: dict[date, DayWeather], *snows: date) -> dict[date, DayWeather]:
    return days | {day: DayWeather(day, 30, 34, 0.4, 5, 73) for day in snows}


def test_the_cold_season_turns_at_midsummer():
    assert cold_season(date(2026, 7, 14), NORTH) == 2025
    assert cold_season(date(2026, 7, 15), NORTH) == 2026
    assert cold_season(date(2026, 1, 14), SOUTH) == 2025
    assert cold_season(date(2026, 1, 15), SOUTH) == 2026


def test_this_cold_season_s_first_frost_and_snow_and_the_last_one_s_first_frost():
    days = snowed(
        with_frosts(spell(date(2024, 7, 15), date(2026, 1, 15)), date(2024, 10, 30), date(2025, 4, 2), date(2025, 11, 4)),
        date(2024, 12, 1), date(2025, 12, 20), date(2026, 1, 3),
    )

    assert weather_firsts(days, NORTH, date(2026, 1, 15)) == (date(2025, 11, 4), date(2025, 12, 20), date(2024, 10, 30))


def test_nothing_measured_gives_no_firsts():
    assert weather_firsts({}, NORTH, date(2026, 1, 15)) == (None, None, None)


def test_last_season_s_first_frost_is_left_out_when_days_before_it_went_unmeasured():
    days = with_frosts(spell(date(2024, 9, 1), date(2025, 1, 1)), date(2024, 10, 30))

    assert weather_firsts(days, NORTH, date(2026, 1, 15))[2] is None


def test_today_s_weather_is_not_yet_a_first():
    days = with_frosts(spell(date(2025, 7, 15), date(2026, 1, 15)), date(2026, 1, 15))

    assert weather_firsts(days, NORTH, date(2026, 1, 15))[0] is None


async def test_an_empty_garden_has_no_firsts(client, garden):
    r = await client.get("/api/firsts")

    assert r.status_code == 200, r.text
    assert r.json() == {
        "year": 2026, "first_frost": None, "first_snow": None, "last_first_frost": None,
        "first_flower": None, "first_harvest": None, "bloom": None, "due": [],
    }


async def test_the_firsts_come_from_his_weather_care_log_and_growth_outlooks(client, session, garden, pot, plant, caplog):
    caplog.set_level(logging.INFO, logger="app")
    for day, low, code in ((date(2025, 11, 2), 30, 3), (date(2025, 12, 8), 31, 71), (date(2026, 1, 14), 25, 75)):
        session.add(WeatherDay(garden_id=garden.id, day=day, temp_min_f=low, temp_max_f=40, precip_in=0.2,
                               wind_gust_mph=5, weather_code=code, fetched_at=DEFAULT_NOW))
    await session.commit()
    await log(session, pot, LogAction.picked, at(date(2025, 12, 30)), plant)
    await log(session, pot, LogAction.picked, at(date(2026, 1, 9)), plant)
    await log(session, pot, LogAction.grew, at(date(2026, 1, 11)), plant, note=Stage.blooming)
    await log(session, pot, LogAction.grew, at(date(2026, 1, 12)), plant, note=Stage.growing)
    added = await client.post(f"/api/pots/{pot.id}/plants", json={"catalogue_key": "rosemary", "stage": "growing"})
    assert added.status_code == 201, added.text

    body = (await client.get("/api/firsts")).json()

    assert (body["first_frost"], body["first_snow"], body["last_first_frost"]) == ("2025-11-02", "2025-12-08", None)
    assert body["first_harvest"] == {"name": "basil", "on": "2026-01-09"}
    assert body["first_flower"] == {"name": "basil", "on": "2026-01-11"}
    assert body["bloom"] == {"name": added.json()["name"], "on": "2026-06-01", "around": "June"}
    assert "[read_firsts] garden=1 day=2026-01-15" in caplog.text


def test_a_recent_unmarked_first_is_due_and_an_old_or_marked_one_is_not():
    frost = DueFirst(kind=FirstKind.frost, year=2025, on=date(2026, 1, 9), name=None)
    snow = DueFirst(kind=FirstKind.snow, year=2025, on=date(2026, 1, 7), name=None)
    harvest = DueFirst(kind=FirstKind.harvest, year=2026, on=date(2026, 1, 14), name="basil")

    assert due_firsts([frost, snow, harvest], {(FirstKind.harvest, 2026)}, date(2026, 1, 15)) == [frost]
    assert due_firsts([frost], {(FirstKind.frost, 2024)}, date(2026, 1, 15)) == [frost]
    assert due_firsts([], set(), date(2026, 1, 15)) == []


async def first_frost_and_harvest(session, garden, pot, plant):
    session.add(WeatherDay(garden_id=garden.id, day=date(2026, 1, 12), temp_min_f=29, temp_max_f=40, precip_in=0,
                           wind_gust_mph=5, weather_code=3, fetched_at=DEFAULT_NOW))
    await session.commit()
    await log(session, pot, LogAction.picked, at(date(2026, 1, 14)), plant)


async def test_each_first_is_marked_once_a_year(client, session, garden, pot, plant, caplog):
    caplog.set_level(logging.INFO, logger="app")
    await first_frost_and_harvest(session, garden, pot, plant)

    due = (await client.get("/api/firsts")).json()["due"]
    assert due == [
        {"kind": "frost", "year": 2025, "on": "2026-01-12", "name": None},
        {"kind": "harvest", "year": 2026, "on": "2026-01-14", "name": "basil"},
    ]

    assert (await client.post("/api/firsts/seen", json={"kind": "frost", "year": 2025})).status_code == 204
    again = await client.post("/api/firsts/seen", json={"kind": "frost", "year": 2025})
    assert again.status_code == 409, again.text
    assert [first["kind"] for first in (await client.get("/api/firsts")).json()["due"]] == ["harvest"]
    assert "[first_seen] garden=1 kind=frost year=2025" in caplog.text


async def test_a_first_that_did_not_happen_is_never_marked(client, session, garden, pot, plant):
    await first_frost_and_harvest(session, garden, pot, plant)

    for body in ({"kind": "snow", "year": 2025}, {"kind": "flower", "year": 2026}, {"kind": "harvest", "year": 2025},
                 {"kind": "frost", "year": 2026}):
        r = await client.post("/api/firsts/seen", json=body)
        assert r.status_code == 409, (body, r.text)
    assert (await session.scalar(select(func.count()).select_from(YearFirst))) == 0


async def test_a_first_from_weeks_ago_plays_no_moment(client, session, garden, pot, plant):
    await log(session, pot, LogAction.picked, at(date(2026, 1, 2)), plant)

    body = (await client.get("/api/firsts")).json()

    assert body["first_harvest"] == {"name": "basil", "on": "2026-01-02"}
    assert body["due"] == []
    assert (await client.post("/api/firsts/seen", json={"kind": "harvest", "year": 2026})).status_code == 409


async def test_a_bad_first_is_refused(client, garden):
    for body in ({"kind": "rainbow", "year": 2026}, {"kind": "frost", "year": 1999}, {"kind": "frost"}, {}):
        r = await client.post("/api/firsts/seen", json=body)
        assert r.status_code == 422, (body, r.text)
