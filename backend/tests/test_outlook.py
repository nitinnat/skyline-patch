import json
import logging
from dataclasses import replace
from datetime import date, timedelta
from pathlib import Path

import httpx
from sqlalchemy import func, select

from app.models import Area, AreaKind, CareLog, Garden, Plant, Pot, PotSize, Quest, Room, Stage, Sun, WeatherDay
from app.beds.spacing import crop
from app.quests.outlook import ColdCrop, Note, NoteKind, cold_crops, days_ahead
from app.quests.rules import PlantFacts, PotFacts
from app.quests.sync import load_pot_facts
from app.weather.client import DayWeather
from tests.fakes import HANDLERS, WEATHER_HOST

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "open_meteo.json").read_text())

TODAY = date(2026, 1, 15)


def day(offset: int, low=50.0, high=75.0, rain=0.0, gust=5.0) -> DayWeather:
    return DayWeather(TODAY + timedelta(days=offset), low, high, rain, gust)


def weather(*days: DayWeather) -> dict[date, DayWeather]:
    return {found.day: found for found in [*(day(offset) for offset in range(-1, 7)), *days]}


def a_plant(plant_id: int, name: str, min_temp_f=40, max_temp_f=95, max_wind_mph=30) -> PlantFacts:
    return PlantFacts(plant_id, name, Stage.growing, 3, min_temp_f, max_temp_f, max_wind_mph, None)


def pot(pot_id: int, *plants: PlantFacts, **changes) -> PotFacts:
    return replace(PotFacts(pot_id, PotSize.M, False, 1.0, Sun.SE, True, plants, None, None, TODAY), **changes)


def notes(pots, forecast, beds=()) -> dict[int, list[Note]]:
    """Days from today to the notes of each day that has any."""
    return {
        (found.weather.day - TODAY).days: list(found.notes)
        for found in days_ahead(pots, beds, forecast, TODAY).days
        if found.notes
    }


def test_the_six_days_after_today_are_listed_and_a_mild_dry_day_has_no_note():
    ahead = days_ahead([pot(1, a_plant(1, "basil"))], (), weather(), TODAY)
    days = ahead.days

    assert ahead.week == ()
    assert [found.weather.day for found in days] == [TODAY + timedelta(days=offset) for offset in range(1, 7)]
    assert all(found.notes == () for found in days)


def test_a_day_the_forecast_lacks_is_left_out():
    forecast = weather()
    del forecast[TODAY + timedelta(days=4)]

    days = days_ahead([], (), forecast, TODAY).days

    assert [(found.weather.day - TODAY).days for found in days] == [1, 2, 3, 5, 6]


def test_a_plant_past_a_limit_on_every_day_the_forecast_has_is_past_it_every_day_ahead():
    forecast = weather(*(day(offset, low=30.0) for offset in range(1, 7)))
    del forecast[TODAY + timedelta(days=4)]

    assert days_ahead([pot(1, a_plant(1, "lemon", min_temp_f=32))], (), forecast, TODAY).week == (
        Note(NoteKind.cold, "Lows of about 30°F every day ahead: Lemon may want shelter."),
    )


def test_a_low_below_a_plants_limit_names_that_plant_on_that_day():
    pots = [pot(1, a_plant(1, "lemon", min_temp_f=32)), pot(2, a_plant(2, "kale", min_temp_f=10))]

    assert notes(pots, weather(day(3, low=30.4))) == {
        3: [Note(NoteKind.cold, "Low of about 30°F: Lemon may want shelter.")]
    }


def test_a_figure_is_rounded_half_up_as_the_days_ahead_show_it():
    forecast = weather(day(3, low=30.5), day(4, low=28.5))
    assert notes([pot(1, a_plant(1, "lemon"))], forecast) == {
        3: [Note(NoteKind.cold, "Low of about 31°F: Lemon may want shelter.")],
        4: [Note(NoteKind.cold, "Low of about 29°F: Lemon may want shelter.")],
    }


