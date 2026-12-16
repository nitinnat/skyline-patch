"""Taking back a care answer: everything the answer changed is put back, and the coins it paid are kept."""

import asyncio
from collections.abc import Sequence
from datetime import timedelta
from itertools import permutations

import pytest
from fastapi import HTTPException
from sqlalchemy import func, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import Base
from app.garden import router as garden_router
from app.models import (
    AnswerUndo, Area, CareLog, CareProfile, Category, Garden, LaptopBrowser, LogAction, Plant, Pot, PotSize, Quest,
    QuestKind, Stage, Sun,
)
from app.pairing.access import token_hash
from app.quests import actions, sync
from app.weather.service import current_cache, retry_at
from tests.conftest import DEFAULT_NOW, LAPTOP_KEY, LAPTOP_TOKEN, add_log
from tests.test_actions import complete, notice, open_quest, planted_days_ago, todays_look_in, water
from tests.test_harvests import grow, harvest, pepper, pick  # noqa: F401
from tests.test_races import Held, in_order, todays_waters, water_all

PAID_EARLIER = "Logged. This quest paid its coins earlier."
UNDONE_ONE = "Undone. The quest is open again, and its coins stay yours."
TABLES = {
    Quest: (
        "id", "kind", "pot_id", "plant_id", "day", "reason", "reward_coins", "status", "answer", "completed_at", "cause",
        "forecast",
    ),
    Pot: ("id", "sheltered", "interval_factor"),
    Plant: ("id", "last_looked_on"),
    CareLog: ("id", "action", "pot_id", "plant_id", "quest_id", "note", "created_at"),
}


async def undo(client, *log_ids: int):
    return await client.post("/api/answers/undo", json={"log_ids": list(log_ids)})


async def balance(session) -> tuple[int, int]:
    return tuple((await session.execute(select(Garden.coins, Garden.xp))).one())


async def state(client, session) -> dict:
    """Everything an answer can change but the coins: the rows, and Today as the game shows it, where a quest that
    has paid offers no coins."""
    today = (await client.get("/api/today")).json()
    rows = {
        table.__tablename__: [
            tuple(row)
            for row in await session.execute(select(*(getattr(table, name) for name in names)).order_by(table.id))
        ]
        for table, names in TABLES.items()
    }
    for quest in today["quests"]:
        del quest["reward_coins"], quest["paid"]
    del today["garden"]
    histories = {pot_id: [
        {name: value for name, value in entry.items() if name != "can_undo"}
        for entry in (await client.get(f"/api/pots/{pot_id}/history")).json()
    ] for pot_id, *_ in rows["pots"]}
    return {**rows, "today": today, "histories": histories, "journal": (await client.get("/api/plants/1/journal")).json()}


async def assert_can_undo_agrees(client, session, now) -> None:
    """Every History entry's `can_undo` is what `undo_answers` does with it, tried and rolled back."""
    for entry in (await client.get("/api/pots/1/history")).json():
        async with AsyncSession(session.bind) as dry:
            try:
                await actions.undo_answers(dry, await dry.get_one(Garden, 1), [entry["id"]], now)
            except HTTPException:
                undone = False
            else:
                undone = True
            await dry.rollback()
        assert undone is entry["can_undo"], entry


async def water_quest(session) -> tuple:
    status, answer, completed_at, quest_id = (await session.execute(
        select(Quest.status, Quest.answer, Quest.completed_at, Quest.id).where(Quest.kind == QuestKind.water)
    )).one()
    return status, answer, completed_at, list(await session.scalars(select(CareLog.id).where(CareLog.quest_id == quest_id)))


async def water_on_a_quest(client, session, set_weather):
    await client.get("/api/today")
    return water(client)


async def soil_wet_on_a_quest(client, session, set_weather):
    await client.get("/api/today")
    return water(client, "soil_wet")


async def early_watering(client, session, set_weather):
    await add_log(session, await session.get_one(Pot, 1), LogAction.watered, timedelta(days=2))
    return water(client)


async def watering_for_yesterday(client, session, set_weather):
    await planted_days_ago(session, 10)
    return water(client, on="2026-01-14")


async def sheltering(client, session, set_weather):
    set_weather(temp_min_f={1: 28.0})
    return complete(client, (await open_quest(client, "protect"))["id"], "done")


async def bringing_out(client, session, set_weather):
    await session.execute(update(Pot).values(sheltered=True))
    await add_log(session, await session.get_one(Pot, 1), LogAction.sheltered, timedelta(days=2))
    return complete(client, (await open_quest(client, "bring_out"))["id"], "done")


async def looking_in(client, session, set_weather):
    return complete(client, (await open_quest(client, "look_in"))["id"], "looks_good")


async def looking_in_again(client, session, set_weather):
    await session.execute(update(Plant).values(last_looked_on=DEFAULT_NOW.date() - timedelta(days=9)))
    await session.commit()
    return complete(client, (await open_quest(client, "look_in"))["id"], "something_off")


ANSWERS = [
    water_on_a_quest, soil_wet_on_a_quest, early_watering, watering_for_yesterday, sheltering, bringing_out, looking_in,
    looking_in_again,
]


