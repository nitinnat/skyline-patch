import asyncio
import logging
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.models import CareLog, Garden, LogAction, Plant, Pot, Quest, QuestStatus, Stage
from app.quests import sync
from app.quests.rules import last_wet_on
from tests.conftest import DEFAULT_NOW, add_log

UNASKED = "Logged. No quest asked for this, so no coins this time."
MOIST = "Logged. The soil was probably still moist, so no coins this time."
SOIL_WET = "You found the soil still wet."


async def water(client, answer="watered", pot_id=1, **extra):
    return await client.post(f"/api/pots/{pot_id}/water", json={"answer": answer, **extra})


async def complete(client, quest_id, answer, **extra):
    return await client.post(f"/api/quests/{quest_id}/complete", json={"answer": answer, **extra})


async def open_quest(client, kind: str) -> dict:
    payload = (await client.get("/api/today")).json()
    return next(quest for quest in payload["quests"] if quest["kind"] == kind and quest["status"] == "open")


PROGRESS = ("coins", "xp_earned", "xp", "level", "level_xp", "next_level_xp", "leveled_up", "unlocked")


def action(log_id: int, earned: int, total: int, message: str, can_undo: bool = True) -> dict:
    return {"log_id": log_id, "can_undo": can_undo, "coins_earned": earned, "coins": total, "xp_earned": earned, "xp": total, "level": 1,
            "level_xp": total, "next_level_xp": 160, "leveled_up": False, "unlocked": [], "message": message}


async def coins(session) -> int:
    return await session.scalar(select(Garden.coins))


async def factor(session) -> float:
    return await session.scalar(select(Pot.interval_factor).where(Pot.id == 1))


async def logs(session) -> list[tuple]:
    rows = await session.execute(
        select(CareLog.action, CareLog.pot_id, CareLog.plant_id, CareLog.quest_id, CareLog.note).order_by(CareLog.id)
    )
    return [tuple(row) for row in rows]


def hold_until_both_loaded(monkeypatch) -> None:
    """Two requests each load their facts before either writes, so neither has seen the other's rows."""
    both_loaded = asyncio.Barrier(2)
    load_pot_facts = sync.load_pot_facts

    async def load_then_wait(*args):
        facts = await load_pot_facts(*args)
        await both_loaded.wait()
        return facts

    monkeypatch.setattr(sync, "load_pot_facts", load_then_wait)


def action_lines(caplog) -> list[str]:
    return [r.getMessage() for r in caplog.records if r.name in ("app.quests.actions", "app.garden.router")]


async def test_watered_on_quest_pays_once(client, session, plant):
    await client.get("/api/today")
    r = (await client.post("/api/pots/1/water", json={"answer": "watered"})).json()
    assert r["coins_earned"] == 10 and r["coins"] == 10 and r["message"] == "Nice work. +10 coins."
    assert r["log_id"] == 1 and await coins(session) == 10
    assert await logs(session) == [(LogAction.watered, 1, None, 1, None)]
    assert await factor(session) == 1.0


async def test_water_route_makes_todays_quests_itself(client, session, plant):
    r = (await water(client)).json()

    assert r == action(1, 10, 10, "Nice work. +10 coins.")
    assert await session.scalar(select(func.count()).select_from(Quest)) == 2


async def test_water_after_midnight_answers_todays_quest(client, session, plant, set_now):
    await client.get("/api/today")
    set_now(DEFAULT_NOW + timedelta(days=1))

    r = (await water(client)).json()

    assert r == action(1, 10, 10, "Nice work. +10 coins.")
    assert (await session.execute(select(Quest.day, Quest.status).order_by(Quest.id))).all() == [
        (date(2026, 1, 15), QuestStatus.expired),
        (date(2026, 1, 15), QuestStatus.expired),
        (date(2026, 1, 16), QuestStatus.done),
        (date(2026, 1, 16), QuestStatus.open),
    ]
    assert await session.scalar(select(CareLog.quest_id)) == 3


async def test_timestamps_come_from_the_injected_clock(client, session, plant, set_now):
    at = datetime(2026, 1, 15, 20, 30, 7, tzinfo=UTC)
    set_now(at)

    await water(client)
    look = await open_quest(client, "look_in")
    await complete(client, look["id"], "looks_good")

    assert (await session.scalars(select(CareLog.created_at))).all() == [at, at]
    closed = await session.execute(select(Quest.status, Quest.answer, Quest.completed_at).order_by(Quest.id))
    assert [tuple(row) for row in closed] == [
        (QuestStatus.done, "watered", at),
        (QuestStatus.done, "looks_good", at),
    ]


async def test_soil_wet_pays_and_lengthens(client, session, pot, plant):
    await client.get("/api/today")
    r = (await client.post("/api/pots/1/water", json={"answer": "soil_wet"})).json()
    assert r["coins_earned"] == 10 and r["message"] == "Good check. +10 coins. I'll wait longer next time."
    await session.refresh(pot)
    assert pot.interval_factor == pytest.approx(1.15)
    assert (await client.get("/api/today")).json()["areas"][0]["pots"][0]["rest_reason"] == SOIL_WET
    assert await logs(session) == [(LogAction.soil_wet, 1, None, 1, None)]


async def test_soil_wet_factor_stops_at_the_ceiling(client, session, pot, plant):
    pot.interval_factor = 1.9
    await session.commit()

    await water(client, "soil_wet")

    assert await factor(session) == 2.0


