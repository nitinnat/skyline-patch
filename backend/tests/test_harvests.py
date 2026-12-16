import logging
from datetime import date, timedelta

import pytest
from sqlalchemy import func, select

from app.catalogue.harvest import Harvest, growth_of, harvest_now
from app.garden.growth_model import outlook
from app.journal import router as journal_router
from app.models import CareLog, CareProfile, Category, Garden, LogAction, Plant, Quest, Stage
from app.quests.rules import PlantFacts, growth_reason
from app.season import season_start
from tests.conftest import DEFAULT_NOW
from tests.test_beds import bed, bed_of, plant as plant_bed  # noqa: F401
from tests.test_journal import at, journal, log
from tests.test_postcards import send
from tests.test_races import Held, in_order
from tests.test_today import today


@pytest.fixture
async def pepper(session, plant):
    await session.refresh(plant, ["care_profile"])
    plant.care_profile.category = Category.fruiting
    plant.name = "Banana pepper"
    plant.stage = Stage.blooming
    await session.commit()
    return plant


async def pick(client, plant) -> dict:
    r = await client.post(f"/api/plants/{plant.id}/picked")
    assert r.status_code == 200, r.text
    return r.json()


async def test_the_first_pick_is_the_first_fruit_and_each_pick_counts(client, session, pot, pepper, caplog):
    caplog.set_level(logging.INFO, logger="app")

    first = await pick(client, pepper)
    second = await pick(client, pepper)

    assert first == {
        "log_id": 1, "harvests": 1, "picked": None, "milestone": "first_fruit", "finished": False, "message": "Banana pepper: 1 harvest so far.",
    }
    assert second == {
        "log_id": 2, "harvests": 2, "picked": None, "milestone": None, "finished": False, "message": "Banana pepper: 2 harvests so far.",
    }
    rows = (await session.execute(select(CareLog.action, CareLog.plant_id, CareLog.pot_id))).all()
    assert [tuple(row) for row in rows] == [(LogAction.picked, pepper.id, pot.id)] * 2
    assert "[picked] plant=1 log=1 harvests=1 count=None milestone=first_fruit finished=False" in caplog.messages


async def test_picking_never_pays_coins_or_experience_however_often(client, session, pepper, set_now):
    for i in range(60):
        set_now(DEFAULT_NOW + timedelta(seconds=i))
        await pick(client, pepper)

    assert tuple((await session.execute(select(Garden.coins, Garden.xp))).one()) == (0, 0)
    assert await session.scalar(select(func.count()).select_from(Quest)) == 0
    assert (await pick(client, pepper))["harvests"] == 61


async def test_a_pick_can_say_how_many_and_pays_the_same_either_way(client, session, pepper, set_now):
    counted = await harvest(client, pepper.id, count=6)
    set_now(DEFAULT_NOW + timedelta(seconds=1))
    uncounted = await harvest(client, pepper.id)

    assert (counted.json()["message"], counted.json()["harvests"], counted.json()["picked"]) == (
        "Banana pepper: 6 picked.", 1, 6
    )
    assert (uncounted.json()["message"], uncounted.json()["harvests"], uncounted.json()["picked"]) == (
        "Banana pepper: 2 harvests so far.", 2, 6
    )
    assert [amount for (amount,) in await session.execute(select(CareLog.amount).order_by(CareLog.id))] == [6, None]
    assert tuple((await session.execute(select(Garden.coins, Garden.xp))).one()) == (0, 0)


@pytest.mark.parametrize("count", [0, -1, 1000, 2.5, 6.0, "6", True])
async def test_a_count_outside_one_to_999_whole_fruit_is_refused(client, session, pepper, count):
    assert (await harvest(client, pepper.id, count=count)).status_code == 422
    assert await harvests(session) == 0


async def test_only_fruit_picked_one_harvest_at_a_time_is_counted(client, session, pot):
    lettuce = await grow(client, pot, "lettuce")
    assert (await harvest(client, lettuce, count=3)).status_code == 422
    assert (await harvest(client, lettuce, count=None)).status_code == 200
    assert await harvests(session) == 1


async def history(client, pot) -> list[tuple]:
    r = await client.get(f"/api/pots/{pot.id}/history")
    assert r.status_code == 200, r.text
    return [(entry["action"], entry["count"], entry["countable"]) for entry in r.json()]


