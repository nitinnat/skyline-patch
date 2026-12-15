from datetime import date, datetime, time, timedelta

import httpx
import pytest
from sqlalchemy import func, select

from app.models import Limit, PotSize, QuestKind, Stage, Sun, WeatherHour
from app.quests.router import headline
from app.quests.rules import PlantFacts, PotFacts, generate_quests
from app.weather.client import DayWeather, HourWeather, fetch_forecast
from app.weather.figures import Coming, Reading, coming, night_lows
from app.weather import service as weather_service
from tests.conftest import DEFAULT_NOW
from tests.fakes import HANDLERS, WEATHER_HOST, forecast_body, refuse

D = date(2026, 1, 15)
MILD = {D + timedelta(days=n): DayWeather(D + timedelta(days=n), 50, 75, 0.0, 5) for n in range(-1, 4)}


def at(day: int, hour: int) -> datetime:
    return datetime.combine(D + timedelta(days=day), time(hour))


def hours(temp=50.0, gust=5.0, **changes: tuple[float, float]) -> list[HourWeather]:
    """Four days of hours from the start of today, as a fetch stores; a change maps "d<day>h<hour>" to (temp, gust)."""
    found = {at(day, hour): (temp, gust) for day in range(4) for hour in range(24)}
    for key, figures in changes.items():
        day, hour = key[1:].split("h")
        found[at(int(day), int(hour))] = figures
    return [HourWeather(when, *figures) for when, figures in found.items()]


# A low of 38°F at 6 am today and nights of 44°F after it.
NIGHTS = {f"d{day}h{hour}": (44.0, 5.0) for day in range(3) for hour in (*range(9), *range(18, 24))}
COLD_MORNING = hours(temp=60.0, **NIGHTS | {"d0h6": (38.0, 5.0)})
# 40 mph gusts that peak at 1 pm today.
GUSTY_AFTERNOON = hours(d0h12=(50.0, 34.0), d0h13=(50.0, 40.0), d0h14=(50.0, 31.0))


def basil(lo=40, wind=30) -> PotFacts:
    plant = PlantFacts(1, "basil", Stage.growing, 3, lo, 95, wind, D)
    return PotFacts(1, PotSize.M, False, 1.0, Sun.SE, True, (plant,), D, None)


def shelter(found: Coming | None, pot: PotFacts | None = None) -> list[str]:
    return [q.reason for q in generate_quests([pot or basil()], MILD, D, found) if q.kind is QuestKind.protect]


def test_this_mornings_low_is_not_counted_in_the_afternoon():
    afternoon = coming(COLD_MORNING, at(0, 15))

    assert afternoon.nights == (Reading(44.0, "tonight"), Reading(44.0, "tomorrow night"))
    assert shelter(afternoon) == []
    assert headline(MILD, D, afternoon) is None


def test_a_low_still_ahead_before_dawn_is_tonight():
    assert shelter(coming(COLD_MORNING, at(0, 3))) == ["Down to 38°F tonight; it suffers below 40°F."]


def test_the_colder_night_is_named():
    found = coming(hours(d1h4=(39.0, 5.0), d2h5=(33.0, 5.0)), at(0, 15))

    assert shelter(found) == ["Down to 33°F tomorrow night; it suffers below 40°F."]


def test_frost_is_named_for_the_night_it_comes():
    frosty_morning = hours(d0h6=(28.0, 5.0))
    frost_tonight = hours(d1h5=(31.0, 5.0))
    frost_tomorrow_night = hours(d1h20=(30.0, 5.0))

    assert headline(MILD, D, coming(frosty_morning, at(0, 15))) is None
    assert headline(MILD, D, coming(frosty_morning, at(0, 3))) == "Frost tonight"
    assert headline(MILD, D, coming(frost_tonight, at(0, 15))) == "Frost tonight"
    assert headline(MILD, D, coming(frost_tomorrow_night, at(0, 15))) == "Frost tomorrow night"


def test_daytime_hours_are_not_a_night():
    assert coming(hours(d1h12=(20.0, 5.0)), at(0, 15)).nights == (
        Reading(50.0, "tonight"), Reading(50.0, "tomorrow night")
    )


def test_gusts_are_named_for_when_they_peak_and_dropped_once_past():
    morning, evening = coming(GUSTY_AFTERNOON, at(0, 9)), coming(GUSTY_AFTERNOON, at(0, 18))

    assert shelter(morning) == ["Gusts to 40 mph this afternoon; it suffers above 30 mph."]
    assert headline(MILD, D, morning) == "Windy today"
    assert shelter(evening) == []
    assert headline(MILD, D, evening) is None


def test_the_cause_keeps_the_night_and_the_time_of_day():
    night = coming(hours(d1h5=(38.0, 5.0)), at(0, 15))
    gusts = coming(GUSTY_AFTERNOON, at(0, 9))

    assert [
        (q.cause, q.forecast)
        for found in (night, gusts)
        for q in generate_quests([basil()], MILD, D, found)
        if q.kind is QuestKind.protect
    ] == [(Limit.cold, "Down to 38°F tonight"), (Limit.wind, "Gusts to 40 mph this afternoon")]


