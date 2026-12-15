from dataclasses import replace
from datetime import date, timedelta

import pytest

from app.beds.rules import BedFacts, next_water_on
from app.catalogue.harvest import Harvest
from app.garden.growth_model import Outlook
from app.models import Limit, PotSize, QuestKind, Stage, Sun
from app.quests.economy import temp_factor
from app.quests.rules import (
    PlantFacts,
    PotFacts,
    QuestDraft,
    bring_out_ready,
    check_back_due,
    generate_quests,
    growth_due,
    growth_reason,
    last_wet_on,
    least_recently_seen,
    light_note,
    protect_reason,
    rest_reason,
    water_due,
    watering_interval_days,
)
from app.weather.client import DayWeather

D = date(2026, 1, 15)
def ago(n): return D - timedelta(days=n)
def wx(offset=0, lo=50, hi=75, rain=0.0, gust=5): return DayWeather(D + timedelta(days=offset), lo, hi, rain, gust)
MILD = {wx(i).day: wx(i) for i in range(-2, 4)}
def pick_look_in(pots):
    found = least_recently_seen(pots)
    return found and (found[0].id, found[1].id)
def plant(id=1, name="basil", stage=Stage.growing, interval=3, lo=40, hi=95, wind=30, looked=None, light=None, noticed=None):
    return PlantFacts(id, name, stage, interval, lo, hi, wind, looked, light, noticed)
def pot(id=1, size=PotSize.M, sheltered=False, factor=1.0, sun=Sun.SE, rain=True, plants=None, watered=None, soil_wet=None, created=None, spans=(), indoor=False):
    return PotFacts(id, size, sheltered, factor, sun, rain, (plant(),) if plants is None else plants, watered, soil_wet, created, spans, indoor)

def said(p, w, day):
    found = protect_reason(p, w, day)
    return found and (found[0], found[1].reason)

def test_new_pot_is_due(): assert water_due(pot(), MILD, D)
def test_not_due_before_interval(): assert not water_due(pot(watered=ago(2)), MILD, D)
def test_due_at_interval(): assert water_due(pot(watered=ago(3)), MILD, D)
def test_empty_pot_gets_nothing(): assert generate_quests([pot(plants=())], MILD, D) == []

def test_interval_factors():
    cold = {d: replace(w, temp_min_f=35, temp_max_f=45) for d, w in MILD.items()}
    hot = {d: replace(w, temp_max_f=90) for d, w in MILD.items()}
    assert watering_interval_days(pot(), MILD, D) == 3
    assert watering_interval_days(pot(size=PotSize.L), MILD, D) == 4
    assert watering_interval_days(pot(plants=(plant(stage=Stage.dormant),)), MILD, D) == 9
    assert watering_interval_days(pot(), cold, D) == 6
    assert watering_interval_days(pot(), hot, D) == 2
    assert watering_interval_days(pot(sheltered=True), cold, D) == 4
    assert watering_interval_days(pot(factor=2.0), MILD, D) == 6
    assert watering_interval_days(pot(plants=(plant(interval=40),)), MILD, D) == 30

def test_thirstiest_plant_sets_interval():
    assert watering_interval_days(pot(plants=(plant(1, interval=7), plant(2, interval=2))), MILD, D) == 2

def test_rain_resets_exposed_pot():
    w = {**MILD, ago(1): wx(-1, rain=0.4)}
    assert not water_due(pot(watered=ago(5)), w, D)
    assert rest_reason(pot(watered=ago(5)), w, D) == "Rain reached this pot yesterday."

def test_rain_ignored_under_cover():
    w = {**MILD, ago(1): wx(-1, rain=0.4)}
    assert water_due(pot(rain=False, watered=ago(5)), w, D) and rest_reason(pot(rain=False), w, D) is None

def test_rain_ignored_when_sheltered():
    w = {**MILD, ago(1): wx(-1, rain=0.4)}
    assert rest_reason(pot(sheltered=True), w, D) is None

def test_light_rain_does_not_reset():
    assert water_due(pot(watered=ago(5)), {**MILD, ago(1): wx(-1, rain=0.1)}, D)

def test_rain_expected_today_rests():
    w = {**MILD, D: wx(0, rain=0.5)}
    assert not water_due(pot(watered=ago(3)), w, D) and rest_reason(pot(watered=ago(3)), w, D) == "Rain is expected today."

def test_soil_wet_rests_today_and_tomorrow():
    assert rest_reason(pot(watered=ago(10), soil_wet=ago(1)), MILD, D) == "You found the soil still wet."
    assert not water_due(pot(watered=ago(10), soil_wet=ago(1)), MILD, D)
    assert water_due(pot(watered=ago(10), soil_wet=ago(2)), MILD, D)

def test_frost_tonight_protects():
    w = {**MILD, D + timedelta(days=1): wx(1, lo=30)}
    assert said(pot(), w, D) == (1, "Low of 30°F coming, it suffers below 40°F.")

def test_heat_and_wind_reasons():
    assert said(pot(), {**MILD, D: wx(0, hi=99)}, D)[1] == "High of 99°F today, it suffers above 95°F."
    assert said(pot(), {**MILD, D: wx(0, gust=40)}, D)[1] == "Gusts of 40 mph today, it suffers above 30 mph."

def test_a_protect_quest_names_its_cause_and_forecast():
    [shelter] = [q for q in generate_quests([pot()], {**MILD, D: wx(0, gust=40)}, D) if q.kind is QuestKind.protect]
    assert (shelter.cause, shelter.forecast) == (Limit.wind, "Gusts of 40 mph today")
    assert shelter.reason == "Gusts of 40 mph today, it suffers above 30 mph."

def test_cold_outranks_wind():
    assert "Low of 30°F" in said(pot(), {**MILD, D: wx(0, lo=30, gust=40)}, D)[1]

def test_sheltered_pot_gets_no_protect():
    assert said(pot(sheltered=True), {**MILD, D: wx(0, lo=20)}, D) is None

def test_bring_out_needs_three_clear_days():
    assert bring_out_ready(pot(sheltered=True), MILD, D)
    assert not bring_out_ready(pot(sheltered=True), {**MILD, D + timedelta(days=2): wx(2, lo=30)}, D)
    assert not bring_out_ready(pot(sheltered=True), {D: wx(0)}, D)
    assert not bring_out_ready(pot(), MILD, D)

def test_no_weather_still_waters_and_looks_in():
    assert {q.kind for q in generate_quests([pot()], {}, D)} == {QuestKind.water, QuestKind.look_in}

def test_look_in_picks_least_recently_seen():
    pots = [pot(1, plants=(plant(1, looked=ago(1)),)), pot(2, plants=(plant(2), plant(3)))]
    assert pick_look_in(pots) == (2, 2)

def test_generate_quests_copy_and_rewards():
    q = generate_quests([pot()], MILD, D)
    assert QuestDraft(QuestKind.water, 1, 1, "No watering logged yet. Check the soil first.", 10) in q
    assert QuestDraft(QuestKind.look_in, 1, 1, "How does the basil look today?", 5) in q
    assert len(q) == 2

def test_sheltered_pot_gets_bring_out():
    q = generate_quests([pot(sheltered=True, watered=D)], MILD, D)
    assert QuestDraft(QuestKind.bring_out, 1, 1, "The forecast is clear for the next three days.", 10) in q