@pytest.mark.parametrize("answer", ANSWERS, ids=lambda answer: answer.__name__)
async def test_an_undone_answer_leaves_everything_as_it_was_and_keeps_the_coins(
    client, session, pot, plant, set_weather, answer
):
    send = await answer(client, session, set_weather)
    before = await state(client, session)

    answered = (await send).json()
    assert await state(client, session) != before
    paid = await balance(session)
    r = await undo(client, answered["log_id"])

    assert r.status_code == 200, r.text
    assert r.json()["log_ids"] == [answered["log_id"]]
    assert await state(client, session) == before
    assert await balance(session) == paid == (answered["coins_earned"], answered["xp_earned"])


async def test_an_undone_check_back_reopens_the_thread(client, session, plant, set_now):
    await notice(client, plant)
    set_now(DEFAULT_NOW + timedelta(days=3))
    look = await todays_look_in(client)
    before = await state(client, session)

    answered = (await complete(client, look["id"], "better")).json()
    await undo(client, answered["log_id"])

    assert await state(client, session) == before
    assert (await todays_look_in(client))["check_back"] is True


async def test_a_reopened_quest_offers_no_coins_and_pays_nothing_when_answered_again(client, session, pot, plant):
    await client.get("/api/today")
    first = (await water(client)).json()
    assert (await undo(client, first["log_id"])).json()["message"] == UNDONE_ONE
    reopened = await open_quest(client, "water")

    again = (await water(client, "soil_wet")).json()

    assert (reopened["reward_coins"], reopened["paid"]) == (0, True)
    assert (again["coins_earned"], again["xp_earned"], again["message"]) == (0, 0, PAID_EARLIER)
    assert (again["coins"], again["xp"], again["leveled_up"]) == (10, 10, False)
    assert await balance(session) == (10, 10)
    await session.refresh(pot)
    assert pot.interval_factor == pytest.approx(1.15)
    done = next(q for q in (await client.get("/api/today")).json()["quests"] if q["kind"] == "water")
    assert (done["status"], done["reward_coins"]) == ("done", 10)


async def test_answering_and_undoing_over_and_over_pays_once(client, session, plant, frosty_http):
    protect = await open_quest(client, "protect")

    for _ in range(3):
        answered = (await complete(client, protect["id"], "done")).json()
        assert (await undo(client, answered["log_id"])).status_code == 200

    assert await balance(session) == (15, 15)
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0


async def test_the_wrap_up_keeps_counting_the_coins_an_undone_answer_paid(client, session, plant):
    await client.get("/api/today")
    answered = (await water(client)).json()

    await undo(client, answered["log_id"])

    wrap = (await client.get("/api/wrap-up")).json()
    assert (wrap["answered"], wrap["coins_earned"], wrap["xp_earned"]) == (0, 10, 10)


async def test_an_undo_keeps_a_level_the_answer_reached(client, session, plant):
    await session.execute(update(Garden).values(xp=155))
    await session.commit()
    await client.get("/api/today")
    answered = (await water(client)).json()
    assert answered["leveled_up"] is True

    await undo(client, answered["log_id"])

    assert await balance(session) == (10, 165)
    again = (await water(client)).json()
    assert (again["level"], again["leveled_up"], again["unlocked"]) == (2, False, [])


async def test_a_second_undo_is_refused_and_changes_nothing(client, session, plant):
    await client.get("/api/today")
    answered = (await water(client)).json()
    await undo(client, answered["log_id"])
    before = await state(client, session)

    again = await undo(client, answered["log_id"])

    assert (again.status_code, again.json()["detail"]) == (409, "That was already undone.")
    assert await state(client, session) == before
    assert await balance(session) == (10, 10)


async def test_an_undo_after_today_synced_again_still_reopens_the_quest(client, session, plant, frosty_http, set_now):
    protect = await open_quest(client, "protect")
    answered = (await complete(client, protect["id"], "done")).json()
    set_now(DEFAULT_NOW + timedelta(hours=4))
    assert (await client.get("/api/today")).status_code == 200

    r = await undo(client, answered["log_id"])

    assert r.status_code == 200
    reopened = await open_quest(client, "protect")
    assert (reopened["id"], reopened["reward_coins"]) == (protect["id"], 0)
    assert await session.scalar(select(Pot.sheltered)) is False


async def test_yesterdays_answer_cannot_be_undone(client, session, plant, set_now):
    await client.get("/api/today")
    answered = (await water(client)).json()
    set_now(DEFAULT_NOW + timedelta(days=1))

    r = await undo(client, answered["log_id"])

    assert (r.status_code, r.json()["detail"]) == (409, "Only today's answers can be undone.")
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 1


async def test_a_watering_logged_today_for_an_earlier_day_can_be_undone_today_only(client, session, plant, set_now):
    await planted_days_ago(session, 10)
    await client.get("/api/today")
    answered = (await water(client, on="2026-01-13")).json()
    entry, = (await client.get("/api/pots/1/history")).json()
    assert entry["can_undo"] is True

    set_now(DEFAULT_NOW + timedelta(days=1))

    entry, = (await client.get("/api/pots/1/history")).json()
    assert entry["can_undo"] is False
    assert (await undo(client, answered["log_id"])).status_code == 409