async def test_unprompted_watering_pays_nothing(client, session, plant, watered_yesterday):
    r = await water(client, note="looked dry")

    assert r.status_code == 200
    assert r.json() == action(2, 0, 0, UNASKED)
    assert await coins(session) == 0 and await factor(session) == 1.0
    assert (await logs(session))[1] == (LogAction.watered, 1, None, None, "looked dry")


async def test_watering_resting_pot_shows_note(client, session, pot, plant, soil_wet_today):
    r = (await water(client)).json()

    assert r["message"] == MOIST and r["coins_earned"] == 0 and r["coins"] == 0
    await session.refresh(pot)
    assert pot.interval_factor == 1.0
    assert [row[0] for row in await logs(session)] == [LogAction.soil_wet, LogAction.watered]


async def test_early_watering_shortens_interval(client, session, pot, plant, watered_two_days_ago):
    r = (await water(client)).json()

    assert r["message"] == UNASKED and r["coins_earned"] == 0
    await session.refresh(pot)
    assert pot.interval_factor == pytest.approx(0.9)


async def test_early_watering_factor_stops_at_the_floor(client, session, pot, plant, watered_two_days_ago):
    pot.interval_factor = 0.52
    plant.stage = Stage.dormant
    await session.commit()

    r = (await water(client)).json()

    assert r["message"] == UNASKED and await factor(session) == 0.5


async def test_second_watering_same_day_does_not_nudge(client, session, pot, plant, set_now):
    await water(client)
    set_now(DEFAULT_NOW + timedelta(minutes=1))

    r = (await water(client)).json()

    assert r == action(2, 0, 10, UNASKED)
    await session.refresh(pot)
    assert pot.interval_factor == 1.0
    assert await coins(session) == 10


async def test_soil_wet_without_a_quest_only_starts_the_rest(client, session, plant, watered_yesterday):
    r = (await water(client, "soil_wet")).json()

    assert r == action(2, 0, 0, "Logged.")
    assert await factor(session) == 1.0
    assert (await logs(session))[1] == (LogAction.soil_wet, 1, None, None, None)
    assert (await client.get("/api/today")).json()["areas"][0]["pots"][0]["rest_reason"] == SOIL_WET


async def test_double_water_tap_logs_once(client, session, plant, set_now):
    first = (await water(client)).json()
    set_now(DEFAULT_NOW + timedelta(seconds=2))

    second = await water(client)

    assert second.status_code == 200
    assert second.json() == action(first["log_id"], 0, 10, "Logged.")
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 1
    assert await coins(session) == 10


async def test_a_different_answer_within_the_window_is_still_a_duplicate(client, session, plant, set_now):
    first = (await water(client, "soil_wet")).json()
    set_now(DEFAULT_NOW + timedelta(seconds=10))

    second = (await water(client, "watered")).json()

    assert second == action(first["log_id"], 0, 10, "Logged.")
    assert await logs(session) == [(LogAction.soil_wet, 1, None, 1, None)]
    assert await factor(session) == pytest.approx(1.15)


async def test_a_tap_after_the_window_is_a_new_watering(client, session, plant, set_now):
    await water(client)
    set_now(DEFAULT_NOW + timedelta(seconds=11))

    second = (await water(client)).json()

    assert second == action(2, 0, 10, UNASKED)


async def test_another_pots_watering_is_not_a_duplicate(client, session, plant, other_pot):
    await client.post(f"/api/pots/{other_pot.id}/plants", json={"name": "mint", "stage": "growing"})
    await water(client)

    r = (await water(client, pot_id=other_pot.id)).json()

    assert r == action(2, 10, 20, "Nice work. +10 coins.")


async def test_two_taps_at_once_pay_and_log_once(client, session, plant, monkeypatch):
    await client.get("/api/today")
    hold_until_both_loaded(monkeypatch)

    async with asyncio.timeout(10):
        first, second = await asyncio.gather(water(client), water(client))

    assert first.status_code == second.status_code == 200
    assert sorted(r.json()["coins_earned"] for r in (first, second)) == [0, 10]
    assert first.json()["log_id"] == second.json()["log_id"]
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 1
    assert await coins(session) == 10 and await factor(session) == 1.0


async def test_two_unprompted_taps_at_once_nudge_once(client, session, plant, watered_two_days_ago, monkeypatch):
    await client.get("/api/today")
    hold_until_both_loaded(monkeypatch)

    async with asyncio.timeout(10):
        first, second = await asyncio.gather(water(client), water(client))

    assert sorted(r.json()["message"] for r in (first, second)) == ["Logged.", UNASKED]
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 2
    assert await factor(session) == pytest.approx(0.9) and await coins(session) == 0


async def test_water_unknown_pot(client, plant):
    r = await water(client, pot_id=99)

    assert r.status_code == 404 and r.json() == {"detail": "Pot not found."}


async def test_water_pot_without_a_live_plant(client, session, pot, plant):
    await client.get("/api/today")
    await client.delete(f"/api/plants/{plant.id}", params={"reason": "died"})

    r = await water(client)

    assert r.status_code == 409 and r.json() == {"detail": "This pot has no plant."}
    assert await logs(session) == [] and await coins(session) == 0


async def test_water_empty_pot(client, session, pot):
    r = await water(client)

    assert r.status_code == 409 and r.json() == {"detail": "This pot has no plant."}
    assert await logs(session) == []


async def test_water_needs_a_known_answer(client, session, plant):
    assert (await water(client, "done")).status_code == 422
    assert (await client.post("/api/pots/1/water", json={})).status_code == 422
    assert await logs(session) == [] and await coins(session) == 0


@pytest.mark.parametrize("note", ["a\x00b", "a\x07b"], ids=["NUL", "BEL"])
async def test_a_note_with_a_control_character_is_refused(client, session, plant, note):
    assert (await water(client, note=note)).status_code == 422
    assert await logs(session) == [] and await coins(session) == 0


