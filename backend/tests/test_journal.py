import logging
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select

from app.journal.service import a_year_on, sheltered_through, stage_before
from app.models import CareLog, Garden, LogAction, Plant, Pot, PotSize, Stage, WeatherDay
from tests.conftest import DEFAULT_NOW
from tests.test_pot_photo import PNG

ZONE = ZoneInfo("America/Chicago")
TODAY = date(2026, 1, 15)


def at(day: date, hour: int = 12) -> datetime:
    return datetime(day.year, day.month, day.day, hour, tzinfo=ZONE)


async def log(
    session, pot, action: LogAction, when: datetime, plant=None, note=None, photo=None, amount=None
) -> None:
    session.add(CareLog(garden_id=1, pot_id=pot.id, plant_id=plant and plant.id, action=action, note=note,
                        photo_path=photo, amount=amount, created_at=when))
    await session.commit()


async def frost(session, garden, day: date, low: float = 25.0, fetched: datetime = DEFAULT_NOW) -> None:
    session.add(WeatherDay(garden_id=garden.id, day=day, temp_min_f=low, temp_max_f=40.0, precip_in=0.0,
                           wind_gust_mph=5.0, fetched_at=fetched))
    await session.commit()


async def journal(client, plant) -> dict:
    r = await client.get(f"/api/plants/{plant.id}/journal")
    assert r.status_code == 200, r.text
    return r.json()


def photo(name: str) -> str:
    return f"{name * 32}.png"


async def test_a_year_of_care_becomes_milestones_in_date_order(client, session, garden, area, pot, plant):
    start = date(2025, 1, 10)
    for i in range(100):
        await log(session, pot, LogAction.watered, at(start + timedelta(days=3 * i)))
    await log(session, pot, LogAction.soil_wet, at(date(2025, 1, 12)))
    await log(session, pot, LogAction.grew, at(date(2025, 3, 1)), plant, "blooming")
    await log(session, pot, LogAction.stage_changed, at(date(2025, 4, 1)), plant, "growing")
    await log(session, pot, LogAction.grew, at(date(2025, 5, 1)), plant, "blooming")
    await log(session, pot, LogAction.stage_changed, at(date(2025, 11, 1)), plant, "dormant")
    await log(session, pot, LogAction.sheltered, at(date(2025, 12, 20)))
    await log(session, pot, LogAction.unsheltered, at(date(2025, 12, 23)))
    await frost(session, garden, date(2025, 12, 1))
    await frost(session, garden, date(2025, 12, 21))
    await frost(session, garden, date(2025, 12, 22), low=31.0)

    body = await journal(client, plant)

    assert body["plant"] == {"id": plant.id, "pot_id": pot.id, "name": "basil", "variety": None, "species": "Basil",
                             "stage": "growing", "yard": "Balcony", "since": "2025-01-10"}
    assert body["milestones"] == [
        {"kind": "first_watered", "day": "2025-01-10", "stage": None},
        {"kind": "first_flower", "day": "2025-03-01", "stage": "blooming"},
        {"kind": "waterings_50", "day": str(start + timedelta(days=3 * 49)), "stage": None},
        {"kind": "stage", "day": "2025-11-01", "stage": "dormant"},
        {"kind": "waterings_100", "day": str(start + timedelta(days=3 * 99)), "stage": None},
        {"kind": "frost", "day": "2025-12-21", "stage": None},
        {"kind": "year", "day": "2026-01-10", "stage": None},
    ]
    assert body["totals"] == {"watered": 100, "sheltered": 1, "photos": 0, "harvests": 0, "picked": None, "fed": 0}
    assert body["photos"] == []