def test_the_plants_furthest_past_their_limit_are_named_first_and_the_rest_counted():
    pots = [
        pot(1, a_plant(1, "basil", min_temp_f=40), a_plant(2, "thyme", min_temp_f=20)),
        pot(2, a_plant(3, "lemon", min_temp_f=32)),
        pot(3, a_plant(4, "marble queen pothos", min_temp_f=45), a_plant(5, "basil", min_temp_f=40)),
        pot(4, a_plant(6, "mint", min_temp_f=35)),
    ]

    assert notes(pots, weather(day(2, low=30.0))) == {
        2: [Note(NoteKind.cold, "Low of about 30°F: Marble queen pothos, basil and 2 more may want shelter.")]
    }


def test_three_plants_are_all_named_and_a_fourth_is_the_first_to_be_counted():
    pots = [pot(at, a_plant(at, name, max_wind_mph=limit)) for at, (name, limit) in enumerate(
        (("marble queen pothos", 20), ("sweet cherry", 25), ("basil", 30), ("mint", 34)), start=1
    )]

    assert notes(pots, weather(day(1, gust=34.0), day(2, gust=40.0))) == {
        1: [Note(NoteKind.wind, "Gusts of about 34 mph: Marble queen pothos, sweet cherry and basil may want shelter.")],
        2: [Note(NoteKind.wind, "Gusts of about 40 mph: Marble queen pothos, sweet cherry and 2 more may want shelter.")],
    }


def test_a_plant_past_a_limit_every_day_is_summed_up_above_the_days_and_still_named_on_each():
    pots = [pot(1, a_plant(1, "marble queen pothos", min_temp_f=50)), pot(2, a_plant(2, "lemon", min_temp_f=32))]
    forecast = weather(*(day(offset, low=low) for offset, low in enumerate((38.0, 41.4, 30.0, 44.0, 36.0, 40.0), start=1)))

    assert days_ahead(pots, (), forecast, TODAY).week == (
        Note(NoteKind.cold, "Lows of about 30 to 44°F every day ahead: Marble queen pothos may want shelter."),
    )
    pothos = "Marble queen pothos may want shelter."
    assert notes(pots, forecast) == {
        1: [Note(NoteKind.cold, f"Low of about 38°F: {pothos}")],
        2: [Note(NoteKind.cold, f"Low of about 41°F: {pothos}")],
        3: [Note(NoteKind.cold, "Low of about 30°F: Marble queen pothos and lemon may want shelter.")],
        4: [Note(NoteKind.cold, f"Low of about 44°F: {pothos}")],
        5: [Note(NoteKind.cold, f"Low of about 36°F: {pothos}")],
        6: [Note(NoteKind.cold, f"Low of about 40°F: {pothos}")],
    }


def test_most_of_the_days_are_rolled_up_naming_the_days_they_miss_and_half_of_them_stay_daily():
    pots = [pot(1, a_plant(1, "tomato", max_wind_mph=25), a_plant(2, "basil", max_wind_mph=30))]
    forecast = weather(day(1, gust=28.0), day(2, gust=33.0), day(4, gust=35.0), day(6, gust=26.0))

    assert days_ahead(pots, (), forecast, TODAY).week == (
        Note(NoteKind.wind, "Gusts of about 26 to 35 mph every day ahead but Sunday and Tuesday: Tomato may want shelter."),
    )
    # The days the summary names are the days whose rows name the Tomato, each with the gust the summary spans.
    assert notes(pots, forecast) == {
        1: [Note(NoteKind.wind, "Gusts of about 28 mph: Tomato may want shelter.")],
        2: [Note(NoteKind.wind, "Gusts of about 33 mph: Tomato and basil may want shelter.")],
        4: [Note(NoteKind.wind, "Gusts of about 35 mph: Tomato and basil may want shelter.")],
        6: [Note(NoteKind.wind, "Gusts of about 26 mph: Tomato may want shelter.")],
    }

    half = weather(day(1, gust=28.0), day(2, gust=28.0), day(4, gust=28.0))
    assert days_ahead(pots, (), half, TODAY).week == ()
    assert list(notes(pots, half)) == [1, 2, 4]


