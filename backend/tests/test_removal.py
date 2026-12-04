from datetime import date, timedelta

import pytest
from sqlalchemy import func, select

from app.models import Area, CareLog, LogAction, Plant, Pot, PotSize, Quest, QuestKind, QuestStatus, Stage, Sun
from tests.conftest import DEFAULT_NOW

TODAY = date(2026, 1, 15)
LATER = DEFAULT_NOW + timedelta(hours=1)


def quest(pot: Pot, plant: Plant, kind: QuestKind, status: QuestStatus) -> Quest:
    return Quest(garden_id=1, day=TODAY, kind=kind, pot_id=pot.id, plant_id=plant.id, reason="Because.",
                 reward_coins=10, status=status)


@pytest.fixture
async def history(session, pot, plant):
    """An open water quest, a finished look-in quest, a care log entry with a photo and an earlier dead plant."""
    gone = Plant(pot_id=pot.id, care_profile_id=plant.care_profile_id, name="mint", stage=Stage.growing,
                 removed_at=DEFAULT_NOW - timedelta(days=3), removed_reason="died")
    session.add_all([quest(pot, plant, QuestKind.water, QuestStatus.open), quest(pot, plant, QuestKind.look_in, QuestStatus.done), gone])
    await session.flush()
    session.add(CareLog(garden_id=1, pot_id=pot.id, plant_id=plant.id, quest_id=2, action=LogAction.looked_off,
                        photo_path="a.jpg", created_at=DEFAULT_NOW))
    await session.commit()


async def kept(session) -> dict:
    return {
        "pots": list(await session.execute(select(Pot.id, Pot.removed_at).order_by(Pot.id))),
        "plants": list(await session.execute(select(Plant.name, Plant.removed_at, Plant.removed_reason).order_by(Plant.id))),
        "quests": list(await session.execute(select(Quest.kind, Quest.status).order_by(Quest.id))),
        "log": list(await session.execute(select(CareLog.pot_id, CareLog.plant_id, CareLog.quest_id, CareLog.photo_path))),
    }


async def test_removing_a_pot_keeps_its_history(client, session, set_now, pot, plant, history):
    set_now(LATER)

    assert (await client.delete(f"/api/pots/{pot.id}")).status_code == 204

    assert await kept(session) == {
        "pots": [(pot.id, LATER)],
        "plants": [("basil", LATER, "Removed with its pot"), ("mint", DEFAULT_NOW - timedelta(days=3), "died")],
        "quests": [(QuestKind.water, QuestStatus.expired), (QuestKind.look_in, QuestStatus.done)],
        "log": [(pot.id, plant.id, 2, "a.jpg")],
    }


async def test_a_removed_pot_is_gone_from_the_game(client, session, pot, plant):
    await client.delete(f"/api/pots/{pot.id}")

    assert (await client.get("/api/garden")).json()["areas"][0]["pots"] == []
    today = (await client.get("/api/today")).json()
    assert today["areas"][0]["pots"] == [] and today["quests"] == []
    assert (await client.get("/api/farm")).json()["pots"] == []
    assert await session.scalar(select(func.count()).select_from(Quest)) == 0
    assert (await client.delete(f"/api/pots/{pot.id}")).status_code == 404
    assert (await client.patch(f"/api/pots/{pot.id}", json={"size": "S"})).status_code == 404
    assert (await client.get(f"/api/pots/{pot.id}/history")).status_code == 404
    assert (await client.post(f"/api/pots/{pot.id}/plants", json={"name": "mint", "stage": "growing"})).status_code == 404
    assert (await client.post(f"/api/pots/{pot.id}/water", json={"answer": "watered"})).status_code == 404


async def test_a_removed_pot_frees_its_cell(client, session, area, pot, other_pot):
    await client.delete(f"/api/pots/{pot.id}")

    placed = await client.post(f"/api/areas/{area.id}/pots", json={"x": pot.x, "y": pot.y, "size": "S"})
    moved = await client.patch(f"/api/pots/{other_pot.id}", json={"x": pot.x, "y": pot.y})

    assert placed.status_code == 201 and moved.status_code == 409


async def test_a_removed_pot_does_not_stop_the_area_shrinking(client, session, area):
    far = (await client.post(f"/api/areas/{area.id}/pots", json={"x": 9, "y": 2, "size": "M"})).json()
    await client.delete(f"/api/pots/{far['id']}")

    assert (await client.patch(f"/api/areas/{area.id}", json={"width_ft": 2})).status_code == 200


async def test_removing_an_area_removes_its_pots_and_keeps_history(client, session, set_now, area, pot, plant, history):
    porch = Area(garden_id=1, name="Porch", width_ft=4, depth_ft=4, sun=Sun.N, rain_reaches=False, sort_order=1)
    session.add(porch)
    await session.flush()
    session.add(Pot(area_id=porch.id, x=0, y=0, size=PotSize.S, created_at=DEFAULT_NOW))
    await session.commit()
    set_now(LATER)

    assert (await client.delete(f"/api/areas/{area.id}")).status_code == 204

    assert await session.scalar(select(Area.removed_at).where(Area.id == area.id)) == LATER
    assert await kept(session) == {
        "pots": [(pot.id, LATER), (2, None)],
        "plants": [("basil", LATER, "Removed with its pot"), ("mint", DEFAULT_NOW - timedelta(days=3), "died")],
        "quests": [(QuestKind.water, QuestStatus.expired), (QuestKind.look_in, QuestStatus.done)],
        "log": [(pot.id, plant.id, 2, "a.jpg")],
    }


async def test_a_removed_area_is_gone_from_the_game(client, session, area, pot, plant):
    await client.delete(f"/api/areas/{area.id}")

    assert (await client.get("/api/garden")).json()["areas"] == []
    assert (await client.get("/api/today")).json()["areas"] == []
    farm = (await client.get("/api/farm")).json()
    assert farm["layout"]["yards"] == [] and farm["pots"] == []
    assert (await client.delete(f"/api/areas/{area.id}")).status_code == 404
    assert (await client.patch(f"/api/areas/{area.id}", json={"name": "Deck"})).status_code == 404
    assert (await client.post(f"/api/areas/{area.id}/pots", json={"x": 1, "y": 1, "size": "S"})).status_code == 404
    assert (await client.delete(f"/api/pots/{pot.id}")).status_code == 404


async def test_a_new_area_after_a_removed_one_sorts_last(client, session, area):
    await client.delete(f"/api/areas/{area.id}")
    added = await client.post("/api/areas", json={"name": "Deck", "width_ft": 4, "depth_ft": 4, "sun": "N", "rain_reaches": True})

    assert await session.scalar(select(Area.sort_order).where(Area.id == added.json()["id"])) == 1