async def test_completing_twice_pays_once(client, plant):
    q = next(q for q in (await client.get("/api/today")).json()["quests"] if q["kind"] == "look_in")
    await client.post(f"/api/quests/{q['id']}/complete", json={"answer": "looks_good"})
    r = await client.post(f"/api/quests/{q['id']}/complete", json={"answer": "looks_good"})
    assert r.status_code == 409 and r.json()["detail"] == "This quest is already closed."
    assert (await client.get("/api/today")).json()["garden"]["coins"] == 5


async def test_two_completions_at_once_pay_once(client, session, plant, monkeypatch):
    look = await open_quest(client, "look_in")
    hold_until_both_loaded(monkeypatch)

    async with asyncio.timeout(10):
        first, second = await asyncio.gather(
            complete(client, look["id"], "looks_good"), complete(client, look["id"], "something_off")
        )

    assert sorted(r.status_code for r in (first, second)) == [200, 409]
    assert await coins(session) == 5
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 1


async def test_two_quests_at_once_both_pay(client, session, plant, monkeypatch):
    look = await open_quest(client, "look_in")
    hold_until_both_loaded(monkeypatch)

    async with asyncio.timeout(10):
        watered, looked = await asyncio.gather(water(client), complete(client, look["id"], "looks_good"))

    assert (watered.json()["coins_earned"], looked.json()["coins_earned"]) == (10, 5)
    assert sorted([watered.json()["coins"], looked.json()["coins"]])[1] == 15
    assert sorted([watered.json()["xp"], looked.json()["xp"]])[1] == 15
    assert (await session.execute(select(Garden.coins, Garden.xp))).one() == (15, 15)


async def test_an_answer_that_crosses_a_level_names_what_it_unlocks_once(client, session, plant):
    await session.execute(update(Garden).values(xp=155))
    await session.commit()
    look = await open_quest(client, "look_in")

    looked = (await complete(client, look["id"], "looks_good")).json()
    watered = (await water(client)).json()

    assert {key: looked[key] for key in PROGRESS} == {
        "coins": 5, "xp_earned": 5, "xp": 160, "level": 2, "level_xp": 0, "next_level_xp": 243, "leveled_up": True,
        "unlocked": [
            "Signpost", "Barrel", "Mailbox", "Garden chair", "Watering-can stand", "Framed landscape", "Braided rug",
            "Reading armchair",
        ],
    }
    assert {key: watered[key] for key in PROGRESS} == {
        "coins": 15, "xp_earned": 10, "xp": 170, "level": 2, "level_xp": 10, "next_level_xp": 243, "leveled_up": False,
        "unlocked": [],
    }
    assert (await session.execute(select(Garden.coins, Garden.xp))).one() == (15, 170)


async def test_an_answer_without_a_quest_keeps_the_level(client, session, plant, watered_yesterday):
    await session.execute(update(Garden).values(xp=160))
    await session.commit()

    r = (await water(client)).json()

    assert {key: r[key] for key in PROGRESS} == {
        "coins": 0, "xp_earned": 0, "xp": 160, "level": 2, "level_xp": 0, "next_level_xp": 243, "leveled_up": False,
        "unlocked": [],
    }


async def test_protect_sets_sheltered(client, session, pot, plant, frosty_http):
    protect = await open_quest(client, "protect")

    r = await complete(client, protect["id"], "done")

    assert r.status_code == 200
    assert r.json() == action(1, 15, 15, "Nice work. +15 coins.")
    await session.refresh(pot)
    assert pot.sheltered is True
    assert await logs(session) == [(LogAction.sheltered, 1, None, protect["id"], None)]
    assert (await client.get("/api/today")).json()["areas"][0]["pots"][0]["sheltered"] is True


async def open_protects(client) -> list[dict]:
    quests = (await client.get("/api/today")).json()["quests"]
    return [quest for quest in quests if quest["kind"] == "protect" and quest["status"] == "open"]


async def test_sheltering_them_all_answers_each_protect_quest_for_its_usual_pay(client, session, tender_pots):
    protects = await open_protects(client)
    owed = sum(quest["reward_coins"] for quest in protects)

    r = (await client.post("/api/quests/protect/answer-all")).json()

    assert len(protects) == 3
    assert [(row["quest_id"], row["pot_id"]) for row in r["answered"]] == [(q["id"], q["pot_id"]) for q in protects]
    assert [row["result"]["coins_earned"] for row in r["answered"]] == [q["reward_coins"] for q in protects]
    assert {key: r[key] for key in PROGRESS} == {
        "coins": owed, "xp_earned": owed, "xp": owed, "level": 1, "level_xp": owed, "next_level_xp": 160,
        "leveled_up": False, "unlocked": [],
    }
    assert r["coins_earned"] == owed and r["message"] == f"Nice work. +{owed} coins."
    assert await coins(session) == owed
    assert sorted(await logs(session)) == sorted(
        (LogAction.sheltered, q["pot_id"], None, q["id"], None) for q in protects
    )
    assert list(await session.scalars(select(Pot.sheltered).order_by(Pot.id))) == [True, True, True]
    assert await open_protects(client) == []


async def test_sheltering_them_all_pays_what_answering_one_by_one_would(client, session, tender_pots):
    protects = await open_protects(client)
    await complete(client, protects[0]["id"], "done")
    one = await coins(session)

    r = (await client.post("/api/quests/protect/answer-all")).json()

    assert [row["quest_id"] for row in r["answered"]] == [q["id"] for q in protects[1:]]
    assert one + r["coins_earned"] == sum(q["reward_coins"] for q in protects) == await coins(session)