def test_winter_week_income_buys_one_or_two_decorations():
    winter = lambda day: {day + timedelta(days=i): DayWeather(day + timedelta(days=i), 38, 55, 0.0, 5) for i in range(-2, 4)}
    watered, looked, income = {}, {}, 0
    for n in range(7):
        day = D + timedelta(days=n)
        pots = [pot(i, plants=(plant(i, lo=35, looked=looked.get(i)),), watered=watered.get(i)) for i in range(1, 9)]
        for q in generate_quests(pots, winter(day), day):
            income += q.reward_coins
            if q.kind is QuestKind.water: watered[q.pot_id] = day
            if q.kind is QuestKind.look_in: looked[q.plant_id] = day
    assert 80 <= income <= 250


SOIL_WET = "You found the soil still wet."
RAIN_YESTERDAY = "Rain reached this pot yesterday."
RAIN_TODAY = "Rain is expected today."
TOMORROW = D + timedelta(days=1)


def without(*days):
    return {day: weather for day, weather in MILD.items() if day not in days}


@pytest.mark.parametrize(
    ("max_f", "factor"),
    [
        (None, 1.0),
        (-10, 2.0),
        (49.9, 2.0),
        (50, 1.4),
        (69.9, 1.4),
        (70, 1.0),
        (84.9, 1.0),
        (85, 0.7),
        (94.9, 0.7),
        (95, 0.5),
        (120, 0.5),
    ],
)
def test_temp_factor_bands(max_f, factor):
    assert temp_factor(max_f) == factor


@pytest.mark.parametrize(
    ("sun", "days"),
    [
        (Sun.S, 17),
        (Sun.SW, 17),
        (Sun.W, 17),
        (Sun.SE, 20),
        (Sun.E, 20),
        (Sun.N, 24),
        (Sun.NE, 24),
        (Sun.NW, 24),
    ],
)
def test_sun_groups(sun, days):
    assert watering_interval_days(pot(sun=sun, plants=(plant(interval=20),)), MILD, D) == days


@pytest.mark.parametrize(("size", "days"), [(PotSize.S, 7), (PotSize.M, 10), (PotSize.L, 14)])
def test_pot_sizes(size, days):
    assert watering_interval_days(pot(size=size, plants=(plant(interval=10),)), MILD, D) == days


@pytest.mark.parametrize(
    ("stage", "interval", "days"),
    [(Stage.seedling, 20, 14), (Stage.growing, 20, 20), (Stage.blooming, 20, 16), (Stage.dormant, 9, 27)],
)
def test_stages(stage, interval, days):
    assert watering_interval_days(pot(plants=(plant(stage=stage, interval=interval),)), MILD, D) == days


def test_stage_is_applied_per_plant_before_taking_the_thirstiest():
    plants = (plant(1, stage=Stage.dormant, interval=3), plant(2, stage=Stage.seedling, interval=10))

    assert watering_interval_days(pot(plants=plants), MILD, D) == 7


def test_interval_factor_below_one_shortens_the_wait():
    assert watering_interval_days(pot(factor=0.5, plants=(plant(interval=10),)), MILD, D) == 5


def test_interval_never_drops_below_one_day():
    thirsty = dict(size=PotSize.S, factor=0.5, sun=Sun.S, plants=(plant(stage=Stage.seedling, interval=1),))
    scorching = {**MILD, D: wx(0, hi=99)}

    assert watering_interval_days(pot(**thirsty), scorching, D) == 1
    assert not water_due(pot(**thirsty, watered=D), scorching, D)
    assert water_due(pot(**thirsty, watered=ago(1)), scorching, D)


def test_sheltered_pot_ignores_the_areas_sun_and_the_days_heat():
    scorching = {**MILD, D: wx(0, hi=99)}

    assert watering_interval_days(pot(sheltered=True, sun=Sun.S, plants=(plant(interval=20),)), scorching, D) == 24


def test_only_todays_maximum_sets_the_temperature_factor():
    assert watering_interval_days(pot(), {**MILD, ago(1): wx(-1, hi=99), TOMORROW: wx(1, hi=99)}, D) == 3


def test_unknown_maximum_today_uses_the_neutral_temperature_factor():
    cold_around_today = {day: replace(weather, temp_max_f=45) for day, weather in without(D).items()}

    assert watering_interval_days(pot(), cold_around_today, D) == 3
    assert watering_interval_days(pot(), {}, D) == 3


def test_cold_weather_stretches_the_wait_and_heat_shortens_it():
    cold = {**MILD, D: wx(0, hi=45)}
    hot = {**MILD, D: wx(0, hi=90)}

    assert not water_due(pot(watered=ago(5)), cold, D)
    assert water_due(pot(watered=ago(6)), cold, D)
    assert not water_due(pot(watered=ago(1)), hot, D)
    assert water_due(pot(watered=ago(2)), hot, D)


def test_watered_today_is_not_due():
    assert not water_due(pot(watered=D), MILD, D)


def test_last_wet_is_the_later_of_watering_and_recent_rain():
    two_ago = {**MILD, ago(2): wx(-2, rain=0.4)}
    both = {**two_ago, ago(1): wx(-1, rain=0.4)}

    assert last_wet_on(pot(), MILD, D) is None
    assert last_wet_on(pot(watered=ago(5)), MILD, D) == ago(5)
    assert last_wet_on(pot(), two_ago, D) == ago(2)
    assert last_wet_on(pot(watered=ago(5)), two_ago, D) == ago(2)
    assert last_wet_on(pot(watered=ago(5)), both, D) == ago(1)
    assert last_wet_on(pot(watered=ago(1)), two_ago, D) == ago(1)
    assert last_wet_on(pot(watered=D), both, D) == D


def test_rain_today_or_later_is_never_past_rain():
    w = {**MILD, **{D + timedelta(days=i): wx(i, rain=1.0) for i in range(4)}}

    assert last_wet_on(pot(watered=ago(5)), w, D) == ago(5)
    assert last_wet_on(pot(), w, D) is None
    assert water_due(pot(watered=ago(5)), {**MILD, TOMORROW: wx(1, rain=1.0)}, D)


def test_rain_is_remembered_for_as_long_as_the_weather_is_known():
    long_wait = dict(plants=(plant(interval=10),), watered=ago(12))
    w = {**MILD, ago(5): wx(-5, rain=0.25)}

    assert last_wet_on(pot(**long_wait), w, D) == ago(5)
    assert rest_reason(pot(**long_wait), w, D) is None
    assert not water_due(pot(**long_wait), w, D)
    assert water_due(pot(**long_wait), {**MILD, ago(5): wx(-5, rain=0.24)}, D)
    assert water_due(pot(**long_wait), MILD, D)
    assert last_wet_on(pot(), {ago(29): wx(-29, rain=0.4)}, D) == ago(29)


def test_the_latest_past_rain_day_counts():
    w = {**MILD, ago(9): wx(-9, rain=0.4), ago(4): wx(-4, rain=0.4), ago(6): wx(-6, rain=0.4)}

    assert last_wet_on(pot(), w, D) == ago(4)


def test_later_watering_beats_earlier_rain_and_later_rain_beats_earlier_watering():
    w = {**MILD, ago(5): wx(-5, rain=0.4)}

    assert last_wet_on(pot(watered=ago(3)), w, D) == ago(3)
    assert last_wet_on(pot(watered=ago(8)), w, D) == ago(5)


