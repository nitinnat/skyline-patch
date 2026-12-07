from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.beds.models import RaisedBed
from app.beds.rules import Start
from app.beds.store import planting_starts
from app.catalogue import get as catalogue_entry
from app.farm.catalogue import GREENHOUSE
from app.farm.layout import GREENHOUSE_W, build_layout
from app.greenhouse.catalogue import BENCH_TRAYS, TRAY_CELLS
from app.greenhouse.models import Sowing
from app.greenhouse.service import free_run
from app.greenhouse.timing import UNTIMED_GROWTH, sowing_outlook
from app.models import Area, AreaKind, CareLog, Garden, LogAction, OwnedDecoration, Plant, PotSize, Sun
from app.quests.economy import level_need
from app.quests.rules import PlantFacts, PotFacts, watering_interval_days
from tests.conftest import DEFAULT_NOW
from tests.test_beds import SPOT, buy_bed
from tests.test_farm_api import place

TODAY = date(2026, 1, 15)
TOMATO = catalogue_entry("tomato").growth


def xp_for(level: int) -> int:
    return sum(level_need(earlier) for earlier in range(1, level))


async def give(session, coins: int, level: int = GREENHOUSE.level) -> None:
    await session.execute(update(Garden).values(coins=coins, xp=xp_for(level)))
    await session.commit()


@pytest.fixture
async def built(client, session, garden):
    await give(session, GREENHOUSE.price)
    assert (await client.post("/api/greenhouse/build")).status_code == 200


@pytest.fixture
async def tray(client, built) -> int:
    return (await client.post("/api/greenhouse/trays")).json()["id"]


async def sow(client, tray: int, key: str = "tomato", cells: int = 6, **more):
    return await client.post(f"/api/greenhouse/trays/{tray}/sowings", json={"catalogue_key": key, "cells": cells, **more})


async def greenhouse(client) -> dict:
    return (await client.get("/api/farm")).json()["greenhouse"]


def test_a_tomato_is_expected_up_and_ready_on_its_catalogue_days():
    # Tomato: germinates in 5-12 days and is transplanted at 30-56, so the middles are 8.5 and 43, counted up.
    found = sowing_outlook(TOMATO, TODAY, None, TODAY)

    assert (found.sprouts_on, found.ready_on, found.phase, found.growth) == (date(2026, 1, 24), date(2026, 2, 27), "sown", 0.0)


def test_seedlings_grow_from_the_day_they_come_up_to_the_day_they_are_ready():
    halfway = date(2026, 1, 24) + (date(2026, 2, 27) - date(2026, 1, 24)) / 2

    assert sowing_outlook(TOMATO, TODAY, None, date(2026, 1, 24)).phase == "sprouted"
    assert sowing_outlook(TOMATO, TODAY, None, halfway).growth == pytest.approx(0.5, abs=0.02)
    ready = sowing_outlook(TOMATO, TODAY, None, date(2026, 2, 27))
    assert (ready.phase, ready.growth) == ("ready", 1.0)


def test_the_gardeners_word_that_they_are_up_wins_and_moves_the_ready_day():
    found = sowing_outlook(TOMATO, TODAY, date(2026, 1, 20), date(2026, 1, 20))

    assert (found.phase, found.ready_on) == ("sprouted", date(2026, 1, 20) + timedelta(days=35))


def test_a_plant_with_no_timing_shows_no_estimates_and_waits_for_the_gardener():
    growth = catalogue_entry("marigold").growth

    waiting = sowing_outlook(growth, TODAY, None, date(2026, 6, 1))
    assert (waiting.sprouts_on, waiting.ready_on, waiting.phase) == (None, None, "sown")
    up = sowing_outlook(growth, TODAY, date(2026, 1, 22), date(2026, 2, 1))
    assert (up.sprouts_on, up.ready_on, up.phase, up.growth) == (None, None, "sprouted", UNTIMED_GROWTH)


