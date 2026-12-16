import asyncio
import re
import logging
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.catalogue import get
from app.models import (
    Area, CareLog, CareProfile, Garden, LogAction, Plant, Pot, PotSize, Quest, QuestKind, QuestStatus, Stage, Sun,
    WeatherDay,
)
from app.quests import sync
from app.quests.router import headline
from app.quests.titles import places_apart, quest_title
from app.weather.client import DayWeather
from tests.conftest import DEFAULT_NOW, add_log
from tests.fakes import HERB_LOOK, OWNERS_PLANTS

D = date(2026, 1, 15)
TOMORROW = D + timedelta(days=1)
BASIL = {"id": 1, "name": "basil", "variety": None, "stage": "growing", "category": "leafy_herb", "profile_id": 1,
         "water_interval_days": 3.0, "min_temp_f": 40, "max_temp_f": 95, "max_wind_mph": 30, "scientific_name": None,
         "sources": [], "expected": None, "expected_footing": None, "harvest": None, "harvest_now": None, "harvest_ends": False,
         "harvest_months": None, "deciduous": False, "propagation": None,
         **HERB_LOOK}
WATER = {"id": 1, "kind": "water", "pot_id": 1, "plant_id": 1, "title": "Water the basil",
         "reason": "No watering logged yet. Check the soil first.", "reward_coins": 10, "status": "open",
         "paid": False, "check_back": False, "cause": None, "forecast": None}
LOOK_IN = {"id": 2, "kind": "look_in", "pot_id": 1, "plant_id": 1, "title": "Look in on the basil",
           "reason": "How does the basil look today?", "reward_coins": 5, "status": "open",
           "paid": False, "check_back": False, "cause": None, "forecast": None}
PROTECT = {"id": 2, "kind": "protect", "pot_id": 1, "plant_id": 1, "title": "Shelter the basil",
           "reason": "Low of 28°F coming, it suffers below 40°F.", "reward_coins": 15,
           "status": "open", "paid": False, "check_back": False, "cause": "cold", "forecast": "Low of 28°F coming"}
FROST = {"temp_min_f": {1: 28.0}}
NOON, FOUR, EIGHT = DEFAULT_NOW, DEFAULT_NOW + timedelta(hours=4), DEFAULT_NOW + timedelta(hours=8)


def wx(day: date, lo=50.0, hi=75.0, rain=0.0, gust=5.0) -> dict[date, DayWeather]:
    return {day: DayWeather(day, lo, hi, rain, gust)}


async def today(client) -> dict:
    response = await client.get("/api/today")
    assert response.status_code == 200
    return response.json()


def kinds(payload: dict) -> set[str]:
    return {quest["kind"] for quest in payload["quests"]}


async def statuses(session) -> list[tuple[date, QuestKind, QuestStatus]]:
    return [tuple(row) for row in await session.execute(select(Quest.day, Quest.kind, Quest.status).order_by(Quest.id))]


def sync_lines(caplog) -> list[str]:
    return [record.getMessage() for record in caplog.records if record.name == "app.quests.sync"]


def moved(caplog) -> list[str]:
    return [line.split("expired=0 ")[1] for line in sync_lines(caplog)]


async def quests_of(session, kind: QuestKind) -> list[tuple[int, QuestStatus]]:
    rows = await session.execute(select(Quest.id, Quest.status).where(Quest.kind == kind).order_by(Quest.id))
    return [tuple(row) for row in rows]


def hold_until_both_loaded(monkeypatch) -> None:
    both_loaded = asyncio.Barrier(2)
    load_pot_facts = sync.load_pot_facts

    async def load_then_wait(*args):
        facts = await load_pot_facts(*args)
        await both_loaded.wait()
        return facts

    monkeypatch.setattr(sync, "load_pot_facts", load_then_wait)


async def test_no_garden_is_404(client):
    response = await client.get("/api/today")

    assert response.status_code == 404 and response.json() == {"detail": "No garden yet."}


