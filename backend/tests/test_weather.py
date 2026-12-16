import asyncio
import json
import logging
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import httpx
import pytest
from sqlalchemy import func, select

from app.config import settings
from app.models import PotSize, Sun, WeatherDay
from app.quests.economy import MAX_INTERVAL_DAYS
from app.quests.rules import PotFacts, rained_on
from app.weather import client
from app.weather.client import DayWeather, fetch_forecast
from app.weather.service import OUTLOOK_DAYS, QUEST_DAYS_AHEAD, forget_forecast, get_weather, retry_at
from tests.fakes import forecast_body

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "open_meteo.json").read_text())
NOW = datetime(2026, 1, 15, 18, 0, tzinfo=UTC)
TODAY = date(2026, 1, 15)
WINDOW = [TODAY + timedelta(days=offset) for offset in range(-30, 4)]
FETCHED = [TODAY + timedelta(days=offset) for offset in range(-30, 7)]
DAYS = len(FETCHED)
MILD = {day: DayWeather(day, temp_min_f=50.0, temp_max_f=75.0, precip_in=0.0, wind_gust_mph=5.0, weather_code=1)
        for day in FETCHED}
QUEST_DAYS = {day: MILD[day] for day in WINDOW}
VARIABLES = ["temperature_2m_max", "temperature_2m_min", "precipitation_sum", "wind_gusts_10m_max"]


def with_daily(**changes) -> dict:
    return {"daily": {**forecast_body(TODAY)["daily"], **changes}}


FAILURES = {
    "connection refused": httpx.ConnectError("refused"),
    "timeout": httpx.ReadTimeout("slow"),
    "server error": (500, "{}"),
    "bad request": (400, '{"error": true, "reason": "Invalid timezone"}'),
    "redirect": (302, ""),
    "html": (200, "<html>Down for maintenance</html>"),
    "empty body": (200, ""),
    "json list": [],
    "no daily block": {"error": True, "reason": "Too many requests"},
    "daily is null": {"daily": None},
    "missing variable": {"daily": {key: value for key, value in with_daily()["daily"].items() if key != VARIABLES[3]}},
    "arrays of unequal length": with_daily(precipitation_sum=[0.0] * (DAYS - 1)),
    "text for a number": with_daily(temperature_2m_min=["cold"] * DAYS),
    "not a number": (200, json.dumps(with_daily(temperature_2m_max=[float("nan")] * DAYS))),
    "not a date": with_daily(time=["soon"] * DAYS),
    "repeated day": with_daily(time=[TODAY.isoformat()] * DAYS),
    "a wind direction past a full turn": with_daily(wind_direction_10m_dominant=[361.0] * DAYS),
    "every day has a null": with_daily(precipitation_sum=[None] * DAYS),
    "no days": with_daily(**{name: [] for name in ["time", *VARIABLES]}),
}
failures = pytest.mark.parametrize("answer", FAILURES.values(), ids=list(FAILURES))


class Meteo:
    """Answers every request with `answer`: an exception to raise, a (status, text) pair, or a JSON body for a 200."""

    def __init__(self):
        self.requests: list[httpx.Request] = []
        self.answer = FIXTURE
        self.http = httpx.AsyncClient(transport=httpx.MockTransport(self))

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if isinstance(self.answer, Exception):
            raise self.answer
        if isinstance(self.answer, tuple):
            return httpx.Response(self.answer[0], text=self.answer[1])
        return httpx.Response(200, json=self.answer)


@pytest.fixture
async def meteo():
    meteo = Meteo()
    yield meteo
    await meteo.http.aclose()


def warnings(caplog) -> list[str]:
    return [record.getMessage() for record in caplog.records if record.levelno == logging.WARNING]


def failed(reason: str) -> list[str]:
    return [f"[get_weather] garden=1 fetch failed ({reason}), no retry before 2026-01-15T18:10:00+00:00"]


async def cached_rows(session) -> int:
    return await session.scalar(select(func.count()).select_from(WeatherDay))