def test_cells_fill_the_first_run_that_fits():
    assert free_run([], 6) == 0
    assert free_run([(0, 6)], 4) == 6
    assert free_run([(0, 2), (4, 4)], 2) == 2
    assert free_run([(0, 2), (4, 4)], 3) == 8
    assert free_run([(0, TRAY_CELLS - 1)], 2) is None


def test_the_greenhouse_stands_between_the_shed_and_the_shop_and_pushes_a_near_shop_along():
    small, ours = build_layout([(1, 4, 2)], greenhouse=True), build_layout([(1, 10, 3), (2, 9, 9)], greenhouse=True)

    for layout in (small, ours):
        glass = layout.greenhouse.rect
        assert {layout.rows[y][x] for x in range(glass.x, glass.x + glass.w) for y in range(glass.y, glass.y + 3)} == {"G"}
        assert layout.rows[layout.greenhouse.door[1]][layout.greenhouse.door[0]] == "p"
        assert layout.shed.rect.x + layout.shed.rect.w < glass.x and glass.x + GREENHOUSE_W < layout.shop.rect.x
    assert build_layout([(1, 4, 2)]).shop.rect.x < small.shop.rect.x
    assert build_layout([(1, 10, 3), (2, 9, 9)]).shop == ours.shop
    assert build_layout([]).greenhouse is None


async def test_the_greenhouse_is_built_once_at_its_level_and_price(client, session, garden):
    await give(session, GREENHOUSE.price + 5, GREENHOUSE.level - 1)
    assert (await client.post("/api/greenhouse/build")).json() == {"detail": f"Unlocks at level {GREENHOUSE.level}."}
    await give(session, GREENHOUSE.price - 1)
    assert (await client.post("/api/greenhouse/build")).json() == {"detail": "Not enough coins."}
    await give(session, GREENHOUSE.price + 5)

    response = await client.post("/api/greenhouse/build")

    assert response.status_code == 200 and response.json() == {"coins": 5}
    again = await client.post("/api/greenhouse/build")
    assert again.status_code == 409 and again.json() == {"detail": "The glass greenhouse is already built."}
    assert await session.scalar(select(Garden.coins)) == 5


async def test_building_draws_it_on_the_farm_and_keeps_its_trays_out_of_setup(client, session, garden, area):
    before = (await client.get("/api/farm")).json()
    assert before["layout"]["greenhouse"] is None and before["greenhouse"]["trays"] == []
    await give(session, GREENHOUSE.price)

    await client.post("/api/greenhouse/build")

    farm = (await client.get("/api/farm")).json()
    assert farm["layout"]["greenhouse"] == {"x": 15, "y": 2, "w": GREENHOUSE_W, "h": 3, "door": [17, 5]}
    assert [yard["area_id"] for yard in farm["layout"]["yards"]] == [area.id]
    assert [shown["id"] for shown in (await client.get("/api/garden")).json()["areas"]] == [area.id]
    nursery = await session.scalar(select(Area).where(Area.kind == AreaKind.nursery))
    assert (nursery.name, nursery.rain_reaches) == ("Greenhouse", False)


async def test_a_decoration_on_the_greenhouse_plot_goes_back_to_the_shed(client, session, garden):
    session.add(OwnedDecoration(garden_id=garden.id, item_key="barrel", x=16, y=3))
    await session.commit()
    await give(session, GREENHOUSE.price)

    await client.post("/api/greenhouse/build")

    assert (await session.execute(select(OwnedDecoration.x, OwnedDecoration.y))).one() == (None, None)


async def test_setup_cannot_make_or_turn_an_area_into_trays(client, garden, area):
    made = await client.post(
        "/api/areas", json={"name": "Trays", "width_ft": 4, "depth_ft": 1, "sun": "S", "rain_reaches": False, "kind": "nursery"}
    )
    turned = await client.patch(f"/api/areas/{area.id}", json={"kind": "nursery"})

    assert (made.status_code, turned.status_code) == (422, 422)


