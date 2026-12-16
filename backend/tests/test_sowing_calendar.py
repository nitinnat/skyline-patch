import logging
from datetime import date

from app.catalogue.service import get
from app.journal.sowing_calendar import sowing_calendar
from app.models import CareProfile, Plant, Stage, WeatherDay
from tests.conftest import DEFAULT_NOW
from tests.test_almanac import NORTH, SOUTH, spell, with_frosts

MEASURED_2025 = with_frosts(spell(date(2025, 1, 14), date(2026, 1, 14)), date(2025, 3, 2), date(2025, 4, 18), date(2025, 10, 27))


def row(out, key):
    return next(row for row in out.rows if row.key == key)


def test_dates_count_back_and_forward_from_his_measured_frosts_into_the_coming_season():
    out = sowing_calendar(MEASURED_2025, ["tomato", "okra", "basil"], NORTH, date(2026, 2, 1))

    assert out.season == 2026
    assert (out.spring.state, out.spring.measured, out.spring.on) == ("dated", date(2025, 4, 18), date(2026, 4, 18))
    assert (out.autumn.state, out.autumn.measured, out.autumn.on) == ("dated", date(2025, 10, 27), date(2026, 10, 27))
    tomato = row(out, "tomato")
    assert (tomato.sow_indoors, tomato.transplant) == (date(2026, 3, 7), date(2026, 4, 19))
    assert (tomato.direct_from, tomato.direct_until, tomato.short) == (date(2026, 4, 19), date(2026, 7, 5), False)
    assert (tomato.crop, tomato.crop_days, tomato.germinate_days, tomato.transplant_days) == ("harvest", (82, 146), (5, 12), (30, 56))
    assert tomato.sources == get("tomato").growth.sources
    okra = row(out, "okra")
    assert (okra.sow_indoors, okra.transplant, okra.direct_until) == (None, None, date(2026, 8, 25))
    assert [row.name for row in out.rows] == ["Basil", "Okra", "Tomato"]
    assert all(row.growing for row in out.rows)


def test_plants_not_grown_from_seed_and_keys_outside_the_catalogue_have_no_row():
    out = sowing_calendar(MEASURED_2025, ["monstera", "marigold", "no-such-plant", "basil", "basil"], NORTH, date(2026, 2, 1))

    assert [row.key for row in out.rows] == ["basil"]


def test_it_rests_on_the_latest_last_frost_and_the_earliest_first_frost_of_every_settled_year():
    days = MEASURED_2025 | with_frosts(spell(date(2026, 1, 14), date(2027, 1, 14)), date(2026, 5, 2), date(2026, 11, 9), date(2026, 10, 20))

    out = sowing_calendar(days, ["tomato"], NORTH, date(2027, 1, 20))

    assert out.season == 2027
    assert (out.spring.measured, out.spring.on) == (date(2026, 5, 2), date(2027, 5, 2))
    assert (out.autumn.measured, out.autumn.on) == (date(2026, 10, 20), date(2027, 10, 20))


def test_in_the_growing_season_the_calendar_stays_on_this_season_until_its_first_frost():
    days = MEASURED_2025 | spell(date(2026, 1, 14), date(2026, 8, 1))

    assert sowing_calendar(days, [], NORTH, date(2026, 8, 1)).season == 2026
    assert sowing_calendar(days, [], NORTH, date(2026, 10, 28)).season == 2027


def test_a_season_too_short_for_the_crop_has_no_direct_sowing_window():
    days = with_frosts(spell(date(2025, 1, 14), date(2026, 1, 14)), date(2025, 6, 20), date(2025, 8, 30))

    tomato = row(sowing_calendar(days, ["tomato"], NORTH, date(2026, 2, 1)), "tomato")

    assert (tomato.direct_from, tomato.direct_until, tomato.short) == (None, None, True)
    assert tomato.sow_indoors == date(2026, 5, 9)


def test_a_measured_year_without_frost_dates_nothing():
    out = sowing_calendar(spell(date(2025, 1, 14), date(2026, 1, 14)), ["tomato"], NORTH, date(2026, 2, 1))

    assert (out.spring.state, out.spring.on, out.autumn.state, out.autumn.on) == ("none", None, "none", None)
    tomato = row(out, "tomato")
    assert (tomato.sow_indoors, tomato.transplant, tomato.direct_from, tomato.direct_until, tomato.short) == (
        None, None, None, None, False
    )