async def test_sheltering_them_all_again_answers_nothing_and_pays_nothing(client, session, tender_pots):
    first = (await client.post("/api/quests/protect/answer-all")).json()

    r = await client.post("/api/quests/protect/answer-all")

    assert r.status_code == 200
    assert r.json()["answered"] == [] and r.json()["coins_earned"] == 0 and r.json()["xp_earned"] == 0
    assert r.json()["coins"] == first["coins"] == await coins(session)
    assert r.json()["message"] == "Nothing left to shelter."
    assert len(await logs(session)) == 3


async def test_sheltering_them_all_leaves_other_quests_open(client, session, tender_pots):
    await client.post("/api/quests/protect/answer-all")

    quests = (await client.get("/api/today")).json()["quests"]

    assert {q["kind"] for q in quests if q["status"] == "open"} == {"water", "look_in"}


async def open_waters(client) -> list[dict]:
    quests = (await client.get("/api/today")).json()["quests"]
    return [quest for quest in quests if quest["kind"] == "water" and quest["status"] == "open"]


async def water_all(client, quests: list[dict]):
    return await client.post("/api/quests/water/answer-all", json={"quest_ids": [quest["id"] for quest in quests]})


async def test_watering_them_all_pays_what_each_watered_answer_would(client, session, tender_pots):
    waters = await open_waters(client)
    owed = sum(quest["reward_coins"] for quest in waters)

    r = (await water_all(client, waters)).json()

    assert len(waters) == 3
    assert [(row["quest_id"], row["pot_id"]) for row in r["answered"]] == [(q["id"], q["pot_id"]) for q in waters]
    assert [row["result"]["coins_earned"] for row in r["answered"]] == [q["reward_coins"] for q in waters]
    assert r["coins_earned"] == r["xp_earned"] == owed == await coins(session)
    assert r["message"] == f"Nice work. +{owed} coins."
    assert sorted(await logs(session)) == sorted((LogAction.watered, q["pot_id"], None, q["id"], None) for q in waters)
    assert list(await session.scalars(select(Pot.interval_factor))) == [1.0, 1.0, 1.0]
    assert list(await session.scalars(select(Pot.sheltered))) == [False, False, False]
    assert await open_waters(client) == []
    assert {q["kind"] for q in (await client.get("/api/today")).json()["quests"] if q["status"] == "open"} == {
        "protect", "look_in"
    }


async def test_watering_them_all_skips_a_pot_already_watered_on_its_own(client, session, tender_pots):
    waters = await open_waters(client)
    await water(client, pot_id=waters[1]["pot_id"])
    one = await coins(session)

    r = (await water_all(client, waters)).json()

    assert [row["quest_id"] for row in r["answered"]] == [waters[0]["id"], waters[2]["id"]]
    assert one + r["coins_earned"] == sum(q["reward_coins"] for q in waters) == await coins(session)
    assert len(await logs(session)) == 3


async def test_watering_them_all_again_answers_nothing_and_pays_nothing(client, session, tender_pots):
    waters = await open_waters(client)
    first = (await water_all(client, waters)).json()

    r = await water_all(client, waters)

    assert r.status_code == 200
    assert r.json()["answered"] == [] and r.json()["coins_earned"] == 0 and r.json()["xp_earned"] == 0
    assert r.json()["coins"] == first["coins"] == await coins(session)
    assert r.json()["message"] == "Nothing left to water."
    assert len(await logs(session)) == 3


async def test_watering_them_all_answers_only_the_garden_s_open_water_quests_it_was_given(client, session, tender_pots):
    waters = await open_waters(client)
    protect = await open_quest(client, "protect")

    r = (await water_all(client, [waters[0], protect, {"id": 999_999}])).json()

    assert [row["quest_id"] for row in r["answered"]] == [waters[0]["id"]]
    assert [q["id"] for q in await open_waters(client)] == [q["id"] for q in waters[1:]]
    assert (await open_quest(client, "protect"))["id"] == protect["id"]
    assert await coins(session) == waters[0]["reward_coins"]


@pytest.mark.parametrize(
    "body",
    [{}, {"quest_ids": []}, {"quest_ids": [0]}, {"quest_ids": [2**31]}, {"quest_ids": ["one"]},
     {"quest_ids": list(range(1, 202))}],
)
async def test_watering_them_all_refuses_a_malformed_list(client, session, tender_pots, body):
    r = await client.post("/api/quests/water/answer-all", json=body)

    assert r.status_code == 422
    assert await coins(session) == 0 and await logs(session) == []


@pytest.mark.parametrize(
    ("path", "body"),
    [("/api/pots/{}/water", {"answer": "watered"}), ("/api/quests/{}/complete", {"answer": "done"})],
)
@pytest.mark.parametrize("row_id", [0, 2**31])
async def test_an_id_outside_the_database_s_range_is_refused(client, session, pot, plant, path, body, row_id):
    r = await client.post(path.format(row_id), json=body)

    assert r.status_code == 422
    assert await coins(session) == 0 and await logs(session) == []


async def test_protect_on_a_pot_already_sheltered_by_hand_is_closed(client, session, pot, plant, frosty_http):
    protect = await open_quest(client, "protect")
    await client.patch(f"/api/pots/{pot.id}", json={"sheltered": True})

    r = await complete(client, protect["id"], "done")

    assert r.status_code == 409 and r.json() == {"detail": "This quest is already closed."}
    assert await coins(session) == 0 and await session.scalar(select(Pot.sheltered)) is True
    assert await logs(session) == [(LogAction.sheltered, 1, None, None, None)]