async def test_an_entry_that_was_not_an_answer_cannot_be_undone(client, session, pot, plant):
    await client.patch("/api/pots/1", json={"sheltered": True})
    await add_log(session, pot, LogAction.watered, timedelta(hours=1))

    for log_id in (1, 2):
        r = await undo(client, log_id)
        assert (r.status_code, r.json()["detail"]) == (409, "That entry can't be undone.")
    assert await session.scalar(select(Pot.sheltered)) is True


async def test_an_unknown_entry_is_a_404(client, plant):
    r = await undo(client, 99)

    assert (r.status_code, r.json()["detail"]) == (404, "Entry not found.")


@pytest.mark.parametrize(
    "body",
    [{}, {"log_ids": []}, {"log_ids": [0]}, {"log_ids": [2**31]}, {"log_ids": ["1; DROP TABLE care_logs"]},
     {"log_ids": [1.5]}, {"log_ids": 1}, {"log_ids": [None]}, {"log_ids": list(range(1, 202))}],
)
async def test_a_malformed_undo_is_refused(client, session, plant, body):
    await client.get("/api/today")
    await water(client)

    assert (await client.post("/api/answers/undo", json=body)).status_code == 422
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 1


async def test_an_answer_a_later_cover_by_hand_replaced_cannot_be_undone(client, session, plant, frosty_http):
    answered = (await complete(client, (await open_quest(client, "protect"))["id"], "done")).json()
    await client.patch("/api/pots/1", json={"sheltered": False})

    r = await undo(client, answered["log_id"])

    assert r.status_code == 409 and "later entry" in r.json()["detail"]
    assert [entry["can_undo"] for entry in (await client.get("/api/pots/1/history")).json()] == [False, False]
    assert await session.scalar(select(Pot.sheltered)) is False


async def test_only_the_latest_answer_about_each_fact_can_be_undone(client, session, plant, frosty_http, set_now):
    await client.get("/api/today")
    watered = (await water(client, "soil_wet")).json()
    sheltered = (await complete(client, (await open_quest(client, "protect"))["id"], "done")).json()
    set_now(DEFAULT_NOW + timedelta(minutes=5))
    again = (await water(client)).json()

    history = (await client.get("/api/pots/1/history")).json()

    assert {entry["id"]: entry["can_undo"] for entry in history} == {
        again["log_id"]: True, sheltered["log_id"]: True, watered["log_id"]: False,
    }
    assert (await undo(client, watered["log_id"])).status_code == 409
    assert (await undo(client, sheltered["log_id"])).status_code == 200
    assert (await undo(client, again["log_id"])).status_code == 200
    assert (await undo(client, watered["log_id"])).status_code == 200
    assert await session.scalar(select(Pot.interval_factor)) == 1.0


async def test_an_answer_for_a_pot_since_removed_cannot_be_undone(client, session, plant):
    await client.get("/api/today")
    answered = (await water(client)).json()
    assert (await client.delete("/api/pots/1")).status_code == 204

    r = await undo(client, answered["log_id"])

    assert (r.status_code, r.json()["detail"]) == (409, "This pot has been removed.")
    assert await actions.can_undo(session, await session.get_one(Garden, 1), answered["log_id"], DEFAULT_NOW) is False


async def test_an_answer_to_a_quest_of_another_day_cannot_be_undone(client, session, plant):
    await client.get("/api/today")
    answered = (await water(client)).json()
    await session.execute(update(Quest).values(day=DEFAULT_NOW.date() - timedelta(days=1)))
    await session.commit()

    r = await undo(client, answered["log_id"])

    assert (r.status_code, r.json()["detail"]) == (409, "Only today's answers can be undone.")
    assert [entry["can_undo"] for entry in (await client.get("/api/pots/1/history")).json()] == [False]


async def test_watering_them_all_is_undone_as_one(client, session, tender_pots):
    waters = await todays_waters(client)
    before = await state(client, session)
    answered = (await water_all(client, waters)).json()
    log_ids = [row["result"]["log_id"] for row in answered["answered"]]
    assert len(log_ids) == 3

    r = await undo(client, *log_ids)

    assert (r.status_code, r.json()) == (200, {"log_ids": log_ids, "message": "Undone. The quests are open again, and their coins stay yours."})
    assert await state(client, session) == before
    assert await balance(session) == (30, 30)
    again = (await water_all(client, await todays_waters(client))).json()
    assert (len(again["answered"]), again["coins_earned"], again["message"]) == (3, 0, "Logged.")
    assert await balance(session) == (30, 30)


async def test_sheltering_them_all_is_undone_as_one(client, session, tender_pots):
    await client.get("/api/today")
    before = await state(client, session)
    answered = (await client.post("/api/quests/protect/answer-all")).json()
    assert await session.scalar(select(func.count()).select_from(Pot).where(Pot.sheltered)) == 3

    r = await undo(client, *(row["result"]["log_id"] for row in answered["answered"]))

    assert r.status_code == 200
    assert await state(client, session) == before
    assert await balance(session) == (45, 45)


