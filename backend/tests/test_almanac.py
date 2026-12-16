import logging
from datetime import UTC, date, datetime, timedelta

from app.journal.almanac import almanac, frost_year
from app.models import LogAction, WeatherDay
from app.weather.client import DayWeather
from tests.conftest import DEFAULT_NOW
from tests.test_journal import at, log

NORTH, SOUTH = 40.0, -35.0


def spell(start: date, end: date, low: float = 50, high: float = 70, rain: float = 0.1) -> dict[date, DayWeather]:
    return {
        (on := start + timedelta(days=n)): DayWeather(on, low, high, rain, 5) for n in range((end - start).days)
    }


def with_frosts(days: dict[date, DayWeather], *frosts: date) -> dict[date, DayWeather]:
    return days | {day: DayWeather(day, 28, 45, 0, 5) for day in frosts}


def test_under_thirty_measured_days_it_says_only_how_many_there_are():
    days = with_frosts(spell(date(2026, 3, 1), date(2026, 3, 30)), date(2026, 3, 10))

    out = almanac(days, [(date(2026, 3, 5), LogAction.watered)], NORTH, date(2026, 3, 30))

    assert (out.measured_days, out.since, out.enough) == (29, date(2026, 3, 1), False)
    assert (out.frosts, out.months, out.hottest, out.coldest, out.seasons) == ([], [], None, None, [])


def test_today_and_the_forecast_are_not_measured_days():
    days = spell(date(2026, 3, 1), date(2026, 4, 20))

    out = almanac(days, [], NORTH, date(2026, 3, 31))

    assert out.measured_days == 30
    assert out.months[0].start == date(2026, 3, 1)


def test_a_whole_measured_year_gives_settled_frost_dates_and_the_days_between():
    days = with_frosts(spell(date(2025, 1, 14), date(2026, 1, 13)), date(2025, 3, 2), date(2025, 4, 18), date(2025, 10, 27), date(2025, 11, 5))

    year = frost_year(days, 2025, NORTH, date(2026, 2, 1))

    assert (year.last_spring.on, year.last_spring.state) == (date(2025, 4, 18), "settled")
    assert (year.first_autumn.on, year.first_autumn.state) == (date(2025, 10, 27), "settled")
    assert year.frost_free_days == 191


def test_while_the_spring_half_runs_its_last_frost_is_only_the_last_so_far():
    days = with_frosts(spell(date(2026, 3, 1), date(2026, 5, 1)), date(2026, 4, 2))

    year = frost_year(days, 2026, NORTH, date(2026, 5, 1))

    assert (year.last_spring.on, year.last_spring.state) == (date(2026, 4, 2), "so_far")
    assert (year.first_autumn.on, year.first_autumn.state) == (None, "so_far")
    assert year.frost_free_days is None


def test_a_last_frost_with_unmeasured_days_after_it_is_not_settled():
    days = with_frosts(spell(date(2026, 3, 1), date(2026, 5, 1)) | spell(date(2026, 6, 1), date(2026, 8, 1)), date(2026, 4, 2))

    year = frost_year(days, 2026, NORTH, date(2026, 8, 1))

    assert (year.last_spring.on, year.last_spring.state) == (date(2026, 4, 2), "gaps")


def test_a_first_frost_is_settled_once_every_day_before_it_was_measured_even_mid_autumn():
    days = with_frosts(spell(date(2026, 7, 15), date(2026, 11, 1)), date(2026, 10, 20))

    year = frost_year(days, 2026, NORTH, date(2026, 11, 1))

    assert (year.first_autumn.on, year.first_autumn.state) == (date(2026, 10, 20), "settled")
    assert year.last_spring.state == "gaps"
    assert year.frost_free_days is None


def test_in_the_south_the_frost_year_turns_at_new_year():
    days = with_frosts(spell(date(2025, 7, 17), date(2026, 7, 15)), date(2025, 9, 20), date(2026, 5, 3))

    year = frost_year(days, 2026, SOUTH, date(2026, 8, 1))

    assert (year.last_spring.on, year.last_spring.state) == (date(2025, 9, 20), "settled")
    assert (year.first_autumn.on, year.first_autumn.state) == (date(2026, 5, 3), "settled")
    assert year.frost_free_days == 224