def test_plants_past_a_limit_on_the_same_days_share_a_note_and_each_limit_has_its_own():
    pots = [
        pot(1, a_plant(1, "pothos", min_temp_f=50, max_wind_mph=10), a_plant(2, "fig", min_temp_f=45)),
        pot(2, a_plant(3, "lemon", min_temp_f=40)),
        pot(3, a_plant(4, "orchid", min_temp_f=60), sheltered=True, sheltered_spans=((TODAY, None),)),
    ]
    forecast = weather(*(day(offset, low=low, gust=15.0) for offset, low in enumerate((35.0, 35.0, 42.0, 35.0, 35.0, 35.0), start=1)))

    assert days_ahead(pots, (), forecast, TODAY).week == (
        Note(NoteKind.cold, "Lows of about 35 to 42°F every day ahead: Pothos and fig may want shelter."),
        Note(NoteKind.cold, "Lows of about 35°F every day ahead but Sunday: Lemon may want shelter."),
        Note(NoteKind.wind, "Gusts of about 15 mph every day ahead: Pothos may want shelter."),
    )
    assert notes(pots, forecast)[3] == [
        Note(NoteKind.cold, "Low of about 42°F: Pothos and fig may want shelter."),
        Note(NoteKind.wind, "Gusts of about 15 mph: Pothos may want shelter."),
    ]


def test_a_rainy_sky_with_too_little_rain_to_count_says_so_and_any_other_sky_says_nothing():
    pots = [pot(1, a_plant(1, "basil"))]
    light, cloudy, snowy, unsaid = (
        replace(day(offset, rain=0.1), weather_code=code) for offset, code in ((1, 61), (2, 3), (3, 71), (4, None))
    )
    forecast = weather(light, cloudy, snowy, unsaid, replace(day(5), weather_code=51))

    assert notes(pots, forecast) == {
        1: [Note(NoteKind.rain, "About 0.1 in of rain: likely too little to skip a watering.")],
        5: [Note(NoteKind.rain, "A trace of rain: likely too little to skip a watering.")],
    }
    assert notes([pot(2, a_plant(2, "mint"), rain_reaches=False)], forecast) == {}


def test_sheltered_and_indoor_pots_are_never_named():
    pots = [
        pot(1, a_plant(1, "lemon"), sheltered=True, sheltered_spans=((TODAY, None),)),
        pot(2, a_plant(2, "pothos"), indoor=True),
        pot(3, a_plant(3, "seedlings"), indoor=True, tray=True),
    ]

    assert notes(pots, weather(day(1, low=10.0, high=110.0, rain=1.0, gust=60.0))) == {}


def test_heat_and_wind_past_a_plants_limit_are_noted_with_their_own_figure():
    pots = [pot(1, a_plant(1, "lettuce", max_temp_f=85, max_wind_mph=40)), pot(2, a_plant(2, "tomato", max_temp_f=100, max_wind_mph=25))]

    assert notes(pots, weather(day(1, high=97.0), day(5, gust=34.6))) == {
        1: [Note(NoteKind.heat, "High of about 97°F: Lettuce may want shade.")],
        5: [Note(NoteKind.wind, "Gusts of about 35 mph: Tomato may want shelter.")],
    }


def test_a_plant_at_its_limit_is_not_named():
    pots = [pot(1, a_plant(1, "basil", min_temp_f=40, max_temp_f=95, max_wind_mph=30))]

    assert notes(pots, weather(day(1, low=40.0, high=95.0, gust=30.0))) == {}


def test_rain_is_noted_only_from_the_amount_that_resets_watering_and_only_for_a_pot_it_reaches():
    reached = pot(1, a_plant(1, "basil"))
    covered = pot(2, a_plant(2, "mint"), rain_reaches=False)
    forecast = weather(day(1, rain=0.24), day(2, rain=0.25), day(4, rain=0.5))
    rain = {
        2: [Note(NoteKind.rain, "About 0.25 in of rain: pots the rain reaches can likely skip a watering.")],
        4: [Note(NoteKind.rain, "About 0.5 in of rain: pots the rain reaches can likely skip a watering.")],
    }

    assert notes([reached, covered], forecast) == rain
    assert notes([covered, pot(3)], forecast) == {}