def test_rain_three_days_ago_keeps_a_long_interval_pot_from_being_due():
    cold = {day: replace(weather, temp_max_f=45) for day, weather in MILD.items()}
    w = {**cold, ago(3): wx(-3, hi=45, rain=1.0)}
    dormant = dict(plants=(plant(stage=Stage.dormant),), watered=ago(26))

    assert watering_interval_days(pot(**dormant), w, D) == 18
    assert not water_due(pot(**dormant), w, D)
    assert QuestKind.water not in {q.kind for q in generate_quests([pot(**dormant)], w, D)}
    assert water_due(pot(**dormant), cold, D)
    assert water_due(pot(**dormant, rain=False), w, D)
    assert water_due(pot(**dormant, sheltered=True, spans=((ago(9), None),)), w, D)


def test_last_wet_ignores_rain_that_cannot_reach_the_pot():
    w = {**MILD, ago(2): wx(-2, rain=0.4), ago(1): wx(-1, rain=0.4)}
    inside = dict(sheltered=True, spans=((ago(9), None),))

    assert last_wet_on(pot(rain=False, watered=ago(5)), w, D) == ago(5)
    assert last_wet_on(pot(rain=False, spans=((ago(9), ago(4)),)), w, D) is None
    assert last_wet_on(pot(**inside, watered=ago(5)), w, D) == ago(5)
    assert last_wet_on(pot(**inside), w, D) is None


def test_a_pot_has_no_history_unless_given_one():
    facts = PotFacts(1, PotSize.M, False, 1.0, Sun.SE, True, (plant(),), None, None)

    assert facts.created_on is None and facts.sheltered_spans == ()


@pytest.mark.parametrize(
    "moved",
    [
        dict(),
        dict(sheltered=True, spans=((ago(3), None),)),
        dict(spans=((ago(3), D),)),
        dict(spans=((ago(3), ago(1)),)),
    ],
    ids=["never moved", "still sheltered", "brought out today", "brought out yesterday"],
)
def test_sheltering_after_rain_does_not_erase_the_rain(moved):
    cold = {day: replace(weather, temp_max_f=45) for day, weather in MILD.items()}
    w = {**cold, ago(4): wx(-4, hi=45, rain=1.0)}
    dormant = pot(plants=(plant(stage=Stage.dormant),), watered=ago(20), **moved)

    assert last_wet_on(dormant, w, D) == ago(4)
    assert not water_due(dormant, w, D)
    assert QuestKind.water not in {q.kind for q in generate_quests([dormant], w, D)}
    assert water_due(dormant, cold, D)


@pytest.mark.parametrize(
    ("days_ago", "out"),
    [(10, True), (9, False), (8, False), (7, True), (6, True), (5, False), (4, False), (3, True), (2, True)],
)
def test_only_rain_on_days_the_pot_was_out_counts(days_ago, out):
    w = {**MILD, ago(days_ago): wx(-days_ago, rain=1.0)}
    reached = ago(days_ago) if out else None

    assert last_wet_on(pot(spans=((ago(9), ago(7)), (ago(5), ago(3)))), w, D) == reached
    assert last_wet_on(pot(spans=((ago(5), ago(3)), (ago(9), ago(7)))), w, D) == reached


def test_rain_in_every_phase_counts_only_while_the_pot_was_out():
    w = {**MILD, **{ago(n): wx(-n, rain=1.0) for n in (10, 8, 6, 4)}}
    in_out_in_out = ((ago(9), ago(7)), (ago(5), ago(3)))

    assert last_wet_on(pot(spans=in_out_in_out), w, D) == ago(6)
    assert last_wet_on(pot(sheltered=True, spans=(*in_out_in_out, (ago(1), None))), w, D) == ago(6)
    assert last_wet_on(pot(spans=in_out_in_out, watered=ago(5)), w, D) == ago(5)
    assert last_wet_on(pot(spans=in_out_in_out[:1]), w, D) == ago(4)


def test_rain_misses_on_the_day_the_pot_was_sheltered_and_reaches_on_the_day_it_came_out():
    moved = pot(spans=((ago(5), ago(3)),))

    assert last_wet_on(moved, {**MILD, ago(5): wx(-5, rain=1.0)}, D) is None
    assert last_wet_on(moved, {**MILD, ago(3): wx(-3, rain=1.0)}, D) == ago(3)
    assert last_wet_on(pot(spans=((ago(4), ago(4)),)), {**MILD, ago(4): wx(-4, rain=1.0)}, D) == ago(4)


def test_rain_while_sheltered_is_ignored_once_the_pot_is_back_out():
    w = {**MILD, ago(3): wx(-3, rain=1.0)}
    back_out = pot(plants=(plant(interval=10),), watered=ago(12), spans=((ago(6), ago(1)),))

    assert last_wet_on(back_out, w, D) == ago(12)
    assert water_due(back_out, w, D)
    assert QuestKind.water in {q.kind for q in generate_quests([back_out], w, D)}
    assert not water_due(pot(plants=(plant(interval=10),), watered=ago(12)), w, D)


def test_rain_while_out_still_counts_once_the_pot_is_sheltered():
    w = {**MILD, ago(3): wx(-3, rain=1.0)}
    inside = dict(sheltered=True, plants=(plant(interval=10),), watered=ago(20), spans=((ago(1), None),))

    assert watering_interval_days(pot(**inside), w, D) == 12
    assert last_wet_on(pot(**inside), w, D) == ago(3)
    assert rest_reason(pot(**inside), w, D) is None
    assert not water_due(pot(**inside), w, D)
    assert water_due(pot(**inside), MILD, D)
    assert water_due(pot(**inside, rain=False), w, D)


def test_rain_before_the_pot_existed_does_not_count():
    five_ago = {**MILD, ago(5): wx(-5, rain=0.3)}
    yesterday = {**MILD, ago(1): wx(-1, rain=0.3)}
    slow = dict(plants=(plant(interval=10),))

    assert water_due(pot(**slow, created=D), five_ago, D)
    assert water_due(pot(**slow, created=ago(2)), five_ago, D)
    assert last_wet_on(pot(**slow, created=ago(4)), five_ago, D) is None
    assert last_wet_on(pot(**slow, created=ago(5)), five_ago, D) == ago(5)
    assert not water_due(pot(**slow, created=ago(2)), yesterday, D)
    assert rest_reason(pot(**slow, created=ago(2)), yesterday, D) == RAIN_YESTERDAY
    assert rest_reason(pot(**slow, created=D), yesterday, D) is None
    assert water_due(pot(**slow, created=D), yesterday, D)
    assert not water_due(pot(**slow), five_ago, D)
    assert last_wet_on(pot(**slow), five_ago, D) == ago(5)


def false_forecast(day, hi):
    days = {i: day + timedelta(days=i) for i in range(-2, 4)}
    return {d: DayWeather(d, 70, hi, 0.3 if i >= 0 else 0.0, 5) for i, d in days.items()}


def test_a_pot_watered_daily_never_rests_on_a_forecast():
    watered = ago(1)
    for n in range(7):
        day = D + timedelta(days=n)
        small = pot(size=PotSize.S, sun=Sun.S, watered=watered)

        assert watering_interval_days(small, false_forecast(day, 93), day) == 1
        assert rest_reason(small, false_forecast(day, 93), day) is None
        assert QuestKind.water in {q.kind for q in generate_quests([small], false_forecast(day, 93), day)}
        watered = day


