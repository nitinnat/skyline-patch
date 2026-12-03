import asyncio
import logging
import re
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.models import CareLog, Garden, LogAction, Plant, Pot, Quest, QuestStatus, Stage
from app.quests import sync
from tests.conftest import DEFAULT_NOW, add_log

PNG = b"\x89PNG\r\n\x1a\n" + bytes(32)
JPEG = b"\xff\xd8\xff\xe0" + bytes(32)
WEBP = b"RIFF" + (36).to_bytes(4, "little") + b"WEBP" + bytes(28)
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


async def upload(client, log_id, name: str, body: bytes, content_type: str):
    return await client.post(f"/api/care-log/{log_id}/photo", files={"file": (name, body, content_type)})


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

    assert r == {"log_id": 1, "coins_earned": 10, "coins": 10, "message": "Nice work. +10 coins."}
    assert await session.scalar(select(func.count()).select_from(Quest)) == 2


async def test_water_after_midnight_answers_todays_quest(client, session, plant, set_now):
    await client.get("/api/today")
    set_now(DEFAULT_NOW + timedelta(days=1))

    r = (await water(client)).json()

    assert r == {"log_id": 1, "coins_earned": 10, "coins": 10, "message": "Nice work. +10 coins."}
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
    assert r.json() == {"log_id": 2, "coins_earned": 0, "coins": 0, "message": UNASKED}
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

    assert r == {"log_id": 2, "coins_earned": 0, "coins": 10, "message": UNASKED}
    await session.refresh(pot)
    assert pot.interval_factor == 1.0
    assert await coins(session) == 10


async def test_soil_wet_without_a_quest_only_starts_the_rest(client, session, plant, watered_yesterday):
    r = (await water(client, "soil_wet")).json()

    assert r == {"log_id": 2, "coins_earned": 0, "coins": 0, "message": "Logged."}
    assert await factor(session) == 1.0
    assert (await logs(session))[1] == (LogAction.soil_wet, 1, None, None, None)
    assert (await client.get("/api/today")).json()["areas"][0]["pots"][0]["rest_reason"] == SOIL_WET


async def test_double_water_tap_logs_once(client, session, plant, set_now):
    first = (await water(client)).json()
    set_now(DEFAULT_NOW + timedelta(seconds=2))

    second = await water(client)

    assert second.status_code == 200
    assert second.json() == {"log_id": first["log_id"], "coins_earned": 0, "coins": 10, "message": "Logged."}
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 1
    assert await coins(session) == 10


async def test_a_different_answer_within_the_window_is_still_a_duplicate(client, session, plant, set_now):
    first = (await water(client, "soil_wet")).json()
    set_now(DEFAULT_NOW + timedelta(seconds=10))

    second = (await water(client, "watered")).json()

    assert second == {"log_id": first["log_id"], "coins_earned": 0, "coins": 10, "message": "Logged."}
    assert await logs(session) == [(LogAction.soil_wet, 1, None, 1, None)]
    assert await factor(session) == pytest.approx(1.15)


async def test_a_tap_after_the_window_is_a_new_watering(client, session, plant, set_now):
    await water(client)
    set_now(DEFAULT_NOW + timedelta(seconds=11))

    second = (await water(client)).json()

    assert second == {"log_id": 2, "coins_earned": 0, "coins": 10, "message": UNASKED}


async def test_another_pots_watering_is_not_a_duplicate(client, session, plant, other_pot):
    await client.post(f"/api/pots/{other_pot.id}/plants", json={"name": "mint", "stage": "growing"})
    await water(client)

    r = (await water(client, pot_id=other_pot.id)).json()

    assert r == {"log_id": 2, "coins_earned": 10, "coins": 20, "message": "Nice work. +10 coins."}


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
    assert await coins(session) == 15


async def test_protect_sets_sheltered(client, session, pot, plant, frosty_http):
    protect = await open_quest(client, "protect")

    r = await complete(client, protect["id"], "done")

    assert r.status_code == 200
    assert r.json() == {"log_id": 1, "coins_earned": 15, "coins": 15, "message": "Nice work. +15 coins."}
    await session.refresh(pot)
    assert pot.sheltered is True
    assert await logs(session) == [(LogAction.sheltered, 1, None, protect["id"], None)]
    assert (await client.get("/api/today")).json()["areas"][0]["pots"][0]["sheltered"] is True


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

    assert r == {"log_id": 2, "coins_earned": 10, "coins": 10, "message": "Nice work. +10 coins."}
    await session.refresh(sheltered_pot)
    assert sheltered_pot.sheltered is False
    assert (await logs(session))[1] == (LogAction.unsheltered, 1, None, bring_out["id"], None)