async def test_today_payload(client, plant):
    assert await today(client) == {
        "garden": {"name": "Test Garden", "coins": 0},
        "day": "2026-01-15",
        "headline": None,
        "weather": {"temp_min_f": 50.0, "temp_max_f": 75.0, "precip_in": 0.0, "wind_gust_mph": 5.0},
        "tonight_low_f": 50.0,
        "areas": [
            {
                "id": 1,
                "name": "Balcony",
                "width_ft": 10,
                "depth_ft": 3,
                "sun": "SE",
                "rain_reaches": True,
                "kind": "balcony",
                "room": None,
                "pots": [
                    {"id": 1, "x": 0, "y": 0, "w": 1, "h": 1, "size": "M", "sheltered": False, "rest_reason": None, "next_water_on": "2026-01-16", "planted_on": "2026-01-15", "last_fed_on": None, "plants": [BASIL]}
                ],
            }
        ],
        "quests": [WATER, LOOK_IN],
    }


async def test_today_creates_quests_once(client, session, plant):
    a = await today(client)
    b = await today(client)

    assert kinds(a) == {"water", "look_in"}
    assert [q["id"] for q in a["quests"]] == [q["id"] for q in b["quests"]]
    assert a["quests"][0]["title"] in {"Water the basil", "Look in on the basil"}
    assert await session.scalar(select(func.count()).select_from(Quest)) == 2


async def test_new_pot_gets_quest_same_day(client, plant, area):
    before = await today(client)
    await client.post(f"/api/areas/{area.id}/pots", json={"x": 1, "y": 0, "size": "S"})
    await client.post("/api/pots/2/plants", json={"name": "mint", "stage": "seedling"})

    after = await today(client)

    [*kept, new] = after["quests"]
    assert before["quests"] == kept == [WATER, LOOK_IN]
    assert new == {"id": new["id"], "kind": "water", "pot_id": 2, "plant_id": 2, "title": "Water the mint",
                   "reason": "No watering logged yet. Check the soil first.", "reward_coins": 10, "status": "open",
                   "paid": False, "check_back": False, "cause": None, "forecast": None}
    assert new["id"] > LOOK_IN["id"]


async def test_yesterdays_open_quests_expire(client, session, plant, set_now):
    await today(client)
    await session.execute(update(Quest).where(Quest.id == 2).values(status=QuestStatus.done))
    await session.commit()
    set_now(DEFAULT_NOW + timedelta(days=1))

    payload = await today(client)

    assert payload["day"] == "2026-01-16"
    assert payload["quests"] == [WATER | {"id": 3}, LOOK_IN | {"id": 4}]
    assert await statuses(session) == [
        (D, QuestKind.water, QuestStatus.expired),
        (D, QuestKind.look_in, QuestStatus.done),
        (TOMORROW, QuestKind.water, QuestStatus.open),
        (TOMORROW, QuestKind.look_in, QuestStatus.open),
    ]


async def test_day_follows_garden_timezone(client, plant, set_now):
    set_now(datetime(2026, 1, 16, 5, 30, tzinfo=UTC))
    assert (await today(client))["day"] == "2026-01-15"

    set_now(datetime(2026, 1, 16, 6, 30, tzinfo=UTC))
    assert (await today(client))["day"] == "2026-01-16"


async def test_long_absence_only_makes_todays_quests(client, session, plant, set_now):
    await today(client)
    set_now(DEFAULT_NOW + timedelta(days=21))

    payload = await today(client)

    assert payload["day"] == "2026-02-05" and kinds(payload) == {"water", "look_in"}
    assert await statuses(session) == [
        (D, QuestKind.water, QuestStatus.expired),
        (D, QuestKind.look_in, QuestStatus.expired),
        (date(2026, 2, 5), QuestKind.water, QuestStatus.open),
        (date(2026, 2, 5), QuestKind.look_in, QuestStatus.open),
    ]


async def test_today_loads_without_weather(client, plant, failing_http):
    payload = await today(client)

    assert payload["weather"] is None and payload["headline"] is None
    assert kinds(payload) == {"water", "look_in"}
    assert payload["areas"][0]["pots"][0]["rest_reason"] is None