async def test_how_many_a_pick_took_is_said_corrected_and_cleared_from_the_pots_history(
    client, session, pot, pepper, set_now
):
    log_id = (await pick(client, pepper))["log_id"]
    set_now(DEFAULT_NOW + timedelta(seconds=1))
    lettuce = (await harvest(client, await grow(client, pot, "lettuce"))).json()["log_id"]
    await log(session, pot, LogAction.watered, DEFAULT_NOW, pepper)
    watered = await session.scalar(select(CareLog.id).where(CareLog.action == LogAction.watered))
    amount = f"/api/picked/{log_id}"

    assert (await client.patch(amount, json={"count": 7})).status_code == 204
    assert ("picked", 7, True) in await history(client, pot)
    assert (await client.patch(amount, json={"count": 3})).status_code == 204
    assert (await client.patch(amount, json={"count": None})).status_code == 204
    assert await history(client, pot) == [("picked", None, False), ("watered", None, False), ("picked", None, True)]
    for count in (0, 1000, 2.5, "4"):
        assert (await client.patch(amount, json={"count": count})).status_code == 422
    assert (await client.patch(amount, json={})).status_code == 422
    assert (await client.patch(f"/api/picked/{watered}", json={"count": 2})).status_code == 404
    assert (await client.patch("/api/picked/99", json={"count": 2})).status_code == 404
    assert (await client.patch(f"/api/picked/{lettuce}", json={"count": 2})).status_code == 409
    assert [amount for (amount,) in await session.execute(select(CareLog.amount))] == [None] * 3
    assert tuple((await session.execute(select(Garden.coins, Garden.xp))).one()) == (0, 0)


async def test_the_lot_of_an_annual_fruit_crop_is_never_counted_in_the_pick_or_from_history(client, session, pot, set_now):
    okra = await grow(client, pot, "okra", stage="blooming")
    some = (await harvest(client, okra, count=4)).json()["log_id"]
    set_now(DEFAULT_NOW + timedelta(days=1))
    assert (await harvest(client, okra, lot=True, count=5)).status_code == 422
    lot = (await harvest(client, okra, lot=True)).json()["log_id"]

    assert await history(client, pot) == [("picked", None, False), ("picked", 4, True)]
    assert (await client.patch(f"/api/picked/{lot}", json={"count": 5})).status_code == 409
    assert (await client.patch(f"/api/picked/{some}", json={"count": 6})).status_code == 204
    assert [amount for (amount,) in await session.execute(select(CareLog.amount).order_by(CareLog.id))] == [6, None]


async def grow(client, pot, key: str, stage="growing") -> int:
    r = await client.post(f"/api/pots/{pot.id}/plants", json={"catalogue_key": key, "stage": stage})
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def harvest(client, plant_id: int, **body):
    return await client.post(f"/api/plants/{plant_id}/picked", json=body)


async def harvests(session) -> int:
    return await session.scalar(select(func.count()).select_from(CareLog).where(CareLog.action == LogAction.picked))


async def test_a_plant_with_nothing_to_harvest_is_not_picked(client, session, pot, plant):
    r = await client.post(f"/api/plants/{plant.id}/picked")
    pothos = await harvest(client, await grow(client, pot, "money-plant"))

    assert (r.status_code, pothos.status_code) == (409, 409)
    assert (await client.post("/api/plants/999/picked")).status_code == 404
    assert await session.scalar(select(CareLog.id)) is None


async def test_nothing_is_harvested_from_a_seedling_or_fruit_not_yet_in_flower(client, session, pot, pepper):
    pepper.stage = Stage.growing
    await session.commit()
    lettuce = await grow(client, pot, "lettuce", stage="seedling")
    radish = await grow(client, pot, "radish", stage="seedling")

    refused = [await harvest(client, pepper.id), await harvest(client, lettuce), await harvest(client, radish, lot=True)]

    assert [(r.status_code, r.json()["detail"]) for r in refused] == [
        (409, "There is nothing to harvest from the Banana pepper today."),
        (409, "There is nothing to harvest from the Lettuce today."),
        (409, "There is nothing to harvest from the Radish today."),
    ]
    assert await harvests(session) == 0
    assert await session.scalar(select(func.count()).select_from(Plant).where(Plant.removed_at.is_not(None))) == 0


async def test_a_perennial_with_harvest_months_is_picked_without_being_marked_in_flower(client, pot):
    orange = await grow(client, pot, "orange")

    assert (await harvest(client, orange)).status_code == 200


