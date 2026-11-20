import asyncio
import logging
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.models import CareLog, LogAction, Quest, QuestKind, QuestStatus, WeatherDay
from app.quests import sync
from app.quests.router import headline
from app.quests.titles import quest_title
from app.weather.client import DayWeather
from tests.conftest import DEFAULT_NOW

D = date(2026, 1, 15)
TOMORROW = D + timedelta(days=1)
BASIL = {"id": 1, "name": "basil", "variety": None, "stage": "growing", "category": "leafy_herb", "profile_id": 1,
         "needs_review": False}
WATER = {"id": 1, "kind": "water", "pot_id": 1, "plant_id": 1, "title": "Water the basil",
         "reason": "The basil is due for water. Check the soil first.", "reward_coins": 10, "status": "open"}
LOOK_IN = {"id": 2, "kind": "look_in", "pot_id": 1, "plant_id": 1, "title": "Look in on the basil",
           "reason": "How does the basil look today?", "reward_coins": 5, "status": "open"}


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


async def test_no_garden_is_404(client):
    response = await client.get("/api/today")

    assert response.status_code == 404 and response.json() == {"detail": "No garden yet."}


async def test_today_payload(client, plant):
    assert await today(client) == {
        "garden": {"name": "Test Garden", "coins": 0},
        "day": "2026-01-15",
        "headline": None,
        "weather": {"temp_min_f": 50.0, "temp_max_f": 75.0, "precip_in": 0.0, "wind_gust_mph": 5.0},
        "areas": [
            {
                "id": 1,
                "name": "Balcony",
                "width_ft": 10,
                "depth_ft": 3,
                "sun": "SE",
                "rain_reaches": True,
                "pots": [
                    {"id": 1, "x": 0, "y": 0, "size": "M", "sheltered": False, "rest_reason": None, "plants": [BASIL]}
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
                   "reason": "The mint is due for water. Check the soil first.", "reward_coins": 10, "status": "open"}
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


async def test_headline_frost(client, plant, frosty_http):
    payload = await today(client)

    assert payload["headline"] == "Frost tonight"
    assert payload["weather"]["temp_min_f"] == 50.0
    assert payload["quests"][1] == {
        "id": 2, "kind": "protect", "pot_id": 1, "plant_id": 1, "title": "Shelter the basil",
        "reason": "Shelter the basil: low of 28F coming, it suffers below 40F.", "reward_coins": 15, "status": "open",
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
        {"id": 1, "x": 0, "y": 0, "size": "M", "sheltered": False, "rest_reason": None, "plants": []}
    ]
    assert payload["quests"] == []
    assert await session.scalar(select(func.count()).select_from(Quest)) == 0


async def test_weather_cache_is_kept_when_no_quest_is_written(client, session, garden):
    await today(client)

    assert await session.scalar(select(func.count()).select_from(WeatherDay)) == 34


async def test_two_devices_at_once_make_one_set_of_quests(client, session, pot, monkeypatch):
    """Both requests hold their facts before either writes a quest, so the second insert meets the first one's
    uncommitted rows. The weather is cached first: a refresh would make the second request wait behind the first."""
    await today(client)
    await client.post(f"/api/pots/{pot.id}/plants", json={"name": "basil", "stage": "growing"})
    both_loaded = asyncio.Barrier(2)
    load_pot_facts = sync.load_pot_facts

    async def load_then_wait(*args):
        facts = await load_pot_facts(*args)
        await both_loaded.wait()
        return facts

    monkeypatch.setattr(sync, "load_pot_facts", load_then_wait)

    async with asyncio.timeout(10):
        first, second = await asyncio.gather(client.get("/api/today"), client.get("/api/today"))

    assert first.status_code == second.status_code == 200
    assert first.json()["quests"] == second.json()["quests"]
    assert [(q["kind"], q["pot_id"], q["status"]) for q in first.json()["quests"]] == [
        ("water", 1, "open"),
        ("look_in", 1, "open"),
    ]
    assert await session.scalar(select(func.count()).select_from(Quest)) == 2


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
        "[sync_quests] garden=1 day=2026-01-15 weather_days=34 drafts=2 inserted=2 expired=0",
        "[sync_quests] garden=1 day=2026-01-15 weather_days=34 drafts=2 inserted=0 expired=0",
        "[sync_quests] garden=1 day=2026-01-16 weather_days=34 drafts=2 inserted=2 expired=2",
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
    ("weather", "expected"),
    [
        pytest.param({}, None, id="no weather"),
        pytest.param(wx(D), None, id="mild"),
        pytest.param(wx(D, lo=32.0), "Frost tonight", id="freezing today"),
        pytest.param(wx(D) | wx(TOMORROW, lo=28.0), "Frost tonight", id="freezing tomorrow"),
        pytest.param(wx(TOMORROW, lo=28.0), "Frost tonight", id="freezing tomorrow, today unknown"),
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