async def test_one_pot_of_a_group_can_be_undone_on_its_own(client, session, tender_pots):
    answered = (await water_all(client, await todays_waters(client))).json()["answered"]

    assert (await undo(client, answered[1]["result"]["log_id"])).status_code == 200

    assert [q["pot_id"] for q in await todays_waters(client) if q["status"] == "open"] == [answered[1]["pot_id"]]


async def test_a_group_with_one_entry_that_cannot_be_undone_undoes_none(client, session, tender_pots):
    log_ids = [row["result"]["log_id"] for row in (await water_all(client, await todays_waters(client))).json()["answered"]]
    await undo(client, log_ids[0])

    r = await undo(client, *log_ids)

    assert r.status_code == 409
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 2
    assert [q["status"] for q in await todays_waters(client)].count("open") == 1


async def test_an_undo_logs_one_line(client, session, plant, caplog):
    await client.get("/api/today")
    answered = (await water(client)).json()
    caplog.clear()

    with caplog.at_level("INFO", logger="app.quests.actions"):
        await undo(client, answered["log_id"])

    assert [record.getMessage() for record in caplog.records if record.name == "app.quests.actions"] == [
        "[undo] logs=[1] pots=[1] quests=[1] reopened=[1] day=2026-01-15 notes_kept=[]"
    ]


# Two devices, or a double tap.


async def test_two_undos_at_once_undo_once(client, session, plant, monkeypatch):
    await client.get("/api/today")
    answered = (await water(client, "soil_wet")).json()

    first, second = await in_order(
        session, Held(monkeypatch, "lock_pots", actions), undo(client, answered["log_id"]), undo(client, answered["log_id"])
    )

    assert (first.status_code, second.status_code) == (200, 409)
    assert await session.scalar(select(Pot.interval_factor)) == 1.0
    assert await session.scalar(select(func.count()).select_from(AnswerUndo).where(AnswerUndo.undone_at.is_not(None))) == 1


async def test_an_answer_sent_while_its_quest_is_being_reopened_waits_and_is_not_paid_again(
    client, session, plant, frosty_http, monkeypatch
):
    protect = await open_quest(client, "protect")
    answered = (await complete(client, protect["id"], "done")).json()

    undone, again = await in_order(
        session, Held(monkeypatch, "lock_pots", actions),
        undo(client, answered["log_id"]),
        complete(client, protect["id"], "done"),
    )

    assert (undone.status_code, again.status_code) == (200, 200)
    assert (again.json()["coins_earned"], again.json()["message"]) == (0, PAID_EARLIER)
    assert await balance(session) == (15, 15)
    assert await session.scalar(select(Pot.sheltered)) is True


async def test_an_undo_sent_while_the_same_quest_is_answered_undoes_that_answer_or_nothing(
    client, session, plant, monkeypatch
):
    await client.get("/api/today")

    answered, undone = await in_order(
        session, Held(monkeypatch, "close_and_pay", actions), water(client), undo(client, 1)
    )

    assert (answered.status_code, undone.status_code) in ((200, 200), (200, 404))
    assert await balance(session) == (10, 10)
    logs = await session.scalar(select(func.count()).select_from(CareLog))
    assert logs == (0 if undone.status_code == 200 else 1)
    assert (await open_quest(client, "look_in"))["status"] == "open"


async def test_undoing_a_group_while_today_syncs_never_deadlocks(client, session, tender_pots, set_now):
    for _ in range(3):
        answered = (await water_all(client, await todays_waters(client))).json()["answered"]
        sheltered = (await client.post("/api/quests/protect/answer-all")).json()["answered"]
        log_ids = [row["result"]["log_id"] for row in (*answered, *sheltered)]

        async with asyncio.timeout(20):
            results = await asyncio.gather(
                undo(client, *log_ids), *(client.get("/api/today") for _ in range(4)), undo(client, *reversed(log_ids))
            )

        assert sorted(r.status_code for r in (results[0], results[-1])) == [200, 409]
        assert all(r.status_code == 200 for r in results[1:-1])
        assert await session.scalar(select(func.count()).select_from(CareLog)) == 0
    assert await balance(session) == (75, 75)
    quests = (await client.get("/api/today")).json()["quests"]
    assert {(q["kind"], q["status"], q["reward_coins"]) for q in quests if q["kind"] != "look_in"} == {
        ("water", "open", 0), ("protect", "open", 0),
    }


async def test_watering_them_all_while_one_pot_is_undone_pays_each_quest_once_and_leaves_that_pot_open(client, session, tender_pots, monkeypatch):
    waters = await todays_waters(client)
    first = (await water(client, pot_id=tender_pots[1])).json()

    undone, every = await in_order(
        session, Held(monkeypatch, "lock_pots", actions), undo(client, first["log_id"]), water_all(client, waters)
    )

    assert (undone.status_code, every.status_code) == (200, 200)
    assert [row["pot_id"] for row in every.json()["answered"]] == [tender_pots[0], tender_pots[2]]
    assert await balance(session) == (30, 30)
    assert [q["pot_id"] for q in await todays_waters(client) if q["status"] == "open"] == [tender_pots[1]]


