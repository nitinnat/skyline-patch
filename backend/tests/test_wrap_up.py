from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select

from app.garden.growth import grows
from app.models import CareLog, Garden, LogAction, Stage
from app.quests.wrap_up import forecast_line, wrap_up_due
from app.weather.client import DayWeather
from tests.conftest import DEFAULT_NOW

CHICAGO = ZoneInfo("America/Chicago")
TODAY = date(2026, 1, 15)
EVENING = datetime(2026, 1, 16, 0, 0, tzinfo=ZoneInfo("UTC"))
ANSWERS = {"protect": "done", "bring_out": "done", "look_in": "looks_good"}


@pytest.mark.parametrize(
    ("before", "after", "grew"),
    [
        (Stage.seedling, Stage.growing, True),
        (Stage.growing, Stage.blooming, True),
        (Stage.seedling, Stage.blooming, True),
        (Stage.dormant, Stage.growing, True),
        (Stage.blooming, Stage.growing, False),
        (Stage.growing, Stage.seedling, False),
        (Stage.growing, Stage.dormant, False),
        (Stage.growing, Stage.growing, False),
    ],
)
def test_a_plant_grows_only_onto_a_later_stage_or_out_of_dormancy(before, after, grew):
    assert grows(before, after) is grew


@pytest.mark.parametrize(
    ("hour", "seen_on", "answered", "still_open", "due"),
    [
        (12, None, 0, 3, False),
        (12, None, 2, 1, False),
        (12, None, 3, 0, True),
        (12, None, 0, 0, False),
        (17, None, 0, 2, False),
        (18, None, 0, 2, False),
        (18, None, 1, 3, False),
        (20, None, 4, 0, True),
        (17, None, 0, 0, False),
        (23, None, 0, 0, True),
        (20, TODAY, 3, 0, False),
        (12, TODAY, 3, 0, False),
        (20, TODAY - timedelta(days=1), 0, 0, True),
    ],
)
def test_the_wrap_up_is_due_once_every_quest_is_answered_or_on_an_evening_with_none(hour, seen_on, answered, still_open, due):
    local = datetime(2026, 1, 15, hour, 30, tzinfo=CHICAGO)

    assert wrap_up_due(local, seen_on, answered, still_open) is due


@pytest.mark.parametrize(
    ("low", "high", "rain", "gust", "line"),
    [
        (50, 75, 0.0, 5, "Tomorrow: dry, 75°F high and 50°F low."),
        (50, 64.4, 0.4, 5, "Tomorrow: rain, 64°F high and 50°F low."),
        (50, 70, 0.05, 5, "Tomorrow: a little rain, 70°F high and 50°F low."),
        (29.6, 45, 0.4, 5, "Tomorrow: frost overnight, 45°F high and 30°F low."),
        (70, 98, 0.0, 5, "Tomorrow: hot, 98°F high and 70°F low."),
        (50, 70, 0.0, 35, "Tomorrow: windy, 70°F high and 50°F low."),
        (40.5, 62.5, 0.0, 5, "Tomorrow: dry, 63°F high and 41°F low."),
    ],
)
def test_tomorrow_reads_as_one_line(low, high, rain, gust, line):
    assert forecast_line(DayWeather(TODAY, low, high, rain, gust)) == line


async def answer_everything(client) -> int:
    quests = [quest for quest in (await client.get("/api/today")).json()["quests"] if quest["status"] == "open"]
    for quest in quests:
        if quest["kind"] == "water":
            await client.post(f"/api/pots/{quest['pot_id']}/water", json={"answer": "watered"})
        else:
            await client.post(f"/api/quests/{quest['id']}/complete", json={"answer": ANSWERS[quest["kind"]]})
    return sum(quest["reward_coins"] for quest in quests)