async def test_rest_reason_in_payload(client, session, pot, plant):
    session.add(CareLog(garden_id=1, pot_id=pot.id, action=LogAction.soil_wet, created_at=DEFAULT_NOW))
    await session.commit()

    payload = await today(client)

    assert payload["areas"][0]["pots"][0]["rest_reason"] == "You found the soil still wet."
    assert kinds(payload) == {"look_in"}


async def test_next_water_reads_the_whole_stored_forecast(client, session, pot, plant, set_weather):
    set_weather(precip_in={2: 0.5})
    await add_log(session, pot, LogAction.watered, timedelta(hours=2))

    payload = await today(client)

    assert payload["areas"][0]["pots"][0]["next_water_on"] == "2026-01-20"
    assert kinds(payload) == {"look_in"}


async def test_headline_frost(client, plant, frosty_http):
    payload = await today(client)

    assert payload["headline"] == "Frost tomorrow night"
    assert payload["weather"]["temp_min_f"] == 50.0
    assert payload["quests"][1] == {
        "id": 2, "kind": "protect", "pot_id": 1, "plant_id": 1, "title": "Shelter the basil",
        "reason": "Low of 28°F coming, it suffers below 40°F.", "reward_coins": 15, "status": "open",
        "paid": False, "check_back": False, "cause": "cold", "forecast": "Low of 28°F coming",
    }
    assert kinds(payload) == {"water", "protect", "look_in"}


async def test_single_days_of_weather_can_be_overridden(client, plant, set_weather):
    set_weather(precip_in={0: 0.3}, temp_max_f={0: 96.0})

    payload = await today(client)

    assert payload["headline"] == "Rain today"
    assert payload["weather"] == {"temp_min_f": 50.0, "temp_max_f": 96.0, "precip_in": 0.3, "wind_gust_mph": 5.0}


async def test_removed_plants_hidden(client, session, plant):
    await today(client)
    await session.execute(update(Quest).where(Quest.id == 2).values(status=QuestStatus.done))
    await session.commit()
    await client.delete(f"/api/plants/{plant.id}", params={"reason": "died"})

    payload = await today(client)

    assert payload["quests"] == []
    assert payload["areas"][0]["pots"][0]["plants"] == []
    assert await statuses(session) == [
        (D, QuestKind.water, QuestStatus.expired),
        (D, QuestKind.look_in, QuestStatus.done),
    ]


async def test_garden_with_no_pots(client, garden):
    bare = await today(client)
    await client.post("/api/areas", json={"name": "Balcony", "width_ft": 10, "depth_ft": 3, "sun": "SE",
                                          "rain_reaches": True})
    with_area = await today(client)

    assert (bare["areas"], bare["quests"], bare["garden"]) == ([], [], {"name": "Test Garden", "coins": 0})
    assert bare["weather"] == {"temp_min_f": 50.0, "temp_max_f": 75.0, "precip_in": 0.0, "wind_gust_mph": 5.0}
    assert [area["pots"] for area in with_area["areas"]] == [[]] and with_area["quests"] == []


async def test_pot_with_no_plants(client, session, pot):
    payload = await today(client)

    assert payload["areas"][0]["pots"] == [
        {"id": 1, "x": 0, "y": 0, "w": 1, "h": 1, "size": "M", "sheltered": False, "rest_reason": None, "next_water_on": None, "planted_on": None, "last_fed_on": None, "plants": []}
    ]
    assert payload["quests"] == []
    assert await session.scalar(select(func.count()).select_from(Quest)) == 0


async def test_weather_cache_is_kept_when_no_quest_is_written(client, session, garden):
    await today(client)

    assert await session.scalar(select(func.count()).select_from(WeatherDay)) == 37