async def test_fetch_forecast_parses_open_meteo(meteo):
    days, hours = await fetch_forecast(40.0, -100.0, "America/Chicago", meteo.http)

    assert days == [
        DayWeather(date(2026, 1, 13), temp_min_f=25.0, temp_max_f=41.0, precip_in=0.0, wind_gust_mph=12.0, weather_code=1,
                   wind_dir_deg=200),
        DayWeather(date(2026, 1, 14), temp_min_f=28.5, temp_max_f=45.5, precip_in=0.0, wind_gust_mph=18.5, weather_code=3,
                   wind_dir_deg=185),
        DayWeather(date(2026, 1, 15), temp_min_f=22.0, temp_max_f=38.0, precip_in=0.25, wind_gust_mph=31.0, weather_code=71,
                   wind_dir_deg=330),
        DayWeather(date(2026, 1, 16), temp_min_f=12.5, temp_max_f=30.5, precip_in=0.5, wind_gust_mph=24.0, weather_code=73,
                   wind_dir_deg=350),
        DayWeather(date(2026, 1, 17), temp_min_f=18.0, temp_max_f=36.0, precip_in=0.0, wind_gust_mph=9.5, weather_code=2,
                   wind_dir_deg=290),
        DayWeather(date(2026, 1, 18), temp_min_f=27.0, temp_max_f=44.0, precip_in=0.0, wind_gust_mph=15.0, weather_code=0,
                   wind_dir_deg=270),
        DayWeather(date(2026, 1, 19), temp_min_f=30.0, temp_max_f=47.5, precip_in=0.0, wind_gust_mph=11.0, weather_code=1,
                   wind_dir_deg=225),
        DayWeather(date(2026, 1, 20), temp_min_f=33.5, temp_max_f=51.0, precip_in=0.1, wind_gust_mph=20.5, weather_code=61,
                   wind_dir_deg=160),
        DayWeather(date(2026, 1, 21), temp_min_f=24.0, temp_max_f=39.0, precip_in=0.0, wind_gust_mph=28.0, weather_code=3,
                   wind_dir_deg=315),
    ]
    assert hours == []
    [request] = meteo.requests
    assert request.method == "GET"
    assert str(request.url.copy_with(query=None)) == f"{settings.weather_base_url}/v1/forecast"
    assert dict(request.url.params) == {
        "latitude": "40.0",
        "longitude": "-100.0",
        "timezone": "America/Chicago",
        "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max,weather_code,"
                 "wind_direction_10m_dominant",
        "hourly": "temperature_2m,wind_gusts_10m",
        "past_days": "30",
        "forecast_days": "7",
        "temperature_unit": "fahrenheit",
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
    }
    assert request.extensions["timeout"] == {"connect": 5, "read": 5, "write": 5, "pool": 5}


@pytest.mark.parametrize("variable", VARIABLES)
async def test_null_values_skip_the_day(meteo, variable):
    values = FIXTURE["daily"][variable]
    meteo.answer = {**FIXTURE, "daily": {**FIXTURE["daily"], variable: [*values[:3], None, *values[4:]]}}

    days, _ = await fetch_forecast(40.0, -100.0, "America/Chicago", meteo.http)

    assert [day.day.day for day in days] == [13, 14, 15, 17, 18, 19, 20, 21]


async def test_a_day_whose_sky_is_unknown_is_kept(meteo):
    codes = FIXTURE["daily"]["weather_code"]
    meteo.answer = {**FIXTURE, "daily": {**FIXTURE["daily"], "weather_code": [*codes[:3], None, *codes[4:]]}}

    days, _ = await fetch_forecast(40.0, -100.0, "America/Chicago", meteo.http)

    assert [day.weather_code for day in days] == [1, 3, 71, None, 2, 0, 1, 61, 3]


async def test_a_day_whose_wind_direction_is_unknown_is_kept(meteo):
    directions = FIXTURE["daily"]["wind_direction_10m_dominant"]
    meteo.answer = {**FIXTURE, "daily": {**FIXTURE["daily"], "wind_direction_10m_dominant": [None, *directions[1:]]}}

    days, _ = await fetch_forecast(40.0, -100.0, "America/Chicago", meteo.http)

    assert [day.wind_dir_deg for day in days] == [None, *directions[1:]]


def test_past_days_cover_the_longest_watering_interval():
    assert client.PAST_DAYS >= MAX_INTERVAL_DAYS


def test_forecast_body_answers_the_days_the_app_asks_for():
    body = forecast_body(TODAY, temp_min_f={1: 28.0}, precip_in={-30: 0.6})

    assert body["daily"]["time"] == [day.isoformat() for day in FETCHED]
    assert body["daily"]["temperature_2m_min"] == [50.0] * 31 + [28.0] + [50.0] * 5
    assert body["daily"]["temperature_2m_max"] == [75.0] * DAYS
    assert body["daily"]["precipitation_sum"] == [0.6] + [0.0] * 36
    assert body["daily"]["wind_gusts_10m_max"] == [5.0] * DAYS