async def test_the_wrap_up_waits_while_quests_are_open_at_midday(client, plant):
    await client.get("/api/today")

    wrap = (await client.get("/api/wrap-up")).json()

    assert wrap == {"day": "2026-01-15", "show": False, "answered": 0, "coins_earned": 0, "xp_earned": 0, "grew": [],
                    "picked": [],
                    "tomorrow": "Tomorrow: dry, 75°F high and 50°F low."}


async def test_answering_every_quest_brings_the_wrap_up_once(client, session, plant):
    earned = await answer_everything(client)

    wrap = (await client.get("/api/wrap-up")).json()

    assert earned > 0
    assert (wrap["show"], wrap["coins_earned"], wrap["xp_earned"]) == (True, earned, earned)
    assert wrap["answered"] == 2

    assert (await client.post("/api/wrap-up/seen")).status_code == 204
    assert await session.scalar(select(Garden.wrap_up_on)) == TODAY
    assert (await client.get("/api/wrap-up")).json()["show"] is False


async def test_an_evening_with_jobs_open_waits_for_the_care_then_sums_it_up(client, plant, set_now):
    await client.get("/api/today")
    set_now(EVENING)

    waiting = (await client.get("/api/wrap-up")).json()
    earned = await answer_everything(client)
    wrap = (await client.get("/api/wrap-up")).json()

    assert (waiting["show"], waiting["answered"]) == (False, 0)
    assert (wrap["day"], wrap["show"], wrap["answered"], wrap["coins_earned"]) == ("2026-01-15", True, 2, earned)


async def test_an_evening_with_no_jobs_brings_a_quiet_wrap_up(client, garden, set_now):
    set_now(EVENING)

    wrap = (await client.get("/api/wrap-up")).json()

    assert (wrap["day"], wrap["show"], wrap["answered"], wrap["coins_earned"]) == ("2026-01-15", True, 0, 0)
    assert set(wrap) == {"day", "show", "answered", "coins_earned", "xp_earned", "grew", "picked", "tomorrow"}


async def test_seen_yesterday_shows_again_the_next_evening(client, plant, set_now):
    await client.post("/api/wrap-up/seen")
    set_now(EVENING + timedelta(days=1))

    wrap = (await client.get("/api/wrap-up")).json()

    assert (wrap["day"], wrap["show"]) == ("2026-01-16", True)


async def test_growth_is_logged_and_summed_up_by_plant(client, session, plant, set_now):
    await client.patch(f"/api/plants/{plant.id}", json={"stage": "seedling"})
    set_now(DEFAULT_NOW + timedelta(minutes=1))
    await client.patch(f"/api/plants/{plant.id}", json={"stage": "growing"})
    set_now(DEFAULT_NOW + timedelta(minutes=2))
    await client.patch(f"/api/plants/{plant.id}", json={"stage": "blooming"})
    set_now(DEFAULT_NOW + timedelta(minutes=3))
    await client.patch(f"/api/plants/{plant.id}", json={"stage": "dormant"})

    actions = (await session.scalars(select(CareLog.action).order_by(CareLog.id))).all()
    wrap = (await client.get("/api/wrap-up")).json()
    history = (await client.get("/api/pots/1/history")).json()

    assert actions == [LogAction.stage_changed, LogAction.grew, LogAction.grew, LogAction.stage_changed]
    assert wrap["grew"] == [{"plant_id": plant.id, "name": "basil", "stage": "blooming"}]
    assert [(entry["action"], entry["note"]) for entry in history][:2] == [("stage_changed", "dormant"),
                                                                           ("grew", "blooming")]


async def test_growth_from_yesterday_is_not_in_todays_wrap_up(client, plant, set_now):
    set_now(DEFAULT_NOW - timedelta(days=1))
    await client.patch(f"/api/plants/{plant.id}", json={"stage": "blooming"})
    set_now(DEFAULT_NOW)

    assert (await client.get("/api/wrap-up")).json()["grew"] == []


async def test_the_wrap_up_with_no_forecast_leaves_tomorrow_out(client, plant, failing_http):
    await client.get("/api/today")

    assert (await client.get("/api/wrap-up")).json()["tomorrow"] is None