async def test_a_bare_plant_is_harvested_only_in_its_harvest_months(client, pot, other_pot):
    peach, persimmon = await grow(client, pot, "peach"), await grow(client, other_pot, "persimmon")

    assert [(await harvest(client, plant_id)).status_code for plant_id in (peach, persimmon)] == [409, 200]
    plants = {p["name"]: p["harvest_now"] for area in (await today(client))["areas"] for pot in area["pots"] for p in pot["plants"]}
    assert plants == {"Peach": None, "Persimmon": "pick"}


def a_tree(key: str, stage=Stage.growing) -> Plant:
    return Plant(id=1, stage=stage, care_profile=CareProfile(category=Category.fruiting, catalogue_key=key))


@pytest.mark.parametrize(
    ("key", "latitude", "day", "indoor", "expected"),
    [
        ("peach", 40.0, date(2027, 1, 15), False, None),
        ("persimmon", 40.0, date(2027, 1, 15), False, Harvest.pick),
        ("peach", -35.0, date(2027, 7, 15), False, None),
        ("persimmon", -35.0, date(2027, 7, 15), False, Harvest.pick),
        ("peach", -35.0, date(2027, 1, 15), False, Harvest.pick),
        ("peach", 40.0, date(2027, 1, 15), True, Harvest.pick),
    ],
)
def test_harvest_months_turn_half_a_year_in_the_south_and_an_indoor_plant_has_no_bare_winter(
    key, latitude, day, indoor, expected
):
    assert harvest_now(a_tree(key), indoor, day, latitude) == expected


@pytest.mark.parametrize(("key", "months"), [("pineapple", 15), ("ivy-gourd", 6), ("citron", 36), ("sweet-lime", 36)])
def test_a_young_fruiting_perennial_is_neither_offered_nor_asked_after_a_harvest_it_cannot_yet_give(key, months):
    planted, growth, plant = date(2027, 3, 1), growth_of(key), a_tree(key)
    days = [planted + timedelta(days=n) for n in range(months * 30)]
    harvests = [harvest_now(plant, False, day, 40.0) for day in days]
    reasons = [
        growth_reason(
            PlantFacts(
                1, key, Stage.growing, 3, 40, 95, 30, planted,
                outlook=outlook(growth, Stage.growing, planted, day, {}, 40),
                harvest=harvest,
            ),
            day,
        )
        for day, harvest in zip(days, harvests, strict=True)
    ]

    assert set(harvests) == {None}
    assert not [reason for reason in reasons if reason and "harvest" in reason[1]]


def test_a_newly_planted_pineapple_is_due_to_fruit_on_its_catalogue_days():
    planted = date(2027, 3, 1)

    assert outlook(growth_of("pineapple"), Stage.growing, planted, planted, {}, 40).harvest_on == planted + timedelta(
        days=555
    )


async def test_today_gives_the_harvest_there_is_to_take_today(client, session, pot, other_pot, pepper):
    await grow(client, other_pot, "lettuce", stage="seedling")
    await grow(client, other_pot, "mint")

    plants = {p["name"]: p["harvest_now"] for area in (await today(client))["areas"] for pot in area["pots"] for p in pot["plants"]}
    assert plants == {"Banana pepper": "pick", "Lettuce": None, "Mint": "cut"}


async def test_a_leaf_crop_is_cut_again_and_again_and_goes_on_growing(client, session, pot):
    lettuce = await grow(client, pot, "lettuce")

    first, second = (await harvest(client, lettuce)).json(), (await harvest(client, lettuce)).json()

    assert first == {
        "log_id": 1, "harvests": 1, "picked": None, "milestone": "first_harvest", "finished": False, "message": "Lettuce: 1 harvest so far.",
    }
    assert (second["harvests"], second["milestone"], second["finished"]) == (2, None, False)
    assert await session.scalar(select(Plant.removed_at).where(Plant.id == lettuce)) is None
    assert tuple((await session.execute(select(Garden.coins, Garden.xp))).one()) == (0, 0)
    assert (await journal(client, await session.get(Plant, lettuce)))["milestones"] == [
        {"kind": "first_harvest", "day": "2026-01-15", "stage": None}
    ]


