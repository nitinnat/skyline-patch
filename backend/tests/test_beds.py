import logging
from datetime import date, timedelta

import pytest
from sqlalchemy import func, select, update

from app.beds.models import BedPlanting, RaisedBed
from app.beds.rules import BedFacts, Start, bed_water_due, emerged_on, keeping_moist, with_beds
from app.beds.spacing import Spacing, crop, crops, from_spread, spacing
from app.catalogue import get
from app.farm.catalogue import BEDS, GREENHOUSE, ITEMS
from app.models import Area, AreaKind, CareLog, LogAction, OwnedDecoration, Plant, Pot, PotSize, QuestKind, Stage, Sun
from app.quests.economy import level_need
from app.quests.rules import PlantFacts, PotFacts, QuestDraft
from tests.conftest import DEFAULT_NOW
from tests.test_farm_api import LEVEL_FOUR_XP, coins, farm, give, place, store

TODAY = date(2026, 1, 15)
SPOT = (10, 20)
BED_POT = "This pot is the whole vegetable bed. Resize the bed, or put it away from Arrange."


async def buy_bed(client, session, key: str = "veg_bed_4x4") -> OwnedDecoration:
    response = await client.post("/api/farm/buy", json={"item_key": key})
    assert response.status_code == 200, response.text
    return await session.get(OwnedDecoration, response.json()["decoration"]["id"])


async def plant(client, bed: OwnedDecoration, key: str, x=0, y=0, w=1, h=1, start="sow", on=TODAY, stage="seedling"):
    return await client.post(
        f"/api/beds/{bed.id}/plantings",
        json={"catalogue_key": key, "x": x, "y": y, "w": w, "h": h, "start": start, "on": on.isoformat(), "stage": stage},
    )


async def resize(client, area_id: int, width: int, depth: int):
    return await client.patch(f"/api/areas/{area_id}", json={"width_ft": width, "depth_ft": depth})


@pytest.fixture
async def bed(client, session, garden) -> OwnedDecoration:
    await give(session, 2000, xp=LEVEL_FOUR_XP)
    bed = await buy_bed(client, session)
    assert (await place(client, bed, SPOT)).status_code == 200
    return bed


async def bed_of(client, bed: OwnedDecoration) -> dict:
    return next(row for row in (await farm(client))["beds"] if row["decoration_id"] == bed.id)


# Spacing


@pytest.mark.parametrize(
    ("key", "rule"),
    [
        ("radish", Spacing(16)),
        ("carrot", Spacing(16)),
        ("spinach", Spacing(9)),
        ("beetroot", Spacing(9)),
        ("french-beans", Spacing(9)),
        ("pole-beans", Spacing(8)),
        ("garden-pea", Spacing(8)),
        ("lettuce", Spacing(4)),
        ("swiss-chard", Spacing(4)),
        ("basil", Spacing(4)),
        ("strawberry", Spacing(4)),
        ("cucumber", Spacing(2)),
        ("tomato", Spacing(1)),
        ("capsicum", Spacing(1)),
        ("brinjal", Spacing(1)),
        ("broccoli", Spacing(1)),
        ("zucchini", Spacing(1, 3)),
        ("pumpkin", Spacing(1, 3)),
        ("bitter-gourd", Spacing(1)),
    ],
)
def test_square_foot_spacing_follows_the_charts(key, rule):
    assert spacing(get(key)) == rule


def test_a_crop_the_charts_leave_out_is_spaced_by_how_wide_it_grows():
    assert [from_spread(spread) for spread in (6, 10, 14, 24, 36, 72)] == [
        Spacing(16), Spacing(9), Spacing(4), Spacing(1), Spacing(1, 2), Spacing(1, 3)
    ]
    assert spacing(get("fenugreek")) == Spacing(16)
    assert spacing(get("mint")) == Spacing(1)