async def test_two_devices_at_once_make_one_set_of_quests(client, session, pot, monkeypatch):
    """Both requests hold their facts before either writes a quest, so the second insert meets the first one's
    uncommitted rows. The weather is cached first: a refresh would make the second request wait behind the first."""
    await today(client)
    await client.post(f"/api/pots/{pot.id}/plants", json={"name": "basil", "stage": "growing"})
    hold_until_both_loaded(monkeypatch)

    async with asyncio.timeout(10):
        first, second = await asyncio.gather(client.get("/api/today"), client.get("/api/today"))

    assert first.status_code == second.status_code == 200
    assert first.json()["quests"] == second.json()["quests"]
    assert [(q["kind"], q["pot_id"], q["status"]) for q in first.json()["quests"]] == [
        ("water", 1, "open"),
        ("look_in", 1, "open"),
    ]
    assert await session.scalar(select(func.count()).select_from(Quest)) == 2


async def test_a_protect_quest_is_withdrawn_when_its_reason_goes(client, session, plant, set_now, set_weather, caplog):
    caplog.set_level(logging.INFO, logger="app.quests.sync")
    set_weather(**FROST)
    morning = await today(client)
    set_weather()
    set_now(FOUR)

    afternoon = await today(client)

    assert morning["quests"] == [WATER, PROTECT, LOOK_IN | {"id": 3}]
    assert afternoon["quests"] == [WATER, LOOK_IN | {"id": 3}]
    assert await statuses(session) == [
        (D, QuestKind.water, QuestStatus.open),
        (D, QuestKind.protect, QuestStatus.expired),
        (D, QuestKind.look_in, QuestStatus.open),
    ]
    assert moved(caplog) == ["withdrawn=0 reopened=0", "withdrawn=1 reopened=0"]


async def test_an_open_protect_quest_quotes_the_latest_forecast(client, session, plant, set_now, set_weather):
    set_weather(**FROST)
    await today(client)
    set_weather(temp_min_f={1: 31.0})
    set_now(FOUR)

    afternoon = await today(client)

    assert afternoon["quests"] == [WATER, PROTECT | {"reason": "Low of 31°F coming, it suffers below 40°F.",
                                                        "forecast": "Low of 31°F coming"},
                                   LOOK_IN | {"id": 3}]
    assert await quests_of(session, QuestKind.protect) == [(2, QuestStatus.open)]


async def test_an_open_protect_quest_asked_before_causes_were_kept_gains_its_cause(client, session, plant, set_weather):
    set_weather(**FROST)
    await today(client)
    await session.execute(update(Quest).where(Quest.kind == QuestKind.protect).values(cause=None, forecast=None))
    await session.commit()

    assert (await today(client))["quests"] == [WATER, PROTECT, LOOK_IN | {"id": 3}]


async def test_an_open_water_quest_takes_the_rules_latest_wording(client, session, plant, set_now):
    await today(client)
    await session.execute(update(Quest).where(Quest.id == 1).values(reason="Wording from before an update."))
    await session.commit()
    set_now(FOUR)

    afternoon = await today(client)

    assert afternoon["quests"] == [WATER, LOOK_IN]
    assert await quests_of(session, QuestKind.water) == [(1, QuestStatus.open)]


async def test_a_withdrawn_protect_quest_reopens_when_the_frost_returns(
    client, session, plant, set_now, set_weather, caplog
):
    caplog.set_level(logging.INFO, logger="app.quests.sync")
    set_weather(**FROST)
    await today(client)
    set_weather()
    set_now(FOUR)
    await today(client)
    set_weather(**FROST)
    set_now(EIGHT)

    evening = await today(client)
    again = await today(client)
    paid = await client.post("/api/quests/2/complete", json={"answer": "done"})

    assert evening["quests"] == again["quests"] == [WATER, PROTECT, LOOK_IN | {"id": 3}]
    assert await quests_of(session, QuestKind.protect) == [(2, QuestStatus.done)]
    assert paid.json()["coins_earned"] == 15 and await session.scalar(select(Garden.coins)) == 15
    assert moved(caplog) == ["withdrawn=0 reopened=0", "withdrawn=1 reopened=0", "withdrawn=0 reopened=1"] + [
        "withdrawn=0 reopened=0"
    ] * 2