async def test_a_root_crop_is_lifted_one_at_a_time_until_the_lot_ends_it(client, session, pot, caplog):
    caplog.set_level(logging.INFO, logger="app")
    radish = await grow(client, pot, "radish")

    some = await harvest(client, radish)
    lot = await harvest(client, radish, lot=True)

    assert (some.json()["harvests"], some.json()["milestone"], some.json()["finished"]) == (1, "first_harvest", False)
    assert lot.json() == {
        "log_id": 2, "harvests": 2, "picked": None, "milestone": None, "finished": True, "message": "Radish: the whole crop harvested.",
    }
    assert tuple((await session.execute(select(Plant.removed_at, Plant.removed_reason))).one()) == (DEFAULT_NOW, "removed")
    assert (await harvest(client, radish)).status_code == 404
    assert await harvests(session) == 2
    assert tuple((await session.execute(select(Garden.coins, Garden.xp))).one()) == (0, 0)
    assert "[picked] plant=1 log=2 harvests=2 count=None milestone=None finished=True" in caplog.messages


async def test_the_lot_never_ends_a_perennial_or_a_plant_the_catalogue_does_not_know(client, session, pot, pepper):
    mint = await grow(client, pot, "mint")

    refused = [await harvest(client, plant_id, lot=True) for plant_id in (mint, pepper.id)]

    assert [(r.status_code, r.json()["detail"]) for r in refused] == [(409, "This plant grows on after its harvest.")] * 2
    assert await harvests(session) == 0
    assert (await harvest(client, mint)).json()["harvests"] == 1
    assert await session.scalar(select(func.count()).select_from(Plant).where(Plant.removed_at.is_not(None))) == 0


async def test_harvesting_the_lot_ends_a_bed_planting_and_frees_its_squares(client, session, bed):  # noqa: F811  # a fixture imported from another test module
    assert (await plant_bed(client, bed, "lettuce", w=2, stage="growing")).status_code == 201
    lettuce = (await bed_of(client, bed))["plantings"][0]["plant_id"]
    assert (await harvest(client, lettuce)).json()["finished"] is False

    lot = await harvest(client, lettuce, lot=True)

    assert (lot.status_code, lot.json()["harvests"], lot.json()["finished"]) == (200, 2, True)
    assert (await bed_of(client, bed))["plantings"] == []
    assert (await session.get(Plant, lettuce)).removed_reason == "removed"
    assert (await harvest(client, lettuce, lot=True)).status_code == 404
    assert await harvests(session) == 2
    assert (await plant_bed(client, bed, "radish", w=2)).status_code == 201
    assert (await client.get("/api/wrap-up")).json()["picked"] == [
        {"plant_id": lettuce, "name": "Lettuce", "count": 2, "picked": None},
    ]


async def test_two_harvests_of_the_lot_at_once_end_the_planting_and_count_once(client, session, bed, monkeypatch):  # noqa: F811  # a fixture imported from another test module
    assert (await plant_bed(client, bed, "lettuce", stage="growing")).status_code == 201
    lettuce = (await bed_of(client, bed))["plantings"][0]["plant_id"]

    first, second = await in_order(
        session, Held(monkeypatch, "lock_pot", journal_router),
        harvest(client, lettuce, lot=True),
        harvest(client, lettuce, lot=True),
    )

    assert (first.status_code, second.status_code) == (200, 404)
    assert await harvests(session) == 1


async def test_a_harvest_that_waited_for_the_lot_finds_the_planting_gone_and_counts_nothing(client, session, bed, monkeypatch):  # noqa: F811  # a fixture imported from another test module
    assert (await plant_bed(client, bed, "lettuce", stage="growing")).status_code == 201
    lettuce = (await bed_of(client, bed))["plantings"][0]["plant_id"]

    lot, some = await in_order(
        session, Held(monkeypatch, "lock_pot", journal_router),
        harvest(client, lettuce, lot=True),
        harvest(client, lettuce),
    )

    assert (lot.status_code, some.status_code) == (200, 404)
    assert await harvests(session) == 1


async def test_today_says_how_each_plant_is_harvested_and_whether_the_lot_ends_it(client, other_pot, pepper):
    for key in ("lettuce", "radish", "cabbage", "mint", "money-plant"):
        await grow(client, other_pot, key)

    plants = {
        p["name"]: (p["harvest"], p["harvest_ends"])
        for area in (await today(client))["areas"] for pot in area["pots"] for p in pot["plants"]
    }

    assert plants == {
        "Banana pepper": ("pick", False), "Lettuce": ("cut", True), "Radish": ("whole", True), "Cabbage": ("whole", True),
        "Mint": ("cut", False), "Money plant": (None, False),
    }


async def test_today_gives_each_plant_its_harvest_months_and_whether_it_drops_its_leaves(client, other_pot, pepper):
    for key in ("sweet-cherry", "lemon"):
        await grow(client, other_pot, key)

    plants = {
        p["name"]: (p["harvest_months"], p["deciduous"])
        for area in (await today(client))["areas"] for pot in area["pots"] for p in pot["plants"]
    }

    assert plants["Sweet cherry"] == ([5, 6, 7, 8], True)
    assert plants["Lemon"][1] is False
    assert plants["Banana pepper"][1] is False


