from datetime import date, timedelta

import httpx
import pytest

from app.models import WeatherDay
from app.weather.conditions import Condition, condition_for
from tests.conftest import DEFAULT_NOW
from tests.fakes import HANDLERS, WEATHER_HOST, forecast, refuse

OBSERVED = DEFAULT_NOW - timedelta(minutes=15)
CURRENT = {"time": int(OBSERVED.timestamp()), "interval": 900, "weather_code": 61, "temperature_2m": 48.2,
           "cloud_cover": 96, "precipitation": 0.04, "wind_speed_10m": 12.3, "wind_direction_10m": 225, "is_day": 1}
RAINY = {"condition": "rain", "temperature_f": 48.2, "cloud_cover": 96, "precipitation_in": 0.04, "wind_mph": 12.3,
         "wind_direction_deg": 225, "is_day": True, "observed_at": "2026-01-15T17:45:00Z", "dry_days": None,
         "yesterday_wind_deg": None}
UNKNOWN = {"condition": "unknown", "temperature_f": None, "cloud_cover": None, "precipitation_in": None,
           "wind_mph": None, "wind_direction_deg": None, "is_day": None, "observed_at": None, "dry_days": None,
           "yesterday_wind_deg": None}


@pytest.mark.parametrize(
    ("codes", "condition"),
    [
        ((0, 1), Condition.clear),
        ((2,), Condition.partly_cloudy),
        ((3,), Condition.cloudy),
        ((45, 48), Condition.fog),
        ((51, 53, 55, 56, 57), Condition.drizzle),
        ((61, 63, 66, 80, 81), Condition.rain),
        ((65, 67, 82), Condition.heavy_rain),
        ((71, 73, 75, 77, 85, 86), Condition.snow),
        ((95, 96, 99), Condition.storm),
        ((4, 50, 100, -1), Condition.unknown),
    ],
)
def test_wmo_codes_map_to_conditions(codes, condition):
    assert {condition_for(code) for code in codes} == {condition}


@pytest.fixture
def open_meteo_now(monkeypatch):
    """The weather host answers current conditions with `answer` and forecasts as usual, and records each request."""
    seen: list[httpx.Request] = []
    answer = {"current": CURRENT, "timezone": "America/Denver"}
    daily = forecast()

    def handler(request: httpx.Request) -> httpx.Response:
        if "daily" in request.url.params:
            return daily(request)
        seen.append(request)
        return answer["respond"](request) if "respond" in answer else httpx.Response(200, json=answer)

    monkeypatch.setitem(HANDLERS, WEATHER_HOST, handler)
    return seen, answer


async def now(client) -> dict:
    response = await client.get("/api/weather/now")
    assert response.status_code == 200
    return response.json()


async def test_current_conditions_for_the_gardens_place(client, garden, open_meteo_now):
    seen, _ = open_meteo_now

    assert await now(client) == RAINY
    [request] = seen
    assert str(request.url.copy_with(query=None)) == "https://api.open-meteo.com/v1/forecast"
    assert dict(request.url.params) == {
        "latitude": "40.0", "longitude": "-100.0", "timezone": "America/Chicago",
        "current": "weather_code,temperature_2m,cloud_cover,precipitation,wind_speed_10m,wind_direction_10m,is_day",
        "temperature_unit": "fahrenheit", "wind_speed_unit": "mph", "precipitation_unit": "inch",
        "timeformat": "unixtime",
    }
    assert request.headers["User-Agent"] == "garden-game/0.1"


async def test_current_conditions_are_kept_for_ten_minutes(client, garden, set_now, open_meteo_now):
    seen, answer = open_meteo_now
    await now(client)
    answer["current"] = {**CURRENT, "weather_code": 0, "is_day": 0}

    set_now(DEFAULT_NOW + timedelta(minutes=9))
    assert (await now(client))["condition"] == "rain" and len(seen) == 1

    set_now(DEFAULT_NOW + timedelta(minutes=11))
    later = await now(client)
    assert (later["condition"], later["is_day"], len(seen)) == ("clear", False, 2)


