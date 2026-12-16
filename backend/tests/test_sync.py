from datetime import UTC, date, datetime, timedelta

import pytest

from app.models import (
    Area,
    AreaKind,
    CareLog,
    CareProfile,
    Category,
    LogAction,
    Plant,
    Pot,
    PotSize,
    Room,
    Stage,
    Sun,
    WeatherDay,
)
from app.quests.rules import PlantFacts, PotFacts
from app.quests.sync import load_pot_facts, sheltered_spans
from app.season import Season, plant_season, season_on
from app.weather.client import DayWeather

D = date(2026, 1, 15)
CREATED = date(2025, 12, 26)
IN, OUT = LogAction.sheltered, LogAction.unsheltered
BASIL = PlantFacts(1, "basil", Stage.growing, 3.0, 40, 95, 30, None)


def ago(n: int) -> date:
    return D - timedelta(days=n)


def noon(day: date) -> datetime:
    return datetime(day.year, day.month, day.day, 18, 0, tzinfo=UTC)


async def log(session, pot: Pot, action: LogAction, at: datetime) -> None:
    session.add(CareLog(garden_id=1, pot_id=pot.id, action=action, created_at=at))
    await session.commit()


@pytest.mark.parametrize(
    ("moves", "sheltered", "spans"),
    [
        pytest.param([], False, (), id="never moved"),
        pytest.param([], True, ((CREATED, None),), id="sheltered with no log"),
        pytest.param([(IN, ago(5))], True, ((ago(5), None),), id="still inside"),
        pytest.param([(IN, ago(5)), (OUT, ago(2))], False, ((ago(5), ago(2)),), id="brought back out"),
        pytest.param(
            [(IN, ago(9)), (OUT, ago(7)), (IN, ago(3))], True, ((ago(9), ago(7)), (ago(3), None)), id="inside again"
        ),
        pytest.param([(IN, D), (OUT, D)], False, ((D, D),), id="in and out the same day"),
        pytest.param([(IN, ago(5))], False, ((ago(5), D),), id="out with the log left open"),
        pytest.param(
            [(IN, ago(5)), (OUT, ago(2))], True, ((ago(5), ago(2)), (CREATED, None)), id="sheltered with the log closed"
        ),
        pytest.param([(IN, ago(5)), (IN, ago(3))], True, ((ago(5), None),), id="sheltered twice running"),
        pytest.param([(OUT, ago(4))], False, (), id="brought out with nothing open"),
        pytest.param([(OUT, ago(4)), (IN, ago(2))], True, ((ago(2), None),), id="brought out first"),
    ],
)
def test_sheltered_spans(moves, sheltered, spans):
    assert sheltered_spans(moves, sheltered, CREATED, D) == spans
    assert (bool(spans) and spans[-1][1] is None) == sheltered


async def test_facts_for_a_new_pot(session, garden, pot, plant):
    assert await load_pot_facts(session, garden, D, {}) == [
        PotFacts(
            id=1,
            size=PotSize.M,
            sheltered=False,
            interval_factor=1.0,
            sun=Sun.SE,
            rain_reaches=True,
            plants=(BASIL,),
            last_watered_on=None,
            last_soil_wet_on=None,
            created_on=D,
            sheltered_spans=(),
        )
    ]


async def test_facts_carry_the_pots_own_settings(session, garden, pot, plant):
    pot.size, pot.interval_factor = PotSize.L, 1.15
    plant.stage, plant.last_looked_on = Stage.dormant, ago(3)
    await session.commit()

    [facts] = await load_pot_facts(session, garden, D, {})

    assert (facts.size, facts.interval_factor) == (PotSize.L, 1.15)
    assert facts.plants == (PlantFacts(1, "basil", Stage.dormant, 3.0, 40, 95, 30, ago(3)),)