def test_the_rain_note_names_beds_when_the_rain_reaches_one():
    pots = [pot(1, a_plant(1, "basil")), pot(2, a_plant(2, "radish"))]
    forecast = weather(day(1, rain=1.0))

    assert notes(pots, forecast, beds={2})[1][0].text == (
        "About 1 in of rain: pots and beds the rain reaches can likely skip a watering."
    )
    assert notes(pots[1:], forecast, beds={2})[1][0].text == (
        "About 1 in of rain: beds the rain reaches can likely skip a watering."
    )


def test_a_day_can_carry_a_note_of_each_kind():
    pots = [pot(1, a_plant(1, "basil"))]

    found = notes(pots, weather(day(1, low=35.0, high=99.0, rain=0.3, gust=40.0)))[1]

    assert [note.kind for note in found] == [NoteKind.cold, NoteKind.heat, NoteKind.wind, NoteKind.rain]


async def test_the_outlook_gives_six_days_with_their_figures_sky_and_notes(client, plant, set_weather):
    set_weather(temp_min_f={2: 30.0}, precip_in={4: 0.5}, weather_code={2: 71, 4: 63, 5: None, 6: 1234})

    days = (await client.get("/api/outlook")).json()["days"]

    assert [found["day"] for found in days] == [str(TODAY + timedelta(days=offset)) for offset in range(1, 7)]
    assert days[0] == {
        "day": "2026-01-16", "temp_min_f": 50.0, "temp_max_f": 75.0, "precip_in": 0.0, "wind_gust_mph": 5.0,
        "sky": "clear", "notes": [],
    }
    assert [found["sky"] for found in days] == ["clear", "snow", "clear", "rain", None, "unknown"]
    assert {at: found["notes"] for at, found in enumerate(days) if found["notes"]} == {
        1: [{"kind": "cold", "text": "Low of about 30°F: Basil may want shelter."}],
        3: [{"kind": "rain", "text": "About 0.5 in of rain: pots the rain reaches can likely skip a watering."}],
    }


async def test_the_outlook_sums_up_a_cold_on_every_day_and_each_day_says_it(client, plant, set_weather):
    set_weather(temp_min_f={offset: 30.0 for offset in range(1, 7)})

    outlook = (await client.get("/api/outlook")).json()

    assert outlook["week"] == [{"kind": "cold", "text": "Lows of about 30°F every day ahead: Basil may want shelter."}]
    assert [found["notes"] for found in outlook["days"]] == [
        [{"kind": "cold", "text": "Low of about 30°F: Basil may want shelter."}]
    ] * 6


async def test_the_outlook_never_names_a_sheltered_or_indoor_pot_for_frost(client, session, area, sheltered_pot, plant, set_weather):
    room = Area(garden_id=1, name="Living room", width_ft=4, depth_ft=2, sun=Sun.S, rain_reaches=False, sort_order=1,
                kind=AreaKind.indoor, room=Room.living)
    session.add(room)
    await session.flush()
    inside = Pot(area_id=room.id, x=0, y=0, size=PotSize.M, created_at=sheltered_pot.created_at)
    session.add(inside)
    await session.flush()
    session.add(Plant(pot_id=inside.id, care_profile_id=plant.care_profile_id, name="pothos", stage=Stage.growing))
    await session.commit()
    set_weather(temp_min_f={1: 10.0, 3: 10.0}, precip_in={1: 1.0})

    outlook = (await client.get("/api/outlook")).json()

    assert outlook["week"] == []
    assert [found["notes"] for found in outlook["days"]] == [[]] * 6


async def test_the_outlook_creates_no_quests_and_changes_no_coins(client, session, plant, set_weather):
    set_weather(temp_min_f={1: 20.0, 2: 20.0}, precip_in={3: 0.5}, wind_gust_mph={4: 50.0})

    for _ in range(2):
        response = await client.get("/api/outlook")

    assert response.status_code == 200
    assert sum(len(found["notes"]) for found in response.json()["days"]) == 4
    assert await session.scalar(select(func.count()).select_from(Quest)) == 0
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0
    assert await session.scalar(select(Garden.coins)) == 0