def test_a_forecast_that_never_arrives_defers_a_two_day_pot_by_one_day():
    due_today = pot(plants=(plant(interval=2),), watered=ago(2))

    assert watering_interval_days(due_today, false_forecast(D, 75), D) == 2
    assert rest_reason(due_today, false_forecast(D, 75), D) == RAIN_TODAY
    assert [q.kind for q in generate_quests([due_today], false_forecast(D, 75), D)] == [QuestKind.look_in]
    assert rest_reason(due_today, false_forecast(TOMORROW, 75), TOMORROW) is None
    assert QuestKind.water in {q.kind for q in generate_quests([due_today], false_forecast(TOMORROW, 75), TOMORROW)}


def test_a_pot_on_a_one_day_interval_only_because_of_todays_heat_does_not_rest():
    two_day = pot(plants=(plant(interval=2),), watered=ago(1))

    assert watering_interval_days(two_day, false_forecast(D, 75), D) == 2
    assert rest_reason(two_day, false_forecast(D, 75), D) == RAIN_TODAY
    assert watering_interval_days(two_day, false_forecast(D, 93), D) == 1
    assert rest_reason(two_day, false_forecast(D, 93), D) is None
    assert water_due(two_day, false_forecast(D, 93), D)


def test_forecast_rain_rests_only_a_pot_that_is_not_overdue():
    w = {**MILD, D: wx(0, rain=0.5)}

    assert rest_reason(pot(), w, D) is None
    assert water_due(pot(), w, D)
    assert rest_reason(pot(watered=ago(1)), w, D) == RAIN_TODAY
    assert rest_reason(pot(watered=ago(3)), w, D) == RAIN_TODAY
    assert rest_reason(pot(watered=ago(4)), w, D) is None
    assert water_due(pot(watered=ago(4)), w, D)
    assert rest_reason(pot(), {**w, ago(3): wx(-3, rain=0.5)}, D) == RAIN_TODAY


def test_the_sheltered_flag_decides_where_the_pot_is_today():
    w = {**MILD, ago(1): wx(-1, rain=1.0), D: wx(0, rain=1.0)}

    assert rest_reason(pot(watered=ago(2)), w, D) == RAIN_YESTERDAY
    assert rest_reason(pot(sheltered=True, watered=ago(2)), w, D) is None
    assert rest_reason(pot(sheltered=True, watered=ago(2), spans=((ago(9), ago(5)),)), w, D) is None
    assert rest_reason(pot(watered=ago(2), spans=((ago(9), None),)), w, D) is None
    assert rest_reason(pot(watered=ago(2), spans=((D, None),)), w, D) is None
    assert last_wet_on(pot(sheltered=True, watered=ago(2)), w, D) == ago(1)


def test_brought_out_today_after_rain_yesterday_while_inside():
    w = {**MILD, ago(1): wx(-1, rain=1.0)}
    out_today = pot(watered=ago(5), spans=((ago(3), D),))

    assert rest_reason(out_today, w, D) is None
    assert last_wet_on(out_today, w, D) == ago(5)
    assert water_due(out_today, w, D)
    assert rest_reason(pot(spans=((ago(3), ago(1)),)), w, D) == RAIN_YESTERDAY
    assert rest_reason(pot(watered=ago(1), spans=((ago(3), D),)), {**MILD, D: wx(0, rain=1.0)}, D) == RAIN_TODAY


def test_sheltered_today_after_rain_yesterday_while_out():
    w = {**MILD, ago(1): wx(-1, rain=1.0), D: wx(0, rain=1.0)}
    in_today = pot(sheltered=True, spans=((D, None),))

    assert rest_reason(in_today, w, D) is None
    assert last_wet_on(in_today, w, D) == ago(1)
    assert not water_due(in_today, w, D)


def test_bring_out_is_not_offered_on_the_day_the_pot_was_sheltered():
    in_today = pot(sheltered=True, watered=D, spans=((D, None),))

    assert not bring_out_ready(in_today, MILD, D)
    assert [q.kind for q in generate_quests([in_today], MILD, D)] == [QuestKind.look_in]
    assert bring_out_ready(in_today, MILD, TOMORROW)
    assert QuestKind.bring_out in {q.kind for q in generate_quests([in_today], MILD, TOMORROW)}
    assert bring_out_ready(pot(sheltered=True, spans=((ago(1), None),)), MILD, D)
    assert bring_out_ready(pot(sheltered=True), MILD, D)
    assert not bring_out_ready(pot(sheltered=True, spans=((ago(4), D), (D, None))), MILD, D)
    assert bring_out_ready(pot(sheltered=True, spans=((D, D),)), MILD, D)


def test_rain_two_days_ago_resets_without_a_rest_reason():
    w = {**MILD, ago(2): wx(-2, rain=0.4)}

    assert rest_reason(pot(watered=ago(5)), w, D) is None
    assert not water_due(pot(watered=ago(5)), w, D)
    assert not water_due(pot(), w, D)
    assert water_due(pot(plants=(plant(interval=2),), watered=ago(5)), w, D)


def test_rest_reason_priority():
    wet = {**MILD, ago(1): wx(-1, rain=0.4), D: wx(0, rain=0.4)}

    assert rest_reason(pot(soil_wet=D), wet, D) == SOIL_WET
    assert rest_reason(pot(soil_wet=ago(1)), wet, D) == SOIL_WET
    assert rest_reason(pot(soil_wet=D), {**MILD, D: wx(0, rain=0.4)}, D) == SOIL_WET
    assert rest_reason(pot(soil_wet=ago(2)), wet, D) == RAIN_YESTERDAY
    assert rest_reason(pot(), wet, D) == RAIN_YESTERDAY


def test_soil_wet_rests_a_pot_that_rain_cannot_reach():
    assert rest_reason(pot(sheltered=True, soil_wet=D), MILD, D) == SOIL_WET
    assert rest_reason(pot(rain=False, soil_wet=ago(1)), MILD, D) == SOIL_WET
    assert not water_due(pot(sheltered=True, soil_wet=D), MILD, D)


def test_rain_today_is_ignored_where_it_cannot_reach():
    w = {**MILD, D: wx(0, rain=0.5)}

    assert rest_reason(pot(watered=ago(1)), w, D) == RAIN_TODAY
    assert rest_reason(pot(rain=False, watered=ago(1)), w, D) is None
    assert rest_reason(pot(sheltered=True, watered=ago(1)), w, D) is None
    assert water_due(pot(rain=False, watered=ago(3)), w, D)


def test_rain_threshold_is_a_quarter_inch_inclusive():
    assert rest_reason(pot(), {**MILD, ago(1): wx(-1, rain=0.25)}, D) == RAIN_YESTERDAY
    assert rest_reason(pot(), {**MILD, ago(1): wx(-1, rain=0.24)}, D) is None
    assert rest_reason(pot(watered=ago(1)), {**MILD, D: wx(0, rain=0.25)}, D) == RAIN_TODAY
    assert rest_reason(pot(watered=ago(1)), {**MILD, D: wx(0, rain=0.24)}, D) is None
    assert last_wet_on(pot(), {**MILD, ago(2): wx(-2, rain=0.25)}, D) == ago(2)
    assert last_wet_on(pot(), {**MILD, ago(2): wx(-2, rain=0.24)}, D) is None


def test_unknown_yesterday_is_not_rain():
    assert rest_reason(pot(), without(ago(1)), D) is None
    assert last_wet_on(pot(watered=ago(5)), without(ago(1), ago(2)), D) == ago(5)
    assert water_due(pot(watered=ago(5)), without(ago(1), ago(2)), D)
    assert rest_reason(pot(), {ago(1): wx(-1, rain=0.4)}, D) == RAIN_YESTERDAY