async def test_pots_come_in_id_order_with_their_areas_exposure(session, garden, area, pot, plant):
    porch = Area(garden_id=garden.id, name="Porch", width_ft=4, depth_ft=4, sun=Sun.N, rain_reaches=False, sort_order=1)
    session.add(porch)
    await session.flush()
    session.add(Pot(area_id=porch.id, x=0, y=0, size=PotSize.S, created_at=noon(D)))
    await session.commit()

    facts = await load_pot_facts(session, garden, D, {})

    assert [(pot.id, pot.sun, pot.rain_reaches, pot.plants) for pot in facts] == [
        (1, Sun.SE, True, (BASIL,)),
        (2, Sun.N, False, ()),
    ]


async def test_a_pot_in_an_indoor_area_is_indoor_and_its_plants_carry_their_light(session, garden, area, pot, plant):
    living = Area(garden_id=garden.id, name="Living room", width_ft=8, depth_ft=6, sun=Sun.W, rain_reaches=False,
                  sort_order=1, kind=AreaKind.indoor, room=Room.living)
    session.add(living)
    await session.flush()
    session.add(Pot(area_id=living.id, x=0, y=0, size=PotSize.S, created_at=noon(D), plants=[
        Plant(care_profile_id=plant.care_profile_id, name="fern", stage=Stage.growing)
    ]))
    (await session.get(CareProfile, plant.care_profile_id)).light = "shade"
    await session.commit()

    facts = await load_pot_facts(session, garden, D, {})

    assert [(pot.id, pot.indoor, pot.sun, [p.light for p in pot.plants]) for pot in facts] == [
        (1, False, Sun.SE, ["shade"]),
        (2, True, Sun.W, ["shade"]),
    ]


async def test_plants_of_one_pot_come_in_id_order_with_their_own_profiles(session, garden, pot, plant):
    fig = CareProfile(species_key="fig", display_name="Fig", category=Category.shrub, water_interval_days=7,
                      min_temp_f=20, max_temp_f=100, max_wind_mph=40, details={}, needs_review=True)
    session.add(fig)
    await session.flush()
    session.add(Plant(pot_id=pot.id, care_profile_id=fig.id, name="fig", stage=Stage.seedling))
    await session.commit()

    [facts] = await load_pot_facts(session, garden, D, {})

    assert facts.plants == (BASIL, PlantFacts(2, "fig", Stage.seedling, 7.0, 20, 100, 40, None))


async def test_removed_plants_are_left_out(session, garden, pot, plant):
    plant.removed_at, plant.removed_reason = noon(D), "died"
    await session.commit()

    [facts] = await load_pot_facts(session, garden, D, {})

    assert facts.plants == ()


async def test_latest_watering_and_wet_soil_are_garden_dates(session, garden, pot, other_pot, plant):
    await log(session, pot, LogAction.watered, noon(ago(9)))
    await log(session, pot, LogAction.watered, datetime(2026, 1, 13, 5, 59, tzinfo=UTC))
    await log(session, pot, LogAction.soil_wet, datetime(2026, 1, 14, 6, 0, tzinfo=UTC))
    await log(session, pot, LogAction.soil_wet, noon(ago(6)))
    await log(session, pot, LogAction.looked_ok, noon(D))
    await log(session, other_pot, LogAction.watered, noon(ago(1)))

    first, second = await load_pot_facts(session, garden, D, {})

    assert (first.last_watered_on, first.last_soil_wet_on) == (date(2026, 1, 12), date(2026, 1, 14))
    assert (second.last_watered_on, second.last_soil_wet_on) == (ago(1), None)


async def test_created_on_is_a_garden_date(session, garden, pot):
    pot.created_at = datetime(2026, 1, 10, 3, 0, tzinfo=UTC)
    await session.commit()

    [facts] = await load_pot_facts(session, garden, D, {})

    assert facts.created_on == date(2026, 1, 9)