async def test_an_undone_answer_keeps_its_typed_note_as_a_note(client, session, plant):
    answered = (await complete(client, (await open_quest(client, "look_in"))["id"], "something_off", note="yellow leaves")).json()

    r = await undo(client, answered["log_id"])

    assert r.json()["message"] == "Undone. The quest is open again, and its coins stay yours. Your note is kept."
    [entry] = (await client.get("/api/pots/1/history")).json()
    assert (entry["id"], entry["action"], entry["note"], entry["can_undo"]) == (
        answered["log_id"], "noted", "yellow leaves", False,
    )
    assert (await open_quest(client, "look_in"))["reward_coins"] == 0
    assert (await undo(client, answered["log_id"])).json()["detail"] == "That was already undone."


async def test_an_answer_says_whether_its_entry_can_be_undone(client, session, pot, plant):
    await client.get("/api/today")
    await add_log(session, pot, LogAction.watered, timedelta(seconds=5))

    by_hand = (await water(client)).json()
    assert (by_hand["log_id"], by_hand["can_undo"]) == (1, False)
    assert (await undo(client, by_hand["log_id"])).status_code == 409

    answered = (await complete(client, (await open_quest(client, "look_in"))["id"], "looks_good")).json()
    assert answered["can_undo"] is True


async def test_a_watering_logged_for_yesterday_does_not_block_undoing_todays(client, session, plant, set_now):
    await planted_days_ago(session, 10)
    await client.get("/api/today")
    today = (await water(client, "soil_wet")).json()
    set_now(DEFAULT_NOW + timedelta(minutes=5))

    yesterday = (await water(client, on="2026-01-14")).json()

    assert (today["can_undo"], yesterday["can_undo"]) == (True, True)
    await assert_can_undo_agrees(client, session, DEFAULT_NOW + timedelta(minutes=5))
    assert (await undo(client, today["log_id"])).json()["message"] == "Undone."
    assert await session.scalar(select(Pot.interval_factor)) == 1.0
    assert await water_quest(session) == ("done", "watered", DEFAULT_NOW + timedelta(minutes=5), [yesterday["log_id"]])
    assert (await undo(client, yesterday["log_id"])).status_code == 200
    assert await water_quest(session) == ("open", None, None, [])


@pytest.mark.parametrize("first", [{"answer": "watered"}, {"answer": "soil_wet"}, {"on": "2026-01-14"}])
async def test_undoing_the_answer_hands_the_water_quest_to_a_later_back_dated_watering(
    client, session, plant, set_now, first
):
    await planted_days_ago(session, 10)
    await client.get("/api/today")
    answered = (await client.post("/api/pots/1/water", json={"answer": "watered", **first})).json()
    set_now(DEFAULT_NOW + timedelta(minutes=5))
    later = (await water(client, on="2026-01-12")).json()
    set_now(DEFAULT_NOW + timedelta(minutes=10))
    latest = (await water(client, on="2026-01-13")).json()
    assert (later["coins_earned"], latest["coins_earned"]) == (0, 0)

    assert (await undo(client, answered["log_id"])).status_code == 200

    assert await water_quest(session) == ("done", "watered", DEFAULT_NOW + timedelta(minutes=5), [later["log_id"]])
    assert await session.scalar(select(Pot.interval_factor)) == 1.0
    assert await balance(session) == (10, 10)
    await assert_can_undo_agrees(client, session, DEFAULT_NOW + timedelta(minutes=10))
    assert (await undo(client, later["log_id"])).status_code == 200
    assert await water_quest(session) == ("done", "watered", DEFAULT_NOW + timedelta(minutes=10), [latest["log_id"]])
    assert (await undo(client, latest["log_id"])).json()["message"] == UNDONE_ONE
    assert await water_quest(session) == ("open", None, None, [])
    wrap = (await client.get("/api/wrap-up")).json()
    assert await balance(session) == (10, 10) == (wrap["coins_earned"], wrap["xp_earned"])


async def test_a_watering_logged_for_an_earlier_day_is_not_blocked_by_a_later_days_watering(client, session, pot, plant):
    await planted_days_ago(session, 10)
    await add_log(session, pot, LogAction.watered, timedelta(days=2))

    answered = (await water(client, on="2026-01-12")).json()

    assert answered["can_undo"] is True
    await assert_can_undo_agrees(client, session, DEFAULT_NOW)
    assert (await undo(client, answered["log_id"])).status_code == 200
    assert [entry["id"] for entry in (await client.get("/api/pots/1/history")).json()] == [1]


async def test_an_entry_written_later_on_a_device_whose_clock_is_behind_still_replaces_an_answer(
    client, session, plant, frosty_http, set_now
):
    set_now(DEFAULT_NOW + timedelta(seconds=1))
    answered = (await complete(client, (await open_quest(client, "protect"))["id"], "done")).json()
    set_now(DEFAULT_NOW)
    await client.patch("/api/pots/1", json={"sheltered": False})

    assert [entry["can_undo"] for entry in (await client.get("/api/pots/1/history")).json()] == [False, False]
    await assert_can_undo_agrees(client, session, DEFAULT_NOW)
    assert (await undo(client, answered["log_id"])).status_code == 409