def test_a_planting_counts_its_plants_by_the_square_or_by_the_block():
    assert Spacing(16).count(2, 1) == 32
    assert Spacing(4).count(2, 2) == 16
    assert Spacing(1, 3).count(3, 6) == 2


def test_beds_grow_vegetables_greens_herbs_and_a_few_fruit_but_no_trees():
    keys = {entry.key for entry in crops()}

    assert {"tomato", "radish", "spinach", "basil", "strawberry", "watermelon"} <= keys
    assert not {"mango", "lemon", "monstera"} & keys
    assert crop("mango") is None and crop("radish").name == "Radish"


async def test_the_crop_list_carries_each_crops_spacing(client):
    response = await client.get("/api/beds/crops")

    rows = {row["key"]: row for row in response.json()}
    assert response.status_code == 200 and len(rows) == len(crops())
    assert (rows["radish"]["per_square"], rows["radish"]["span"]) == (16, 1)
    assert (rows["zucchini"]["per_square"], rows["zucchini"]["span"]) == (1, 3)
    assert rows["tomato"]["form"] == "staked_vine"
    assert (rows["tomato"]["min_temp_f"], rows["spinach"]["min_temp_f"]) == (50, 30)


# Buying and placing


def test_beds_come_in_real_sizes_up_to_a_sixteen_foot_plot_and_unlock_by_level():
    assert [(item.w, item.h) for item in BEDS] == [(4, 4), (8, 4), (8, 8), (16, 16)]
    assert [item.level for item in BEDS] == sorted(item.level for item in BEDS)
    assert all(ITEMS[item.key] is item and not item.walkable for item in BEDS)


async def test_buying_a_bed_makes_a_growing_area_with_one_pot_over_all_of_it(client, session, garden, caplog):
    caplog.set_level(logging.INFO, logger="app")
    await give(session, 1000, xp=LEVEL_FOUR_XP)

    bed = await buy_bed(client, session, "veg_bed_4x4")

    pot = await session.scalar(select(Pot).join(RaisedBed, RaisedBed.pot_id == Pot.id))
    area = await session.get(Area, pot.area_id)
    assert (area.kind, area.name, area.width_ft, area.depth_ft, area.rain_reaches) == (AreaKind.bed, "Vegetable bed", 4, 4, True)
    assert (pot.x, pot.y, pot.w, pot.h, pot.size) == (0, 0, 4, 4, PotSize.L)
    assert await coins(session) == 1000 - ITEMS["veg_bed_4x4"].price
    assert f"[add_bed] garden=1 decoration={bed.id} area={area.id} pot={pot.id}" in caplog.messages


async def test_a_bed_is_level_gated_and_paid_for_like_any_piece(client, session, garden):
    await give(session, 10_000, xp=LEVEL_FOUR_XP)

    response = await client.post("/api/farm/buy", json={"item_key": "veg_bed_8x8"})

    assert response.status_code == 409 and response.json() == {"detail": "Unlocks at level 12."}
    assert await session.scalar(select(func.count()).select_from(RaisedBed)) == 0


async def test_a_bed_is_not_a_yard_and_its_pot_stands_where_the_bed_is_placed(client, session, garden):
    await give(session, 2000, xp=LEVEL_FOUR_XP)
    stored = await buy_bed(client, session)

    before = await farm(client)
    assert before["layout"]["yards"] == [] and before["pots"] == []
    assert (await place(client, stored, SPOT, turns=1)).status_code == 200
    after = await farm(client)

    [pot] = after["pots"]
    assert (pot["tile_x"], pot["tile_y"], pot["w"], pot["h"]) == (*SPOT, 4, 4)
    assert len(pot["tiles"]) == 16 and after["layout"]["yards"] == []
    assert after["beds"] == [{
        "decoration_id": stored.id, "pot_id": pot["id"], "area_id": 1, "name": "Vegetable bed", "sun": "S",
        "w": 4, "h": 4, "max_w": 4, "max_h": 4, "plantings": [], "trial": None,
    }]


