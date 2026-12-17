import logging
from datetime import date

from app.journal.year_book import year_weather
from app.models import LogAction, Sighting, Stage, WeatherDay
from app.projects.models import ProjectClaim
from app.weather.client import DayWeather
from tests.conftest import DEFAULT_NOW
from tests.test_almanac import NORTH, SOUTH, spell, with_frosts
from tests.test_journal import at, log


def test_the_year_s_extremes_totals_and_frosts_come_from_its_measured_days():
    days = with_frosts(spell(date(2024, 7, 15), date(2026, 1, 14)), date(2025, 3, 30), date(2025, 10, 21))
    days[date(2025, 7, 2)] = DayWeather(date(2025, 7, 2), 72, 97, 0, 5)
    days[date(2025, 8, 9)] = DayWeather(date(2025, 8, 9), 61, 80, 2.4, 5)
    days[date(2025, 12, 3)] = DayWeather(date(2025, 12, 3), 30, 34, 0.3, 5, 73)

    weather, spring, autumn, snow = year_weather(days, 2025, NORTH, date(2026, 1, 15))

    assert (spring, autumn, snow) == (date(2025, 3, 30), date(2025, 10, 21), date(2025, 12, 3))
    assert weather.days == 365
    assert weather.frost_nights == 3
    assert (weather.hottest.on, weather.hottest.value) == (date(2025, 7, 2), 97)
    assert (weather.coldest.on, weather.coldest.value) == (date(2025, 3, 30), 28)
    assert (weather.wettest.on, weather.wettest.value) == (date(2025, 8, 9), 2.4)
    assert weather.rain_in == round(360 * 0.1 + 2.4 + 0.3, 2)


def test_a_southern_year_takes_its_autumn_frost_and_its_spring_frost_from_two_frost_years():
    days = with_frosts(spell(date(2024, 7, 20), date(2026, 7, 14)), date(2025, 5, 2), date(2025, 9, 18))

    _, spring, autumn, _ = year_weather(days, 2025, SOUTH, date(2026, 7, 15))

    assert (spring, autumn) == (date(2025, 9, 18), date(2025, 5, 2))


def test_a_frost_is_left_out_where_days_before_it_went_unmeasured_and_nothing_measured_gives_no_weather():
    days = with_frosts(spell(date(2025, 9, 1), date(2025, 12, 31)), date(2025, 10, 21))

    assert year_weather(days, 2025, NORTH, date(2026, 1, 15))[2] is None
    assert year_weather({}, 2025, NORTH, date(2026, 1, 15)) == (None, None, None, None)


async def test_the_year_book_collects_his_firsts_harvests_weather_projects_and_visitors(
    client, session, garden, pot, plant, caplog
):
    caplog.set_level(logging.INFO, logger="app")
    for day, low, high, rain in ((date(2025, 6, 30), 70, 96, 0.0), (date(2025, 9, 4), 55, 70, 1.8)):
        session.add(WeatherDay(garden_id=garden.id, day=day, temp_min_f=low, temp_max_f=high, precip_in=rain,
                               wind_gust_mph=5, weather_code=None, fetched_at=DEFAULT_NOW))
    session.add_all([
        ProjectClaim(garden_id=garden.id, key="first_fruits", year=None, claimed_on=date(2025, 8, 1)),
        ProjectClaim(garden_id=garden.id, key="retired_project", year=None, claimed_on=date(2025, 8, 2)),
        Sighting(garden_id=garden.id, kind="monarch", first_seen_at=at(date(2025, 7, 19))),
        Sighting(garden_id=garden.id, kind="blue_jay", first_seen_at=at(date(2026, 1, 3))),
    ])
    await session.commit()
    await log(session, pot, LogAction.sown, at(date(2025, 4, 1)), plant)
    await log(session, pot, LogAction.grew, at(date(2025, 6, 11)), plant, note=Stage.blooming)
    await log(session, pot, LogAction.picked, at(date(2025, 7, 1)), plant, amount=3)
    await log(session, pot, LogAction.picked, at(date(2025, 7, 8)), plant)
    await log(session, pot, LogAction.picked, at(date(2026, 1, 9)), plant)

    assert (await client.get("/api/year-book")).json() == {"years": [2026, 2025]}
    r = await client.get("/api/year-book/2025")

    assert r.status_code == 200, r.text
    body = r.json()
    assert body["year"] == 2025 and body["so_far"] is False
    assert body["firsts"] == {
        "sown": {"name": "basil", "on": "2025-04-01"},
        "flower": {"name": "basil", "on": "2025-06-11"},
        "harvest": {"name": "basil", "on": "2025-07-01"},
        "last_spring_frost": None, "first_autumn_frost": None, "first_snow": None,
    }
    assert body["harvest"] == {
        "plants": 1, "harvests": 2, "picked": 3, "crops": [{"name": "basil", "harvests": 2, "picked": 3}],
    }
    assert body["weather"] == {
        "days": 2, "rain_in": 1.8, "frost_nights": 0,
        "hottest": {"on": "2025-06-30", "value": 96.0}, "coldest": {"on": "2025-09-04", "value": 55.0},
        "wettest": {"on": "2025-09-04", "value": 1.8},
    }
    assert body["projects"] == [{"key": "first_fruits", "name": "First Fruits", "on": "2025-08-01"}]
    assert body["visitors"] == [{"kind": "monarch", "on": "2025-07-19"}]
    assert "[read_year_book] garden=1 year=2025 measured_days=2 harvests=2 projects=1 visitors=1" in caplog.text


async def test_this_year_s_book_is_so_far_and_keeps_out_what_it_did_not_record(client, session, garden, pot, plant):
    session.add(Sighting(garden_id=garden.id, kind="blue_jay", first_seen_at=at(date(2026, 1, 3))))
    session.add(Sighting(garden_id=garden.id, kind="monarch", real_count=1, real_last_seen_on=date(2026, 1, 2)))
    await session.commit()

    assert (await client.get("/api/year-book")).json() == {"years": [2026]}
    body = (await client.get("/api/year-book/2026")).json()

    assert body["so_far"] is True
    assert body["harvest"] is None and body["weather"] is None and body["projects"] == []
    assert body["firsts"] == {
        "sown": None, "flower": None, "harvest": None,
        "last_spring_frost": None, "first_autumn_frost": None, "first_snow": None,
    }
    assert body["visitors"] == [{"kind": "blue_jay", "on": "2026-01-03"}]


async def test_a_year_with_no_records_is_not_found_and_an_impossible_year_is_refused(client, session, garden, pot):
    await log(session, pot, LogAction.watered, at(date(2024, 5, 1)))
    session.add(WeatherDay(garden_id=garden.id, day=date(2026, 1, 20), temp_min_f=20, temp_max_f=30, precip_in=0,
                           wind_gust_mph=5, fetched_at=DEFAULT_NOW))
    await session.commit()

    assert (await client.get("/api/year-book")).json() == {"years": []}
    assert (await client.get("/api/year-book/2024")).status_code == 404
    assert (await client.get("/api/year-book/2026")).status_code == 404
    for year in ("0", "-1", "99999", "nineteen", "2025.5", "9" * 40):
        assert (await client.get(f"/api/year-book/{year}")).status_code == 422, year
