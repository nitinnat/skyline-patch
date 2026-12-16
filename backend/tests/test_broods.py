from datetime import date, timedelta

from sqlalchemy import func, select

from app.farm.broods import DEVELOPMENT, Brood, Phase, genus_of, phase_on
from app.farm.visitors import VISITORS
from app.models import CareProfile, Category, Plant, Pot, Stage
from app.weather.client import DayWeather
from tests.conftest import DEFAULT_NOW

LAID = date(2026, 6, 1)


def weather(day: date, low: float, high: float) -> DayWeather:
    return DayWeather(day, low, high, 0, 5)


def days(start: date, count: int, low: float, high: float) -> dict[date, DayWeather]:
    return {start + timedelta(days=i): weather(start + timedelta(days=i), low, high) for i in range(count)}


def test_every_brood_is_a_visitor_with_a_source_for_its_timing():
    assert set(DEVELOPMENT) <= set(VISITORS)
    assert all(d.source.startswith("https://") and all(n > 0 for n in d.days) for d in DEVELOPMENT.values())


def test_genus_is_read_as_the_frontend_reads_it():
    assert genus_of("Brassica oleracea var. sabellica 'Lacinato'") == "Brassica"
    assert genus_of("× Chitalpa tashkentensis") == "Chitalpa"
    assert genus_of("kale") is None


def test_a_warm_summer_takes_a_cabbage_white_through_each_stage_on_its_sourced_days():
    warm = days(LAID, 40, 65, 85)

    def on(after: int):
        return phase_on("cabbage_white", LAID, LAID + timedelta(days=after), warm)

    assert on(4) == (Phase.egg, None)
    assert on(5) == (Phase.caterpillar, None)
    assert on(15) == (Phase.caterpillar, None)
    assert on(16) == (Phase.chrysalis, None)
    assert on(21) == (Phase.chrysalis, None)
    assert on(22) == (Phase.emerged, LAID + timedelta(days=22))
    assert on(30) == (Phase.emerged, LAID + timedelta(days=22))


def test_cold_days_hold_a_brood_where_it_is_and_cool_ones_slow_it():
    assert phase_on("monarch", LAID, LAID + timedelta(days=30), days(LAID, 30, 40, 60)) == (Phase.egg, None)
    # A mean of 62.7 F is half a day for a monarch, so its four-day egg takes eight.
    mild = days(LAID, 30, 52.7, 72.7)
    assert phase_on("monarch", LAID, LAID + timedelta(days=7), mild) == (Phase.egg, None)
    assert phase_on("monarch", LAID, LAID + timedelta(days=8), mild) == (Phase.caterpillar, None)


async def kale(session, pot: Pot, stage=Stage.growing) -> Plant:
    profile = CareProfile(species_key=f"kale-{pot.id}", display_name="Kale", category=Category.leafy_herb, water_interval_days=3,
                          min_temp_f=20, max_temp_f=90, max_wind_mph=30, details={}, needs_review=False,
                          catalogue_key="kale")
    session.add(profile)
    await session.flush()
    plant = Plant(pot_id=pot.id, care_profile_id=profile.id, name="kale", stage=stage)
    session.add(plant)
    await session.commit()
    return plant


async def lay(client, plant_id: int, kind="cabbage_white"):
    return await client.post("/api/farm/broods", json={"kind": kind, "plant_id": plant_id})


async def test_a_cabbage_white_lays_on_his_kale_and_its_eggs_are_listed(client, session, pot):
    plant = await kale(session, pot)

    response = await lay(client, plant.id)

    assert response.status_code == 200
    assert response.json() == [{"id": 1, "kind": "cabbage_white", "plant_id": plant.id, "pot_id": pot.id,
                                "laid_on": "2026-01-15", "phase": "egg", "emerged_on": None}]
    assert (await client.get("/api/farm/broods")).json() == response.json()


async def test_laying_again_on_the_same_plant_keeps_one_brood(client, session, pot):
    plant = await kale(session, pot)

    await lay(client, plant.id)
    await lay(client, plant.id)

    assert await session.scalar(select(func.count()).select_from(Brood)) == 1


