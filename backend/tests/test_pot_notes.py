import logging
from datetime import date, timedelta

import pytest
from sqlalchemy import func, select

from app.gate import REQUEST_HEADER
from app.models import CareLog, Garden, LogAction, Plant, Pot, Quest, QuestKind, QuestStatus
from tests.conftest import DEFAULT_NOW, add_log


async def note(client, pot_id: int, text: str = "New buds on the lower stems"):
    return await client.post(f"/api/pots/{pot_id}/note", json={"note": text})


async def open_quests(client) -> list[tuple[str, int]]:
    today = (await client.get("/api/today")).json()
    return [(quest["kind"], quest["pot_id"]) for quest in today["quests"] if quest["status"] == "open"]


async def test_a_note_is_saved_on_its_own(client, session, pot, plant, caplog):
    caplog.set_level(logging.INFO, logger="app")

    r = await note(client, pot.id, "  New buds on the lower stems \n")

    assert r.status_code == 201
    log = await session.scalar(select(CareLog).where(CareLog.id == r.json()["log_id"]))
    assert (log.pot_id, log.plant_id, log.quest_id, log.action, log.note, log.created_at) == (
        pot.id, plant.id, None, LogAction.noted, "New buds on the lower stems", DEFAULT_NOW
    )
    assert [m for m in caplog.messages if m.startswith("[note]")] == [
        f"[note] pot={pot.id} plant={plant.id} log={log.id} chars=27"
    ]


async def test_a_note_names_no_plant_in_a_pot_of_several(client, session, pot, plant):
    session.add(Plant(pot_id=pot.id, care_profile_id=plant.care_profile_id, name="mint", stage=plant.stage))
    await session.commit()

    assert (await note(client, pot.id)).status_code == 201

    assert await session.scalar(select(CareLog.plant_id)) is None


async def test_the_note_heads_the_pots_history(client, session, pot, plant):
    await add_log(session, pot, LogAction.watered, timedelta(hours=1))

    assert (await note(client, pot.id)).status_code == 201
    history = (await client.get(f"/api/pots/{pot.id}/history")).json()

    assert [(entry["action"], entry["note"], entry["plant_name"]) for entry in history] == [
        ("noted", "New buds on the lower stems", "basil"), ("watered", None, None)
    ]


async def test_a_note_pays_nothing_and_leaves_quests_and_watering_alone(client, session, garden, pot, plant):
    session.add(Quest(garden_id=garden.id, day=date(2026, 1, 15), kind=QuestKind.water, pot_id=pot.id,
                      plant_id=plant.id, reason="Because.", reward_coins=10))
    await session.commit()
    before = await open_quests(client)

    assert (await note(client, pot.id)).status_code == 201

    assert (await session.execute(select(Garden.coins, Garden.xp))).one() == (0, 0)
    assert await session.scalar(select(Quest.status).where(Quest.kind == QuestKind.water)) is QuestStatus.open
    assert await session.scalar(select(Pot.interval_factor).where(Pot.id == pot.id)) == 1.0
    assert await open_quests(client) == before
    assert (await client.get(f"/api/plants/{plant.id}/journal")).json()["totals"] == {
        "watered": 0, "sheltered": 0, "photos": 0, "harvests": 0, "picked": None, "fed": 0
    }


async def test_a_note_is_not_the_pots_last_care(client, session, pot):
    await add_log(session, pot, LogAction.watered, timedelta(hours=1))

    assert (await note(client, pot.id)).status_code == 201
    [farm_pot] = (await client.get("/api/farm")).json()["pots"]

    assert farm_pot["last_care"] == {"action": "watered", "created_at": "2026-01-15T17:00:00Z"}


@pytest.mark.parametrize("body", [{"note": ""}, {"note": " \n\t "}, {"note": "a" * 1001}, {"note": "a\x00b"}, {"note": "a\x07b"}, {"note": None}, {}, {"note": 7}])
async def test_a_bad_note_is_refused(client, session, pot, body):
    assert (await client.post(f"/api/pots/{pot.id}/note", json=body)).status_code == 422
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0


async def test_a_note_at_the_cap_is_kept(client, session, pot):
    assert (await note(client, pot.id, "a" * 1000)).status_code == 201


async def test_only_a_live_pot_takes_a_note(client, session, pot):
    assert (await note(client, 99)).status_code == 404
    assert (await note(client, 0)).status_code == 422
    assert (await note(client, 2**31)).status_code == 422
    await client.delete(f"/api/pots/{pot.id}")

    assert (await note(client, pot.id)).status_code == 404
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0


async def test_a_note_without_the_games_header_is_refused(client, session, pot):
    r = await client.post(f"/api/pots/{pot.id}/note", json={"note": "Buds"}, headers={REQUEST_HEADER: ""})

    assert r.status_code == 403 and r.json() == {"detail": "Requests must come from the game."}
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0