def test_forecast_body_has_the_shape_of_a_real_answer():
    body = forecast_body(TODAY, past_days=2, temp_min_f={0: 28.0, 3: None}, precip_in={-2: 0.6})

    assert body["daily"].keys() == FIXTURE["daily"].keys()
    assert body["daily"]["time"] == FIXTURE["daily"]["time"]
    assert body["daily"]["temperature_2m_min"] == [50.0, 50.0, 28.0, 50.0, 50.0, None, 50.0, 50.0, 50.0]
    assert body["daily"]["temperature_2m_max"] == [75.0] * 9
    assert body["daily"]["precipitation_sum"] == [0.6] + [0.0] * 8
    assert body["daily"]["wind_gusts_10m_max"] == [5.0] * 9
    assert body["daily"]["weather_code"] == [1] * 9
    assert body["daily"]["wind_direction_10m_dominant"] == [None] * 9


@pytest.mark.parametrize("overrides", [{"temp_min": {0: 28.0}}, {"temp_min_f": {7: 28.0}}, {"temp_min_f": {-31: 28.0}}])
def test_forecast_body_rejects_a_field_or_day_it_does_not_have(overrides):
    with pytest.raises((KeyError, ValueError)):
        forecast_body(TODAY, **overrides)


async def test_get_weather_caches_for_three_hours(session, garden, meteo):
    meteo.answer = forecast_body(TODAY)

    first = await get_weather(session, garden, NOW, meteo.http)
    second = await get_weather(session, garden, NOW + timedelta(hours=1), meteo.http)

    assert first == second == QUEST_DAYS
    assert list(first) == WINDOW
    assert len(meteo.requests) == 1
    params = meteo.requests[0].url.params
    assert (params["latitude"], params["longitude"], params["timezone"]) == ("40.0", "-100.0", "America/Chicago")

    await get_weather(session, garden, NOW + timedelta(hours=4), meteo.http)

    assert len(meteo.requests) == 2


async def test_get_weather_reads_as_far_ahead_as_it_is_asked_to(session, garden, meteo):
    meteo.answer = forecast_body(TODAY)

    week = await get_weather(session, garden, NOW, meteo.http, OUTLOOK_DAYS)

    assert week == MILD
    assert len(meteo.requests) == 1


async def test_the_default_reads_three_days_ahead_though_a_week_is_stored(session, garden, meteo):
    meteo.answer = forecast_body(TODAY)
    await get_weather(session, garden, NOW, meteo.http, OUTLOOK_DAYS)

    weather = await get_weather(session, garden, NOW + timedelta(hours=1), meteo.http)

    assert list(weather) == WINDOW
    assert max(weather) == TODAY + timedelta(days=QUEST_DAYS_AHEAD) == TODAY + timedelta(days=3)
    assert len(meteo.requests) == 1


async def store_three_days_ahead(session, garden, fetched_at: datetime) -> None:
    for day in WINDOW:
        session.add(WeatherDay(garden_id=garden.id, day=day, temp_min_f=50.0, temp_max_f=75.0, precip_in=0.0,
                               wind_gust_mph=5.0, fetched_at=fetched_at))
    await session.flush()


async def test_a_forecast_cached_three_days_ahead_is_fetched_again_for_the_week(session, garden, meteo):
    meteo.answer = forecast_body(TODAY)
    await store_three_days_ahead(session, garden, NOW - timedelta(hours=1))

    quest_days = await get_weather(session, garden, NOW, meteo.http)
    assert list(quest_days) == WINDOW and meteo.requests == []

    week = await get_weather(session, garden, NOW, meteo.http, OUTLOOK_DAYS)

    assert list(week) == FETCHED
    assert len(meteo.requests) == 1


async def test_a_forecast_that_stays_short_is_asked_for_no_more_than_every_ten_minutes(session, garden, meteo):
    meteo.answer = forecast_body(TODAY, temp_min_f={6: None})
    await store_three_days_ahead(session, garden, NOW - timedelta(hours=1))

    for minutes in (0, 5, 10):
        week = await get_weather(session, garden, NOW + timedelta(minutes=minutes), meteo.http, OUTLOOK_DAYS)
        assert list(week) == FETCHED[:-1]
    assert len(meteo.requests) == 1

    await get_weather(session, garden, NOW + timedelta(minutes=10, seconds=1), meteo.http, OUTLOOK_DAYS)
    assert len(meteo.requests) == 2


async def test_cache_is_stale_only_past_three_hours(session, garden, meteo):
    meteo.answer = forecast_body(TODAY)
    await get_weather(session, garden, NOW, meteo.http)

    await get_weather(session, garden, NOW + timedelta(hours=3), meteo.http)
    assert len(meteo.requests) == 1

    await get_weather(session, garden, NOW + timedelta(hours=3, seconds=1), meteo.http)
    assert len(meteo.requests) == 2

    await get_weather(session, garden, NOW + timedelta(hours=6), meteo.http)
    assert len(meteo.requests) == 2