async def test_a_long_bed_turned_stands_on_its_turned_footprint(client, session, garden):
    await give(session, 2000, xp=sum(level_need(level) for level in range(1, 6)))
    long = await buy_bed(client, session, "veg_bed_4x8")

    assert (await place(client, long, SPOT, turns=1)).status_code == 200

    [pot] = (await farm(client))["pots"]
    assert {tuple(tile) for tile in pot["tiles"]} == {(SPOT[0] + x, SPOT[1] + y) for x in range(4) for y in range(8)}
    assert (pot["w"], pot["h"]) == (4, 8)


async def test_neither_a_bed_nor_the_greenhouse_trays_become_a_yard(client, session, garden, area):
    await give(session, GREENHOUSE.price + 1000, xp=sum(level_need(level) for level in range(1, max(GREENHOUSE.level, 4))))
    assert (await client.post("/api/greenhouse/build")).status_code == 200
    bed = await buy_bed(client, session)

    assert (await place(client, bed, (10, 22))).status_code == 200

    payload = await farm(client)
    assert [yard["area_id"] for yard in payload["layout"]["yards"]] == [area.id]
    assert payload["layout"]["greenhouse"] is not None
    assert [pot["id"] for pot in payload["pots"]] == [payload["beds"][0]["pot_id"]]


async def test_nothing_else_goes_on_a_bed(client, session, bed):
    response = await client.post("/api/farm/buy", json={"item_key": "fence"})
    fence = await session.get(OwnedDecoration, response.json()["decoration"]["id"])

    assert (await place(client, fence, (SPOT[0] + 3, SPOT[1] + 3))).status_code == 409
    assert (await place(client, fence, (SPOT[0] + 4, SPOT[1]))).status_code == 200


# Planting


async def test_planting_squares_makes_one_real_plant_spaced_by_the_square_foot(client, session, bed, caplog):
    caplog.set_level(logging.INFO, logger="app")

    response = await plant(client, bed, "radish", x=1, y=2, w=2, h=1, on=TODAY - timedelta(days=3))

    assert response.status_code == 201, response.text
    [row] = response.json()["plantings"]
    plant_row = await session.scalar(select(Plant).where(Plant.id == row["plant_id"]))
    assert (plant_row.name, plant_row.stage) == ("Radish", Stage.seedling)
    assert row == {
        "plant_id": plant_row.id, "x": 1, "y": 2, "w": 2, "h": 1, "count": 32, "sown_on": "2026-01-12",
        "planted_out_on": None,
    }
    assert f"[plant_bed] bed={bed.id} pot={plant_row.pot_id} plant={plant_row.id} crop=radish squares=2x1 at=1,2 count=32 sow=2026-01-12" in caplog.messages


async def test_three_vegetables_share_the_bed_and_show_on_the_farm(client, session, bed):
    for key, x in (("tomato", 0), ("lettuce", 1), ("carrot", 2)):
        assert (await plant(client, bed, key, x=x, start="plant_out" if key == "tomato" else "sow")).status_code == 201

    await client.get("/api/today")
    payload = await farm(client)
    [pot] = payload["pots"]
    assert [plant["name"] for plant in pot["plants"]] == ["Tomato", "Lettuce", "Carrot"]
    assert pot["open_quests"] == ["Water the Vegetable bed", "Look in on the Tomato"]
    assert [(row["x"], row["count"]) for row in payload["beds"][0]["plantings"]] == [(0, 1), (1, 4), (2, 16)]
    assert payload["beds"][0]["plantings"][0]["planted_out_on"] == "2026-01-15"