async def test_trays_need_the_greenhouse_and_fill_the_benches(client, session, garden):
    assert (await client.post("/api/greenhouse/trays")).json() == {"detail": "Build the greenhouse first."}
    await give(session, GREENHOUSE.price)
    await client.post("/api/greenhouse/build")

    slots = [(await client.post("/api/greenhouse/trays")).json()["slot"] for _ in range(BENCH_TRAYS)]

    assert slots == list(range(BENCH_TRAYS))
    assert (await client.post("/api/greenhouse/trays")).json() == {"detail": "The benches are full."}
    assert [tray["slot"] for tray in (await greenhouse(client))["trays"]] == slots


async def test_sowing_fills_cells_and_follows_the_catalogue(client, session, tray):
    first = await sow(client, tray, "tomato", 6, variety="Sungold")
    second = await sow(client, tray, "marigold", 4, sown_on="2026-01-10")

    assert (first.status_code, first.json()["first_cell"], second.json()["first_cell"]) == (201, 0, 6)
    [shown] = (await greenhouse(client))["trays"]
    assert [
        (s["name"], s["variety"], s["first_cell"], s["cells"], s["sown_on"], s["sprouts_on"], s["ready_on"], s["phase"])
        for s in shown["sowings"]
    ] == [
        ("Tomato", "Sungold", 0, 6, "2026-01-15", "2026-01-24", "2026-02-27", "sown"),
        ("Marigold", None, 6, 4, "2026-01-10", None, None, "sown"),
    ]
    plant = await session.get(Plant, first.json()["plant_id"])
    assert (plant.stage, plant.pot_id) == ("seedling", tray)
    assert await session.scalar(select(CareLog.action).where(CareLog.plant_id == plant.id)) is LogAction.sown


async def test_a_sowing_says_the_light_and_room_its_seedlings_will_want(client, tray):
    await sow(client, tray, "tomato")
    tomato = catalogue_entry("tomato")

    [sowing] = (await greenhouse(client))["trays"][0]["sowings"]

    assert (sowing["light"], sowing["spread_in"]) == (tomato.light, tomato.look.spread_in)


async def test_a_sowing_needs_room_a_real_plant_and_a_day_already_come(client, tray):
    await sow(client, tray, cells=TRAY_CELLS - 2)

    full = await sow(client, tray, cells=3)
    unknown = await sow(client, tray, "not a plant", 1)
    ahead = await sow(client, tray, cells=1, sown_on="2026-01-16")

    assert (full.status_code, full.json()) == (409, {"detail": "This tray has no run of 3 empty cells."})
    assert (unknown.status_code, ahead.status_code) == (422, 422)
    assert (await client.post("/api/greenhouse/trays/999/sowings", json={"catalogue_key": "tomato", "cells": 1})).status_code == 404


async def test_saying_they_are_up_records_the_day_once(client, session, tray, set_now):
    plant_id = (await sow(client, tray)).json()["plant_id"]
    set_now(DEFAULT_NOW + timedelta(days=5))

    for _ in range(2):
        assert (await client.post(f"/api/greenhouse/sowings/{plant_id}/sprouted")).status_code == 204

    assert await session.scalar(select(Sowing.sprouted_on)) == date(2026, 1, 20)
    logs = await session.scalars(select(CareLog.action).where(CareLog.plant_id == plant_id).order_by(CareLog.id))
    assert list(logs) == [LogAction.sown, LogAction.sprouted]
    [sowing] = (await greenhouse(client))["trays"][0]["sowings"]
    assert (sowing["sprouted_on"], sowing["phase"], sowing["ready_on"]) == ("2026-01-20", "sprouted", "2026-02-24")


def test_a_tray_dries_faster_than_a_houseplant_pot_and_on_its_own_schedule():
    plant = PlantFacts(1, "Tomato", "seedling", 3, 50, 95, 30, None)
    facts = dict(id=1, size=PotSize.S, sheltered=False, interval_factor=1.0, sun=Sun.S, rain_reaches=False,
                 plants=(plant,), last_watered_on=None, last_soil_wet_on=None, indoor=True)
    tray, houseplant = PotFacts(**facts, tray=True), PotFacts(**facts)

    assert watering_interval_days(tray, {}, TODAY) == 1
    assert watering_interval_days(houseplant, {}, TODAY) == 2