async def test_sheltered_spans_come_from_the_log_in_time_order(session, garden, pot, other_pot):
    pot.sheltered = True
    await session.commit()
    await log(session, pot, IN, noon(ago(1)))
    await log(session, pot, OUT, noon(ago(3)))
    await log(session, pot, IN, datetime(2026, 1, 10, 3, 0, tzinfo=UTC))
    await log(session, other_pot, IN, noon(ago(4)))
    await log(session, other_pot, OUT, noon(ago(2)))

    first, second = await load_pot_facts(session, garden, D, {})

    assert first.sheltered_spans == ((date(2026, 1, 9), ago(3)), (ago(1), None))
    assert second.sheltered_spans == ((ago(4), ago(2)),)


async def test_a_sheltered_pot_with_no_log_has_been_inside_since_it_was_made(session, garden, pot):
    pot.sheltered, pot.created_at = True, noon(ago(8))
    await session.commit()

    [facts] = await load_pot_facts(session, garden, D, {})

    assert facts.sheltered and facts.sheltered_spans == ((ago(8), None),)


async def test_a_pot_that_is_out_has_no_open_span(session, garden, pot):
    await log(session, pot, IN, noon(ago(5)))

    [facts] = await load_pot_facts(session, garden, D, {})

    assert not facts.sheltered and facts.sheltered_spans == ((ago(5), D),)


async def test_no_date_is_after_today(session, garden, pot, plant):
    tomorrow = noon(D + timedelta(days=1))
    pot.created_at, pot.sheltered = tomorrow, True
    plant.last_looked_on = tomorrow.date()
    await session.commit()
    for action in (LogAction.watered, LogAction.soil_wet, OUT, IN):
        await log(session, pot, action, tomorrow)

    [facts] = await load_pot_facts(session, garden, D, {})

    assert (facts.created_on, facts.last_watered_on, facts.last_soil_wet_on) == (D, D, D)
    assert facts.sheltered_spans == ((D, None),)
    assert facts.plants[0].last_looked_on == D


def okra_profile() -> CareProfile:
    return CareProfile(species_key="okra", display_name="Okra", category=Category.fruiting, water_interval_days=2,
                       min_temp_f=55, max_temp_f=100, max_wind_mph=25, details={}, needs_review=False,
                       catalogue_key="okra")


async def test_a_plants_outlook_runs_from_its_latest_stage_change(session, garden, pot):
    session.add(profile := okra_profile())
    await session.flush()
    okra = Plant(pot_id=pot.id, care_profile_id=profile.id, name="okra", stage=Stage.blooming, created_at=noon(ago(40)))
    session.add(okra)
    await session.flush()
    for stage, days in (("growing", 20), ("blooming", 2)):
        session.add(CareLog(garden_id=1, pot_id=pot.id, plant_id=okra.id, action=LogAction.grew, note=stage,
                            created_at=noon(ago(days))))
    await session.commit()

    [facts] = await load_pot_facts(session, garden, D, {})

    assert facts.plants[0].outlook.flowers_on == ago(2)
    assert facts.plants[0].outlook.harvest_on > ago(2)


async def test_an_indoor_plant_grows_on_whatever_the_weather_outside(session, garden, area, pot):
    session.add(profile := okra_profile())
    await session.flush()
    session.add(Plant(pot_id=pot.id, care_profile_id=profile.id, name="okra", stage=Stage.seedling,
                      created_at=noon(ago(10))))
    await session.commit()
    cold = {ago(n): DayWeather(ago(n), 20, 30, 0, 5) for n in range(1, 11)}

    [outside] = await load_pot_facts(session, garden, D, cold)
    area.kind = AreaKind.indoor
    await session.commit()
    [inside] = await load_pot_facts(session, garden, D, cold)

    assert inside.plants[0].outlook.harvest_on < outside.plants[0].outlook.harvest_on
    assert inside.plants[0].outlook.rough_from is None