def test_months_carry_rain_highs_lows_and_how_many_of_their_days_were_measured():
    days = spell(date(2026, 1, 20), date(2026, 2, 1), low=20, high=40, rain=0.25) | spell(
        date(2026, 2, 1), date(2026, 3, 1), low=30, high=50, rain=0.05
    )

    out = almanac(days, [], NORTH, date(2026, 3, 1))

    assert [(m.start, m.days, m.of, m.rain_in, m.high_f, m.low_f) for m in out.months] == [
        (date(2026, 2, 1), 28, 28, 1.4, 50.0, 30.0),
        (date(2026, 1, 1), 12, 31, 3.0, 40.0, 20.0),
    ]


def test_the_hottest_and_coldest_weeks_are_seven_measured_days_in_a_row():
    days = (
        spell(date(2026, 6, 1), date(2026, 7, 5))
        | spell(date(2026, 6, 10), date(2026, 6, 17), high=95)
        | spell(date(2026, 6, 20), date(2026, 6, 26), high=110)
        | spell(date(2026, 6, 3), date(2026, 6, 10), low=35)
    )
    del days[date(2026, 6, 19)], days[date(2026, 6, 26)]

    out = almanac(days, [], NORTH, date(2026, 7, 5))

    assert (out.hottest.start, out.hottest.end, out.hottest.high_f) == (date(2026, 6, 10), date(2026, 6, 16), 95.0)
    assert (out.coldest.start, out.coldest.end, out.coldest.low_f) == (date(2026, 6, 3), date(2026, 6, 9), 35.0)


def test_each_season_records_its_rain_frosts_heat_and_the_care_he_logged():
    days = with_frosts(spell(date(2026, 2, 1), date(2026, 3, 11), rain=0.5), date(2026, 2, 3), date(2026, 2, 4)) | {
        date(2026, 3, 5): DayWeather(date(2026, 3, 5), 60, 96, 0, 5)
    }
    care = [(date(2026, 2, 3), LogAction.sheltered), (date(2026, 3, 6), LogAction.watered), (date(2026, 3, 7), LogAction.watered)]

    out = almanac(days, care, NORTH, date(2026, 3, 11))

    assert [(s.season, s.start, s.days, s.rain_in, s.frost_nights, s.hot_days, s.watered, s.sheltered) for s in out.seasons] == [
        ("spring", date(2026, 3, 1), 10, 4.5, 0, 1, 2, 0),
        ("winter", date(2025, 12, 1), 28, 13.0, 2, 0, 0, 1),
    ]


async def test_the_almanac_reads_his_stored_days_and_care_logs(client, session, garden, pot, caplog):
    caplog.set_level(logging.INFO, logger="app")
    today = DEFAULT_NOW.date()
    for n in range(1, 41):
        session.add(WeatherDay(garden_id=garden.id, day=today - timedelta(days=n), temp_min_f=30 if n == 5 else 40,
                               temp_max_f=55, precip_in=0.1, wind_gust_mph=5, fetched_at=DEFAULT_NOW))
    session.add(WeatherDay(garden_id=garden.id, day=today + timedelta(days=1), temp_min_f=10, temp_max_f=20,
                           precip_in=0, wind_gust_mph=5, fetched_at=DEFAULT_NOW))
    await session.commit()
    await log(session, pot, LogAction.watered, at(date(2026, 1, 10)))
    await log(session, pot, LogAction.sheltered, at(date(2026, 1, 9)))
    await log(session, pot, LogAction.looked_ok, at(date(2026, 1, 9)))

    r = await client.get("/api/almanac")

    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["measured_days"], body["since"], body["enough"]) == (40, "2025-12-06", True)
    assert body["coldest"]["low_f"] == 38.6
    winter = body["seasons"][0]
    assert (winter["season"], winter["days"], winter["frost_nights"], winter["watered"], winter["sheltered"]) == (
        "winter", 40, 1, 1, 1
    )
    assert "[read_almanac] garden=1 measured_days=40 enough=True" in caplog.text


async def test_a_moved_garden_keeps_only_its_new_place_s_days(client, session, garden):
    garden.moved_on = date(2026, 1, 1)
    garden.moved_at = datetime(2026, 1, 1, tzinfo=UTC)
    for n in range(1, 61):
        session.add(WeatherDay(garden_id=garden.id, day=DEFAULT_NOW.date() - timedelta(days=n), temp_min_f=40,
                               temp_max_f=55, precip_in=0, wind_gust_mph=5, fetched_at=datetime(2025, 11, 1, tzinfo=UTC)))
    await session.commit()

    body = (await client.get("/api/almanac")).json()

    assert (body["measured_days"], body["enough"], body["months"]) == (14, False, [])
