import logging
from datetime import date, datetime, time, timedelta

import pytest
from sqlalchemy import func, select

from app.gate import REQUEST_HEADER
from app.journal.tips import ago
from app.models import CareLog, Garden, LogAction, Plant, Pot, Quest
from tests.conftest import DEFAULT_NOW
from tests.test_journal import ZONE, at, journal

TODAY = date(2026, 1, 15)


async def feed(client, pot_id: int, on: str | None = None):
    return await client.post(f"/api/pots/{pot_id}/fed", json={} if on is None else {"on": on})


async def last_fed_on(client, pot_id: int) -> str | None:
    pots = [pot for area in (await client.get("/api/today")).json()["areas"] for pot in area["pots"]]
    return next(pot["last_fed_on"] for pot in pots if pot["id"] == pot_id)


@pytest.fixture
async def planted_long_ago(session, pot, plant):
    await session.execute(Pot.__table__.update().values(created_at=DEFAULT_NOW - timedelta(days=60)))
    await session.commit()


async def test_a_feed_today_is_logged_and_pays_nothing(client, session, pot, plant, caplog):
    caplog.set_level(logging.INFO, logger="app")
    quests = await session.scalar(select(func.count()).select_from(Quest))

    r = await feed(client, pot.id)

    assert r.status_code == 201
    assert r.json() == {"log_id": r.json()["log_id"], "can_undo": True, "message": "Logged as fed today."}
    log = await session.scalar(select(CareLog))
    assert (log.pot_id, log.plant_id, log.quest_id, log.action, log.created_at) == (
        pot.id, plant.id, None, LogAction.fed, DEFAULT_NOW
    )
    assert (await session.execute(select(Garden.coins, Garden.xp))).one() == (0, 0)
    assert await session.scalar(select(func.count()).select_from(Quest)) == quests
    assert await last_fed_on(client, pot.id) == "2026-01-15"
    assert f"[feed] pot={pot.id} on=2026-01-15 log={log.id}" in caplog.messages


async def test_a_feed_can_be_back_dated_to_the_end_of_that_day(client, session, pot, plant, planted_long_ago):
    r = await feed(client, pot.id, "2026-01-13")

    assert r.status_code == 201 and r.json()["message"] == "Logged as fed on Tuesday."
    assert await session.scalar(select(CareLog.created_at)) == datetime.combine(date(2026, 1, 13), time.max, ZONE)
    assert await last_fed_on(client, pot.id) == "2026-01-13"
    assert (await feed(client, pot.id, "2026-01-14")).json()["message"] == "Logged as fed yesterday."
    assert await last_fed_on(client, pot.id) == "2026-01-14"


async def test_a_second_feed_the_same_day_finds_the_first(client, session, pot, plant):
    first = (await feed(client, pot.id)).json()

    assert (await feed(client, pot.id)).json()["log_id"] == first["log_id"]
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 1


@pytest.mark.parametrize("on", ["2026-01-08", "2026-01-16", "2027-01-01"])
async def test_a_day_outside_the_window_is_refused(client, session, pot, plant, planted_long_ago, on):
    r = await feed(client, pot.id, on)

    assert r.status_code == 422
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0


async def test_a_day_before_the_plant_was_added_is_refused(client, session, pot, plant):
    r = await feed(client, pot.id, "2026-01-14")

    assert r.status_code == 422 and r.json()["detail"] == "That day is before the plant was added."


@pytest.mark.parametrize("body", [{"on": "Jan 14"}, {"on": 14}, {"on": "2026-1-14"}])
async def test_a_bad_day_is_refused(client, session, pot, plant, body):
    assert (await client.post(f"/api/pots/{pot.id}/fed", json=body)).status_code == 422


async def test_only_a_live_planted_pot_of_this_garden_takes_a_feed(client, session, pot, other_pot, plant):
    assert (await feed(client, 99)).status_code == 404
    assert (await feed(client, 0)).status_code == 422
    assert (await feed(client, other_pot.id)).status_code == 409
    await client.delete(f"/api/pots/{pot.id}")

    assert (await feed(client, pot.id)).status_code == 404
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0


async def test_a_feed_without_the_games_header_is_refused(client, session, pot, plant):
    r = await client.post(f"/api/pots/{pot.id}/fed", json={}, headers={REQUEST_HEADER: ""})

    assert r.status_code == 403
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0