async def test_outdoors_a_cold_spell_is_not_expected_to_end_with_the_forecast(session, garden, pot):
    session.add(profile := okra_profile())
    await session.flush()
    session.add(Plant(pot_id=pot.id, care_profile_id=profile.id, name="okra", stage=Stage.seedling,
                      created_at=noon(ago(10))))
    await session.commit()
    cold = {ago(n): DayWeather(ago(n), 20, 30, 0, 5) for n in range(1, 11)}

    [before] = await load_pot_facts(session, garden, D, cold)
    # The garden's own record of a warm spring a year ago comes before the normal for its latitude.
    session.add_all(
        WeatherDay(garden_id=garden.id, day=date(2025, 1, 1) + timedelta(days=n), temp_min_f=70, temp_max_f=90,
                   precip_in=0, wind_gust_mph=5, fetched_at=noon(D))
        for n in range(180)
    )
    await session.commit()
    [after] = await load_pot_facts(session, garden, D, cold)

    assert before.plants[0].outlook.harvest_on > date(2026, 5, 1)
    assert before.plants[0].outlook.guess_from is not None
    assert after.plants[0].outlook.harvest_on < date(2026, 4, 1)
    assert after.plants[0].outlook.guess_from is None


async def test_a_plant_grows_through_every_stored_day_since_its_stage_was_set(session, garden, pot):
    session.add(profile := okra_profile())
    await session.flush()
    session.add(Plant(pot_id=pot.id, care_profile_id=profile.id, name="okra", stage=Stage.seedling,
                      created_at=noon(ago(75))))
    await session.commit()
    [warm] = await load_pot_facts(session, garden, D, {})
    # Fifteen frozen days and then warm ones, all older than the month of weather the sync is handed.
    session.add_all(
        WeatherDay(garden_id=garden.id, day=ago(n), temp_min_f=low, temp_max_f=low + 20, precip_in=0, wind_gust_mph=5,
                   fetched_at=noon(D))
        for days, low in ((range(61, 76), 20), (range(35, 61), 70))
        for n in days
    )
    await session.commit()
    last_month = {ago(n): DayWeather(ago(n), 70, 90, 0, 5) for n in range(-3, 35)}

    [frozen] = await load_pot_facts(session, garden, D, last_month)

    assert frozen.plants[0].outlook.harvest_on == warm.plants[0].outlook.harvest_on + timedelta(days=15) < D
    assert frozen.plants[0].outlook.rough_from is None


async def test_a_moved_garden_grows_only_through_the_weather_since_its_move(session, garden, pot):
    session.add(profile := okra_profile())
    await session.flush()
    session.add(Plant(pot_id=pot.id, care_profile_id=profile.id, name="okra", stage=Stage.seedling,
                      created_at=noon(ago(60))))
    garden.moved_on = ago(30)
    await session.commit()
    since = {ago(n): DayWeather(ago(n), 70, 90, 0, 5) for n in range(-3, 31)}
    [alone] = await load_pot_facts(session, garden, D, since)
    # A frozen month at the old place: stored days, the last few of them also in the weather the sync is handed.
    session.add_all(
        WeatherDay(garden_id=garden.id, day=ago(n), temp_min_f=20, temp_max_f=40, precip_in=0, wind_gust_mph=5,
                   fetched_at=noon(D))
        for n in range(31, 61)
    )
    await session.commit()
    handed = since | {ago(n): DayWeather(ago(n), 20, 40, 0, 5) for n in range(31, 35)}

    [moved] = await load_pot_facts(session, garden, D, handed)
    garden.moved_on = ago(45)
    [earlier] = await load_pot_facts(session, garden, D, handed)
    garden.moved_on = None
    [never] = await load_pot_facts(session, garden, D, handed)

    assert moved.plants[0].outlook == alone.plants[0].outlook
    assert moved.plants[0].outlook.harvest_on < earlier.plants[0].outlook.harvest_on < never.plants[0].outlook.harvest_on


async def test_a_moved_garden_whose_first_fetch_failed_names_its_dates_only_roughly(session, garden, pot):
    session.add(profile := okra_profile())
    await session.flush()
    session.add(Plant(pot_id=pot.id, care_profile_id=profile.id, name="okra", stage=Stage.seedling,
                      created_at=noon(ago(10))))
    garden.moved_on = D
    old_place = {ago(n): DayWeather(ago(n), 20, 40, 0, 5) for n in range(1, 31)}
    session.add_all(
        WeatherDay(garden_id=garden.id, day=day, temp_min_f=20, temp_max_f=40, precip_in=0, wind_gust_mph=5,
                   fetched_at=noon(D))
        for day in old_place
    )
    await session.commit()

    [facts] = await load_pot_facts(session, garden, D, old_place)

    assert facts.plants[0].outlook.guess_from is not None