async def test_a_done_protect_quest_is_never_reopened_or_duplicated(client, session, plant, set_now, set_weather):
    set_weather(**FROST)
    await today(client)
    await client.post("/api/quests/2/complete", json={"answer": "done"})
    await client.patch("/api/pots/1", json={"sheltered": False})
    set_weather()
    set_now(FOUR)
    await today(client)
    set_weather(**FROST)
    set_now(EIGHT)

    evening = await today(client)

    assert evening["quests"] == [WATER, LOOK_IN | {"id": 3}, PROTECT | {"status": "done", "paid": True}]
    assert await quests_of(session, QuestKind.protect) == [(2, QuestStatus.done)]
    assert (await client.post("/api/quests/2/complete", json={"answer": "done"})).status_code == 409
    assert await session.scalar(select(Garden.coins)) == 15


async def test_a_pot_sheltered_by_hand_loses_its_open_protect_quest(client, session, plant, frosty_http):
    await today(client)
    await client.patch("/api/pots/1", json={"sheltered": True})

    inside = await today(client)
    await client.patch("/api/pots/1", json={"sheltered": False})
    out_again = await today(client)

    assert kinds(inside) == {"water", "look_in"}
    assert out_again["quests"] == [WATER, PROTECT, LOOK_IN | {"id": 3}]
    assert await quests_of(session, QuestKind.protect) == [(2, QuestStatus.open)]
    assert await session.scalar(select(Garden.coins)) == 0


async def test_a_bring_out_quest_is_withdrawn_when_frost_enters_the_forecast(
    client, session, sheltered_pot, plant, set_now, set_weather
):
    morning = await today(client)
    set_weather(**FROST)
    set_now(FOUR)

    afternoon = await today(client)
    set_weather()
    set_now(EIGHT)
    evening = await today(client)

    assert "bring_out" in kinds(morning) and kinds(afternoon) == kinds(morning) - {"bring_out"}
    assert await quests_of(session, QuestKind.protect) == []
    assert kinds(evening) == kinds(morning)
    assert await quests_of(session, QuestKind.bring_out) == [(morning["quests"][-2]["id"], QuestStatus.open)]


async def test_water_and_look_in_quests_are_never_withdrawn(client, session, pot, plant, other_pot):
    await client.post(f"/api/pots/{other_pot.id}/plants", json={"name": "mint", "stage": "growing"})
    before = await today(client)
    session.add(CareLog(garden_id=1, pot_id=pot.id, action=LogAction.soil_wet, created_at=DEFAULT_NOW))
    await session.execute(update(Plant).where(Plant.id == plant.id).values(last_looked_on=D))
    await session.commit()

    after = await today(client)

    assert after["areas"][0]["pots"][0]["rest_reason"] == "You found the soil still wet."
    assert after["quests"] == before["quests"]
    assert [(q["kind"], q["pot_id"]) for q in after["quests"]] == [("water", 1), ("water", 2), ("look_in", 1)]


async def test_a_quest_withdrawn_for_a_removed_plant_stays_closed(client, session, plant, frosty_http):
    await today(client)
    await client.post("/api/pots/1/plants", json={"name": "mint", "stage": "growing"})
    await client.delete(f"/api/plants/{plant.id}", params={"reason": "died"})

    await today(client)
    payload = await today(client)

    assert "protect" not in kinds(payload)
    assert await quests_of(session, QuestKind.protect) == [(2, QuestStatus.expired)]


async def test_a_quest_for_a_removed_plant_moves_to_the_plant_the_rules_pick_now(client, session, plant, frosty_http):
    await session.execute(update(CareProfile).values(min_temp_f=50))
    await session.commit()
    await client.post("/api/pots/1/plants", json={"name": "mystery cutting", "stage": "growing"})
    [before] = [q for q in (await today(client))["quests"] if q["kind"] == "protect"]
    assert before["plant_id"] == plant.id

    await client.delete(f"/api/plants/{plant.id}", params={"reason": "died"})
    [after] = [q for q in (await today(client))["quests"] if q["kind"] == "protect"]

    assert (after["id"], after["plant_id"], after["status"]) == (before["id"], 2, "open")
    assert after["title"] == "Shelter the mystery cutting"
    done = await client.post(f"/api/quests/{after['id']}/complete", json={"answer": "done"})
    assert done.json()["coins_earned"] == 15