async def test_look_in_something_off(client, session, plant):
    look = await open_quest(client, "look_in")

    r = (await complete(client, look["id"], "something_off", note="yellow leaves")).json()

    assert r == {
        "log_id": 1,
        "coins_earned": 5,
        "coins": 5,
        "message": "Thanks for looking. +5 coins. Your note is saved.",
    }
    assert await logs(session) == [(LogAction.looked_off, 1, 1, look["id"], "yellow leaves")]
    await session.refresh(plant)
    assert plant.last_looked_on == date(2026, 1, 15)


@pytest.mark.parametrize("extra", [{}, {"note": None}, {"note": ""}], ids=["no note", "null note", "empty note"])
async def test_look_in_something_off_without_a_note_asks_for_one(client, session, plant, extra):
    look = await open_quest(client, "look_in")

    r = (await complete(client, look["id"], "something_off", **extra)).json()

    assert r["message"] == "Thanks for looking. +5 coins. Add a note or photo so you remember what you saw."
    assert r["coins_earned"] == 5 and r["coins"] == 5


async def test_a_note_does_not_change_the_message_of_other_answers(client, session, plant):
    look = await open_quest(client, "look_in")

    r = (await complete(client, look["id"], "looks_good", note="new leaves")).json()

    assert r["message"] == "Nice work. +5 coins."


async def test_look_in_looks_good(client, session, plant):
    look = await open_quest(client, "look_in")

    r = (await complete(client, look["id"], "looks_good")).json()

    assert r == {"log_id": 1, "coins_earned": 5, "coins": 5, "message": "Nice work. +5 coins."}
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

    assert r.status_code == 422 and await logs(session) == []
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


async def test_photo_attaches_to_log(client, plant, media_dir):
    log_id = (await water(client)).json()["log_id"]

    assert (await upload(client, log_id, "notes.txt", b"just some text", "text/plain")).status_code == 415
    assert (await upload(client, log_id, "big.png", PNG + bytes(11 * 1024 * 1024), "image/png")).status_code == 413
    assert list(media_dir.iterdir()) == []
    assert (await client.get("/api/pots/1/history")).json()[0]["photo_url"] is None

    r = await upload(client, log_id, "leaf.png", PNG, "image/png")

    assert r.status_code == 200
    url = r.json()["photo_url"]
    assert url.startswith("/media/") and re.fullmatch(r"/media/[0-9a-f]{32}\.png", url)
    assert [path.name for path in media_dir.iterdir()] == [url.removeprefix("/media/")]
    served = await client.get(url)
    assert served.content == PNG and served.headers["content-type"] == "image/png"
    assert (await client.get("/api/pots/1/history")).json()[0]["photo_url"] == url


@pytest.mark.parametrize(
    ("body", "content_type", "extension"),
    [(JPEG, "image/jpeg", "jpg"), (PNG, "image/png", "png"), (WEBP, "image/webp", "webp")],
    ids=["jpeg", "png", "webp"],
)
async def test_photo_extension_follows_the_format(client, plant, media_dir, body, content_type, extension):
    log_id = (await water(client)).json()["log_id"]

    r = await upload(client, log_id, "../../etc/passwd.exe", body, content_type)

    assert re.fullmatch(rf"/media/[0-9a-f]{{32}}\.{extension}", r.json()["photo_url"])
    assert (media_dir / r.json()["photo_url"].removeprefix("/media/")).read_bytes() == body


@pytest.mark.parametrize(
    ("body", "content_type"),
    [
        pytest.param(b"<html><script>alert(1)</script></html>", "image/png", id="text declared as an image"),
        pytest.param(PNG, "text/html", id="image declared as text"),
        pytest.param(b"GIF89a" + bytes(32), "image/gif", id="another image format"),
        pytest.param(b"RIFF" + bytes(4) + b"WAVE" + bytes(28), "image/webp", id="another riff file"),
        pytest.param(b"", "image/png", id="empty"),
    ],
)
async def test_photo_must_be_a_known_image(client, session, plant, media_dir, body, content_type):
    log_id = (await water(client)).json()["log_id"]

    r = await upload(client, log_id, "leaf.png", body, content_type)

    assert r.status_code == 415 and r.json() == {"detail": "Photos must be JPEG, PNG or WebP."}
    assert list(media_dir.iterdir()) == []
    assert await session.scalar(select(CareLog.photo_path)) is None