async def test_look_in_asks_after_sprouts_on_the_day_they_are_due_and_then_lets_them_be(client, tray, set_now):
    await sow(client, tray)
    set_now(datetime(2026, 1, 24, 18, 0, tzinfo=UTC))

    today = (await client.get("/api/today")).json()

    [look] = [quest for quest in today["quests"] if quest["kind"] == "look_in"]
    assert look["pot_id"] == tray
    assert look["reason"] == "Any sprouts yet? The Tomato you sowed should be coming up about now."
    assert (await client.post(f"/api/quests/{look['id']}/complete", json={"answer": "looks_good"})).status_code == 200
    set_now(datetime(2026, 1, 25, 18, 0, tzinfo=UTC))
    later = (await client.get("/api/today")).json()["quests"]
    assert not any(quest["reason"].startswith("Any sprouts yet") for quest in later)


async def test_seeds_already_up_are_not_asked_after(client, tray, set_now):
    plant_id = (await sow(client, tray)).json()["plant_id"]
    await client.post(f"/api/greenhouse/sowings/{plant_id}/sprouted")
    set_now(datetime(2026, 1, 24, 18, 0, tzinfo=UTC))

    quests = (await client.get("/api/today")).json()["quests"]

    assert not any(quest["reason"].startswith("Any sprouts yet") for quest in quests)


async def test_a_tray_asks_for_water_and_shows_in_today(client, tray):
    await sow(client, tray)

    today = (await client.get("/api/today")).json()

    assert any(quest["kind"] == "water" and quest["pot_id"] == tray for quest in today["quests"])
    assert [area["kind"] for area in today["areas"]] == ["nursery"]


async def test_seedlings_pot_up_only_once_they_are_up(client, tray, pot):
    plant_id = (await sow(client, tray)).json()["plant_id"]

    early = await client.post(f"/api/greenhouse/sowings/{plant_id}/pot-up", json={"pot_id": pot.id})

    assert (early.status_code, early.json()) == (409, {"detail": "Wait until the seedlings are up."})


async def test_potting_up_moves_the_plant_with_its_history_and_frees_its_cells(client, session, tray, pot, set_now):
    plant_id = (await sow(client, tray)).json()["plant_id"]
    set_now(DEFAULT_NOW + timedelta(days=4))
    await client.post(f"/api/greenhouse/sowings/{plant_id}/sprouted")
    set_now(DEFAULT_NOW + timedelta(days=30))

    moved = await client.post(f"/api/greenhouse/sowings/{plant_id}/pot-up", json={"pot_id": pot.id})

    assert moved.status_code == 200 and moved.json() == {"plant_id": plant_id, "pot_id": pot.id}
    assert await session.scalar(select(Plant.pot_id).where(Plant.id == plant_id)) == pot.id
    logs = await session.scalars(select(CareLog.action).where(CareLog.plant_id == plant_id).order_by(CareLog.id))
    assert list(logs) == [LogAction.sown, LogAction.sprouted, LogAction.potted_up]
    journal = (await client.get(f"/api/plants/{plant_id}/journal")).json()["plant"]
    assert (journal["since"], journal["yard"], journal["pot_id"]) == ("2026-01-15", "Balcony", pot.id)
    assert (await greenhouse(client))["trays"][0]["sowings"] == []
    assert (await sow(client, tray, cells=TRAY_CELLS)).status_code == 201
    again = await client.post(f"/api/greenhouse/sowings/{plant_id}/pot-up", json={"pot_id": pot.id})
    assert again.status_code == 404