def test_until_a_half_year_is_measured_through_its_frosts_are_unknown():
    days = with_frosts(spell(date(2026, 1, 1), date(2026, 3, 1)), date(2026, 2, 10))

    out = sowing_calendar(days, ["tomato"], NORTH, date(2026, 3, 1))

    assert (out.spring.state, out.autumn.state) == ("unknown", "unknown")
    assert row(out, "tomato").sow_indoors is None


def test_in_the_south_spring_frosts_fall_before_new_year():
    days = with_frosts(spell(date(2025, 7, 17), date(2026, 7, 15)), date(2025, 9, 20), date(2026, 5, 3))

    out = sowing_calendar(days, ["tomato"], SOUTH, date(2026, 7, 20))

    assert out.season == 2027
    assert (out.spring.on, out.autumn.on) == (date(2026, 9, 20), date(2027, 5, 3))
    assert row(out, "tomato").sow_indoors == date(2026, 8, 9)


def test_a_planned_plant_he_does_not_grow_yet_joins_the_rows():
    out = sowing_calendar(MEASURED_2025, ["tomato"], NORTH, date(2026, 2, 1), planned=get("spinach"))

    spinach = row(out, "spinach")
    assert (spinach.growing, spinach.direct_until) == (False, date(2026, 9, 14))
    assert row(sowing_calendar(MEASURED_2025, ["tomato"], NORTH, date(2026, 2, 1), planned=get("tomato")), "tomato").growing


async def test_the_calendar_lists_the_seed_grown_plants_in_his_pots(client, session, garden, pot, plant, caplog):
    caplog.set_level(logging.INFO, logger="app")
    tomato = CareProfile(species_key="solanum lycopersicum", display_name="Tomato", category="fruiting",
                         water_interval_days=2, min_temp_f=50, max_temp_f=95, max_wind_mph=25, details={},
                         needs_review=False, catalogue_key="tomato")
    basil = CareProfile(species_key="ocimum basilicum", display_name="Basil", category="leafy_herb",
                        water_interval_days=2, min_temp_f=50, max_temp_f=95, max_wind_mph=25, details={},
                        needs_review=False, catalogue_key="basil")
    session.add_all([
        Plant(pot_id=pot.id, care_profile=tomato, name="Tomato", stage=Stage.seedling),
        Plant(pot_id=pot.id, care_profile=tomato, name="Tomato", stage=Stage.growing),
        Plant(pot_id=pot.id, care_profile=basil, name="Basil", stage=Stage.growing, removed_at=DEFAULT_NOW),
    ])
    for day, weather in MEASURED_2025.items():
        session.add(WeatherDay(garden_id=garden.id, day=day, temp_min_f=weather.temp_min_f, temp_max_f=weather.temp_max_f,
                               precip_in=0, wind_gust_mph=5, fetched_at=DEFAULT_NOW))
    await session.commit()

    r = await client.get("/api/almanac/sowing", params={"plan": "okra"})

    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["season"], body["spring"]["on"], body["autumn"]["on"]) == (2026, "2026-04-18", "2026-10-27")
    assert [(row["key"], row["growing"]) for row in body["rows"]] == [("okra", False), ("tomato", True)]
    assert row_of(body, "tomato")["sow_indoors"] == "2026-03-07"
    assert "[read_sowing_calendar] garden=1 season=2026 spring=dated autumn=dated rows=2 planned=okra" in caplog.text


def row_of(body, key):
    return next(row for row in body["rows"] if row["key"] == key)


async def test_a_plan_must_be_a_seed_grown_catalogue_plant(client, garden):
    assert (await client.get("/api/almanac/sowing", params={"plan": "no-such-plant"})).status_code == 422
    assert (await client.get("/api/almanac/sowing", params={"plan": "monstera"})).status_code == 422
    assert (await client.get("/api/almanac/sowing", params={"plan": "../etc"})).status_code == 422
    assert (await client.get("/api/almanac/sowing")).status_code == 200