async def test_look_in_moves_to_another_plant_when_its_plant_is_removed(client, session, plant, other_pot):
    await client.post(f"/api/pots/{other_pot.id}/plants", json={"name": "mint", "stage": "growing"})
    [before] = [q for q in (await today(client))["quests"] if q["kind"] == "look_in"]
    assert before["plant_id"] == plant.id

    await client.delete(f"/api/plants/{plant.id}", params={"reason": "removed"})
    [after] = [q for q in (await today(client))["quests"] if q["kind"] == "look_in"]

    assert (after["id"], after["pot_id"], after["plant_id"], after["status"]) == (before["id"], other_pot.id, 2, "open")


async def test_an_open_water_quest_still_pays_when_rain_is_forecast_later_the_same_day(
    client, session, pot, plant, set_now, set_weather
):
    session.add(CareLog(garden_id=1, pot_id=pot.id, action=LogAction.watered, created_at=DEFAULT_NOW - timedelta(days=3)))
    await session.commit()
    morning = await today(client)
    assert morning["areas"][0]["pots"][0]["rest_reason"] is None
    [water] = [q for q in morning["quests"] if q["kind"] == "water"]

    set_weather(precip_in={0: 0.5})
    set_now(DEFAULT_NOW + timedelta(hours=4))
    afternoon = await today(client)

    assert afternoon["areas"][0]["pots"][0]["rest_reason"] == "Rain is expected today."
    assert [q["status"] for q in afternoon["quests"] if q["id"] == water["id"]] == ["open"]
    paid = (await client.post(f"/api/pots/{pot.id}/water", json={"answer": "watered"})).json()
    assert (paid["coins_earned"], paid["message"]) == (10, "Nice work. +10 coins.")
    assert await session.scalar(select(Garden.coins)) == 10


async def test_yesterdays_protect_quest_is_not_reopened_by_todays_frost(client, session, plant, set_now, frosty_http):
    await today(client)
    set_now(DEFAULT_NOW + timedelta(days=1))

    await today(client)
    late = await client.post("/api/quests/2/complete", json={"answer": "done"})

    assert late.status_code == 409 and await session.scalar(select(Garden.coins)) == 0
    assert await quests_of(session, QuestKind.protect) == [(2, QuestStatus.expired), (5, QuestStatus.open)]


async def test_two_devices_at_once_withdraw_and_reopen_once(client, session, plant, frosty_http, monkeypatch, caplog):
    caplog.set_level(logging.INFO, logger="app.quests.sync")
    await today(client)
    hold_until_both_loaded(monkeypatch)
    await client.patch("/api/pots/1", json={"sheltered": True})

    async with asyncio.timeout(10):
        first, second = await asyncio.gather(client.get("/api/today"), client.get("/api/today"))

    assert first.status_code == second.status_code == 200
    assert kinds(first.json()) == kinds(second.json()) == {"water", "look_in"}
    assert await quests_of(session, QuestKind.protect) == [(2, QuestStatus.expired)]
    assert sorted(moved(caplog)[1:]) == ["withdrawn=0 reopened=0", "withdrawn=1 reopened=0"]

    caplog.clear()
    await client.patch("/api/pots/1", json={"sheltered": False})

    async with asyncio.timeout(10):
        first, second = await asyncio.gather(client.get("/api/today"), client.get("/api/today"))

    assert first.json()["quests"] == second.json()["quests"] == [WATER, PROTECT, LOOK_IN | {"id": 3}]
    assert await quests_of(session, QuestKind.protect) == [(2, QuestStatus.open)]
    assert sorted(moved(caplog)) == ["withdrawn=0 reopened=0", "withdrawn=0 reopened=1"]


