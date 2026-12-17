from datetime import date

import pytest
from sqlalchemy import func, select

from app.beds.models import BedPlanting
from app.models import CareLog, OwnedDecoration, Plant
from app.plans.service import open_seasons
from tests.test_beds import SPOT, buy_bed, plant
from tests.test_farm_api import LEVEL_FOUR_XP, give, place

SPRING = "2026-spring"


@pytest.fixture
async def bed(client, session, garden) -> OwnedDecoration:
    await give(session, 2000, xp=LEVEL_FOUR_XP)
    bed = await buy_bed(client, session)
    assert (await place(client, bed, SPOT)).status_code == 200
    return bed


async def add(client, bed, key="carrot", season=SPRING, x=0, y=0, w=1, h=1):
    return await client.post(
        f"/api/plans/{season}/items",
        json={"decoration_id": bed.id, "catalogue_key": key, "x": x, "y": y, "w": w, "h": h},
    )


@pytest.mark.parametrize(
    ("today", "latitude", "seasons"),
    [
        (date(2026, 1, 15), 40.0, ["2025-winter", "2026-spring", "2026-summer", "2026-autumn"]),
        (date(2026, 11, 30), 40.0, ["2026-autumn", "2026-winter", "2027-spring", "2027-summer"]),
        (date(2026, 1, 15), -33.0, ["2025-summer", "2026-autumn", "2026-winter", "2026-spring"]),
    ],
)
def test_the_season_under_way_and_the_three_after_it_are_open(today, latitude, seasons):
    assert list(open_seasons(today, latitude)) == seasons


async def test_a_planned_crop_keeps_its_squares_and_spacing_count_and_grows_nothing(client, session, bed):
    response = await add(client, bed, "carrot", w=2, h=1)
    assert response.status_code == 201, response.text
    assert response.json() | {"id": 0} == {
        "id": 0, "season": SPRING, "decoration_id": bed.id, "catalogue_key": "carrot", "x": 0, "y": 0, "w": 2, "h": 1,
        "count": 32,
    }
    plans = (await client.get("/api/plans")).json()
    assert plans["seasons"] == [
        {"key": "2025-winter", "starts": "2025-12-01"}, {"key": SPRING, "starts": "2026-03-01"},
        {"key": "2026-summer", "starts": "2026-06-01"}, {"key": "2026-autumn", "starts": "2026-09-01"},
    ]
    assert [item["catalogue_key"] for item in plans["items"]] == ["carrot"]
    for table in (Plant, BedPlanting, CareLog):
        assert await session.scalar(select(func.count()).select_from(table)) == 0


async def test_squares_already_planned_for_the_season_are_refused_but_free_in_another(client, bed):
    assert (await add(client, bed, "tomato")).status_code == 201
    taken = await add(client, bed, "lettuce", x=0, y=0, w=2, h=2)
    assert taken.status_code == 409
    assert taken.json()["detail"] == "Some of those squares are already in the plan."
    assert (await add(client, bed, "lettuce", season="2026-summer", w=2, h=2)).status_code == 201
    assert (await add(client, bed, "lettuce", x=1, y=0)).status_code == 201


@pytest.mark.parametrize(
    ("change", "status"),
    [
        ({"x": 3, "w": 2}, 409),
        ({"key": "zucchini", "w": 2, "h": 2}, 409),
        ({"key": "rose"}, 422),
        ({"season": "2027-spring"}, 422),
        ({"season": "2025-autumn"}, 422),
        ({"season": "spring"}, 422),
        ({"x": -1}, 422),
    ],
)
async def test_a_plan_item_must_fit_the_bed_the_spacing_and_an_open_season(client, bed, change, status):
    assert (await add(client, bed, **change)).status_code == status


async def test_a_bed_that_is_not_his_or_a_trial_bed_cannot_be_planned(client, bed):
    missing = await client.post(
        f"/api/plans/{SPRING}/items", json={"decoration_id": bed.id + 100, "catalogue_key": "carrot", "x": 0, "y": 0}
    )
    assert missing.status_code == 404
    assert (await client.put(f"/api/trials/{bed.id}")).status_code == 204
    assert (await add(client, bed)).status_code == 409


async def test_an_item_is_taken_out_of_the_plan_once(client, bed):
    item = (await add(client, bed)).json()
    assert (await client.delete(f"/api/plans/items/{item['id']}")).status_code == 204
    assert (await client.get("/api/plans")).json()["items"] == []
    assert (await client.delete(f"/api/plans/items/{item['id']}")).status_code == 404


async def test_last_years_bed_plantings_come_with_their_family_and_season_within_the_sourced_interval(client, bed):
    await plant(client, bed, "tomato", on=date(2025, 6, 10))
    await plant(client, bed, "garden-pea", x=1, start="plant_out", on=date(2024, 4, 2))
    await plant(client, bed, "lettuce", x=2, on=date(2022, 11, 30))
    await plant(client, bed, "carrot", x=3, on=date(2022, 12, 1))
    rotation = (await client.get("/api/plans")).json()["rotation"]
    assert rotation["years"] == 3
    assert rotation["source"].startswith("https://yardandgarden.extension.iastate.edu/")
    assert [(row["catalogue_key"], row["family"], row["season"], row["x"], row["started"]) for row in rotation["grown"]] == [
        ("tomato", "Solanaceae", "2025-summer", 0, "2025-06-10"),
        ("garden-pea", "Fabaceae", "2024-spring", 1, "2024-04-02"),
        ("carrot", "Apiaceae", "2022-winter", 3, "2022-12-01"),
    ]
    assert {row["decoration_id"] for row in rotation["grown"]} == {bed.id}


async def test_a_planting_since_taken_out_still_counts(client, bed):
    planted = (await plant(client, bed, "capsicum", on=date(2025, 5, 1))).json()
    assert (await client.delete(f"/api/plants/{planted['plantings'][0]['plant_id']}?reason=removed")).status_code == 204
    assert [row["catalogue_key"] for row in (await client.get("/api/plans")).json()["rotation"]["grown"]] == ["capsicum"]


async def test_bed_crops_carry_their_family_from_the_checklist(client):
    families = {row["key"]: row["family"] for row in (await client.get("/api/beds/crops")).json()}
    assert families["tomato"] == families["capsicum"] == "Solanaceae"
    assert families["garden-pea"] == "Fabaceae"
    assert families["onion"] == "Amaryllidaceae"