def test_every_function_copes_with_no_weather():
    assert watering_interval_days(pot(), {}, D) == 3
    assert last_wet_on(pot(watered=ago(5)), {}, D) == ago(5)
    assert rest_reason(pot(), {}, D) is None
    assert rest_reason(pot(soil_wet=D), {}, D) == SOIL_WET
    assert water_due(pot(watered=ago(3)), {}, D)
    assert not water_due(pot(watered=ago(2)), {}, D)
    assert said(pot(), {}, D) is None
    assert not bring_out_ready(pot(sheltered=True), {}, D)
    assert [q.kind for q in generate_quests([pot(sheltered=True, watered=D)], {}, D)] == [QuestKind.look_in]


def test_empty_pot_gets_nothing_from_any_function():
    harsh = {**MILD, ago(1): wx(-1, rain=1.0), D: wx(0, lo=0, hi=120, rain=1.0, gust=90)}
    empty = pot(plants=(), watered=ago(40), soil_wet=D)

    assert watering_interval_days(empty, harsh, D) == 30
    assert last_wet_on(empty, harsh, D) is None
    assert rest_reason(empty, harsh, D) is None
    assert not water_due(empty, MILD, D)
    assert not water_due(pot(plants=()), {}, D)
    assert said(empty, harsh, D) is None
    assert not bring_out_ready(pot(sheltered=True, plants=()), MILD, D)
    assert pick_look_in([empty]) is None
    assert generate_quests([empty, pot(2, sheltered=True, plants=())], MILD, D) == []


def test_cold_uses_the_lower_of_today_and_tomorrow():
    assert "Low of 28°F" in said(pot(), {**MILD, D: wx(0, lo=28), TOMORROW: wx(1, lo=33)}, D)[1]
    assert "Low of 30°F" in said(pot(), {**MILD, D: wx(0, lo=35), TOMORROW: wx(1, lo=30)}, D)[1]
    assert "Low of 30°F" in said(pot(), {**MILD, D: wx(0, lo=30)}, D)[1]


def test_a_figure_is_quoted_as_the_weather_sheet_shows_it():
    """The sheet rounds half up, as the browser does, so a low of 40.5°F shows there as 41°F."""
    cold = pot(plants=(plant(lo=50),))
    assert "Low of 41°F" in said(cold, {**MILD, TOMORROW: wx(1, lo=40.5)}, D)[1]
    assert "Low of 40°F" in said(cold, {**MILD, TOMORROW: wx(1, lo=40.49)}, D)[1]
    assert "High of 97°F" in said(pot(), {**MILD, D: wx(0, hi=96.5)}, D)[1]
    assert "Gusts of 33 mph" in said(pot(), {**MILD, D: wx(0, gust=32.5)}, D)[1]


def test_a_bare_plant_due_for_water_is_told_it_drinks_little_and_how_dormant_would_ask_less():
    bare = replace(plant(name="Sweet cherry"), bare=True)
    [water] = [found for found in generate_quests([pot(plants=(bare,))], MILD, D) if found.kind is QuestKind.water]
    assert water.reason == (
        "No watering logged yet. The Sweet cherry rests bare through winter and drinks little then, so check the soil "
        "first. Marked Dormant, it is asked for water less often."
    )
    [leafy] = [found for found in generate_quests([pot()], MILD, D) if found.kind is QuestKind.water]
    assert leafy.reason == "No watering logged yet. Check the soil first."


def test_a_bare_plant_sharing_a_pot_with_a_thirstier_one_is_not_promised_less_watering():
    """The pot follows its thirstiest plant, so marking the cherry Dormant would not space the pot's watering out."""
    bare = replace(plant(name="Sweet cherry"), bare=True)
    [water] = [
        found
        for found in generate_quests([pot(plants=(bare, plant(id=2, name="lemon")))], MILD, D)
        if found.kind is QuestKind.water
    ]
    assert water.reason == (
        "No watering logged yet. The Sweet cherry rests bare through winter and drinks little then, so check the soil "
        "first."
    )
    [alone] = [
        found
        for found in generate_quests([pot(plants=(bare, plant(id=2, name="lemon", interval=20)))], MILD, D)
        if found.kind is QuestKind.water
    ]
    assert alone.reason.endswith("Marked Dormant, it is asked for water less often.")


def water_reason_of(pot, weather=MILD):
    return next(found.reason for found in generate_quests([pot], weather, D) if found.kind is QuestKind.water)


def test_a_water_reason_says_when_the_pot_was_last_wet_and_how_long_it_goes_in_this_weather():
    """D is a Thursday."""
    assert water_reason_of(pot(size=PotSize.L, watered=ago(8))) == (
        "Last watered 8 days ago. In this weather it usually goes about 4 days between waterings. Check the soil first."
    )
    assert water_reason_of(pot(watered=ago(5)), {**MILD, ago(3): wx(-3, rain=0.4)}) == (
        "Rain reached it on Monday. In this weather it usually goes about 3 days between waterings. Check the soil first."
    )
    assert water_reason_of(pot()) == "No watering logged yet. Check the soil first."
    assert water_reason_of(pot(plants=(plant(interval=1),), watered=ago(1))) == (
        "Last watered yesterday. In this weather it usually goes about a day between waterings. Check the soil first."
    )
    assert water_reason_of(pot(watered=ago(7))).startswith("Last watered 7 days ago.")


def test_the_usual_interval_follows_the_same_rules_as_water_due():
    hot = {day: replace(w, temp_max_f=90) for day, w in MILD.items()}
    thirsty = pot(plants=(plant(1, interval=7), plant(2, interval=2)), watered=ago(2))
    dormant = pot(plants=(plant(stage=Stage.dormant),), watered=ago(9))
    indoor = pot(indoor=True, watered=ago(20))

    assert "usually goes about 2 days between waterings" in water_reason_of(thirsty)
    assert "usually goes about 2 days between waterings" in water_reason_of(pot(watered=ago(2)), hot)
    assert "usually goes about 9 days between waterings" in water_reason_of(dormant)
    assert water_reason_of(indoor) == "Last watered 20 days ago. Indoors it usually goes about 4 days between waterings. Check the soil first."


def test_rain_a_shelter_kept_off_is_not_named_as_the_last_wet():
    rained = {**MILD, ago(1): wx(-1, rain=0.4)}

    assert water_reason_of(pot(rain=False, watered=ago(5)), rained).startswith("Last watered on Saturday.")
    assert water_reason_of(pot(spans=((ago(2), D),), watered=ago(5)), rained).startswith("Last watered on Saturday.")


def test_no_water_reason_counts_against_him():
    rained = {**MILD, ago(3): wx(-3, rain=0.4)}
    reasons = [
        water_reason_of(found, weather)
        for found in (pot(), pot(watered=ago(30)), pot(watered=ago(4)), pot(size=PotSize.S, watered=ago(12)))
        for weather in (MILD, rained)
    ]

    assert not [reason for reason in reasons if any(word in reason.lower() for word in ("overdue", "late", "missed"))]


def test_protect_skips_a_missing_day():
    assert "Low of 30°F" in said(pot(), {D: wx(0, lo=30)}, D)[1]
    assert "Low of 30°F" in said(pot(), {TOMORROW: wx(1, lo=30, hi=120, gust=90)}, D)[1]
    assert "High of 99°F" in said(pot(), {D: wx(0, hi=99)}, D)[1]
    assert said(pot(), {TOMORROW: wx(1, hi=120, gust=90)}, D) is None