@pytest.mark.parametrize(
    "respond",
    [
        refuse,
        lambda request: httpx.Response(500),
        lambda request: httpx.Response(200, text="<html>busy</html>"),
        lambda request: httpx.Response(200, json={"current": {**CURRENT, "temperature_2m": None}}),
        lambda request: httpx.Response(200, json={"hourly": {}}),
    ],
)
async def test_a_failure_answers_unknown_and_waits_before_asking_again(client, garden, set_now, open_meteo_now, respond):
    seen, answer = open_meteo_now
    answer["respond"] = respond

    assert await now(client) == UNKNOWN
    del answer["respond"]
    set_now(DEFAULT_NOW + timedelta(minutes=5))
    assert await now(client) == UNKNOWN and len(seen) == 1
    set_now(DEFAULT_NOW + timedelta(minutes=11))
    assert await now(client) == RAINY and len(seen) == 2


async def test_a_new_place_forgets_the_current_conditions(client, garden, open_meteo_now):
    seen, _ = open_meteo_now
    await now(client)

    await client.patch("/api/garden", json={"latitude": 41.5, "longitude": -101.25})

    assert await now(client) == RAINY and len(seen) == 2
    assert (seen[1].url.params["latitude"], seen[1].url.params["longitude"]) == ("41.5", "-101.25")


async def test_a_name_change_keeps_the_current_conditions(client, garden, open_meteo_now):
    seen, _ = open_meteo_now
    await now(client)
    await client.patch("/api/garden", json={"name": "Terrace"})

    await now(client)

    assert len(seen) == 1


@pytest.mark.parametrize(("rain", "dry"), [((0.0, 0.0, 0.3, 0.0, 0.005), 2), ((0.0, 0.0, 0.0, 0.0, 0.2), 0), ((0.0,), 1)])
async def test_dry_days_count_back_from_yesterday(client, session, garden, open_meteo_now, rain, dry):
    yesterday = date(2026, 1, 14)
    for back, inches in enumerate(reversed(rain)):
        session.add(WeatherDay(garden_id=garden.id, day=yesterday - timedelta(days=back), temp_min_f=30.0,
                               temp_max_f=45.0, precip_in=inches, wind_gust_mph=5.0, fetched_at=DEFAULT_NOW))
    session.add(WeatherDay(garden_id=garden.id, day=yesterday + timedelta(days=1), temp_min_f=30.0, temp_max_f=45.0,
                           precip_in=0.5, wind_gust_mph=5.0, fetched_at=DEFAULT_NOW))
    await session.commit()

    assert (await now(client))["dry_days"] == dry


async def test_yesterday_wind_is_the_stored_dominant_direction(client, session, garden, open_meteo_now):
    for day, wind in ((date(2026, 1, 13), 90.0), (date(2026, 1, 14), 185.0), (date(2026, 1, 15), 10.0)):
        session.add(WeatherDay(garden_id=garden.id, day=day, temp_min_f=30.0, temp_max_f=45.0, precip_in=0.0,
                               wind_gust_mph=5.0, wind_dir_deg=wind, fetched_at=DEFAULT_NOW))
    await session.commit()

    assert (await now(client))["yesterday_wind_deg"] == 185.0


async def test_current_conditions_need_a_garden(client):
    assert (await client.get("/api/weather/now")).status_code == 404


async def test_timezone_for_coordinates(client, open_meteo_now):
    seen, _ = open_meteo_now

    r = await client.get("/api/timezone", params={"lat": 39.74, "lon": -104.99})

    assert r.status_code == 200 and r.json() == {"timezone": "America/Denver"}
    assert (seen[0].url.params["timezone"], seen[0].url.params["latitude"]) == ("auto", "39.74")
    assert seen[0].headers["User-Agent"] == "garden-game/0.1"


@pytest.mark.parametrize("params", [{"lat": 90.5, "lon": 0}, {"lat": 0, "lon": 181}, {"lat": 10}])
async def test_timezone_needs_real_coordinates(client, params):
    assert (await client.get("/api/timezone", params=params)).status_code == 422


@pytest.mark.parametrize(
    "respond",
    [refuse, lambda request: httpx.Response(503), lambda request: httpx.Response(200, json={"timezone": "Mars/Olympus"})],
)
async def test_timezone_failure_is_502(client, open_meteo_now, respond):
    _, answer = open_meteo_now
    answer["respond"] = respond

    r = await client.get("/api/timezone", params={"lat": 39.74, "lon": -104.99})

    assert r.status_code == 502 and r.json() == {"detail": "Timezone lookup is unavailable."}