async def test_a_retargeted_look_in_stays_paid(client, session, plant, other_pot):
    await client.post(f"/api/pots/{other_pot.id}/plants", json={"name": "mint", "stage": "growing"})
    look = await open_quest(client, "look_in")
    answered = (await complete(client, look["id"], "looks_good")).json()
    await undo(client, answered["log_id"])

    await client.delete(f"/api/plants/{plant.id}", params={"reason": "removed"})
    moved = await open_quest(client, "look_in")
    again = (await complete(client, moved["id"], "looks_good")).json()

    assert (moved["id"], moved["plant_id"], moved["reward_coins"]) == (look["id"], 2, 0)
    assert (again["coins_earned"], again["message"]) == (0, PAID_EARLIER)
    assert await balance(session) == (5, 5)


async def test_answering_undoing_and_removing_the_plant_over_and_over_pays_the_look_in_once(
    client, session, tender_pots
):
    earned = []
    for _ in tender_pots:
        look = await open_quest(client, "look_in")
        answered = (await complete(client, look["id"], "looks_good")).json()
        earned.append(answered["coins_earned"])
        assert (await undo(client, answered["log_id"])).status_code == 200
        await client.delete(f"/api/plants/{look['plant_id']}", params={"reason": "removed"})

    assert earned == [5, 0, 0]
    assert await balance(session) == (5, 5)
    assert (await client.get("/api/wrap-up")).json()["coins_earned"] == 5


async def test_a_retargeted_pot_quest_stays_paid(client, session, pot, plant, frosty_http):
    await client.post(f"/api/pots/{pot.id}/plants", json={"name": "mystery cutting", "stage": "growing"})
    protect = await open_quest(client, "protect")
    answered = (await complete(client, protect["id"], "done")).json()
    await undo(client, answered["log_id"])

    await client.delete(f"/api/plants/{plant.id}", params={"reason": "died"})
    moved = await open_quest(client, "protect")
    again = (await complete(client, moved["id"], "done")).json()

    assert (moved["id"], moved["plant_id"], moved["reward_coins"]) == (protect["id"], 2, 0)
    assert again["coins_earned"] == 0
    assert await balance(session) == (15, 15)


async def test_the_wrap_up_counts_what_a_reworded_quest_paid(client, session, plant):
    await client.get("/api/today")
    await session.execute(update(Quest).where(Quest.kind == QuestKind.water).values(reward_coins=7))
    await session.commit()
    answered = (await water(client)).json()
    await undo(client, answered["log_id"])
    await session.execute(update(Quest).where(Quest.kind == QuestKind.water).values(reason="the morning's wording"))
    await session.commit()

    await client.get("/api/today")

    assert answered["coins_earned"] == 7
    assert await session.scalar(select(Quest.reason).where(Quest.kind == QuestKind.water)) != "the morning's wording"
    assert (await client.get("/api/wrap-up")).json()["coins_earned"] == 7


# A sync that read its facts before an undo committed writes from them; the next read puts it right.


async def test_a_sync_that_read_before_an_undo_withdraws_the_reopened_protect_until_the_next_read(
    client, session, plant, frosty_http, monkeypatch
):
    protect = await open_quest(client, "protect")
    answered = (await complete(client, protect["id"], "done")).json()

    stale, undone = await in_order(
        session, Held(monkeypatch, "lock_quest_writes", sync), client.get("/api/today"), undo(client, answered["log_id"])
    )

    assert (stale.status_code, undone.status_code) == (200, 200)
    assert [q["status"] for q in stale.json()["quests"] if q["id"] == protect["id"]] in ([], ["expired"])
    reopened = await open_quest(client, "protect")
    assert (reopened["id"], reopened["reward_coins"]) == (protect["id"], 0)
    assert await session.scalar(select(Pot.sheltered)) is False
    assert (await complete(client, protect["id"], "done")).json()["coins_earned"] == 0
    assert await balance(session) == (15, 15)


async def test_an_undo_sent_while_its_pot_is_removed_is_refused(client, session, plant, monkeypatch):
    await client.get("/api/today")
    answered = (await water(client)).json()

    removed, undone = await in_order(
        session, Held(monkeypatch, "lock_pot", garden_router), client.delete("/api/pots/1"), undo(client, answered["log_id"])
    )

    assert (removed.status_code, undone.status_code) == (204, 409)
    assert undone.json()["detail"] == "This pot has been removed."
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 1


async def test_a_pot_removed_while_its_answer_is_undone_leaves_the_quest_expired_and_paid(
    client, session, plant, monkeypatch
):
    await client.get("/api/today")
    answered = (await water(client)).json()

    undone, removed = await in_order(
        session, Held(monkeypatch, "lock_pots", actions), undo(client, answered["log_id"]), client.delete("/api/pots/1")
    )

    assert (undone.status_code, removed.status_code) == (200, 204)
    assert list(await session.execute(select(Quest.status, Quest.paid).where(Quest.kind == QuestKind.water))) == [
        ("expired", True)
    ]
    assert await balance(session) == (10, 10)