async def test_refetch_replaces_the_cached_days(session, garden, meteo):
    meteo.answer = forecast_body(TODAY)
    await get_weather(session, garden, NOW, meteo.http)
    later = NOW + timedelta(hours=4)
    meteo.answer = forecast_body(TODAY, temp_min_f={0: 28.0}, precip_in={-1: 0.6})

    weather = await get_weather(session, garden, later, meteo.http)

    yesterday = TODAY - timedelta(days=1)
    assert weather == QUEST_DAYS | {
        TODAY: replace(MILD[TODAY], temp_min_f=28.0),
        yesterday: replace(MILD[yesterday], precip_in=0.6),
    }
    assert (await session.scalars(select(WeatherDay.fetched_at))).all() == [later] * DAYS


async def test_a_refresh_fills_in_the_wind_direction_of_a_day_already_stored(session, garden, meteo):
    await store_three_days_ahead(session, garden, NOW - timedelta(hours=4))
    meteo.answer = forecast_body(TODAY, wind_dir_deg={-30: 180.0, 0: 350.0})

    weather = await get_weather(session, garden, NOW, meteo.http)

    assert [day for day, row in weather.items() if row.wind_dir_deg is not None] == [WINDOW[0], TODAY]
    assert weather[TODAY].wind_dir_deg == 350.0
    stored = await session.scalar(select(WeatherDay.wind_dir_deg).where(WeatherDay.day == WINDOW[0]))
    assert stored == 180.0


async def test_a_day_with_a_null_is_not_cached(session, garden, meteo):
    meteo.answer = forecast_body(TODAY, wind_gust_mph={1: None})

    weather = await get_weather(session, garden, NOW, meteo.http)

    assert list(weather) == [day for day in WINDOW if day != TODAY + timedelta(days=1)]


async def test_days_outside_the_window_are_left_out(session, garden, meteo):
    meteo.answer = forecast_body(TODAY)
    await get_weather(session, garden, NOW, meteo.http)
    meteo.answer = forecast_body(TODAY + timedelta(days=2))

    weather = await get_weather(session, garden, NOW + timedelta(days=2), meteo.http)

    assert list(weather) == [day + timedelta(days=2) for day in WINDOW]
    assert await cached_rows(session) == DAYS + 2


async def test_a_forecast_for_a_day_now_past_is_replaced_by_the_measured_value(session, garden, meteo):
    rainy = TODAY + timedelta(days=1)
    pot = PotFacts(1, PotSize.M, False, 1.0, Sun.SE, True, (), None, None, TODAY, ())
    meteo.answer = forecast_body(TODAY, precip_in={1: 0.6})
    forecast = await get_weather(session, garden, NOW, meteo.http)
    meteo.answer = forecast_body(TODAY + timedelta(days=10))

    measured = await get_weather(session, garden, NOW + timedelta(days=10), meteo.http)

    assert forecast[rainy].precip_in == 0.6 and rained_on(pot, forecast, rainy)
    assert measured[rainy].precip_in == 0.0 and not rained_on(pot, measured, rainy)


async def test_a_moved_garden_still_waters_by_the_rain_that_fell_before_the_move(session, garden, meteo):
    yesterday = TODAY - timedelta(days=1)
    pot = PotFacts(1, PotSize.M, False, 1.0, Sun.SE, True, (), None, None, yesterday, ())
    meteo.answer = forecast_body(TODAY, precip_in={-1: 0.6})
    await get_weather(session, garden, NOW, meteo.http)
    garden.latitude = 41.0
    await forget_forecast(session, garden, NOW, garden.timezone)
    meteo.answer = FAILURES["server error"]

    weather = await get_weather(session, garden, NOW, meteo.http)

    assert garden.moved_on == TODAY
    assert list(weather) == WINDOW[:30] and rained_on(pot, weather, yesterday)


async def test_today_is_the_gardens_date(session, garden, meteo):
    for offset in range(-33, 8):
        day = TODAY + timedelta(days=offset)
        session.add(WeatherDay(garden_id=garden.id, day=day, temp_min_f=50.0, temp_max_f=75.0, precip_in=0.0,
                               wind_gust_mph=5.0, fetched_at=datetime(2026, 1, 16, 5, 0, tzinfo=UTC)))
    await session.flush()

    before_midnight = await get_weather(session, garden, datetime(2026, 1, 16, 5, 30, tzinfo=UTC), meteo.http)
    after_midnight = await get_weather(session, garden, datetime(2026, 1, 16, 6, 30, tzinfo=UTC), meteo.http)

    assert list(before_midnight) == WINDOW
    assert list(after_midnight) == [day + timedelta(days=1) for day in WINDOW]
    assert meteo.requests == []