async def test_the_journal_counts_picks_and_dates_the_first_fruit(client, session, pot, pepper):
    await log(session, pot, LogAction.picked, at(date(2026, 1, 3)), pepper)
    await log(session, pot, LogAction.picked, at(date(2026, 1, 9)), pepper)
    await log(session, pot, LogAction.picked, at(date(2026, 1, 9), hour=13), pepper)

    body = await journal(client, pepper)

    assert body["milestones"] == [{"kind": "first_fruit", "day": "2026-01-03", "stage": None}]
    assert body["totals"] == {"watered": 0, "sheltered": 0, "photos": 0, "harvests": 3, "picked": None, "fed": 0}


async def test_the_journal_totals_the_fruit_counted_apart_from_the_harvests(client, session, pot, pepper):
    for day, amount in ((3, 4), (9, None), (11, 12)):
        await log(session, pot, LogAction.picked, at(date(2026, 1, day)), pepper, amount=amount)

    assert (await journal(client, pepper))["totals"] == {
        "watered": 0, "sheltered": 0, "photos": 0, "harvests": 3, "picked": 16, "fed": 0,
    }


async def test_a_first_flower_is_named_once_by_the_stage_change_that_made_it(client, session, pepper):
    async def restage(stage: str):
        r = await client.patch(f"/api/plants/{pepper.id}", json={"stage": stage})
        assert r.status_code == 200, r.text
        return r.json()["milestone"]

    pepper.stage = Stage.growing
    await session.commit()
    assert await restage("blooming") == "first_flower"
    assert await restage("growing") is None
    assert await restage("blooming") is None
    assert (await client.patch(f"/api/plants/{pepper.id}", json={"name": "Pepper"})).json()["milestone"] is None


@pytest.mark.parametrize(
    ("day", "start"),
    [
        (date(2026, 1, 15), date(2025, 12, 1)),
        (date(2026, 2, 28), date(2025, 12, 1)),
        (date(2026, 3, 1), date(2026, 3, 1)),
        (date(2026, 8, 31), date(2026, 6, 1)),
        (date(2026, 12, 25), date(2026, 12, 1)),
    ],
)
def test_a_season_starts_on_the_first_of_its_first_month(day, start):
    assert season_start(day) == start


async def test_the_wrap_up_tallies_this_seasons_picks_per_plant(client, session, pot, pepper, other_pot):
    tomato = Plant(pot_id=other_pot.id, care_profile_id=pepper.care_profile_id, name="Cherry tomato", stage="growing")
    session.add(tomato)
    await session.commit()
    await log(session, pot, LogAction.picked, at(date(2025, 11, 30)), pepper)
    for day in (date(2025, 12, 1), date(2026, 1, 2), date(2026, 1, 15)):
        await log(session, pot, LogAction.picked, at(day), pepper)
    for _ in range(5):
        await log(session, other_pot, LogAction.picked, at(date(2026, 1, 10)), tomato)

    wrap = (await client.get("/api/wrap-up")).json()

    assert wrap["picked"] == [
        {"plant_id": tomato.id, "name": "Cherry tomato", "count": 5, "picked": None},
        {"plant_id": pepper.id, "name": "Banana pepper", "count": 3, "picked": None},
    ]


async def test_the_wrap_up_names_how_many_were_picked_where_a_pick_said(client, session, pepper):
    for count in (4, None, 2):
        assert (await harvest(client, pepper.id, count=count)).status_code == 200

    assert (await client.get("/api/wrap-up")).json()["picked"] == [
        {"plant_id": pepper.id, "name": "Banana pepper", "count": 3, "picked": 6},
    ]


async def test_a_wrap_up_with_no_picks_has_an_empty_tally(client, garden):
    assert (await client.get("/api/wrap-up")).json()["picked"] == []


async def test_a_milestone_postcard_keeps_its_caption(client, garden, media_dir):
    r = await send(client, kind="moment", caption="Banana pepper's first flower")

    assert r.status_code == 201, r.text
    assert (r.json()["kind"], r.json()["caption"]) == ("moment", "Banana pepper's first flower")
    assert (await send(client, kind="moment", caption="x" * 81)).status_code == 422
    assert (await client.get("/api/postcards")).json()[0]["caption"] == "Banana pepper's first flower"
