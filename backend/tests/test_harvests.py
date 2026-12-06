import logging
from datetime import date, timedelta

import pytest
from sqlalchemy import func, select

from app.models import CareLog, Category, Garden, LogAction, Plant, Quest
from app.season import season_start
from tests.conftest import DEFAULT_NOW
from tests.test_journal import at, journal, log
from tests.test_postcards import send


@pytest.fixture
async def pepper(session, plant):
    await session.refresh(plant, ["care_profile"])
    plant.care_profile.category = Category.fruiting
    plant.name = "Banana pepper"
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

    assert first == {"log_id": 1, "picked": 1, "milestone": "first_fruit", "message": "Banana pepper: 1 picked."}
    assert second == {"log_id": 2, "picked": 2, "milestone": None, "message": "Banana pepper: 2 picked."}
    rows = (await session.execute(select(CareLog.action, CareLog.plant_id, CareLog.pot_id))).all()
    assert [tuple(row) for row in rows] == [(LogAction.picked, pepper.id, pot.id)] * 2
    assert "[picked] plant=1 log=1 picked=1 milestone=first_fruit" in caplog.messages


async def test_picking_never_pays_coins_or_experience_however_often(client, session, pepper, set_now):
    for i in range(60):
        set_now(DEFAULT_NOW + timedelta(seconds=i))
        await pick(client, pepper)

    assert tuple((await session.execute(select(Garden.coins, Garden.xp))).one()) == (0, 0)
    assert await session.scalar(select(func.count()).select_from(Quest)) == 0
    assert (await pick(client, pepper))["picked"] == 61


async def test_only_a_fruiting_plant_is_picked(client, session, plant):
    r = await client.post(f"/api/plants/{plant.id}/picked")

    assert r.status_code == 409
    assert (await client.post("/api/plants/999/picked")).status_code == 404
    assert await session.scalar(select(CareLog.id)) is None


async def test_the_journal_counts_picks_and_dates_the_first_fruit(client, session, pot, pepper):
    await log(session, pot, LogAction.picked, at(date(2026, 1, 3)), pepper)
    await log(session, pot, LogAction.picked, at(date(2026, 1, 9)), pepper)
    await log(session, pot, LogAction.picked, at(date(2026, 1, 9), hour=13), pepper)

    body = await journal(client, pepper)

    assert body["milestones"] == [{"kind": "first_fruit", "day": "2026-01-03", "stage": None}]
    assert body["totals"] == {"watered": 0, "sheltered": 0, "photos": 0, "picked": 3}


async def test_a_first_flower_is_named_once_by_the_stage_change_that_made_it(client, session, pepper):
    async def restage(stage: str):
        r = await client.patch(f"/api/plants/{pepper.id}", json={"stage": stage})
        assert r.status_code == 200, r.text
        return r.json()["milestone"]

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
        {"plant_id": tomato.id, "name": "Cherry tomato", "count": 5},
        {"plant_id": pepper.id, "name": "Banana pepper", "count": 3},
    ]


async def test_a_wrap_up_with_no_picks_has_an_empty_tally(client, garden):
    assert (await client.get("/api/wrap-up")).json()["picked"] == []


async def test_a_milestone_postcard_keeps_its_caption(client, garden, media_dir):
    r = await send(client, kind="moment", caption="Banana pepper's first flower")

    assert r.status_code == 201, r.text
    assert (r.json()["kind"], r.json()["caption"]) == ("moment", "Banana pepper's first flower")
    assert (await send(client, kind="moment", caption="x" * 81)).status_code == 422
    assert (await client.get("/api/postcards")).json()[0]["caption"] == "Banana pepper's first flower"