async def test_get_weather_leaves_the_commit_to_the_caller(session, garden, meteo):
    await get_weather(session, garden, NOW, meteo.http)
    assert await cached_rows(session) == 9

    await session.rollback()

    assert await cached_rows(session) == 0


@failures
async def test_fetch_failure_returns_cached_rows(session, garden, meteo, caplog, answer):
    meteo.answer = forecast_body(TODAY)
    await get_weather(session, garden, NOW, meteo.http)
    meteo.answer = answer

    weather = await get_weather(session, garden, NOW + timedelta(hours=4), meteo.http)

    assert weather == QUEST_DAYS
    assert len(meteo.requests) == 2
    [warning] = warnings(caplog)
    assert warning.startswith("[get_weather]") and "\n" not in warning
    assert "40.0" not in warning and "-100.0" not in warning

    meteo.answer = forecast_body(TODAY)
    await get_weather(session, garden, NOW + timedelta(hours=4, minutes=5), meteo.http)

    assert len(meteo.requests) == 2


@failures
async def test_fetch_failure_with_no_cache_returns_empty(session, garden, meteo, caplog, answer):
    meteo.answer = answer

    assert await get_weather(session, garden, NOW, meteo.http) == {}
    assert len(meteo.requests) == 1
    assert len(warnings(caplog)) == 1 and warnings(caplog)[0].startswith("[get_weather]")


async def test_failed_fetch_is_not_retried_for_ten_minutes(session, garden, meteo, caplog):
    meteo.answer = forecast_body(TODAY)
    await get_weather(session, garden, NOW, meteo.http)
    failed = NOW + timedelta(hours=4)
    meteo.answer = httpx.ReadTimeout("slow")
    await get_weather(session, garden, failed, meteo.http)
    meteo.answer = forecast_body(TODAY, temp_min_f={0: 28.0})

    inside = await get_weather(session, garden, failed + timedelta(minutes=9, seconds=59), meteo.http)

    assert inside == QUEST_DAYS
    assert len(meteo.requests) == 2
    assert len(warnings(caplog)) == 1

    after = await get_weather(session, garden, failed + timedelta(minutes=10), meteo.http)

    assert after[TODAY].temp_min_f == 28.0
    assert len(meteo.requests) == 3


async def test_backoff_holds_with_no_cache(session, garden, meteo):
    meteo.answer = httpx.ConnectError("refused")
    await get_weather(session, garden, NOW, meteo.http)
    meteo.answer = forecast_body(TODAY)

    assert await get_weather(session, garden, NOW + timedelta(minutes=9, seconds=59), meteo.http) == {}
    assert len(meteo.requests) == 1

    assert await get_weather(session, garden, NOW + timedelta(minutes=10), meteo.http) == QUEST_DAYS
    assert len(meteo.requests) == 2


async def test_success_clears_the_backoff(session, garden, meteo):
    meteo.answer = httpx.ConnectError("refused")
    await get_weather(session, garden, NOW, meteo.http)
    assert retry_at == {garden.id: NOW + timedelta(minutes=10)}
    meteo.answer = forecast_body(TODAY)

    await get_weather(session, garden, NOW + timedelta(minutes=10), meteo.http)

    assert retry_at == {}


async def test_answer_with_no_usable_day_says_so(session, garden, meteo, caplog):
    meteo.answer = FAILURES["every day has a null"]

    await get_weather(session, garden, NOW, meteo.http)

    assert warnings(caplog) == failed("no usable days")


async def test_status_failure_logs_the_status_code(session, garden, meteo, caplog):
    meteo.answer = (503, "<html>Busy</html>")

    await get_weather(session, garden, NOW, meteo.http)

    assert warnings(caplog) == failed("HTTPStatusError 503")


async def test_one_attempt_is_bounded_in_total(session, garden, caplog, monkeypatch):
    async def hang(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(1)
        return httpx.Response(200, json=forecast_body(TODAY))

    monkeypatch.setattr(client, "FETCH_SECONDS", 0.01)

    async with httpx.AsyncClient(transport=httpx.MockTransport(hang)) as http:
        assert await get_weather(session, garden, NOW, http) == {}

    assert warnings(caplog) == failed("TimeoutError")
    assert retry_at == {garden.id: NOW + timedelta(minutes=10)}