async def test_a_quest_withdrawn_in_the_same_request_cannot_be_completed(
    client, session, plant, set_now, set_weather
):
    set_weather(temp_min_f={1: 28.0})
    protect = await open_quest(client, "protect")
    set_weather()
    set_now(DEFAULT_NOW + timedelta(hours=4))

    r = await complete(client, protect["id"], "done")

    assert r.status_code == 409 and r.json() == {"detail": "This quest is already closed."}
    assert await coins(session) == 0 and await logs(session) == []
    assert await session.scalar(select(Pot.sheltered)) is False


async def test_bring_out_clears_sheltered(client, session, sheltered_pot, plant):
    bring_out = await open_quest(client, "bring_out")

    r = (await complete(client, bring_out["id"], "done")).json()

    assert r == action(2, 10, 10, "Nice work. +10 coins.")
    await session.refresh(sheltered_pot)
    assert sheltered_pot.sheltered is False
    assert (await logs(session))[1] == (LogAction.unsheltered, 1, None, bring_out["id"], None)


async def test_look_in_something_off(client, session, plant):
    look = await open_quest(client, "look_in")

    r = (await complete(client, look["id"], "something_off", note="yellow leaves")).json()

    assert r == action(1, 5, 5, "Thanks for looking. +5 coins. Your note is saved.")
    assert await logs(session) == [(LogAction.looked_off, 1, 1, look["id"], "yellow leaves")]
    await session.refresh(plant)
    assert plant.last_looked_on == date(2026, 1, 15)


@pytest.mark.parametrize("extra", [{}, {"note": None}, {"note": ""}], ids=["no note", "null note", "empty note"])
async def test_look_in_something_off_without_a_note_leads_to_looking_closer(client, session, plant, extra):
    look = await open_quest(client, "look_in")

    r = (await complete(client, look["id"], "something_off", **extra)).json()

    assert r["message"] == "Thanks for looking. +5 coins. Let's look closer."
    assert r["coins_earned"] == 5 and r["coins"] == 5


async def test_a_note_does_not_change_the_message_of_other_answers(client, session, plant):
    look = await open_quest(client, "look_in")

    r = (await complete(client, look["id"], "looks_good", note="new leaves")).json()

    assert r["message"] == "Nice work. +5 coins."


async def test_look_in_looks_good(client, session, plant):
    look = await open_quest(client, "look_in")

    r = (await complete(client, look["id"], "looks_good")).json()

    assert r == action(1, 5, 5, "Nice work. +5 coins.")
    assert await logs(session) == [(LogAction.looked_ok, 1, 1, look["id"], None)]


async def test_look_in_is_dated_in_the_garden_timezone(client, session, plant, set_now):
    set_now(datetime(2026, 1, 16, 5, 30, tzinfo=UTC))
    look = await open_quest(client, "look_in")

    await complete(client, look["id"], "looks_good")

    assert await session.scalar(select(Plant.last_looked_on)) == date(2026, 1, 15)


async def test_water_quest_rejected_on_complete_endpoint(client, session, plant):
    water_quest = await open_quest(client, "water")

    r = await complete(client, water_quest["id"], "done")

    assert r.status_code == 409 and r.json() == {"detail": "Answer water quests from the pot."}
    assert await coins(session) == 0 and await logs(session) == []
    assert await session.scalar(select(Quest.status).where(Quest.id == water_quest["id"])) == QuestStatus.open


async def test_wrong_answer_for_kind(client, session, plant, frosty_http):
    look = await open_quest(client, "look_in")
    protect = await open_quest(client, "protect")

    assert (await complete(client, look["id"], "done")).status_code == 422
    assert (await complete(client, protect["id"], "looks_good")).status_code == 422
    assert (await complete(client, protect["id"], "something_off")).status_code == 422
    assert (await complete(client, look["id"], "watered")).status_code == 422
    assert await coins(session) == 0 and await logs(session) == []
    assert await session.scalar(select(Pot.sheltered)) is False
    assert (await session.scalars(select(Quest.status))).all() == [QuestStatus.open] * 3


async def test_expired_quest_cannot_be_completed(client, session, plant, set_now):
    look = await open_quest(client, "look_in")
    set_now(DEFAULT_NOW + timedelta(days=1))

    r = await complete(client, look["id"], "looks_good")

    assert r.status_code == 409 and r.json() == {"detail": "This quest is already closed."}
    assert await coins(session) == 0 and await logs(session) == []
    assert await session.scalar(select(Plant.last_looked_on)) is None


async def test_quest_of_a_removed_plant_cannot_be_completed(client, session, plant):
    look = await open_quest(client, "look_in")
    await client.delete(f"/api/plants/{plant.id}", params={"reason": "removed"})

    r = await complete(client, look["id"], "looks_good")

    assert r.status_code == 409 and r.json() == {"detail": "This quest is already closed."}
    assert await coins(session) == 0


async def test_unknown_quest(client, plant):
    r = await complete(client, 99, "done")

    assert r.status_code == 404 and r.json() == {"detail": "Quest not found."}


