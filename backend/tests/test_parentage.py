from datetime import timedelta

import pytest
from sqlalchemy import select

from app.models import CareLog, Plant
from tests.conftest import DEFAULT_NOW
from tests.test_propagation import propagate


@pytest.fixture
async def planted_long_ago(session, plant):
    plant.created_at = DEFAULT_NOW - timedelta(days=60)
    plant.variety = "Genovese"
    await session.commit()


async def pot_from(client, area, log_id: int, x: int = 2, **plant):
    return await client.post(
        f"/api/areas/{area.id}/pots",
        json={"x": x, "y": 0, "size": "S", "plant": {"from_log": log_id, "stage": "seedling", **plant}},
    )


async def journal(client, plant_id: int) -> dict:
    r = await client.get(f"/api/plants/{plant_id}/journal")
    assert r.status_code == 200, r.text
    return r.json()


async def test_a_pot_set_up_from_a_cutting_names_its_parent_and_takes_its_care(
    client, session, area, pot, plant, planted_long_ago
):
    log_id = (await propagate(client, plant.id, "cutting", "2026-01-13")).json()["log_id"]

    r = await pot_from(client, area, log_id)

    assert r.status_code == 201, r.text
    [child] = r.json()["plants"]
    assert (child["name"], child["variety"], child["stage"]) == ("basil", "Genovese", "seedling")
    row = await session.get(Plant, child["id"])
    assert (row.parent_log_id, row.care_profile_id) == (log_id, plant.care_profile_id)


async def test_seed_does_not_pass_on_the_variety_unless_he_names_it(client, session, area, pot, plant, planted_long_ago):
    log_id = (await propagate(client, plant.id, "seed")).json()["log_id"]

    unnamed = (await pot_from(client, area, log_id)).json()["plants"][0]
    named = (await pot_from(client, area, log_id, x=3, variety="Sweet")).json()["plants"][0]

    assert (unnamed["variety"], named["variety"]) == (None, "Sweet")


async def test_a_plant_added_to_a_pot_can_come_from_a_division(client, session, area, pot, other_pot, plant):
    log_id = (await propagate(client, plant.id, "division")).json()["log_id"]

    r = await client.post(f"/api/pots/{other_pot.id}/plants", json={"from_log": log_id, "stage": "growing"})

    assert r.status_code == 201, r.text
    assert (await session.get(Plant, r.json()["id"])).parent_log_id == log_id


async def test_the_journal_names_the_parent_and_the_parent_lists_its_children(
    client, session, area, pot, plant, planted_long_ago
):
    cutting = (await propagate(client, plant.id, "cutting", "2026-01-13")).json()["log_id"]
    seed = (await propagate(client, plant.id, "seed")).json()["log_id"]
    first = (await pot_from(client, area, cutting)).json()["plants"][0]["id"]
    second = (await pot_from(client, area, seed, x=3)).json()["plants"][0]["id"]

    parent = {"plant_id": plant.id, "name": "basil", "method": "cutting", "on": "2026-01-13", "growing": True}
    assert (await journal(client, first))["parent"] == parent
    assert (await journal(client, first))["children"] == []
    assert (await journal(client, plant.id))["parent"] is None
    assert (await journal(client, plant.id))["children"] == [
        {"plant_id": first, "name": "basil", "method": "cutting", "on": "2026-01-13", "growing": True},
        {"plant_id": second, "name": "basil", "method": "seed", "on": "2026-01-15", "growing": True},
    ]


async def test_a_parent_that_died_is_still_named_but_not_growing(client, session, area, pot, plant):
    log_id = (await propagate(client, plant.id, "cutting")).json()["log_id"]
    child = (await pot_from(client, area, log_id)).json()["plants"][0]["id"]
    assert (await client.delete(f"/api/plants/{plant.id}?reason=died")).status_code == 204

    assert (await journal(client, child))["parent"]["growing"] is False
    [listed] = (await client.get("/api/propagations")).json()
    assert (listed["log_id"], listed["plant"]["growing"]) == (log_id, False)


async def test_undoing_the_cutting_leaves_no_link(client, session, area, pot, plant):
    log_id = (await propagate(client, plant.id, "cutting")).json()["log_id"]
    child = (await pot_from(client, area, log_id)).json()["plants"][0]["id"]

    assert (await client.post("/api/answers/undo", json={"log_ids": [log_id]})).status_code == 200

    assert await session.scalar(select(Plant.parent_log_id).where(Plant.id == child)) is None
    body = await journal(client, child)
    assert (body["parent"], (await journal(client, plant.id))["children"]) == (None, [])


async def test_the_list_holds_the_newest_propagations_with_their_plant(client, session, area, pot, plant, planted_long_ago):
    older = (await propagate(client, plant.id, "division", "2026-01-12")).json()["log_id"]
    newer = (await propagate(client, plant.id, "seed")).json()["log_id"]
    await client.post(f"/api/pots/{pot.id}/water", json={"answer": "watered"})

    r = await client.get("/api/propagations")

    assert r.status_code == 200
    assert [(item["log_id"], item["method"], item["on"]) for item in r.json()] == [
        (newer, "seed", "2026-01-15"), (older, "division", "2026-01-12")
    ]
    assert {key: r.json()[0]["plant"][key] for key in ("id", "name", "variety", "category", "growing")} == {
        "id": plant.id, "name": "basil", "variety": "Genovese", "category": "leafy_herb", "growing": True
    }
    assert "removed_at" not in r.json()[0]["plant"]


async def test_only_a_logged_propagation_of_this_garden_can_be_a_parent(client, session, area, pot, plant):
    await client.post(f"/api/pots/{pot.id}/water", json={"answer": "watered"})
    watered = await session.scalar(select(CareLog.id))

    for log_id in (watered, 999):
        r = await pot_from(client, area, log_id)
        assert r.status_code == 422 and r.json()["detail"] == "Choose a cutting, division or saved seed you logged."
    assert await session.scalar(select(Plant.id).where(Plant.id != plant.id)) is None


@pytest.mark.parametrize(
    "plant_body",
    [
        {"from_log": 1, "name": "Mint", "stage": "growing"},
        {"from_log": 0, "stage": "growing"},
        {"from_log": "one", "stage": "growing"},
        {"from_log": 2**31, "stage": "growing"},
    ],
)
async def test_bad_parent_input_is_refused(client, session, area, pot, plant, plant_body):
    await propagate(client, plant.id, "cutting")

    r = await client.post(f"/api/areas/{area.id}/pots", json={"x": 2, "y": 0, "size": "S", "plant": plant_body})

    assert r.status_code == 422