async def test_a_pick_is_undone_from_history_and_leaves_the_count(client, session, pepper):  # noqa: F811  # a fixture imported from another test module
    await pick(client, pepper)
    picked = await pick(client, pepper)

    entries = (await client.get("/api/pots/1/history")).json()
    assert [(entry["action"], entry["can_undo"]) for entry in entries] == [("picked", True), ("picked", True)]
    assert (await undo(client, picked["log_id"])).json()["message"] == "Undone."

    assert [entry["id"] for entry in (await client.get("/api/pots/1/history")).json()] == [entries[1]["id"]]
    assert (await client.get(f"/api/plants/{pepper.id}/journal")).json()["totals"]["harvests"] == 1
    assert await balance(session) == (0, 0)


async def test_a_pick_from_another_day_is_not_undone(client, session, pepper, set_now):  # noqa: F811
    picked = await pick(client, pepper)
    set_now(DEFAULT_NOW + timedelta(days=1))

    assert (await undo(client, picked["log_id"])).json()["detail"] == "Only today's answers can be undone."


async def test_harvesting_the_lot_is_not_undone(client, session, pot):
    okra = await grow(client, pot, "okra", stage="blooming")
    lot = (await harvest(client, okra, lot=True)).json()["log_id"]

    assert (await undo(client, lot)).json()["detail"] == "That entry can't be undone."


# Undoing the entries of a short run in every order: after each undo, the garden is what a fresh garden shows that
# played the rest at the same times.

YESTERDAY, THREE_DAYS_AGO = "2026-01-14", "2026-01-12"
ENTRIES = ("watered", "soil_wet", "yesterday", "three_days_ago", "shelter", "group", "group_yesterday")
UNDONE_AT = DEFAULT_NOW + timedelta(minutes=30)


async def fresh_garden(session, set_weather) -> None:
    tables = ", ".join(f'"{name}"' for name in Base.metadata.tables)
    await session.execute(text(f"TRUNCATE {tables} RESTART IDENTITY"))
    session.expunge_all()
    current_cache.clear()
    retry_at.clear()
    set_weather(temp_min_f={1: 28.0})
    session.add(LaptopBrowser(token_hash=token_hash(LAPTOP_TOKEN), key_hash=token_hash(LAPTOP_KEY),
                              name="Chrome on Mac", created_at=DEFAULT_NOW, last_seen=DEFAULT_NOW))
    garden = Garden(name="Test Garden", latitude=40.0, longitude=-100.0, timezone="America/Chicago", coins=0)
    profile = CareProfile(species_key="basil", display_name="Basil", category=Category.leafy_herb, water_interval_days=3,
                          min_temp_f=40, max_temp_f=95, max_wind_mph=30, details={}, needs_review=False)
    session.add_all([garden, profile])
    await session.flush()
    area = Area(garden_id=garden.id, name="Balcony", width_ft=10, depth_ft=3, sun=Sun.SE, rain_reaches=True, sort_order=0)
    session.add(area)
    await session.flush()
    for x in (0, 1):
        pot = Pot(area_id=area.id, x=x, y=0, size=PotSize.M, created_at=DEFAULT_NOW - timedelta(days=10))
        session.add(pot)
        await session.flush()
        session.add(Plant(pot_id=pot.id, care_profile_id=profile.id, name="basil", stage=Stage.growing,
                          created_at=DEFAULT_NOW - timedelta(days=10)))
    await session.commit()


async def play_entry(client, set_weather, name: str, groups: dict, index: int) -> list[int]:
    """The log ids the entry answered with, which for a repeat are an earlier entry's. A group answers the pots it
    answered the first time, as the owner saw them."""
    match name:
        case "watered" | "soil_wet":
            r = await water(client, name)
        case "yesterday" | "three_days_ago":
            r = await water(client, on=YESTERDAY if name == "yesterday" else THREE_DAYS_AGO)
        case "shelter":
            quests = (await client.get("/api/today")).json()["quests"]
            protect = [q for q in quests if (q["kind"], q["pot_id"], q["status"]) == ("protect", 1, "open")]
            if not protect:
                return []
            r = await complete(client, protect[0]["id"], "done")
        case "group" | "group_yesterday":
            waters = [q for q in await todays_waters(client) if q["status"] == "open"]
            pot_ids = groups.setdefault(index, [q["pot_id"] for q in waters])
            on = {"on": YESTERDAY} if name == "group_yesterday" else {}
            quest_ids = [q["id"] for q in waters if q["pot_id"] in pot_ids]
            if not quest_ids:
                return []
            r = await client.post("/api/quests/water/answer-all", json={"quest_ids": quest_ids, **on})
            return [row["result"]["log_id"] for row in r.json()["answered"]]
        case "rain":
            set_weather(temp_min_f={1: 28.0}, precip_in={0: 0.8})
            current_cache.clear()
            await client.get("/api/today")
            return []
        case "sync":
            await client.get("/api/today")
            return []
    return [r.json()["log_id"]] if r.status_code == 200 else []