async def test_manual_shelter_is_logged_without_coins(client, session, pot, plant, set_now):
    r = await client.patch(f"/api/pots/{pot.id}", json={"sheltered": True})

    assert r.status_code == 200 and r.json()["sheltered"] is True
    assert await logs(session) == [(LogAction.sheltered, 1, None, None, None)]
    assert await session.scalar(select(CareLog.created_at)) == DEFAULT_NOW
    assert await coins(session) == 0

    await client.patch(f"/api/pots/{pot.id}", json={"sheltered": True})
    await client.patch(f"/api/pots/{pot.id}", json={"size": "L"})
    assert len(await logs(session)) == 1

    set_now(DEFAULT_NOW + timedelta(hours=1))
    r = await client.patch(f"/api/pots/{pot.id}", json={"sheltered": False, "x": 2})
    assert r.json()["sheltered"] is False and r.json()["x"] == 2
    assert await logs(session) == [
        (LogAction.sheltered, 1, None, None, None),
        (LogAction.unsheltered, 1, None, None, None),
    ]
    stamps = await session.scalars(select(CareLog.created_at).order_by(CareLog.id))
    assert stamps.all() == [DEFAULT_NOW, DEFAULT_NOW + timedelta(hours=1)]
    assert await coins(session) == 0


async def test_unsheltering_a_pot_that_is_out_writes_nothing(client, session, pot):
    r = await client.patch(f"/api/pots/{pot.id}", json={"sheltered": False})

    assert r.status_code == 200 and await logs(session) == []
    assert (await client.patch(f"/api/pots/{pot.id}", json={"sheltered": None})).status_code == 422


async def test_a_refused_move_logs_no_shelter(client, session, pot):
    r = await client.patch(f"/api/pots/{pot.id}", json={"sheltered": True, "x": 10})

    assert r.status_code == 409 and await logs(session) == []
    assert await session.scalar(select(Pot.sheltered)) is False


async def test_stage_change_logged(client, session, plant):
    r = await client.patch(f"/api/plants/{plant.id}", json={"stage": "dormant"})

    assert r.status_code == 200 and r.json()["stage"] == "dormant"
    assert await logs(session) == [(LogAction.stage_changed, 1, 1, None, "dormant")]
    assert await session.scalar(select(CareLog.created_at)) == DEFAULT_NOW
    assert await coins(session) == 0

    await client.patch(f"/api/plants/{plant.id}", json={"stage": "dormant"})
    await client.patch(f"/api/plants/{plant.id}", json={"name": "sweet basil"})
    assert len(await logs(session)) == 1
    assert (await client.patch(f"/api/plants/{plant.id}", json={"stage": "wilting"})).status_code == 422
    assert (await client.patch(f"/api/plants/{plant.id}", json={"stage": None})).status_code == 422


async def test_history_newest_first(client, plant, set_now):
    await water(client)
    set_now(DEFAULT_NOW + timedelta(hours=1))
    look = await open_quest(client, "look_in")
    await complete(client, look["id"], "something_off", note="yellow leaves")
    set_now(DEFAULT_NOW + timedelta(hours=2))
    await client.patch("/api/pots/1", json={"sheltered": True})

    r = await client.get("/api/pots/1/history")

    assert r.status_code == 200
    assert r.json() == [
        {"id": 3, "action": "sheltered", "note": None, "photo_url": None, "plant_name": None, "count": None,
         "countable": False, "created_at": "2026-01-15T20:00:00Z", "can_undo": False},
        {"id": 2, "action": "looked_off", "note": "yellow leaves", "photo_url": None, "plant_name": "basil", "count": None,
         "countable": False, "created_at": "2026-01-15T19:00:00Z", "can_undo": True},
        {"id": 1, "action": "watered", "note": None, "photo_url": None, "plant_name": None, "count": None,
         "countable": False, "created_at": "2026-01-15T18:00:00Z", "can_undo": True},
    ]


async def test_history_keeps_a_removed_plants_name(client, plant):
    await client.patch(f"/api/plants/{plant.id}", json={"stage": "blooming"})
    await client.delete(f"/api/plants/{plant.id}", params={"reason": "died"})

    entry, = (await client.get("/api/pots/1/history")).json()

    assert (entry["action"], entry["note"], entry["plant_name"]) == ("grew", "blooming", "basil")


async def test_history_limit(client, session, pot, other_pot):
    for minutes in range(25):
        session.add(CareLog(garden_id=1, pot_id=pot.id, action=LogAction.watered,
                            created_at=DEFAULT_NOW - timedelta(minutes=minutes)))
    await session.commit()
    await add_log(session, other_pot, LogAction.watered, timedelta(0))

    default = (await client.get("/api/pots/1/history")).json()
    assert [entry["id"] for entry in default] == list(range(1, 21))
    assert [entry["id"] for entry in (await client.get("/api/pots/1/history", params={"limit": 2})).json()] == [1, 2]
    assert len((await client.get("/api/pots/1/history", params={"limit": 100})).json()) == 25
    assert (await client.get("/api/pots/1/history", params={"limit": 101})).status_code == 422
    assert (await client.get("/api/pots/1/history", params={"limit": 0})).status_code == 422
    assert [entry["id"] for entry in (await client.get(f"/api/pots/{other_pot.id}/history")).json()] == [26]
    assert (await client.get("/api/pots/99/history")).status_code == 404


async def test_history_orders_same_instant_rows_by_id(client, session, pot):
    for action in (LogAction.sheltered, LogAction.unsheltered):
        await add_log(session, pot, action, timedelta(0))

    history = (await client.get("/api/pots/1/history")).json()

    assert [entry["action"] for entry in history] == ["unsheltered", "sheltered"]