def test_protect_looks_only_at_today_and_tomorrow_night():
    harsh_elsewhere = {
        **MILD,
        ago(1): wx(-1, lo=0, hi=120, gust=90),
        TOMORROW: wx(1, hi=120, gust=90),
        D + timedelta(days=2): wx(2, lo=0, hi=120, gust=90),
    }

    assert said(pot(), harsh_elsewhere, D) is None


def test_a_reading_exactly_at_a_limit_is_not_a_breach():
    assert said(pot(), {**MILD, D: wx(0, lo=40, hi=95, gust=30), TOMORROW: wx(1, lo=40)}, D) is None


def test_a_fraction_past_a_limit_is_a_breach():
    assert said(pot(), {**MILD, D: wx(0, lo=39.6)}, D) == (
        1,
        "Low of 40°F coming, it suffers below 40°F.",
    )
    assert said(pot(), {**MILD, D: wx(0, hi=95.4)}, D) is not None
    assert said(pot(), {**MILD, D: wx(0, gust=30.4)}, D) is not None


def test_reason_numbers_are_rounded_to_whole_numbers():
    assert said(pot(), {**MILD, D: wx(0, lo=29.6)}, D)[1] == (
        "Low of 30°F coming, it suffers below 40°F."
    )
    assert said(pot(), {**MILD, D: wx(0, lo=-0.4)}, D)[1] == (
        "Low of 0°F coming, it suffers below 40°F."
    )
    assert said(pot(), {**MILD, D: wx(0, hi=98.7)}, D)[1] == (
        "High of 99°F today, it suffers above 95°F."
    )
    assert said(pot(), {**MILD, D: wx(0, gust=40.4)}, D)[1] == (
        "Gusts of 40 mph today, it suffers above 30 mph."
    )


def test_heat_outranks_wind_and_cold_outranks_heat():
    assert "High of 99°F" in said(pot(), {**MILD, D: wx(0, hi=99, gust=40)}, D)[1]
    assert "Low of 30°F" in said(pot(), {**MILD, D: wx(0, lo=30, hi=99)}, D)[1]


@pytest.mark.parametrize(
    ("today", "tender", "reason"),
    [
        (wx(0, lo=45), plant(2, "fern", lo=50), "Low of 45°F coming, it suffers below 50°F."),
        (wx(0, hi=90), plant(2, "fern", hi=80), "High of 90°F today, it suffers above 80°F."),
        (wx(0, gust=25), plant(2, "fern", wind=15), "Gusts of 25 mph today, it suffers above 15 mph."),
    ],
)
def test_one_plant_in_breach_protects_a_pot_whose_other_plant_is_fine(today, tender, reason):
    w = {**MILD, D: today}

    assert said(pot(plants=(plant(), tender)), w, D) == (2, reason)
    assert said(pot(plants=(tender, plant())), w, D) == (2, reason)
    assert said(pot(), w, D) is None


def test_largest_breach_names_the_quest():
    w = {**MILD, D: wx(0, lo=40)}
    mild_breach, large_breach = plant(1, lo=45), plant(2, "fern", lo=55)

    assert said(pot(plants=(mild_breach, large_breach)), w, D) == (
        2,
        "Low of 40°F coming, it suffers below 55°F.",
    )
    assert said(pot(plants=(large_breach, mild_breach)), w, D)[0] == 2
    assert said(pot(plants=(plant(1, lo=55), plant(2, "fern", lo=45))), w, D)[0] == 1


def test_largest_breach_is_compared_across_kinds():
    w = {**MILD, D: wx(0, lo=38, gust=40)}

    assert said(pot(plants=(plant(1, wind=60), plant(2, "fern", lo=30, wind=10))), w, D) == (
        2,
        "Gusts of 40 mph today, it suffers above 10 mph.",
    )


def test_a_plants_breach_is_its_first_match():
    w = {**MILD, D: wx(0, lo=39, gust=80)}

    assert said(pot(plants=(plant(1), plant(2, "fern", lo=44, wind=90))), w, D) == (
        2,
        "Low of 39°F coming, it suffers below 44°F.",
    )


def test_equal_breaches_go_to_the_lowest_plant_id():
    w = {**MILD, D: wx(0, lo=30)}

    assert said(pot(plants=(plant(3, "fern"), plant(2, "mint"))), w, D) == (
        2,
        "Low of 30°F coming, it suffers below 40°F.",
    )
    assert said(pot(plants=(plant(2, "mint"), plant(3, "fern"))), w, D)[0] == 2


def test_equal_breaches_of_different_kinds_go_to_the_lowest_plant_id():
    w = {**MILD, D: wx(0, lo=45, hi=100)}

    assert said(pot(plants=(plant(2, "fern", lo=50, hi=120), plant(1))), w, D) == (
        1,
        "High of 100°F today, it suffers above 95°F.",
    )


@pytest.mark.parametrize("offset", range(3))
@pytest.mark.parametrize("harsh", [{"lo": 30}, {"hi": 99}, {"gust": 40}])
def test_bring_out_waits_on_any_limit_on_any_of_the_three_days(offset, harsh):
    w = {**MILD, D + timedelta(days=offset): wx(offset, **harsh)}

    assert not bring_out_ready(pot(sheltered=True), w, D)


@pytest.mark.parametrize("offset", range(3))
def test_bring_out_waits_when_any_of_the_three_days_is_unknown(offset):
    assert not bring_out_ready(pot(sheltered=True), without(D + timedelta(days=offset)), D)


def test_bring_out_looks_only_at_today_and_the_next_two_days():
    harsh = dict(lo=0, hi=120, gust=90)
    w = {**MILD, ago(1): wx(-1, **harsh), D + timedelta(days=3): wx(3, **harsh)}

    assert bring_out_ready(pot(sheltered=True), w, D)
    assert bring_out_ready(pot(sheltered=True), without(ago(2), ago(1), D + timedelta(days=3)), D)


def test_bring_out_holds_exactly_at_the_limits():
    w = {**MILD, **{D + timedelta(days=i): wx(i, lo=40, hi=95, gust=30) for i in range(3)}}

    assert bring_out_ready(pot(sheltered=True), w, D)


@pytest.mark.parametrize("tender", [plant(2, "fern", lo=55), plant(2, "fern", hi=70), plant(2, "fern", wind=3)])
def test_bring_out_waits_for_every_plant(tender):
    assert not bring_out_ready(pot(sheltered=True, plants=(plant(), tender)), MILD, D)
    assert not bring_out_ready(pot(sheltered=True, plants=(tender, plant())), MILD, D)


def test_look_in_none_when_no_pot_has_a_plant():
    assert pick_look_in([]) is None
    assert pick_look_in([pot(1, plants=()), pot(2, plants=())]) is None


def test_look_in_skips_empty_pots():
    assert pick_look_in([pot(1, plants=()), pot(2, plants=(plant(7),))]) == (2, 7)


def test_look_in_picks_the_earliest_date():
    pots = [
        pot(1, plants=(plant(1, looked=ago(1)), plant(2, looked=ago(3)))),
        pot(2, plants=(plant(3, looked=ago(2)),)),
    ]

    assert pick_look_in(pots) == (1, 2)


def test_look_in_never_seen_comes_before_any_date():
    pots = [pot(1, plants=(plant(1, looked=ago(400)),)), pot(2, plants=(plant(2),))]

    assert pick_look_in(pots) == (2, 2)