async def test_a_feed_is_undone_the_same_garden_day(client, session, pot, plant, set_now):
    log_id = (await feed(client, pot.id)).json()["log_id"]
    [entry] = (await client.get(f"/api/pots/{pot.id}/history")).json()
    assert (entry["action"], entry["can_undo"]) == ("fed", True)

    r = await client.post("/api/answers/undo", json={"log_ids": [log_id]})

    assert r.status_code == 200 and r.json()["message"] == "Undone."
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0
    assert await last_fed_on(client, pot.id) is None

    log_id = (await feed(client, pot.id)).json()["log_id"]
    set_now(DEFAULT_NOW + timedelta(days=1))
    assert (await client.post("/api/answers/undo", json={"log_ids": [log_id]})).status_code == 409
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 1


async def test_feeds_count_in_the_plants_journal(client, session, pot, plant, planted_long_ago):
    await feed(client, pot.id, "2026-01-10")
    await feed(client, pot.id)

    assert (await journal(client, plant))["totals"]["fed"] == 2


async def test_the_yellow_leaves_tip_names_the_last_feed(client, session, pot, plant):
    session.add(CareLog(garden_id=1, pot_id=pot.id, action=LogAction.fed, created_at=at(TODAY - timedelta(days=42))))
    await session.execute(Pot.__table__.update().values(created_at=DEFAULT_NOW - timedelta(days=60)))
    await session.commit()

    r = await client.post(f"/api/plants/{plant.id}/symptoms", json={"symptom": "yellow_leaves"})

    assert r.status_code == 200
    assert r.json()["tip"].endswith("A light feed can help if it has been a while; it was last fed 6 weeks ago.")
    [thread] = (await journal(client, plant))["threads"]
    assert thread["tip"] == r.json()["tip"]


async def test_the_yellow_leaves_tip_without_a_feed_stays_as_it_was(client, session, pot, plant):
    r = await client.post(f"/api/plants/{plant.id}/symptoms", json={"symptom": "yellow_leaves"})

    assert r.json()["tip"].endswith("A light feed can help if it has been a while.")


async def test_a_thread_names_the_feed_before_it_not_a_later_one(client, session, pot, plant):
    await session.execute(Pot.__table__.update().values(created_at=DEFAULT_NOW - timedelta(days=60)))
    for action, days in ((LogAction.fed, 30), (LogAction.noticed, 9), (LogAction.fed, 2)):
        session.add(CareLog(garden_id=1, pot_id=pot.id, plant_id=plant.id, action=action,
                            note="yellow_leaves" if action is LogAction.noticed else None,
                            created_at=at(TODAY - timedelta(days=days))))
    await session.commit()

    [thread] = (await journal(client, plant))["threads"]

    assert thread["tip"].endswith("it was last fed 3 weeks ago.")


@pytest.mark.parametrize(
    ("days", "words"),
    [
        (0, "today"), (1, "yesterday"), (13, "13 days ago"), (14, "2 weeks ago"), (59, "8 weeks ago"),
        (90, "3 months ago"),
    ],
)
def test_ago(days, words):
    assert ago(days) == words


async def test_a_feed_in_another_plants_pot_is_not_its_own(client, session, pot, other_pot, plant):
    session.add(Plant(pot_id=other_pot.id, care_profile_id=plant.care_profile_id, name="mint", stage=plant.stage))
    await session.commit()

    assert (await feed(client, other_pot.id)).status_code == 201

    assert (await journal(client, plant))["totals"]["fed"] == 0
    assert await last_fed_on(client, pot.id) is None


async def test_a_replanted_pot_does_not_show_the_old_plants_feed(client, session, set_now, pot, plant, planted_long_ago):
    set_now(DEFAULT_NOW - timedelta(days=2))
    assert (await feed(client, pot.id)).status_code == 201
    assert (await client.delete(f"/api/plants/{plant.id}?reason=died")).status_code == 204
    r = await client.post(f"/api/pots/{pot.id}/plants", json={"name": "Mint", "stage": "seedling"})
    mint = await session.get(Plant, r.json()["id"])

    assert await last_fed_on(client, pot.id) is None
    first = (await feed(client, pot.id)).json()
    assert first["log_id"] != (await session.scalar(select(CareLog.id).where(CareLog.plant_id == plant.id)))
    set_now(DEFAULT_NOW)
    assert await last_fed_on(client, pot.id) == "2026-01-13"
    assert (await journal(client, mint))["totals"]["fed"] == 1


async def test_a_moved_plants_feeds_follow_it(client, session, pot, other_pot, plant, planted_long_ago):
    await feed(client, pot.id, "2026-01-13")
    plant.pot_id = other_pot.id
    await session.commit()

    assert await last_fed_on(client, pot.id) is None
    assert await last_fed_on(client, other_pot.id) == "2026-01-13"