async def test_each_action_logs_one_line(client, session, pot, plant, set_now, caplog, frosty_http):
    caplog.set_level(logging.INFO, logger="app")

    await water(client, "soil_wet")
    set_now(DEFAULT_NOW + timedelta(seconds=3))
    await water(client)
    set_now(DEFAULT_NOW + timedelta(minutes=1))
    await water(client)
    await complete(client, (await open_quest(client, "look_in"))["id"], "looks_good")
    await complete(client, (await open_quest(client, "protect"))["id"], "done")
    await client.patch("/api/pots/1", json={"sheltered": False})
    await client.patch("/api/plants/1", json={"stage": "blooming"})

    assert action_lines(caplog) == [
        "[water] pot=1 answer=soil_wet on=2026-01-15 quest=1 coins=10 xp=10 level=1 factor=1.15",
        "[water] pot=1 answer=watered duplicate_of=1",
        "[water] pot=1 answer=watered on=2026-01-15 quest=None coins=0 xp=0 level=1 factor=1.15",
        "[complete] quest=3 kind=look_in answer=looks_good pot=1 plant=1 coins=5 xp=5 level=1",
        "[complete] quest=2 kind=protect answer=done pot=1 plant=1 coins=15 xp=15 level=1",
        "[shelter] pot=1 action=unsheltered",
        "[stage] plant=1 stage=blooming grew=True milestone=first_flower",
    ]
    assert all(r.levelno == logging.INFO for r in caplog.records if r.name == "app.quests.actions")


async def test_a_refused_action_changes_nothing(client, session, pot, plant):
    await client.get("/api/today")
    await session.execute(update(Quest).values(status=QuestStatus.done))
    await session.commit()

    assert (await complete(client, 1, "done")).status_code == 409
    assert (await complete(client, 2, "looks_good")).status_code == 409
    assert await coins(session) == 0 and await logs(session) == []


async def notice(client, plant, symptom="drooping"):
    r = await client.post(f"/api/plants/{plant.id}/symptoms", json={"symptom": symptom})
    assert r.status_code == 200, r.text
    return r.json()


async def todays_look_in(client) -> dict:
    return next(q for q in (await client.get("/api/today")).json()["quests"] if q["kind"] == "look_in")


async def test_a_look_closer_is_checked_back_on_three_days_later(client, session, plant, set_now):
    await complete(client, (await open_quest(client, "look_in"))["id"], "something_off")
    await notice(client, plant, "yellow_leaves")
    for day in (1, 2):
        set_now(DEFAULT_NOW + timedelta(days=day))
        assert (await todays_look_in(client))["check_back"] is False

    set_now(DEFAULT_NOW + timedelta(days=3))
    look = await todays_look_in(client)

    assert look["check_back"] is True and look["title"] == "Check back on the basil"
    assert look["reason"] == "Is the basil perking up? A few days ago you noticed yellow leaves."
    assert look["reward_coins"] == 5


@pytest.mark.parametrize(
    ("answer", "logged", "message"),
    [
        ("better", LogAction.looked_better, "Lovely, glad it's perking up. +5 coins."),
        ("same", LogAction.looked_same, "Thanks for checking. +5 coins. Let's look closer."),
        ("worse", LogAction.looked_worse, "Thanks for checking. +5 coins. Let's look closer."),
    ],
)
async def test_every_check_back_answer_pays_the_same(client, session, plant, set_now, answer, logged, message):
    await notice(client, plant)
    set_now(DEFAULT_NOW + timedelta(days=3))
    look = await todays_look_in(client)

    r = (await complete(client, look["id"], answer)).json()

    assert r == action(2, 5, 5, message)
    assert (await logs(session))[-1] == (logged, 1, 1, look["id"], None)


async def test_a_check_back_closes_the_thread(client, session, plant, set_now):
    await notice(client, plant)
    set_now(DEFAULT_NOW + timedelta(days=3))
    await complete(client, (await todays_look_in(client))["id"], "same")
    set_now(DEFAULT_NOW + timedelta(days=4))

    assert (await todays_look_in(client))["check_back"] is False


async def test_an_unanswered_check_back_asks_again_the_next_day_without_penalty(client, session, plant, set_now):
    await notice(client, plant)
    set_now(DEFAULT_NOW + timedelta(days=3))
    await todays_look_in(client)
    set_now(DEFAULT_NOW + timedelta(days=4))

    assert (await todays_look_in(client))["check_back"] is True
    assert await coins(session) == 0


async def test_check_back_and_look_in_answers_do_not_mix(client, session, plant, set_now):
    assert (await complete(client, (await todays_look_in(client))["id"], "better")).status_code == 422
    await notice(client, plant)
    set_now(DEFAULT_NOW + timedelta(days=3))
    look = await todays_look_in(client)

    assert (await complete(client, look["id"], "looks_good")).status_code == 422
    assert (await complete(client, look["id"], "something_off")).status_code == 422
    assert await coins(session) == 0


TODAY = date(2026, 1, 15)


async def planted_days_ago(session, days: int) -> None:
    await session.execute(update(Plant).values(created_at=DEFAULT_NOW - timedelta(days=days)))
    await session.commit()


async def last_watered_on(session, garden) -> date | None:
    return (await sync.load_pot_facts(session, garden, TODAY, {}, growth=False))[0].last_watered_on


async def next_water_on(client) -> date:
    return date.fromisoformat((await client.get("/api/today")).json()["areas"][0]["pots"][0]["next_water_on"])


async def test_a_watering_logged_for_an_earlier_day_counts_from_that_day(client, session, garden, plant):
    await planted_days_ago(session, 10)

    await water(client, on="2026-01-13")
    two_days_ago = await next_water_on(client)
    assert await last_watered_on(session, garden) == date(2026, 1, 13)

    await water(client, on="2026-01-14")

    facts = (await sync.load_pot_facts(session, garden, TODAY, {}, growth=False))[0]
    assert last_wet_on(facts, {}, TODAY) == date(2026, 1, 14)
    assert await next_water_on(client) == two_days_ago + timedelta(days=1)
    history = (await client.get("/api/pots/1/history")).json()
    assert [row["id"] for row in history] == [2, 1]
    journal = (await client.get("/api/plants/1/journal")).json()
    assert journal["waterings"] == ["2026-01-14", "2026-01-13"]