async def test_a_brood_grows_with_the_days_and_its_emergence_is_kept(client, session, pot, set_now):
    plant = await kale(session, pot)
    await lay(client, plant.id)

    set_now(DEFAULT_NOW + timedelta(days=10))
    assert [b["phase"] for b in (await client.get("/api/farm/broods")).json()] == ["caterpillar"]
    set_now(DEFAULT_NOW + timedelta(days=30))
    [raised] = (await client.get("/api/farm/broods")).json()

    assert raised["phase"] == "emerged" and raised["emerged_on"] == "2026-02-06"
    plant.removed_at = DEFAULT_NOW + timedelta(days=31)
    await session.commit()
    set_now(DEFAULT_NOW + timedelta(days=32))
    assert (await client.get("/api/farm/broods")).json()[0]["emerged_on"] == "2026-02-06"


async def test_a_brood_that_emerged_while_unseen_is_kept_when_its_host_has_since_gone(client, session, pot, other_pot, set_now):
    asleep = await kale(session, pot)
    gone = await kale(session, other_pot)
    await lay(client, asleep.id)
    await lay(client, gone.id)

    asleep.stage = Stage.dormant
    gone.removed_at = DEFAULT_NOW + timedelta(days=26)
    await session.commit()
    set_now(DEFAULT_NOW + timedelta(days=30))

    raised = (await client.get("/api/farm/broods")).json()
    assert [(b["phase"], b["emerged_on"]) for b in raised] == [("emerged", "2026-02-06")] * 2


async def test_a_brood_on_a_host_that_slept_and_woke_unseen_ends_unless_it_had_already_emerged(client, session, pot, other_pot, set_now):
    napped = await kale(session, pot)
    late = await kale(session, other_pot)
    await lay(client, napped.id)
    await lay(client, late.id)

    for days, plant, stage in ((5, napped, "dormant"), (6, napped, "growing"), (25, late, "dormant"), (26, late, "growing")):
        set_now(DEFAULT_NOW + timedelta(days=days))
        assert (await client.patch(f"/api/plants/{plant.id}", json={"stage": stage})).status_code == 200
    set_now(DEFAULT_NOW + timedelta(days=30))

    [kept] = (await client.get("/api/farm/broods")).json()
    assert (kept["plant_id"], kept["phase"], kept["emerged_on"]) == (late.id, "emerged", "2026-02-06")
    assert await session.scalar(select(func.count()).select_from(Brood)) == 1


async def test_a_dormant_or_removed_host_ends_its_brood_quietly(client, session, pot, other_pot):
    first = await kale(session, pot)
    second = await kale(session, other_pot)
    await lay(client, first.id)
    await lay(client, second.id)

    first.stage = Stage.dormant
    second.removed_at = DEFAULT_NOW
    await session.commit()

    assert (await client.get("/api/farm/broods")).json() == []
    assert await session.scalar(select(func.count()).select_from(Brood)) == 0


async def test_only_a_plant_its_caterpillars_eat_in_leaf_takes_a_brood(client, session, pot, other_pot, plant):
    asleep = await kale(session, other_pot, Stage.dormant)

    assert (await lay(client, plant.id)).status_code == 422
    assert (await lay(client, asleep.id)).status_code == 422
    assert (await lay(client, asleep.id, "monarch")).status_code == 422
    assert await session.scalar(select(func.count()).select_from(Brood)) == 0


async def test_unknown_butterflies_and_missing_plants_are_refused(client, session, pot, other_pot):
    mine = await kale(session, pot)
    gone = await kale(session, other_pot)
    other_pot.removed_at = DEFAULT_NOW
    await session.commit()

    assert (await lay(client, 999)).status_code == 404
    assert (await lay(client, gone.id)).status_code == 404
    assert (await lay(client, mine.id, "dodo")).status_code == 404
    assert (await lay(client, mine.id, "luna_moth")).status_code == 404
    assert (await client.post("/api/farm/broods", json={"kind": "monarch", "plant_id": 0})).status_code == 422
    assert (await client.post("/api/farm/broods", json={"kind": "x" * 41, "plant_id": 1})).status_code == 422
    assert await session.scalar(select(func.count()).select_from(Brood)) == 0