async def play(client, session, set_now, set_weather, run: Sequence[tuple[int, str]], groups: dict) -> dict:
    await fresh_garden(session, set_weather)
    set_now(DEFAULT_NOW)
    await client.get("/api/today")
    answered = {}
    for index, name in run:
        set_now(DEFAULT_NOW + timedelta(minutes=index + 1))
        answered[index] = await play_entry(client, set_weather, name, groups, index)
    set_now(UNDONE_AT)
    return answered


async def outcome(client, session) -> dict:
    """What an undo must put right: the pots' facts, the quests and their answers, the care log, and Today."""
    quests = list(await session.scalars(select(Quest).execution_options(populate_existing=True)))
    key = {quest.id: (quest.kind, quest.pot_id, quest.day) for quest in quests}
    logs = await session.execute(select(CareLog.action, CareLog.pot_id, CareLog.quest_id, CareLog.created_at))
    today = (await client.get("/api/today")).json()
    return {
        "pots": list(await session.execute(select(Pot.id, Pot.sheltered, Pot.interval_factor).order_by(Pot.id))),
        "quests": sorted(
            (q.kind, q.pot_id, q.day, q.status, q.answer, q.completed_at) for q in quests
        ),
        "logs": sorted((action, pot_id, key.get(quest_id, ()), at) for action, pot_id, quest_id, at in logs),
        "today": sorted((q["kind"], q["pot_id"], q["status"]) for q in today["quests"]),
        "next_water_on": [pot["next_water_on"] for area in today["areas"] for pot in area["pots"]],
        "answered": (await client.get("/api/wrap-up")).json()["answered"],
    }


async def undo_in_order(client, session, set_now, set_weather, run, order, groups) -> list[tuple[tuple, dict]]:
    """Each successful undo's remaining run and outcome. Every undo is tried; one that is refused must have shown
    no Undo in History, and one that goes through must have shown it. An entry that repeated an earlier one wrote
    nothing of its own, and goes with it."""
    answered = await play(client, session, set_now, set_weather, run, groups)
    logged = {
        index: [log_id for log_id in log_ids if all(log_id not in answered[earlier] for earlier in range(index))]
        for index, log_ids in answered.items()
    }
    remaining, seen, undone = list(run), [], set()
    for index in order:
        if not logged[index]:
            continue
        history = [
            entry for pot_id in (1, 2) for entry in (await client.get(f"/api/pots/{pot_id}/history")).json()
        ]
        offered = {entry["id"]: entry["can_undo"] for entry in history}
        r = await undo(client, *logged[index])
        assert all(offered[log_id] for log_id in logged[index]) is (r.status_code == 200), (run, order, index, r.text)
        if r.status_code == 200:
            undone.update(logged[index])
            remaining = [entry for entry in remaining if not answered[entry[0]] or not undone >= set(answered[entry[0]])]
            seen.append((tuple(remaining), await outcome(client, session)))
        wrap = (await client.get("/api/wrap-up")).json()
        assert await balance(session) == (wrap["coins_earned"], wrap["xp_earned"])
    return seen


# Every way a later entry can take over a Water quest, or must not: a back-dated watering after each kind of answer,
# two back-dated waterings either way round, a group and a single repeat, shelter beside a watering, rain or a Today
# sync between, and three entries in a chain. Each is undone in every order.
RUNS = [
    ("watered", "yesterday"),
    ("soil_wet", "three_days_ago"),
    ("yesterday", "three_days_ago"),
    ("three_days_ago", "yesterday"),
    ("group", "group_yesterday"),
    ("group_yesterday", "yesterday"),
    ("watered", "group_yesterday"),
    ("shelter", "yesterday"),
    ("yesterday", "shelter"),
    ("watered", "rain", "yesterday"),
    ("yesterday", "sync", "three_days_ago"),
    ("group", "sync", "three_days_ago"),
    ("soil_wet", "rain", "group_yesterday"),
    ("watered", "yesterday", "three_days_ago"),
    ("soil_wet", "three_days_ago", "yesterday"),
]
FRESH = {}


@pytest.mark.parametrize("run", [tuple(enumerate(names)) for names in RUNS], ids=lambda run: "-".join(name for _, name in run))
async def test_undoing_in_any_order_leaves_what_a_garden_without_those_entries_shows(
    client, session, set_now, set_weather, run
):
    answers, groups = [index for index, name in run if name in ENTRIES], {}
    seen = [
        result
        for order in permutations(answers)
        for result in await undo_in_order(client, session, set_now, set_weather, run, order, groups)
    ]

    for remaining, undone in seen:
        key = remaining, tuple((index, tuple(groups[index])) for index, _ in remaining if index in groups)
        if key not in FRESH:
            await play(client, session, set_now, set_weather, remaining, groups)
            FRESH[key] = await outcome(client, session)
        assert undone == FRESH[key], (run, remaining)