async def test_quests_are_ordered_open_first_then_by_id(client, session, plant, other_pot):
    await client.post(f"/api/pots/{other_pot.id}/plants", json={"name": "mint", "stage": "growing"})
    await today(client)
    await session.execute(update(Quest).where(Quest.id == 1).values(status=QuestStatus.done))
    await session.commit()

    payload = await today(client)

    assert [(q["id"], q["kind"], q["pot_id"], q["status"]) for q in payload["quests"]] == [
        (2, "water", 2, "open"),
        (3, "look_in", 1, "open"),
        (1, "water", 1, "done"),
    ]


async def test_each_sync_logs_one_line(client, plant, set_now, caplog):
    caplog.set_level(logging.INFO, logger="app.quests.sync")

    await today(client)
    await today(client)
    set_now(DEFAULT_NOW + timedelta(days=1))
    await today(client)

    assert sync_lines(caplog) == [
        "[sync_quests] garden=1 day=2026-01-15 weather_days=34 drafts=2 inserted=2 retargeted=0 expired=0 withdrawn=0 reopened=0",
        "[sync_quests] garden=1 day=2026-01-15 weather_days=34 drafts=2 inserted=0 retargeted=0 expired=0 withdrawn=0 reopened=0",
        "[sync_quests] garden=1 day=2026-01-16 weather_days=34 drafts=2 inserted=2 retargeted=0 expired=2 withdrawn=0 reopened=0",
    ]
    assert all(record.levelno == logging.INFO for record in caplog.records if record.name == "app.quests.sync")


def test_the_sync_line_is_let_through_and_request_urls_are_not():
    assert logging.getLogger("app.quests.sync").isEnabledFor(logging.INFO)
    assert any(type(handler) is logging.StreamHandler for handler in logging.getLogger().handlers)
    assert not logging.getLogger("httpx").isEnabledFor(logging.INFO)


@pytest.mark.parametrize(
    ("kind", "title"),
    [
        (QuestKind.water, "Water the fig"),
        (QuestKind.protect, "Shelter the fig"),
        (QuestKind.bring_out, "Bring the fig back out"),
        (QuestKind.look_in, "Look in on the fig"),
    ],
)
def test_quest_title(kind, title):
    assert quest_title(kind, "fig") == title


@pytest.mark.parametrize(
    ("kind", "check_back", "title"),
    [
        (QuestKind.water, False, "Water the Vegetable bed"),
        (QuestKind.protect, False, "Shelter the Vegetable bed"),
        (QuestKind.bring_out, False, "Bring the Vegetable bed back out"),
        (QuestKind.look_in, False, "Look in on the fig (Porch)"),
        (QuestKind.look_in, True, "Check back on the fig (Porch)"),
    ],
)
def test_a_bed_is_named_for_the_jobs_it_takes_as_one_and_a_plant_by_its_place(kind, check_back, title):
    assert quest_title(kind, "fig", check_back, "Vegetable bed", "Porch") == title


def test_only_plants_named_alike_in_different_places_are_told_apart():
    plants = [(1, "Tomato", "Balcony"), (2, "Tomato", "Greenhouse"), (3, "Basil", "Balcony"), (4, "Basil", "Balcony")]

    assert places_apart(plants) == {1: "Balcony", 2: "Greenhouse"}


async def test_two_plants_of_one_name_are_told_apart_by_their_area(client, session, garden, pot, plant):
    porch = Area(garden_id=garden.id, name="Porch", width_ft=4, depth_ft=4, sun=Sun.S, rain_reaches=True, sort_order=1)
    session.add(porch)
    await session.flush()
    far = Pot(area_id=porch.id, x=0, y=0, size=PotSize.M, created_at=DEFAULT_NOW)
    session.add(far)
    await session.flush()
    session.add(Plant(pot_id=far.id, care_profile_id=plant.care_profile_id, name="basil", stage=Stage.growing))
    await session.commit()

    titles = {(quest["pot_id"], quest["title"]) for quest in (await today(client))["quests"]}

    assert {(pot.id, "Water the basil (Balcony)"), (far.id, "Water the basil (Porch)")} <= titles
    assert all(title.endswith(f"({'Balcony' if pot_id == pot.id else 'Porch'})") for pot_id, title in titles)