async def test_todays_quests_still_read_only_three_days_ahead(client, session, plant, caplog):
    caplog.set_level(logging.INFO, logger="app.quests.sync")
    await client.get("/api/outlook")

    await client.get("/api/today")

    assert await session.scalar(select(func.max(WeatherDay.day))) == TODAY + timedelta(days=6)
    assert "weather_days=34 " in caplog.text


async def test_the_outlook_is_empty_when_the_forecast_cannot_be_fetched(client, plant, failing_http):
    assert (await client.get("/api/outlook")).json() == {"week": [], "days": [], "cold": []}


def test_a_snowy_day_carries_no_rain_note_though_the_forecast_counts_its_snow_as_precipitation():
    pots = [pot(1, a_plant(1, "kale", min_temp_f=10))]
    snowy, rainy = (replace(day(offset, rain=0.5), weather_code=code) for offset, code in ((1, 73), (2, 63)))

    assert notes(pots, weather(snowy, rainy)) == {
        2: [Note(NoteKind.rain, "About 0.5 in of rain: pots the rain reaches can likely skip a watering.")]
    }


async def test_the_fixtures_cold_is_summed_up_for_every_day_and_its_snowy_day_says_nothing_of_rain(client, plant, monkeypatch):
    monkeypatch.setitem(HANDLERS, WEATHER_HOST, lambda request: httpx.Response(200, json=FIXTURE))

    outlook = (await client.get("/api/outlook")).json()
    tomorrow = outlook["days"][0]

    assert (tomorrow["day"], tomorrow["sky"], tomorrow["precip_in"]) == ("2026-01-16", "snow", 0.5)
    assert outlook["week"] == [{"kind": "cold", "text": "Lows of about 13 to 34°F every day ahead: Basil may want shelter."}]
    lows = [note["text"] for found in outlook["days"] for note in found["notes"] if note["kind"] == "cold"]
    assert len(lows) == 6 and {min(lows), max(lows)} == {
        "Low of about 13°F: Basil may want shelter.", "Low of about 34°F: Basil may want shelter."
    }
    assert [note for found in outlook["days"] for note in found["notes"] if note["kind"] == "rain"] == [
        {"kind": "rain", "text": "About 0.1 in of rain: likely too little to skip a watering."}
    ]


async def test_pot_facts_read_without_growth_differ_only_in_having_no_growth_outlook(session, garden, plant):
    with_growth = await load_pot_facts(session, garden, TODAY, weather())
    without = await load_pot_facts(session, garden, TODAY, weather(), growth=False)

    assert [found.outlook for facts in without for found in facts.plants] == [None]
    assert [replace(facts, plants=()) for facts in with_growth] == [replace(facts, plants=()) for facts in without]


def test_a_crop_is_cold_when_the_coldest_night_from_tonight_on_goes_below_its_limit():
    crops = [crop("tomato"), crop("spinach"), crop("basil")]
    forecast = weather(day(-1, low=20.0), day(1, low=45.0), day(2, low=39.0), day(3, low=39.0), day(4, low=52.0))

    assert cold_crops(crops, forecast, TODAY) == (
        ColdCrop("tomato", TODAY + timedelta(days=2), 39.0),
        ColdCrop("basil", TODAY + timedelta(days=2), 39.0),
    )


def test_tonight_counts_as_the_shelter_quest_counts_it():
    assert cold_crops([crop("tomato")], weather(day(0, low=44.0), *(day(n, low=52.0) for n in range(1, 7))), TODAY) == (
        ColdCrop("tomato", TODAY, 44.0),
    )


def test_a_crop_at_its_limit_or_a_missing_forecast_is_never_cold():
    assert cold_crops([crop("tomato")], weather(day(1, low=50.0)), TODAY) == ()
    assert cold_crops([crop("tomato")], {}, TODAY) == ()


async def test_the_outlook_names_each_bed_crop_the_coldest_night_ahead_is_too_cold_for(client, plant, set_weather):
    set_weather(temp_min_f={offset: 45.0 for offset in range(1, 7)} | {3: 39.0})

    cold = {row["key"]: row for row in (await client.get("/api/outlook")).json()["cold"]}

    assert cold["tomato"] == {"key": "tomato", "day": "2026-01-18", "temp_min_f": 39.0}
    assert "spinach" not in cold and "lettuce" not in cold