@pytest.mark.parametrize(
    ("square", "detail"),
    [
        ((3, 3, 2, 1), "Those squares are outside the bed."),
        ((0, 0, 1, 1), "Some of those squares are already planted."),
        ((1, 0, 2, 2), "Some of those squares are already planted."),
    ],
)
async def test_squares_must_be_in_the_bed_and_free(client, session, bed, square, detail):
    assert (await plant(client, bed, "lettuce", x=1, y=1)).status_code == 201
    assert (await plant(client, bed, "lettuce")).status_code == 201
    x, y, w, h = square

    response = await plant(client, bed, "carrot", x=x, y=y, w=w, h=h)

    assert response.status_code == 409 and response.json() == {"detail": detail}
    assert await session.scalar(select(func.count()).select_from(BedPlanting)) == 2


async def test_a_removed_planting_frees_its_squares(client, session, bed):
    first = (await plant(client, bed, "lettuce")).json()["plantings"][0]["plant_id"]

    assert (await client.delete(f"/api/plants/{first}", params={"reason": "removed"})).status_code == 204
    response = await plant(client, bed, "carrot")

    assert response.status_code == 201
    assert [row["plant_id"] for row in response.json()["plantings"]] == [first + 1]


async def test_a_sprawling_crop_takes_whole_blocks(client, session, bed):
    refused = await plant(client, bed, "zucchini", w=2, h=2)
    planted = await plant(client, bed, "zucchini", w=3, h=3)

    assert refused.status_code == 409 and refused.json() == {"detail": "Each Zucchini needs a block of 3 x 3 squares."}
    assert planted.status_code == 201 and planted.json()["plantings"][0]["count"] == 1


@pytest.mark.parametrize(
    ("key", "on", "detail"),
    [
        ("mango", TODAY, "That plant is not grown in a vegetable bed."),
        ("radish", TODAY + timedelta(days=1), "Pick today or a day before."),
    ],
)
async def test_a_planting_is_a_bed_crop_started_today_or_before(client, session, bed, key, on, detail):
    response = await plant(client, bed, key, on=on)

    assert response.status_code == 422 and response.json() == {"detail": detail}


async def test_a_planting_needs_a_bed_of_this_garden(client, session, bed):
    assert (await client.post("/api/farm/buy", json={"item_key": "fence"})).status_code == 200

    assert (await plant(client, await session.get(OwnedDecoration, 2), "radish")).status_code == 404
    assert (await client.post("/api/beds/99/plantings", json={
        "catalogue_key": "radish", "x": 0, "y": 0, "start": "sow", "on": TODAY.isoformat()
    })).status_code == 404


# Care


async def test_three_plantings_get_one_water_quest_for_the_whole_bed(client, session, bed):
    for key, x in (("tomato", 0), ("lettuce", 1), ("carrot", 2)):
        await plant(client, bed, key, x=x, start="plant_out", on=TODAY - timedelta(days=30))

    payload = (await client.get("/api/today")).json()

    water = [quest for quest in payload["quests"] if quest["kind"] == "water"]
    assert len(water) == 1 and water[0]["title"] == "Water the Vegetable bed"
    assert water[0]["reason"] == "No watering logged yet. Check the soil first, then water the whole bed."
    assert [quest["kind"] for quest in payload["quests"]] == ["water", "look_in"]


async def test_a_crop_the_outlook_names_cold_tonight_is_the_one_the_shelter_quest_names_once_planted(
    client, session, bed, set_weather
):
    set_weather(temp_min_f={0: 44.0} | {offset: 52.0 for offset in range(1, 7)})

    cold = (await client.get("/api/outlook")).json()["cold"]
    assert {"key": "tomato", "day": TODAY.isoformat(), "temp_min_f": 44.0} in cold
    assert "spinach" not in {row["key"] for row in cold}

    await plant(client, bed, "tomato")

    titles = [quest["title"] for quest in (await client.get("/api/today")).json()["quests"] if quest["kind"] == "protect"]
    assert titles == ["Shelter the Vegetable bed"]