@pytest.mark.parametrize(
    ("hour", "when"), [(7, "this morning"), (12, "this afternoon"), (17, "this afternoon"), (19, "this evening")]
)
def test_a_gust_names_the_part_of_the_day(hour, when):
    assert coming(hours(**{f"d0h{hour}": (50.0, 40.0)}), at(0, 6)).gust == Reading(40.0, when)


def test_tomorrows_gusts_are_not_today():
    assert coming(hours(d1h13=(50.0, 60.0)), at(0, 15)).gust == Reading(5.0, "this afternoon")


def test_the_current_hour_still_counts():
    assert coming(hours(d0h15=(50.0, 45.0)), datetime.combine(D, time(15, 40))).gust == Reading(45.0, "this afternoon")


def test_a_half_degree_rounds_up_as_the_weather_sheet_does():
    assert shelter(coming(hours(d1h5=(40.5, 5.0)), at(0, 15)), basil(lo=45)) == [
        "Down to 41°F tonight; it suffers below 45°F."
    ]


def test_just_after_midnight_tomorrow_night_is_still_whole():
    found = coming(hours(d3h4=(36.0, 5.0)), datetime.combine(D + timedelta(days=1), time(0, 30)))

    assert found.nights == (Reading(50.0, "tonight"), Reading(36.0, "tomorrow night"))


def test_hours_that_stop_before_tomorrow_night_ends_are_not_used():
    through_day_after_tomorrow = [hour for hour in hours() if hour.at < at(3, 0)]

    assert coming(through_day_after_tomorrow, at(0, 15)) is not None
    assert coming(through_day_after_tomorrow, at(1, 0)) is None
    assert coming(hours(), at(2, 15)) is None


def test_without_hours_ahead_the_days_stand_in():
    assert coming([], at(0, 15)) is None
    assert coming(hours(), at(3, 0)) is None
    cold = MILD | {D: DayWeather(D, 38, 75, 0.0, 40)}

    assert [q.reason for q in generate_quests([basil()], cold, D) if q.kind is QuestKind.protect] == [
        "Low of 38°F coming, it suffers below 40°F."
    ]
    assert headline(MILD | {D: DayWeather(D, 30, 75, 0.0, 5)}, D) == "Frost tonight"


COLD_TONIGHT = hours(**{f"d1h{hour}": (35.0, 5.0) for hour in range(6)})


async def today(client) -> dict:
    response = await client.get("/api/today")
    assert response.status_code == 200
    return response.json()


async def test_the_today_panel_names_the_night(client, plant, set_weather):
    set_weather(hours=COLD_TONIGHT)

    found = await today(client)

    assert [q["reason"] for q in found["quests"] if q["kind"] == "protect"] == [
        "Down to 35°F tonight; it suffers below 40°F."
    ]
    assert (found["weather"]["temp_min_f"], found["tonight_low_f"]) == (50.0, 35.0)
    assert (await client.get("/api/outlook")).json()["days"][0]["temp_min_f"] == 50.0


async def test_the_today_panel_keeps_the_daily_wording_without_hours(client, plant, set_weather):
    set_weather(temp_min_f={1: 35.0})

    found = await today(client)

    assert [q["reason"] for q in found["quests"] if q["kind"] == "protect"] == [
        "Low of 35°F coming, it suffers below 40°F."
    ]
    assert found["tonight_low_f"] == 50.0
    assert (await client.get("/api/outlook")).json()["days"][0]["temp_min_f"] == 35.0


async def test_only_four_days_of_hours_from_today_are_kept(client, session, plant, set_weather):
    set_weather(hours=[HourWeather(at(-1, 23), 50.0, 5.0), *hours(), HourWeather(at(4, 0), 50.0, 5.0)])

    await today(client)

    kept = (await session.execute(select(func.min(WeatherHour.at), func.max(WeatherHour.at), func.count()))).one()
    assert tuple(kept) == (at(0, 0), at(3, 23), 96)


async def test_after_two_days_of_failed_fetches_the_days_stand_in(client, plant, set_weather, set_now, monkeypatch):
    set_weather(hours=hours(), temp_min_f={3: 35.0})
    await today(client)
    monkeypatch.setitem(HANDLERS, WEATHER_HOST, refuse)
    set_now(DEFAULT_NOW + timedelta(days=2))

    found = await today(client)

    assert [q["reason"] for q in found["quests"] if q["kind"] == "protect"] == [
        "Low of 35°F coming, it suffers below 40°F."
    ]


async def test_moving_the_garden_forgets_the_hours(client, session, plant, set_weather):
    set_weather(hours=COLD_TONIGHT)
    await today(client)

    assert (await client.patch("/api/garden", json={"latitude": 41.0})).status_code == 200

    assert await session.scalar(select(func.count()).select_from(WeatherHour)) == 0