@pytest.mark.parametrize(
    ("weather", "expected"),
    [
        pytest.param({}, None, id="no weather"),
        pytest.param(wx(D), None, id="mild"),
        pytest.param(wx(D, lo=32.0), "Frost tonight", id="freezing today"),
        pytest.param(wx(D, lo=32.0) | wx(TOMORROW, lo=28.0), "Frost tonight", id="freezing today and tomorrow"),
        pytest.param(wx(D) | wx(TOMORROW, lo=28.0), "Frost tomorrow night", id="freezing tomorrow"),
        pytest.param(wx(TOMORROW, lo=28.0), "Frost tomorrow night", id="freezing tomorrow, today unknown"),
        pytest.param(wx(D, lo=32.1), None, id="just above freezing"),
        pytest.param(wx(D) | wx(TOMORROW + timedelta(days=1), lo=10.0), None, id="freezing in two days"),
        pytest.param(wx(D, rain=0.25), "Rain today", id="rain"),
        pytest.param(wx(D, rain=0.24), None, id="drizzle"),
        pytest.param(wx(D) | wx(TOMORROW, rain=1.0), None, id="rain tomorrow"),
        pytest.param(wx(D, hi=95.0), "Heat today", id="heat"),
        pytest.param(wx(D, hi=94.9), None, id="warm"),
        pytest.param(wx(D, gust=30.0), "Windy today", id="wind"),
        pytest.param(wx(D, gust=29.9), None, id="breeze"),
        pytest.param(wx(D, lo=30.0, rain=1.0, hi=99.0, gust=40.0), "Frost tonight", id="frost comes first"),
        pytest.param(wx(D, rain=1.0, hi=99.0, gust=40.0), "Rain today", id="rain before heat"),
        pytest.param(wx(D, hi=99.0, gust=40.0), "Heat today", id="heat before wind"),
        pytest.param(wx(TOMORROW, rain=1.0, hi=99.0, gust=40.0), None, id="only tomorrow known"),
    ],
)
def test_headline(weather, expected):
    assert headline(weather, D) == expected


@pytest.mark.parametrize("key", OWNERS_PLANTS)
async def test_the_owners_real_plants_carry_an_expected_harvest(client, pot, key):
    response = await client.post(f"/api/pots/{pot.id}/plants", json={"catalogue_key": key, "stage": "growing"})
    assert response.status_code == 201

    [plant] = (await today(client))["areas"][0]["pots"][0]["plants"]

    # In a January at latitude 40 a date rests on guessed seasons, so it names a month at most or is held back.
    assert plant["expected_footing"] in ("times", "seasons", "stalled")
    assert (plant["expected"] is None) == (plant["expected_footing"] == "stalled")
    assert plant["expected"] is None or re.fullmatch(
        r"fruit through the year|((first )?fruit|picking time, until) around [A-Z][a-z]+( \d{1,2})?(,? \d{4})?",
        plant["expected"],
    )


async def test_a_catalogue_plant_carries_its_scientific_name_and_sources(client, pot):
    response = await client.post(f"/api/pots/{pot.id}/plants", json={"catalogue_key": "basil", "stage": "growing"})
    assert response.status_code == 201

    [plant] = (await today(client))["areas"][0]["pots"][0]["plants"]

    entry = get("basil")
    assert plant["scientific_name"] == "Ocimum basilicum"
    assert plant["sources"] == entry.growth.sources
    assert (plant["water_interval_days"], plant["min_temp_f"], plant["max_temp_f"], plant["max_wind_mph"]) == (
        entry.water_interval_days, entry.min_temp_f, entry.max_temp_f, entry.max_wind_mph
    )


async def test_a_plant_with_no_catalogue_timing_expects_nothing(client, plant):
    [found] = (await today(client))["areas"][0]["pots"][0]["plants"]

    assert found["expected"] is None