async def test_watering_the_bed_answers_its_one_quest_and_pays_once(client, session, bed):
    await plant(client, bed, "tomato", start="plant_out", on=TODAY - timedelta(days=30))
    await client.get("/api/today")
    pot_id = (await bed_of(client, bed))["pot_id"]
    before = await coins(session)

    response = await client.post(f"/api/pots/{pot_id}/water", json={"answer": "watered"})

    assert response.status_code == 200 and response.json()["coins_earned"] == 10
    assert await coins(session) == before + 10


async def test_a_fresh_sowing_is_kept_moist_each_day_until_it_comes_up(client, session, bed, set_now):
    await plant(client, bed, "carrot", on=TODAY - timedelta(days=2))
    pot_id = (await bed_of(client, bed))["pot_id"]
    session.add(CareLog(garden_id=1, pot_id=pot_id, action=LogAction.watered, created_at=DEFAULT_NOW - timedelta(days=1)))
    await session.commit()

    payload = (await client.get("/api/today")).json()

    [water] = [quest for quest in payload["quests"] if quest["kind"] == "water"]
    assert water["reason"] == "Fresh sowings in the Vegetable bed: keep the soil moist until they come up."


async def test_each_planting_gets_its_own_look_in(client, session, bed, set_now):
    for key, x in (("tomato", 0), ("lettuce", 1)):
        await plant(client, bed, key, x=x, start="plant_out", on=TODAY - timedelta(days=30))

    looked = []
    for day in range(2):
        set_now(DEFAULT_NOW + timedelta(days=day))
        payload = (await client.get("/api/today")).json()
        [look] = [quest for quest in payload["quests"] if quest["kind"] == "look_in"]
        looked.append(look["plant_id"])
        assert (await client.post(f"/api/quests/{look['id']}/complete", json={"answer": "looks_good"})).status_code == 200

    assert len(set(looked)) == 2


def test_the_growth_model_counts_a_planting_from_when_it_came_up():
    tomato = get("tomato").growth

    assert emerged_on(Start(TODAY, None), tomato) == TODAY + timedelta(days=8)
    assert emerged_on(Start(None, TODAY), tomato) == TODAY - timedelta(days=34)
    assert emerged_on(Start(TODAY, None), None) == TODAY


def test_seedlings_raised_in_a_tray_count_from_when_they_came_up_or_were_sown():
    tomato = get("tomato").growth
    out = TODAY + timedelta(days=40)

    assert emerged_on(Start(TODAY, out, TODAY + timedelta(days=5)), tomato) == TODAY + timedelta(days=5)
    assert emerged_on(Start(TODAY, out), tomato) == TODAY + timedelta(days=8)


async def test_a_sown_planting_expects_its_harvest_from_its_sowing_day(client, session, bed):
    await plant(client, bed, "radish", on=TODAY - timedelta(days=20))
    await plant(client, bed, "radish", x=1, on=TODAY)

    payload = (await client.get("/api/today")).json()

    early, late = [p["expected"] for area in payload["areas"] for pot in area["pots"] for p in pot["plants"]]
    assert (early, late) == ("first harvest around February 15", "first harvest around February 27")


def bed_pot(plants=2, watered: date | None = None) -> PotFacts:
    facts = tuple(PlantFacts(i + 1, f"plant {i}", Stage.growing, 3, 30, 95, 40, None) for i in range(plants))
    return PotFacts(7, PotSize.L, False, 1.0, Sun.S, True, facts, watered, None)


def test_a_bed_waits_its_interval_once_its_sowings_are_up():
    pot = bed_pot(watered=TODAY - timedelta(days=1))

    assert not bed_water_due(pot, BedFacts("Bed"), {}, TODAY)
    assert bed_water_due(pot, BedFacts("Bed", (TODAY - timedelta(days=5),)), {}, TODAY)
    assert not bed_water_due(pot, BedFacts("Bed", (TODAY - timedelta(days=14),)), {}, TODAY)
    assert not bed_water_due(bed_pot(watered=TODAY), BedFacts("Bed", (TODAY,)), {}, TODAY)