def test_the_fake_forecast_sends_the_hours_as_open_meteo_does():
    body = forecast_body(D, hours=[HourWeather(at(0, 6), 38.0, 12.5)])

    assert body["hourly"] == {"time": ["2026-01-15T06:00"], "temperature_2m": [38.0], "wind_gusts_10m": [12.5]}


async def test_an_hour_with_a_null_is_left_out_and_a_repeated_hour_kept_once():
    body = forecast_body(D, hours=[HourWeather(at(0, 1), 40.0, 5.0), HourWeather(at(0, 1), 41.0, 6.0)])
    body["hourly"]["time"].append("2026-01-15T02:00")
    body["hourly"]["temperature_2m"].append(None)
    body["hourly"]["wind_gusts_10m"].append(7.0)
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(200, json=body))) as http:
        _, found = await fetch_forecast(40.0, -100.0, "UTC", http)

    assert found == [HourWeather(at(0, 1), 41.0, 6.0)]


@pytest.mark.parametrize("time_", ["2026-01-15T06:00Z", "2026-01-15T06:00+02:00", 1768456800])
async def test_an_hour_with_a_timezone_is_not_a_forecast(time_):
    body = forecast_body(D, hours=[HourWeather(at(0, 6), 38.0, 5.0)])
    body["hourly"]["time"] = [time_]
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(200, json=body))) as http:
        with pytest.raises(ValueError):
            await fetch_forecast(40.0, -100.0, "UTC", http)


async def test_an_hour_with_a_timezone_is_a_failed_fetch(client, garden, plant, set_weather, monkeypatch):
    set_weather(hours=hours())
    answer = HANDLERS[WEATHER_HOST]

    def with_an_offset(request: httpx.Request) -> httpx.Response:
        body = answer(request).json()
        body["hourly"]["time"] = [f"{hour}Z" for hour in body["hourly"]["time"]]
        return httpx.Response(200, json=body)

    monkeypatch.setitem(HANDLERS, WEATHER_HOST, with_an_offset)

    await today(client)

    assert garden.id in weather_service.retry_at


async def test_hours_of_unequal_length_are_not_a_forecast():
    body = forecast_body(D, hours=hours())
    body["hourly"]["wind_gusts_10m"].pop()
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(200, json=body))) as http:
        with pytest.raises(ValueError):
            await fetch_forecast(40.0, -100.0, "UTC", http)


def test_each_night_the_hours_cover_whole_is_under_the_day_it_starts():
    lows = night_lows(hours(d0h2=(30.0, 5.0), d0h20=(41.0, 5.0), d1h4=(39.0, 5.0), d1h12=(20.0, 5.0), d2h5=(33.0, 5.0)))

    assert lows == {D: 39.0, D + timedelta(days=1): 33.0, D + timedelta(days=2): 50.0}
    assert night_lows([hour for hour in hours() if hour.at < at(2, 8)]) == {D: 50.0}
    assert night_lows([]) == {}


# Tonight's pre-dawn low is 39°F and tomorrow night's 33°F, so the calendar days' lows are tomorrow's 39°F and the
# day after's 33°F. The frontend's Weather sheet test draws this Tomorrow row.
COLDER_TOMORROW_NIGHT = {"hours": hours(d1h4=(39.0, 5.0), d2h5=(33.0, 5.0)), "temp_min_f": {1: 39.0, 2: 33.0}}


async def test_the_weather_sheet_shows_the_low_the_quest_names_on_the_night_it_names(client, plant, set_weather):
    set_weather(**COLDER_TOMORROW_NIGHT)

    found = await today(client)
    days = (await client.get("/api/outlook")).json()["days"]

    assert [q["reason"] for q in found["quests"] if q["kind"] == "protect"] == [
        "Down to 33°F tomorrow night; it suffers below 40°F."
    ]
    assert days[0] == {
        "day": "2026-01-16", "temp_min_f": 33.0, "temp_max_f": 75.0, "precip_in": 0.0, "wind_gust_mph": 5.0,
        "sky": "clear", "notes": [{"kind": "cold", "text": "Low of about 33°F: Basil may want shelter."}],
    }
    assert [day["temp_min_f"] for day in days] == [33.0, 50.0, 50.0, 50.0, 50.0, 50.0]
    assert (await client.get("/api/wrap-up")).json()["tomorrow"] == "Tomorrow: dry, 75°F high and 33°F low."


async def test_beyond_the_hours_a_day_keeps_its_own_low(client, plant, set_weather):
    set_weather(hours=hours(), temp_min_f={3: 35.0, 4: 30.0})

    days = (await client.get("/api/outlook")).json()["days"]

    assert [day["temp_min_f"] for day in days] == [50.0, 50.0, 35.0, 30.0, 50.0, 50.0]