async def test_seedlings_only_pot_up_into_a_real_pot_of_this_garden(client, session, tray, set_now):
    plant_id = (await sow(client, tray)).json()["plant_id"]
    other = (await client.post("/api/greenhouse/trays")).json()["id"]
    set_now(DEFAULT_NOW + timedelta(days=30))

    into_tray = await client.post(f"/api/greenhouse/sowings/{plant_id}/pot-up", json={"pot_id": other})
    nowhere = await client.post(f"/api/greenhouse/sowings/{plant_id}/pot-up", json={"pot_id": 999})

    assert (into_tray.status_code, nowhere.status_code) == (404, 404)


async def test_seedlings_go_into_a_vegetable_bed_by_planting_out_not_potting_up(client, session, tray, set_now):
    plant_id = (await sow(client, tray)).json()["plant_id"]
    await give(session, 2000)
    bed = await buy_bed(client, session)
    assert (await place(client, bed, SPOT)).status_code == 200
    bed_pot = await session.scalar(select(RaisedBed.pot_id).where(RaisedBed.decoration_id == bed.id))
    set_now(DEFAULT_NOW + timedelta(days=30))

    refused = await client.post(f"/api/greenhouse/sowings/{plant_id}/pot-up", json={"pot_id": bed_pot})

    assert refused.status_code == 409
    assert refused.json() == {"detail": "Plant seedlings out into a vegetable bed's squares instead."}
    assert await session.scalar(select(Plant.pot_id).where(Plant.id == plant_id)) == tray


# Planting out into a vegetable bed


@pytest.fixture
async def bed(client, session, built) -> OwnedDecoration:
    await give(session, 2000)
    bed = await buy_bed(client, session)
    assert (await place(client, bed, SPOT)).status_code == 200
    return bed


async def plant_out(client, plant_id: int, bed: OwnedDecoration, x=0, y=0, w=1, h=1):
    return await client.post(
        f"/api/greenhouse/sowings/{plant_id}/plant-out", json={"decoration_id": bed.id, "x": x, "y": y, "w": w, "h": h}
    )


async def up(client, tray: int, set_now, key: str = "tomato", cells: int = 2) -> int:
    plant_id = (await sow(client, tray, key, cells)).json()["plant_id"]
    set_now(DEFAULT_NOW + timedelta(days=4))
    await client.post(f"/api/greenhouse/sowings/{plant_id}/sprouted")
    set_now(DEFAULT_NOW + timedelta(days=30))
    return plant_id


async def test_planting_out_keeps_the_seedlings_history_and_frees_their_cells(client, session, garden, tray, bed, set_now):
    plant_id = await up(client, tray, set_now)

    moved = await plant_out(client, plant_id, bed, w=2)

    assert moved.status_code == 200 and moved.json() == {"plant_id": plant_id, "planted": 2, "left": 0}
    bed_pot = await session.scalar(select(RaisedBed.pot_id).where(RaisedBed.decoration_id == bed.id))
    assert await session.scalar(select(Plant.pot_id).where(Plant.id == plant_id)) == bed_pot
    logs = await session.scalars(select(CareLog.action).where(CareLog.plant_id == plant_id).order_by(CareLog.id))
    assert list(logs) == [LogAction.sown, LogAction.sprouted, LogAction.planted_out]
    [planting] = next(row for row in (await client.get("/api/farm")).json()["beds"] if row["decoration_id"] == bed.id)[
        "plantings"
    ]
    assert planting == {
        "plant_id": plant_id, "x": 0, "y": 0, "w": 2, "h": 1, "count": 2, "sown_on": "2026-01-15",
        "planted_out_on": "2026-02-14",
    }
    assert (await planting_starts(session, garden))[plant_id] == Start(TODAY, date(2026, 2, 14), date(2026, 1, 19))
    assert (await greenhouse(client))["trays"][0]["sowings"] == []
    assert (await sow(client, tray, cells=TRAY_CELLS)).status_code == 201
    assert (await plant_out(client, plant_id, bed, x=2)).status_code == 404