def test_a_sowing_is_kept_moist_for_two_weeks_from_the_day_it_went_in():
    days = [keeping_moist(BedFacts("Bed", (TODAY,)), TODAY + timedelta(days=n)) for n in (-1, 0, 13, 14)]

    assert days == [False, True, True, False]


def test_with_beds_replaces_a_beds_water_quest_and_leaves_other_quests_alone():
    pot, other = bed_pot(), PotFacts(8, PotSize.M, False, 1.0, Sun.S, True, (), None, None)
    drafts = [
        QuestDraft(QuestKind.water, 7, 2, "The plant 1 is due for water.", 10),
        QuestDraft(QuestKind.water, 8, 9, "Another pot.", 10),
        QuestDraft(QuestKind.look_in, 7, 2, "How does it look?", 5),
    ]

    kept = with_beds(drafts, [pot, other], {7: BedFacts("Kitchen bed")}, {}, TODAY)

    assert kept == [
        drafts[1], drafts[2],
        QuestDraft(QuestKind.water, 7, 1, "No watering logged yet. Check the soil first, then water the whole bed.", 10),
    ]


def test_a_beds_water_reason_says_when_it_was_last_wet_and_how_long_it_goes():
    [water] = with_beds([], [bed_pot(watered=TODAY - timedelta(days=8))], {7: BedFacts("Kitchen bed")}, {}, TODAY)

    assert water.reason == (
        "Last watered 8 days ago. In this weather it usually goes about 4 days between waterings. "
        "Check the soil first, then water the whole bed."
    )


# Setup and Arrange


async def test_setup_resizes_a_bed_through_its_area_and_its_pot_follows(client, session, bed):
    area_id = (await bed_of(client, bed))["area_id"]

    response = await resize(client, area_id, 3, 4)

    assert response.status_code == 200
    [pot] = (await farm(client))["pots"]
    assert (pot["w"], pot["h"], len(pot["tiles"])) == (3, 4, 12)
    assert (await bed_of(client, bed))["w"] == 3


@pytest.mark.parametrize(
    ("size", "status", "detail"),
    [
        ((5, 4), 409, "This bed can be at most 4 x 4 ft."),
        ((4, 2), 409, "Clear the plantings outside the new size first."),
    ],
)
async def test_a_bed_is_never_bigger_than_bought_nor_smaller_than_its_plantings(client, session, bed, size, status, detail):
    await plant(client, bed, "lettuce", x=0, y=3)
    area_id = (await bed_of(client, bed))["area_id"]

    response = await resize(client, area_id, *size)

    assert response.status_code == status and response.json() == {"detail": detail}
    assert (await session.scalar(select(Area.width_ft).where(Area.id == area_id))) == 4


async def test_a_bed_only_grows_into_free_ground(client, session, bed):
    area_id = (await bed_of(client, bed))["area_id"]
    assert (await resize(client, area_id, 3, 4)).status_code == 200
    fence = await session.get(OwnedDecoration, (await client.post("/api/farm/buy", json={"item_key": "fence"})).json()["decoration"]["id"])
    assert (await place(client, fence, (SPOT[0] + 3, SPOT[1]))).status_code == 200

    response = await resize(client, area_id, 4, 4)

    assert response.status_code == 409 and response.json() == {"detail": "There is no room for the bed to grow where it stands."}


async def test_a_bed_stays_a_bed_and_is_never_removed_in_setup(client, session, bed):
    area_id = (await bed_of(client, bed))["area_id"]

    kind = await client.patch(f"/api/areas/{area_id}", json={"kind": "balcony"})
    removed = await client.delete(f"/api/areas/{area_id}")

    assert kind.status_code == 422 and kind.json() == {"detail": "A vegetable bed stays a bed."}
    assert removed.status_code == 409
    assert await session.scalar(select(Area.removed_at).where(Area.id == area_id)) is None