def test_look_in_ties_go_to_the_lowest_plant_id():
    assert pick_look_in([pot(1, plants=(plant(9),)), pot(2, plants=(plant(4),))]) == (2, 4)
    assert pick_look_in([pot(1, plants=(plant(7, looked=ago(2)), plant(3, looked=ago(2))))]) == (1, 3)


def test_sheltered_pot_due_for_water_gets_water_and_bring_out():
    q = generate_quests([pot(sheltered=True)], MILD, D)

    assert QuestDraft(QuestKind.water, 1, 1, "No watering logged yet. Check the soil first.", 10) in q
    assert QuestDraft(QuestKind.bring_out, 1, 1, "The forecast is clear for the next three days.", 10) in q
    assert QuestDraft(QuestKind.look_in, 1, 1, "How does the basil look today?", 5) in q
    assert len(q) == 3


def test_exposed_pot_gets_water_and_protect():
    q = generate_quests([pot()], {**MILD, TOMORROW: wx(1, lo=30)}, D)

    assert QuestDraft(QuestKind.water, 1, 1, "No watering logged yet. Check the soil first.", 10) in q
    assert QuestDraft(
        QuestKind.protect, 1, 1, "Low of 30°F coming, it suffers below 40°F.", 15, False, Limit.cold, "Low of 30°F coming"
    ) in q
    assert QuestDraft(QuestKind.look_in, 1, 1, "How does the basil look today?", 5) in q
    assert len(q) == 3


def test_sheltered_pot_in_harsh_weather_gets_neither_protect_nor_bring_out():
    q = generate_quests([pot(sheltered=True, watered=D)], {**MILD, TOMORROW: wx(1, lo=30)}, D)

    assert [draft.kind for draft in q] == [QuestKind.look_in]


def test_exposed_pot_in_clear_weather_gets_neither_protect_nor_bring_out():
    assert [draft.kind for draft in generate_quests([pot(watered=D)], MILD, D)] == [QuestKind.look_in]


def test_resting_pot_gets_no_water_draft():
    q = generate_quests([pot(soil_wet=D)], MILD, D)

    assert [draft.kind for draft in q] == [QuestKind.look_in]


def test_drafts_name_the_right_plant():
    plants = (plant(5, "mint", lo=55, looked=ago(1)), plant(4, "fern", looked=ago(2)), plant(6, "sage", looked=ago(3)))
    q = generate_quests([pot(3, plants=plants)], MILD, D)

    assert sorted(q, key=lambda draft: draft.kind) == [
        QuestDraft(QuestKind.look_in, 3, 6, "How does the sage look today?", 5),
        QuestDraft(QuestKind.protect, 3, 5, "Low of 50°F coming, it suffers below 55°F.", 15, False, Limit.cold, "Low of 50°F coming"),
        QuestDraft(QuestKind.water, 3, 4, "No watering logged yet. Check the soil first.", 10),
    ]


def test_bring_out_draft_names_the_lowest_plant_id():
    q = generate_quests([pot(3, sheltered=True, plants=(plant(5, "mint"), plant(4, "fern")), watered=D)], MILD, D)

    assert QuestDraft(QuestKind.bring_out, 3, 4, "The forecast is clear for the next three days.", 10) in q


def test_one_look_in_for_the_whole_garden():
    pots = [
        pot(1, plants=(plant(1, looked=ago(1)),), watered=D),
        pot(2, plants=(), watered=D),
        pot(3, plants=(plant(2, "fern", looked=ago(4)), plant(3, "mint", looked=ago(2))), watered=D),
    ]

    assert generate_quests(pots, MILD, D) == [QuestDraft(QuestKind.look_in, 3, 2, "How does the fern look today?", 5)]


def test_no_pots_no_quests():
    assert generate_quests([], MILD, D) == []


def indoor(**fields):
    return pot(**{"rain": False, "sun": Sun.S, "indoor": True, **fields})


def test_indoor_pot_never_counts_rain():
    w = {**MILD, ago(1): wx(-1, rain=1.0), D: wx(0, rain=1.0)}

    assert last_wet_on(indoor(watered=ago(5)), w, D) == ago(5)
    assert rest_reason(indoor(watered=ago(5)), w, D) is None
    assert water_due(indoor(watered=ago(4)), w, D)
    assert last_wet_on(indoor(rain=True), w, D) is None


def test_indoor_watering_follows_the_profile_with_slower_steadier_drying():
    scorching = {**MILD, D: wx(0, hi=99)}
    cold = {**MILD, D: wx(0, hi=40)}
    ten = dict(plants=(plant(interval=10),))

    assert watering_interval_days(indoor(**ten), MILD, D) == 13
    assert watering_interval_days(indoor(**ten), scorching, D) == 13
    assert watering_interval_days(indoor(**ten), cold, D) == 13
    assert watering_interval_days(indoor(**ten), {}, D) == 13
    assert watering_interval_days(indoor(**ten, sun=Sun.N), MILD, D) == 13
    assert watering_interval_days(indoor(**ten, sheltered=True), MILD, D) == 13
    assert watering_interval_days(indoor(size=PotSize.S, **ten), MILD, D) == 9
    assert not water_due(indoor(**ten, watered=ago(12)), scorching, D)
    assert water_due(indoor(**ten, watered=ago(13)), cold, D)


def test_indoor_soil_found_wet_still_rests():
    assert rest_reason(indoor(watered=ago(10), soil_wet=ago(1)), MILD, D) == SOIL_WET


def test_indoor_pot_gets_no_shelter_bring_out_or_frost_quests_and_ignores_wind():
    harsh = {**MILD, D: wx(0, lo=10, hi=110, gust=60), TOMORROW: wx(1, lo=5)}

    assert said(indoor(), harsh, D) is None
    assert not bring_out_ready(indoor(sheltered=True), MILD, D)
    pots = [indoor(), indoor(id=2, sheltered=True, plants=(plant(2),))]
    assert {q.kind for q in generate_quests(pots, harsh, D)} == {QuestKind.water, QuestKind.look_in}
    assert {q.kind for q in generate_quests(pots, MILD, D)} == {QuestKind.water, QuestKind.look_in}


def test_look_in_can_pick_an_indoor_plant_and_adds_a_light_note():
    pots = [pot(1, plants=(plant(1, looked=ago(1)),)), indoor(id=2, plants=(plant(2, name="pothos", light="shade"),))]

    assert pick_look_in(pots) == (2, 2)
    assert [q for q in generate_quests(pots, MILD, D) if q.kind is QuestKind.look_in] == [
        QuestDraft(
            QuestKind.look_in, 2, 2, "How does the pothos look today? Keep it back from the south window's direct sun.", 5
        )
    ]


def test_an_outdoor_look_in_has_no_light_note():
    assert generate_quests([pot(plants=(plant(light="shade"),))], MILD, D)[-1].reason == "How does the basil look today?"


@pytest.mark.parametrize(
    ("light", "window", "note"),
    [
        ("full_sun", Sun.S, "Its south window gives it the sun it likes."),
        ("full_sun", Sun.W, "Its west window gives it the sun it likes."),
        ("full_sun", Sun.E, "The east window is a little soft for it, so the brightest spot on the sill suits it."),
        ("full_sun", Sun.SE, "The south-east window is a little soft for it, so the brightest spot on the sill suits it."),
        ("full_sun", Sun.N, "The north window is dim for it, so a sunnier window would help."),
        ("part_sun", Sun.SW, "Its south-west window suits it, a step back from the glass on hot afternoons."),
        ("part_sun", Sun.E, "Its east window light suits it."),
        ("part_sun", Sun.NW, "Its north-west window light suits it."),
        ("shade", Sun.S, "Keep it back from the south window's direct sun."),
        ("shade", Sun.NE, "Its soft north-east window light suits it."),
        (None, Sun.S, None),
    ],
)
def test_light_note_reads_the_window(light, window, note):
    assert light_note(light, window) == note