async def test_photos_group_by_the_stage_the_plant_was_in(client, session, garden, area, pot, plant, media_dir):
    await log(session, pot, LogAction.photo, at(date(2025, 6, 1)), photo=photo("a"))
    await log(session, pot, LogAction.grew, at(date(2025, 6, 10)), plant, "growing")
    await log(session, pot, LogAction.photo, at(date(2025, 6, 20)), photo=photo("b"))
    await log(session, pot, LogAction.photo, at(date(2025, 6, 21), hour=23), photo=photo("c"))
    await log(session, pot, LogAction.grew, at(date(2025, 8, 1)), plant, "blooming")
    await log(session, pot, LogAction.photo, at(date(2025, 8, 2)), plant, photo=photo("d"))

    body = await journal(client, plant)

    assert [(p["url"], p["day"], p["stage"]) for p in body["photos"]] == [
        (f"/media/{photo('a')}", "2025-06-01", "seedling"),
        (f"/media/{photo('b')}", "2025-06-20", "growing"),
        (f"/media/{photo('c')}", "2025-06-21", "growing"),
        (f"/media/{photo('d')}", "2025-08-02", "blooming"),
    ]
    assert body["milestones"] == [
        {"kind": "stage", "day": "2025-06-10", "stage": "growing"},
        {"kind": "first_flower", "day": "2025-08-01", "stage": "blooming"},
    ]
    assert body["totals"] == {"watered": 0, "sheltered": 0, "photos": 4, "harvests": 0, "picked": None, "fed": 0}


async def test_a_plant_with_no_logs_has_an_empty_journal(client, session, garden, area, pot, plant):
    body = await journal(client, plant)

    assert body["plant"]["since"] is None
    assert (body["photos"], body["milestones"]) == ([], [])
    assert body["totals"] == {"watered": 0, "sheltered": 0, "photos": 0, "harvests": 0, "picked": None, "fed": 0}


async def test_a_plant_without_photos_still_has_its_milestones(client, session, garden, area, pot, plant):
    await log(session, pot, LogAction.watered, at(date(2026, 1, 2)))

    body = await journal(client, plant)

    assert body["photos"] == [] and body["totals"]["photos"] == 0
    assert body["milestones"] == [{"kind": "first_watered", "day": "2026-01-02", "stage": None}]
    assert body["plant"]["since"] == "2026-01-02"


async def test_a_moved_plant_keeps_what_names_it_and_takes_up_its_new_pots_history(
    client, session, garden, area, pot, other_pot, plant
):
    plant.created_at = at(date(2025, 9, 1))
    await session.commit()
    await log(session, pot, LogAction.grew, at(date(2025, 9, 5)), plant, "blooming")
    await log(session, pot, LogAction.photo, at(date(2025, 9, 6)), plant, photo=photo("a"))
    await log(session, pot, LogAction.photo, at(date(2025, 9, 7)), photo=photo("b"))
    await log(session, pot, LogAction.watered, at(date(2025, 9, 7)))
    plant.pot_id = other_pot.id
    await session.commit()
    await log(session, other_pot, LogAction.photo, at(date(2025, 10, 1)), photo=photo("c"))
    await log(session, other_pot, LogAction.watered, at(date(2025, 10, 2)))

    body = await journal(client, plant)

    assert [p["url"] for p in body["photos"]] == [f"/media/{photo('a')}", f"/media/{photo('c')}"]
    assert body["totals"] == {"watered": 1, "sheltered": 0, "photos": 2, "harvests": 0, "picked": None, "fed": 0}
    assert body["plant"]["since"] == "2025-09-05"
    assert body["milestones"] == [
        {"kind": "first_flower", "day": "2025-09-05", "stage": "blooming"},
        {"kind": "first_watered", "day": "2025-10-02", "stage": None},
    ]


async def test_a_removed_plants_photos_never_show_on_the_next_plant(client, session, set_now, pot, plant, media_dir):
    set_now(DEFAULT_NOW - timedelta(days=30))
    await client.post(f"/api/pots/{pot.id}/photo", files={"file": ("leaf.png", PNG, "image/png")})
    await client.post(f"/api/plants/{plant.id}/photo", files={"file": ("leaf.png", PNG, "image/png")})
    set_now(DEFAULT_NOW - timedelta(days=10))
    assert (await client.delete(f"/api/plants/{plant.id}?reason=died")).status_code == 204
    set_now(DEFAULT_NOW)
    r = await client.post(f"/api/pots/{pot.id}/plants", json={"name": "Mint", "stage": "seedling"})
    mint = await session.get(Plant, r.json()["id"])
    await client.post(f"/api/pots/{pot.id}/photo", files={"file": ("leaf.png", PNG, "image/png")})

    body = await journal(client, mint)

    assert [p["day"] for p in body["photos"]] == ["2026-01-15"]
    assert (await client.get(f"/api/plants/{plant.id}/journal")).status_code == 404