async def test_a_moved_garden_grows_through_the_days_refetched_after_its_move(session, garden, pot):
    session.add(profile := okra_profile())
    await session.flush()
    session.add(Plant(pot_id=pot.id, care_profile_id=profile.id, name="okra", stage=Stage.seedling,
                      created_at=noon(ago(60))))
    session.add_all(
        WeatherDay(garden_id=garden.id, day=ago(n), temp_min_f=70, temp_max_f=90, precip_in=0, wind_gust_mph=5,
                   fetched_at=noon(D))
        for n in range(1, 31)
    )
    await session.commit()
    ahead = {ago(n): DayWeather(ago(n), 70, 90, 0, 5) for n in range(-3, 1)}
    [alone] = await load_pot_facts(session, garden, D, ahead)
    session.add_all(
        WeatherDay(garden_id=garden.id, day=ago(n), temp_min_f=20, temp_max_f=40, precip_in=0, wind_gust_mph=5,
                   fetched_at=noon(ago(31)))
        for n in range(31, 61)
    )
    garden.moved_on, garden.moved_at = D, noon(D) - timedelta(hours=2)
    await session.commit()

    [moved] = await load_pot_facts(session, garden, D, ahead)
    garden.moved_at = None
    [by_day] = await load_pot_facts(session, garden, D, ahead)

    assert moved.plants[0].outlook == alone.plants[0].outlook != by_day.plants[0].outlook


@pytest.mark.parametrize(
    ("key", "day", "stage", "indoors", "bare"),
    [
        pytest.param("sweet-cherry", D, Stage.growing, False, True, id="a deciduous plant out in winter"),
        pytest.param("sweet-cherry", D, Stage.dormant, False, False, id="already marked dormant"),
        pytest.param("sweet-cherry", date(2026, 6, 15), Stage.growing, False, False, id="in summer"),
        pytest.param("sweet-cherry", D, Stage.growing, True, False, id="indoors"),
        pytest.param("lemon", D, Stage.growing, False, False, id="an evergreen"),
    ],
)
async def test_a_deciduous_plant_out_in_winter_and_not_marked_dormant_is_bare(
    session, garden, area, pot, plant, key, day, stage, indoors, bare
):
    (await session.get(CareProfile, plant.care_profile_id)).catalogue_key = key
    plant.stage = stage
    if indoors:
        area.kind, area.room = AreaKind.indoor, Room.living
    await session.commit()

    [facts] = await load_pot_facts(session, garden, day, {})

    assert [found.bare for found in facts.plants] == [bare]


async def test_across_the_winter_boundary_each_plant_is_bare_on_the_days_the_farm_draws_it_bare(session, garden, pot, plant):
    (await session.get(CareProfile, plant.care_profile_id)).catalogue_key = "sweet-cherry"
    # The farm strips plant 12 a week before December and plant 10 days after it.
    session.add_all(
        Plant(id=plant_id, pot_id=pot.id, care_profile_id=plant.care_profile_id, name="cherry", stage=Stage.growing)
        for plant_id in (10, 12)
    )
    await session.commit()
    days = [date(2026, 11, 24) + timedelta(days=n) for n in range(15)]
    calendar = [season_on(day, garden.latitude) is Season.winter for day in days]

    facts = [(await load_pot_facts(session, garden, day, {}))[0].plants for day in days]

    for plant_id in (plant.id, 10, 12):
        drawn = [next(found.bare for found in plants if found.id == plant_id) for plants in facts]
        assert drawn == [plant_season(day, garden.latitude, plant_id) is Season.winter for day in days]
        assert drawn != calendar