def look_ins(pots):
    return [q for q in generate_quests(pots, MILD, D) if q.kind is QuestKind.look_in]


def test_check_back_waits_three_days_after_noticing():
    assert check_back_due([pot(plants=(plant(noticed=(ago(2), "drooping")),))], D) is None
    assert check_back_due([pot(plants=(plant(noticed=(ago(3), "drooping")),))], D) is not None
    assert check_back_due([pot(plants=(plant(noticed=(ago(9), "drooping")),))], D) is not None


def test_nothing_noticed_means_no_check_back():
    assert check_back_due([pot()], D) is None
    assert [q.check_back for q in look_ins([pot()])] == [False]


def test_a_due_check_back_takes_the_days_look_in():
    pots = [pot(1, plants=(plant(1, looked=ago(1), noticed=(ago(3), "yellow_leaves")),)), pot(2, plants=(plant(2, "okra"),))]

    assert look_ins(pots) == [
        QuestDraft(
            QuestKind.look_in, 1, 1, "Is the basil perking up? A few days ago you noticed yellow leaves.", 5, True
        )
    ]


def test_check_back_goes_to_the_longest_waiting_then_lowest_plant():
    pots = [
        pot(1, plants=(plant(5, noticed=(ago(3), "spots")), plant(2, noticed=(ago(4), "pests")))),
        pot(2, plants=(plant(1, noticed=(ago(4), "pests")),)),
    ]

    assert [(q.pot_id, q.plant_id) for q in look_ins(pots)] == [(2, 1)]


def test_a_check_back_pays_the_same_as_any_look_in():
    pots = [pot(plants=(plant(noticed=(ago(3), "not_growing")),))]

    assert look_ins(pots)[0].reward_coins == look_ins([pot()])[0].reward_coins
    assert look_ins(pots)[0].reason == "Is the basil perking up? A few days ago you noticed it not growing much."


def expecting(flowers=None, harvest=None, until=None):
    return Outlook(Stage.blooming, flowers, harvest, until)


NINE_DAYS_AGO = ago(9)


def growing(id=1, name="okra", stage=Stage.growing, looked=NINE_DAYS_AGO, outlook=None, harvest=None):
    return replace(plant(id, name, stage, looked=looked), outlook=outlook, harvest=harvest)


def test_a_plant_due_to_flower_gets_a_gentle_look_in():
    pots = [pot(1, plants=(plant(1, looked=ago(9)),)), pot(2, plants=(growing(2, outlook=expecting(flowers=D)),))]

    assert look_ins(pots) == [QuestDraft(QuestKind.look_in, 2, 2, "Your okra may be flowering about now; have a look.", 5)]


def test_a_harvest_due_takes_over_from_flowers():
    due = expecting(ago(5), ago(1), D + timedelta(days=30))
    pots = [pot(plants=(growing(stage=Stage.blooming, outlook=due, harvest=Harvest.pick),))]

    assert look_ins(pots)[0].reason == "Your okra may be ready to harvest about now; have a look."


def test_a_plant_with_nothing_to_harvest_yet_is_asked_whether_it_flowers_instead():
    pots = [pot(plants=(growing(outlook=expecting(ago(5), ago(1), D + timedelta(days=30))),))]

    assert look_ins(pots)[0].reason == "Your okra may be flowering about now; have a look."


def test_the_growth_look_in_asks_once_per_milestone():
    flowering = expecting(flowers=ago(2))

    assert growth_reason(growing(looked=ago(3), outlook=flowering), D) is not None
    assert growth_reason(growing(looked=ago(2), outlook=flowering), D) is None
    assert growth_reason(growing(looked=None, outlook=flowering), D) is not None


def test_a_plant_already_confirmed_in_bloom_is_not_asked_about_flowers():
    assert growth_reason(growing(stage=Stage.blooming, outlook=expecting(flowers=ago(1))), D) is None


def test_a_milestone_still_ahead_or_long_past_is_never_chased():
    assert growth_reason(growing(outlook=expecting(flowers=D + timedelta(days=1))), D) is None
    late = expecting(flowers=ago(80), harvest=ago(60), until=ago(1))
    assert growth_reason(growing(looked=ago(90), outlook=late), D) is None


def test_a_stalled_outlook_asks_for_nothing():
    assert growth_reason(growing(outlook=Outlook(Stage.growing, None, None, None, stalled=True)), D) is None


def test_no_outlook_keeps_the_usual_look_in():
    assert look_ins([pot(plants=(growing(),))])[0].reason == "How does the okra look today?"


def test_a_check_back_still_comes_before_a_growth_look_in():
    pots = [pot(1, plants=(plant(1, noticed=(ago(3), "spots")),)), pot(2, plants=(growing(2, outlook=expecting(D)),))]

    assert look_ins(pots)[0].check_back


def test_growth_look_ins_go_to_the_earliest_milestone_then_the_lowest_plant():
    pots = [
        pot(1, plants=(growing(4, outlook=expecting(ago(1))), growing(3, outlook=expecting(ago(1))))),
        pot(2, plants=(growing(2, outlook=expecting(D)),)),
    ]

    assert growth_due(pots, D)[1].id == 3


AHEAD = {wx(i).day: wx(i) for i in range(-2, 7)}


def test_next_water_counts_the_interval_on_from_todays_watering():
    assert next_water_on(pot(watered=D), None, AHEAD, D) == D + timedelta(days=3)


def test_forecast_rain_that_reaches_the_pot_moves_its_next_water_later():
    rain = {**AHEAD, D + timedelta(days=2): wx(2, rain=0.5)}

    assert next_water_on(pot(watered=D), None, rain, D) == D + timedelta(days=5)
    assert next_water_on(pot(watered=D), None, {day: w for day, w in rain.items() if day <= D + timedelta(days=4)}, D) is None


def test_a_sheltered_pot_ignores_forecast_rain():
    sheltered = pot(sheltered=True, spans=((ago(5), None),), watered=D)
    rain = {**AHEAD, D + timedelta(days=2): wx(2, rain=0.5)}

    assert next_water_on(sheltered, None, rain, D) == next_water_on(sheltered, None, AHEAD, D) == D + timedelta(days=4)


def test_an_empty_pot_a_dormant_plant_or_no_forecast_has_no_next_water():
    assert next_water_on(pot(plants=()), None, AHEAD, D) is None
    assert next_water_on(pot(plants=(plant(stage=Stage.dormant),), watered=D), None, AHEAD, D) is None
    assert next_water_on(pot(watered=D), None, {}, D) is None


def test_a_pot_shared_by_two_plants_follows_the_thirstiest():
    shared = pot(plants=(plant(1, interval=7), plant(2, interval=2)), watered=D)

    assert next_water_on(shared, None, AHEAD, D) == D + timedelta(days=2)


def test_a_bed_kept_moist_for_fresh_sowings_wants_water_tomorrow():
    assert next_water_on(pot(watered=D), BedFacts("Bed", (D,)), AHEAD, D) == D + timedelta(days=1)
    assert next_water_on(pot(watered=D), BedFacts("Bed"), AHEAD, D) == D + timedelta(days=3)