async def test_a_photo_from_the_journal_names_the_plant(client, session, pot, plant, media_dir, caplog):
    caplog.set_level(logging.INFO, logger="app")

    r = await client.post(f"/api/plants/{plant.id}/photo", files={"file": ("leaf.png", PNG, "image/png")})

    assert r.status_code == 201
    entry = await session.scalar(select(CareLog))
    assert (entry.pot_id, entry.plant_id, entry.action) == (pot.id, plant.id, LogAction.photo)
    assert [p["url"] for p in (await journal(client, plant))["photos"]] == [r.json()["photo_url"]]
    assert (await client.post("/api/plants/99/photo", files={"file": ("leaf.png", PNG, "image/png")})).status_code == 404
    assert list(media_dir.iterdir()) == [media_dir / r.json()["photo_url"].removeprefix("/media/")]


async def test_a_milestone_today_badges_the_pot_until_its_journal_is_opened(client, session, garden, pot, plant, caplog):
    caplog.set_level(logging.INFO, logger="app")
    await log(session, pot, LogAction.watered, DEFAULT_NOW - timedelta(hours=1))

    [before] = (await client.get("/api/farm")).json()["pots"]
    seen = await client.post(f"/api/plants/{plant.id}/journal/seen")
    [after] = (await client.get("/api/farm")).json()["pots"]

    assert before["new_milestone"] is True
    assert seen.status_code == 204
    assert after["new_milestone"] is False
    assert await session.scalar(select(Plant.journal_seen_on)) == TODAY
    assert f"[journal] plant={plant.id} day={TODAY} seen" in caplog.messages
    assert f"[milestones] garden={garden.id} day={TODAY} plants=1 fresh=[{plant.id}]" in caplog.messages


async def test_an_older_milestone_does_not_badge_the_pot(client, session, pot, plant):
    await log(session, pot, LogAction.watered, DEFAULT_NOW - timedelta(days=2))
    await log(session, pot, LogAction.watered, DEFAULT_NOW - timedelta(hours=1))

    [farm_pot] = (await client.get("/api/farm")).json()["pots"]

    assert farm_pot["new_milestone"] is False


def ago(days: int, hour: int = 12) -> datetime:
    return at(TODAY - timedelta(days=days), hour)


def waterings(count: int, latest: int = 1) -> list[tuple]:
    return [(LogAction.watered, ago(days)) for days in range(latest + count - 1, latest - 1, -1)]


WATERED_TODAY = (LogAction.watered, ago(0, 9))
# What each plant's log holds, whether that earns it a milestone today, and when it arrived if not with its pot.
# Frost came ten days ago and again today.
HISTORIES = {
    "no care at all": ([], False),
    "a first watering": ([WATERED_TODAY], True),
    "a first watering late last night, already today by the server's clock": ([(LogAction.watered, ago(1, 23))], False),
    "a second watering": ([*waterings(1), WATERED_TODAY], False),
    "a 50th watering": ([*waterings(49), WATERED_TODAY], True),
    "a 51st watering": ([*waterings(50), WATERED_TODAY], False),
    "a 100th watering": ([*waterings(99), WATERED_TODAY], True),
    "a 101st watering": ([*waterings(100), WATERED_TODAY], False),
    "a first watering in a pot watered for months before it": ([*waterings(60, 4), WATERED_TODAY], True, ago(3)),
    "a first pick": ([(LogAction.looked_ok, ago(30)), (LogAction.picked, ago(0, 9))], True),
    "a second pick": ([(LogAction.picked, ago(30)), (LogAction.picked, ago(0, 9))], False),
    "a first flower": ([(LogAction.grew, ago(40), "growing"), (LogAction.grew, ago(0, 9), "blooming")], True),
    "a flower in its second year": (
        [(LogAction.grew, ago(300), "blooming"), (LogAction.stage_changed, ago(100), "dormant"),
         (LogAction.grew, ago(40), "growing"), (LogAction.grew, ago(0, 9), "blooming")],
        False,
    ),
    "a year in the garden": ([(LogAction.looked_ok, ago(365))], True),
    "a year and a day in the garden": ([(LogAction.looked_ok, ago(366))], False),
    "a first frost under shelter": ([(LogAction.sheltered, ago(1))], True),
    "a second frost under shelter": ([(LogAction.sheltered, ago(11))], False),
    "a frost it was brought back out for": ([(LogAction.sheltered, ago(5)), (LogAction.unsheltered, ago(2))], False),
}
POT_LOGS = (LogAction.watered, LogAction.sheltered, LogAction.unsheltered)