async def test_photo_at_the_size_limit_is_kept(client, plant, media_dir):
    log_id = (await water(client)).json()["log_id"]
    limit = 10 * 1024 * 1024

    r = await upload(client, log_id, "b.png", PNG + bytes(limit - len(PNG) + 1), "image/png")
    assert (await upload(client, log_id, "a.png", PNG + bytes(limit - len(PNG)), "image/png")).status_code == 200

    assert r.status_code == 413 and r.json() == {"detail": "Photos can be at most 10 MB."}
    assert [path.stat().st_size for path in media_dir.iterdir()] == [limit]


async def test_a_second_photo_is_refused_and_the_first_is_untouched(client, session, plant, media_dir):
    log_id = (await water(client)).json()["log_id"]
    first = (await upload(client, log_id, "a.png", PNG, "image/png")).json()["photo_url"]

    r = await upload(client, log_id, "b.jpg", JPEG, "image/jpeg")

    assert r.status_code == 409 and r.json() == {"detail": "This entry already has a photo."}
    assert await session.scalar(select(CareLog.photo_path)) == first.removeprefix("/media/")
    assert [(path.name, path.read_bytes()) for path in media_dir.iterdir()] == [(first.removeprefix("/media/"), PNG)]
    assert (await client.get(first)).content == PNG
    assert (await client.get("/api/pots/1/history")).json()[0]["photo_url"] == first


async def test_two_photos_at_once_keep_one(client, session, plant, media_dir):
    log_id = (await water(client)).json()["log_id"]

    async with asyncio.timeout(10):
        first, second = await asyncio.gather(
            upload(client, log_id, "a.png", PNG, "image/png"), upload(client, log_id, "b.jpg", JPEG, "image/jpeg")
        )

    assert sorted(r.status_code for r in (first, second)) == [200, 409]
    kept = next(r for r in (first, second) if r.status_code == 200).json()["photo_url"].removeprefix("/media/")
    assert await session.scalar(select(CareLog.photo_path)) == kept
    assert [path.name for path in media_dir.iterdir()] == [kept]


async def test_photo_for_unknown_log(client, plant, media_dir):
    r = await upload(client, 99, "leaf.png", PNG, "image/png")

    assert r.status_code == 404 and r.json() == {"detail": "Care log entry not found."}
    assert list(media_dir.iterdir()) == []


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
        {"id": 3, "action": "sheltered", "note": None, "photo_url": None, "plant_name": None,
         "created_at": "2026-01-15T20:00:00Z"},
        {"id": 2, "action": "looked_off", "note": "yellow leaves", "photo_url": None, "plant_name": "basil",
         "created_at": "2026-01-15T19:00:00Z"},
        {"id": 1, "action": "watered", "note": None, "photo_url": None, "plant_name": None,
         "created_at": "2026-01-15T18:00:00Z"},
    ]


async def test_history_keeps_a_removed_plants_name(client, plant):
    await client.patch(f"/api/plants/{plant.id}", json={"stage": "blooming"})
    await client.delete(f"/api/plants/{plant.id}", params={"reason": "died"})

    entry, = (await client.get("/api/pots/1/history")).json()

    assert (entry["action"], entry["note"], entry["plant_name"]) == ("stage_changed", "blooming", "basil")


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
        "[water] pot=1 answer=soil_wet quest=1 coins=10 factor=1.15",
        "[water] pot=1 answer=watered duplicate_of=1",
        "[water] pot=1 answer=watered quest=None coins=0 factor=1.15",
        "[complete] quest=3 kind=look_in answer=looks_good pot=1 plant=1 coins=5",
        "[complete] quest=2 kind=protect answer=done pot=1 plant=1 coins=15",
        "[shelter] pot=1 action=unsheltered",
        "[stage] plant=1 stage=blooming",
    ]
    assert all(r.levelno == logging.INFO for r in caplog.records if r.name == "app.quests.actions")


async def test_a_refused_action_changes_nothing(client, session, pot, plant):
    await client.get("/api/today")
    await session.execute(update(Quest).values(status=QuestStatus.done))
    await session.commit()

    assert (await complete(client, 1, "done")).status_code == 409
    assert (await complete(client, 2, "looks_good")).status_code == 409
    assert await coins(session) == 0 and await logs(session) == []