async def test_a_planted_out_tomato_grows_on_from_the_day_it_came_up(client, tray, bed, set_now):
    plant_id = await up(client, tray, set_now)
    await plant_out(client, plant_id, bed)
    # A tomato sown in the bed on Jan 11 is expected up 8 days later, on Jan 19, the day the tray's was seen up.
    await client.post(
        f"/api/beds/{bed.id}/plantings",
        json={"catalogue_key": "tomato", "x": 3, "y": 3, "start": "sow", "on": "2026-01-11"},
    )

    today = (await client.get("/api/today")).json()

    [bed_area] = [area for area in today["areas"] if area["kind"] == "bed"]
    [out, sown] = [plant["expected"] for plant in bed_area["pots"][0]["plants"]]
    assert out is not None and out == sown


async def test_seedlings_plant_out_only_once_up_into_free_squares_of_a_bed(client, session, tray, bed, set_now):
    plant_id = (await sow(client, tray)).json()["plant_id"]
    early = await plant_out(client, plant_id, bed)
    set_now(DEFAULT_NOW + timedelta(days=30))
    await client.post(
        f"/api/beds/{bed.id}/plantings",
        json={"catalogue_key": "radish", "x": 0, "y": 0, "start": "sow", "on": "2026-02-14"},
    )

    taken = await plant_out(client, plant_id, bed, w=2)
    outside = await plant_out(client, plant_id, bed, x=3, w=2)
    nowhere = await client.post(
        f"/api/greenhouse/sowings/{plant_id}/plant-out", json={"decoration_id": 999, "x": 1, "y": 0}
    )

    assert (early.status_code, early.json()["detail"]) == (409, "Wait until the seedlings are up.")
    assert (taken.status_code, taken.json()["detail"]) == (409, "Some of those squares are already planted.")
    assert (outside.status_code, outside.json()["detail"]) == (409, "Those squares are outside the bed.")
    assert nowhere.status_code == 404
    assert len((await greenhouse(client))["trays"][0]["sowings"]) == 1


async def test_only_bed_crops_plant_out_and_sprawlers_need_whole_blocks(client, tray, bed, set_now):
    marigold = await up(client, tray, set_now, "marigold")
    zucchini = await up(client, tray, set_now, "zucchini")

    flower = await plant_out(client, marigold, bed)
    squash = await plant_out(client, zucchini, bed, w=2, h=2)

    assert (flower.status_code, flower.json()["detail"]) == (422, "That plant is not grown in a vegetable bed.")
    assert (squash.status_code, squash.json()["detail"]) == (409, "Each Zucchini needs a block of 3 x 3 squares.")


async def test_squares_that_take_fewer_than_were_sown_leave_the_rest_in_the_tray(client, session, tray, bed, set_now):
    plant_id = await up(client, tray, set_now, cells=6)

    moved = await plant_out(client, plant_id, bed, w=2)

    assert moved.json() == {"plant_id": plant_id, "planted": 2, "left": 4}
    [rest] = (await greenhouse(client))["trays"][0]["sowings"]
    assert rest["plant_id"] != plant_id
    assert (rest["name"], rest["first_cell"], rest["cells"]) == ("Tomato", 2, 4)
    assert (rest["sown_on"], rest["sprouted_on"], rest["phase"]) == ("2026-01-15", "2026-01-19", "sprouted")
    assert await session.scalar(select(Sowing.cells).where(Sowing.plant_id == plant_id)) == 2
    assert (await sow(client, tray, cells=2)).json()["first_cell"] == 0
    again = await plant_out(client, rest["plant_id"], bed, x=2, w=2, h=2)
    assert again.json() == {"plant_id": rest["plant_id"], "planted": 4, "left": 0}


async def test_a_sowing_says_how_it_spaces_out_in_a_bed_if_it_grows_in_one(client, tray):
    await sow(client, tray, "tomato", 2)
    await sow(client, tray, "zucchini", 2)
    await sow(client, tray, "marigold", 2)

    sowings = (await greenhouse(client))["trays"][0]["sowings"]

    assert [sowing["spacing"] for sowing in sowings] == [{"per_square": 1, "span": 1}, {"per_square": 1, "span": 3}, None]