async def test_an_earlier_day_is_the_garden_s_day_not_the_server_s(client, session, garden, plant, set_now):
    await planted_days_ago(session, 10)
    set_now(datetime(2026, 1, 16, 3, 0, tzinfo=UTC))

    assert (await water(client, on="2026-01-16")).status_code == 422
    assert (await water(client, on="2026-01-14")).status_code == 200

    assert await session.scalar(select(CareLog.created_at)) == datetime(2026, 1, 15, 5, 59, 59, 999999, tzinfo=UTC)
    assert await last_watered_on(session, garden) == date(2026, 1, 14)


async def test_an_earlier_watering_answers_today_s_quest_and_pays_it_once(client, session, plant):
    await planted_days_ago(session, 10)
    await client.get("/api/today")

    first = (await water(client, on="2026-01-14")).json()
    today = (await client.get("/api/today")).json()
    assert today["areas"][0]["pots"][0]["rest_reason"] == "Watered recently."
    assert any(q["kind"] == "water" and q["status"] == "done" for q in today["quests"])
    again = (await water(client, on="2026-01-14")).json()
    other = (await water(client, on="2026-01-12")).json()

    assert first == action(1, 10, 10, "Nice work. +10 coins.")
    assert again == action(1, 0, 10, "Logged.")
    assert other == action(2, 0, 10, "Logged as watered on Monday.")
    assert await coins(session) == 10
    assert await logs(session) == [(LogAction.watered, 1, None, 1, None), (LogAction.watered, 1, None, None, None)]
    assert await factor(session) == 1.0


async def test_an_unasked_watering_for_an_earlier_day_pays_nothing_and_says_the_day(client, session, plant):
    await planted_days_ago(session, 10)
    await water(client)

    r = (await water(client, on="2026-01-14")).json()

    assert r == action(2, 0, 10, "Logged as watered yesterday.")
    assert await factor(session) == 1.0


async def test_a_day_already_watered_is_not_logged_again(client, session, plant, watered_yesterday):
    await planted_days_ago(session, 10)

    r = (await water(client, on="2026-01-14")).json()
    tuesday = (await water(client, on="2026-01-13")).json()

    assert r == action(1, 0, 0, "Logged.", can_undo=False)
    assert tuesday == action(2, 0, 0, "Logged as watered on Tuesday.")
    assert await factor(session) == 1.0


async def test_no_day_logs_the_watering_now(client, session, garden, plant):
    await water(client)

    assert await session.scalar(select(CareLog.created_at)) == DEFAULT_NOW
    assert await last_watered_on(session, garden) == TODAY


@pytest.mark.parametrize(
    "extra",
    [
        {"on": "2026-01-16"},
        {"on": "2026-01-08"},
        {"on": "2026-01-09"},
        {"on": "2026-01-14T00:00:00"},
        {"on": "2026-01-14T00:00:00Z"},
        {"on": 1768348800},
        {"on": "yesterday"},
        {"answer": "soil_wet", "on": "2026-01-14"},
    ],
)
async def test_a_watering_for_a_day_out_of_range_is_refused(client, session, plant, extra):
    await planted_days_ago(session, 5)

    r = await water(client, **{"answer": "watered", **extra})

    assert r.status_code == 422
    assert await coins(session) == 0 and await logs(session) == []


async def test_six_days_back_is_the_furthest(client, session, garden, plant):
    await planted_days_ago(session, 10)

    assert (await water(client, on="2026-01-09")).status_code == 200
    assert await last_watered_on(session, garden) == date(2026, 1, 9)


async def test_a_watering_before_the_plant_was_added_is_refused(client, session, plant):
    await planted_days_ago(session, 1)

    assert (await water(client, on="2026-01-13")).status_code == 422
    assert (await water(client, on="2026-01-14")).status_code == 200


async def test_today_gives_each_pot_the_day_its_first_plant_was_added(client, session, plant):
    await planted_days_ago(session, 1)

    assert (await client.get("/api/today")).json()["areas"][0]["pots"][0]["planted_on"] == "2026-01-14"


async def test_watering_them_all_on_an_earlier_day_logs_each_on_that_day(client, session, garden, tender_pots):
    await planted_days_ago(session, 10)
    waters = await open_waters(client)

    r = await client.post("/api/quests/water/answer-all", json={"quest_ids": [q["id"] for q in waters], "on": "2026-01-14"})

    assert r.json()["coins_earned"] == sum(q["reward_coins"] for q in waters) == await coins(session)
    facts = await sync.load_pot_facts(session, garden, TODAY, {}, growth=False)
    assert [pot.last_watered_on for pot in facts] == [date(2026, 1, 14)] * 3


@pytest.mark.parametrize(("planted", "on", "status"), [(10, "2026-01-08", 422), (1, "2026-01-13", 422), (1, "2026-01-14", 200)])
async def test_watering_them_all_refuses_a_day_out_of_range(client, session, tender_pots, planted, on, status):
    await planted_days_ago(session, planted)
    waters = await open_waters(client)

    r = await client.post("/api/quests/water/answer-all", json={"quest_ids": [q["id"] for q in waters], "on": on})

    assert r.status_code == status
    assert (await coins(session) > 0) == (status == 200)