async def test_a_beds_pot_is_never_removed_or_changed_so_the_bed_can_always_be_planted(client, session, bed):
    pot_id = (await bed_of(client, bed))["pot_id"]

    removed = await client.delete(f"/api/pots/{pot_id}")
    cut = await client.patch(f"/api/pots/{pot_id}", json={"w": 1, "h": 1})

    assert removed.status_code == 409 and removed.json() == {"detail": BED_POT}
    assert cut.status_code == 409 and cut.json() == {"detail": BED_POT}
    pot = await session.get(Pot, pot_id)
    assert (pot.removed_at, pot.w, pot.h) == (None, 4, 4)
    assert (await plant(client, bed, "lettuce")).status_code == 201


@pytest.mark.parametrize("change", [{"x": 1}, {"y": 1}, {"w": 2}, {"h": 2}, {"size": "S"}, {"sheltered": True, "x": 1}])
async def test_a_beds_pot_is_never_moved_or_reshaped(client, session, bed, change):
    pot_id = (await bed_of(client, bed))["pot_id"]

    moved = await client.patch(f"/api/pots/{pot_id}", json=change)

    assert moved.status_code == 409 and moved.json() == {"detail": BED_POT}
    pot = await session.get(Pot, pot_id)
    assert (pot.x, pot.y, pot.w, pot.h, pot.size, pot.sheltered) == (0, 0, 4, 4, PotSize.L, False)


async def test_a_beds_pot_is_still_covered_and_uncovered_by_hand(client, session, bed):
    pot_id = (await bed_of(client, bed))["pot_id"]

    covered = await client.patch(f"/api/pots/{pot_id}", json={"sheltered": True})
    uncovered = await client.patch(f"/api/pots/{pot_id}", json={"sheltered": False})

    assert (covered.status_code, covered.json()["sheltered"]) == (200, True)
    assert (uncovered.status_code, uncovered.json()["sheltered"]) == (200, False)
    actions = await session.scalars(select(CareLog.action).where(CareLog.pot_id == pot_id).order_by(CareLog.id))
    assert list(actions) == [LogAction.sheltered, LogAction.unsheltered]


async def test_a_bed_whose_pot_is_gone_is_not_offered_for_planting(client, session, bed):
    pot_id = (await bed_of(client, bed))["pot_id"]
    await session.execute(update(Pot).where(Pot.id == pot_id).values(removed_at=DEFAULT_NOW))
    await session.commit()

    assert (await farm(client))["beds"] == []
    assert (await plant(client, bed, "lettuce")).status_code == 404


async def test_a_bed_in_the_shed_is_not_planted(client, session, bed):
    assert (await store(client, bed)).status_code == 200

    refused = await plant(client, bed, "lettuce")

    assert refused.status_code == 409 and refused.json() == {"detail": "Put the bed on the farm before planting in it."}
    assert await session.scalar(select(func.count()).select_from(BedPlanting)) == 0


async def test_arrange_moves_a_planted_bed_with_its_plantings(client, session, bed):
    await plant(client, bed, "lettuce", x=1, y=1)

    assert (await place(client, bed, (SPOT[0] + 2, SPOT[1]))).status_code == 200

    payload = await farm(client)
    assert payload["pots"][0]["tile_x"] == SPOT[0] + 2
    assert payload["beds"][0]["plantings"][0]["x"] == 1


async def test_a_planted_bed_is_not_put_away_but_an_empty_one_is(client, session, bed):
    planted = (await plant(client, bed, "lettuce")).json()["plantings"][0]["plant_id"]

    refused = await store(client, bed)
    await client.delete(f"/api/plants/{planted}", params={"reason": "removed"})
    stored = await store(client, bed)

    assert refused.status_code == 409 and refused.json() == {"detail": "Clear the bed's plantings before putting it away."}
    assert stored.status_code == 200 and (await farm(client))["pots"] == []