async def test_a_garden_with_history_badges_the_pots_whose_journal_has_a_milestone_today(
    client, session, garden, area, plant
):
    for days in (10, 0):
        await frost(session, garden, TODAY - timedelta(days=days))
    plants = {}
    for cell, (name, (logs, _, *arrived)) in enumerate(HISTORIES.items(), 1):
        pot = Pot(area_id=area.id, x=cell % 10, y=cell // 10, size=PotSize.M, created_at=ago(400))
        session.add(pot)
        await session.flush()
        plants[name] = Plant(pot_id=pot.id, care_profile_id=plant.care_profile_id, name=name, stage=Stage.growing,
                             created_at=arrived[0] if arrived else None)
        session.add(plants[name])
        await session.flush()
        session.add_all(
            CareLog(garden_id=garden.id, pot_id=pot.id, plant_id=None if action in POT_LOGS else plants[name].id,
                    action=action, note=note[0] if note else None, created_at=when)
            for action, when, *note in logs
        )
    await session.commit()

    farm = (await client.get("/api/farm")).json()
    told_today = {
        name: any(milestone["day"] == str(TODAY) for milestone in (await journal(client, plant))["milestones"])
        for name, plant in plants.items()
    }

    badged = {pot["id"]: pot["new_milestone"] for pot in farm["pots"]}
    earned = {name: earns for name, (_, earns, *_) in HISTORIES.items()}
    assert {name: badged[plant.pot_id] for name, plant in plants.items()} == earned
    assert told_today == earned


@pytest.mark.parametrize(
    ("shelter", "found"),
    [
        ([(date(2025, 12, 20), True)], [date(2025, 12, 21), date(2025, 12, 22)]),
        ([(date(2025, 12, 21), True), (date(2025, 12, 21), False)], [date(2025, 12, 21)]),
        ([(date(2025, 12, 20), True), (date(2025, 12, 20), False)], []),
        ([(date(2025, 12, 20), True), (date(2025, 12, 22), False)], [date(2025, 12, 21), date(2025, 12, 22)]),
        ([], []),
    ],
)
def test_a_frost_counts_when_the_pot_was_sheltered_that_day(shelter, found):
    assert sheltered_through(shelter, [date(2025, 12, 22), date(2025, 12, 21)]) == found


async def test_a_forecast_frost_is_not_a_milestone_yet(client, session, garden, pot, plant):
    await log(session, pot, LogAction.sheltered, DEFAULT_NOW - timedelta(days=1))
    await frost(session, garden, TODAY + timedelta(days=2))

    assert (await journal(client, plant))["milestones"] == []


@pytest.mark.parametrize(
    ("moved_on", "moved_at", "named"),
    [
        pytest.param(None, None, TODAY - timedelta(days=10), id="never moved"),
        pytest.param(TODAY - timedelta(days=5), None, TODAY - timedelta(days=3), id="moved before the time was stored"),
        pytest.param(TODAY - timedelta(days=5), DEFAULT_NOW - timedelta(days=5), TODAY - timedelta(days=3), id="moved"),
    ],
)
async def test_a_story_names_no_frost_from_the_old_place(client, session, garden, pot, plant, moved_on, moved_at, named):
    await log(session, pot, LogAction.sheltered, DEFAULT_NOW - timedelta(days=20))
    await frost(session, garden, TODAY - timedelta(days=10), fetched=DEFAULT_NOW - timedelta(days=9))
    await frost(session, garden, TODAY - timedelta(days=3))
    garden.moved_on, garden.moved_at = moved_on, moved_at
    await session.commit()

    assert (await journal(client, plant))["milestones"] == [{"kind": "frost", "day": str(named), "stage": None}]


@pytest.mark.parametrize(
    ("action", "stage", "before"),
    [
        (LogAction.grew, Stage.growing, Stage.seedling),
        (LogAction.grew, Stage.blooming, Stage.growing),
        (LogAction.grew, Stage.seedling, Stage.dormant),
        (LogAction.stage_changed, Stage.dormant, Stage.growing),
        (LogAction.stage_changed, Stage.growing, Stage.blooming),
        (LogAction.stage_changed, Stage.seedling, Stage.growing),
    ],
)
def test_the_starting_stage_is_the_step_before_the_first_stage_log(action, stage, before):
    assert stage_before(action, stage) is before


def test_a_year_on_from_a_leap_day_is_the_first_of_march():
    assert a_year_on(date(2024, 2, 29)) == date(2025, 3, 1)
    assert a_year_on(date(2025, 1, 10)) == date(2026, 1, 10)


async def test_looking_closer_logs_the_symptom_and_gives_a_tip_without_coins(client, session, garden, pot, plant, caplog):
    caplog.set_level(logging.INFO)

    r = await client.post(f"/api/plants/{plant.id}/symptoms", json={"symptom": "drooping"})

    assert r.status_code == 200, r.text
    assert r.json() == {
        "log_id": 1,
        "noticed_on": "2026-01-15",
        "symptom": "drooping",
        "tip": "The basil often droops when its soil dries out. Feel the soil, and if it is dry, give it a good "
               "drink. It usually perks up within a few hours.",
        "check_back_on": "2026-01-18",
        "outcome": None,
        "outcome_on": None,
        "photo": None,
    }
    row = (await session.execute(select(CareLog.action, CareLog.plant_id, CareLog.pot_id, CareLog.note))).one()
    assert tuple(row) == (LogAction.noticed, plant.id, pot.id, "drooping")
    assert await session.scalar(select(Garden.coins)) == 0
    assert "[look_closer] plant=1 symptom=drooping log=1 check_back_on=2026-01-18" in caplog.messages


async def test_looking_closer_needs_a_known_symptom_and_plant(client, session, plant):
    assert (await client.post(f"/api/plants/{plant.id}/symptoms", json={"symptom": "dying"})).status_code == 422
    assert (await client.post("/api/plants/999/symptoms", json={"symptom": "spots"})).status_code == 404
    assert await session.scalar(select(CareLog.id)) is None


async def test_the_journal_tells_each_look_closer_as_a_thread(client, session, garden, area, pot, plant):
    await log(session, pot, LogAction.noticed, at(date(2026, 1, 2)), plant, "pests")
    await log(session, pot, LogAction.looked_worse, at(date(2026, 1, 5)), plant)
    await log(session, pot, LogAction.noticed, at(date(2026, 1, 5), hour=13), plant, "spots")
    await log(session, pot, LogAction.looked_better, at(date(2026, 1, 9)), plant)
    await log(session, pot, LogAction.noticed, at(date(2026, 1, 14)), plant, "crispy_edges")

    threads = (await journal(client, plant))["threads"]

    assert [(t["noticed_on"], t["symptom"], t["check_back_on"], t["outcome"], t["outcome_on"]) for t in threads] == [
        ("2026-01-02", "pests", "2026-01-05", "worse", "2026-01-05"),
        ("2026-01-05", "spots", "2026-01-08", "better", "2026-01-09"),
        ("2026-01-14", "crispy_edges", "2026-01-17", None, None),
    ]
    assert all(t["tip"] for t in threads)


async def test_a_thread_carries_the_last_photo_from_the_day_it_was_noticed(client, session, garden, pot, plant):
    await log(session, pot, LogAction.photo, at(date(2026, 1, 1)), plant, photo=photo("a"))
    await log(session, pot, LogAction.noticed, at(date(2026, 1, 2)), plant, "pests")
    await log(session, pot, LogAction.photo, at(date(2026, 1, 2), hour=13), plant, photo=photo("b"))
    await log(session, pot, LogAction.photo, at(date(2026, 1, 2), hour=14), photo=photo("c"))
    await log(session, pot, LogAction.looked_better, at(date(2026, 1, 5)), plant)
    await log(session, pot, LogAction.noticed, at(date(2026, 1, 9)), plant, "spots")
    await log(session, pot, LogAction.photo, at(date(2026, 1, 10)), plant, photo=photo("d"))

    threads = (await journal(client, plant))["threads"]

    assert [t["photo"] and (t["photo"]["url"], t["photo"]["day"]) for t in threads] == [
        (f"/media/{photo('c')}", "2026-01-02"),
        None,
    ]
