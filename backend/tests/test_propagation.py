import logging
from datetime import date, datetime, time, timedelta

import pytest
from sqlalchemy import func, select

from app.catalogue.propagation import propagation, propagation_of
from app.catalogue.service import catalogue
from app.gate import REQUEST_HEADER
from app.models import CareLog, CareProfile, Garden, LogAction, Plant, Quest
from tests.conftest import DEFAULT_NOW
from tests.test_journal import ZONE


async def propagate(client, plant_id: int, method: str, on: str | None = None):
    return await client.post(f"/api/plants/{plant_id}/propagated", json={"method": method, "on": on})


@pytest.fixture
async def planted_long_ago(session, plant):
    plant.created_at = DEFAULT_NOW - timedelta(days=60)
    await session.commit()


@pytest.mark.parametrize(
    ("method", "action", "message"),
    [
        ("cutting", LogAction.cutting, "Logged a cutting from the basil today."),
        ("division", LogAction.divided, "Logged a division of the basil today."),
        ("seed", LogAction.seed_saved, "Logged seed saved from the basil today."),
    ],
)
async def test_a_propagation_is_logged_on_the_plant_and_pays_nothing(
    client, session, pot, plant, caplog, method, action, message
):
    caplog.set_level(logging.INFO, logger="app")
    quests = await session.scalar(select(func.count()).select_from(Quest))

    r = await propagate(client, plant.id, method)

    assert r.status_code == 201
    assert r.json() == {"log_id": r.json()["log_id"], "can_undo": True, "message": message}
    log = await session.scalar(select(CareLog))
    assert (log.pot_id, log.plant_id, log.quest_id, log.action, log.created_at) == (
        pot.id, plant.id, None, action, DEFAULT_NOW
    )
    assert (await session.execute(select(Garden.coins, Garden.xp))).one() == (0, 0)
    assert await session.scalar(select(func.count()).select_from(Quest)) == quests
    assert f"[propagated] plant={plant.id} method={method} on=2026-01-15 log={log.id}" in caplog.messages


async def test_a_propagation_can_be_back_dated(client, session, pot, plant, planted_long_ago):
    r = await propagate(client, plant.id, "cutting", "2026-01-13")

    assert r.status_code == 201 and r.json()["message"] == "Logged a cutting from the basil on Tuesday."
    assert await session.scalar(select(CareLog.created_at)) == datetime.combine(date(2026, 1, 13), time.max, ZONE)


async def test_the_same_method_twice_a_day_finds_the_first(client, session, pot, plant):
    first = (await propagate(client, plant.id, "cutting")).json()

    assert (await propagate(client, plant.id, "cutting")).json()["log_id"] == first["log_id"]
    assert (await propagate(client, plant.id, "seed")).json()["log_id"] != first["log_id"]
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 2


async def test_a_day_before_the_plant_was_added_is_refused(client, session, pot, plant):
    plant.created_at = DEFAULT_NOW
    await session.commit()

    r = await propagate(client, plant.id, "division", "2026-01-14")

    assert r.status_code == 422 and r.json()["detail"] == "That day is before the plant was added."


@pytest.mark.parametrize(
    "body", [{"method": "graft"}, {}, {"method": "cutting", "on": "2026-01-08"}, {"method": "seed", "on": "Jan 14"}]
)
async def test_bad_input_is_refused(client, session, pot, plant, planted_long_ago, body):
    assert (await client.post(f"/api/plants/{plant.id}/propagated", json=body)).status_code == 422
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0


async def test_only_a_live_plant_of_this_garden_takes_one(client, session, pot, plant):
    assert (await propagate(client, 99, "cutting")).status_code == 404
    assert (await propagate(client, 0, "cutting")).status_code == 422
    assert (await client.delete(f"/api/plants/{plant.id}?reason=died")).status_code == 204

    assert (await propagate(client, plant.id, "cutting")).status_code == 404
    assert await session.scalar(select(func.count()).select_from(CareLog).where(CareLog.plant_id == plant.id,
                                CareLog.action == LogAction.cutting)) == 0


async def test_a_propagation_without_the_games_header_is_refused(client, session, pot, plant):
    r = await client.post(
        f"/api/plants/{plant.id}/propagated", json={"method": "seed"}, headers={REQUEST_HEADER: ""}
    )

    assert r.status_code == 403
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0


async def test_a_propagation_shows_in_history_and_is_undone_the_same_day(client, session, pot, plant, set_now):
    log_id = (await propagate(client, plant.id, "seed")).json()["log_id"]
    [entry] = (await client.get(f"/api/pots/{pot.id}/history")).json()
    assert (entry["action"], entry["plant_name"], entry["can_undo"]) == ("seed_saved", "basil", True)

    assert (await client.post("/api/answers/undo", json={"log_ids": [log_id]})).status_code == 200
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0

    log_id = (await propagate(client, plant.id, "seed")).json()["log_id"]
    set_now(DEFAULT_NOW + timedelta(days=1))
    assert (await client.post("/api/answers/undo", json={"log_ids": [log_id]})).status_code == 409


async def test_today_carries_each_plants_sourced_facts(client, session, pot, plant):
    await session.execute(CareProfile.__table__.update().values(catalogue_key="basil"))
    await session.commit()

    [facts] = [
        p["propagation"] for area in (await client.get("/api/today")).json()["areas"] for pot in area["pots"]
        for p in pot["plants"]
    ]

    assert facts["cutting"] == "Roots easily from shoot-tip cuttings."
    assert facts["division"] is None
    assert facts["sources"][0].startswith("https://www.purdue.edu/")


def test_facts_match_a_species_then_its_genus():
    assert propagation_of("thai-basil").species == "Ocimum basilicum"
    assert propagation_of("peppermint").species == "Mentha"
    assert propagation_of("habanero").species == "Capsicum"
    assert propagation_of("snake-plant").species == "Dracaena trifasciata"
    assert propagation_of("corn-plant") is None
    assert propagation_of("no-such-plant") is None
    assert propagation_of(None) is None


def test_every_fact_names_a_method_a_source_and_a_catalogue_plant():
    names = {entry.scientific_name for entry in catalogue().by_key.values()}
    for species, fact in propagation().items():
        assert fact.cutting or fact.division or fact.seed, species
        assert fact.sources, species
        assert any(name == species or name.startswith(f"{species} ") for name in names), species


def test_propagation_log_actions_fit_the_column():
    assert all(len(action) <= len("stage_changed") for action in LogAction)


async def test_a_plant_in_another_pot_keeps_its_own_record(client, session, pot, other_pot, plant):
    mint = Plant(pot_id=other_pot.id, care_profile_id=plant.care_profile_id, name="mint", stage=plant.stage)
    session.add(mint)
    await session.commit()

    await propagate(client, mint.id, "division")

    assert await session.scalar(select(CareLog.pot_id)) == other_pot.id
