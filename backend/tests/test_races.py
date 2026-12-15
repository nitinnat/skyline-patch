import asyncio
from datetime import date, datetime, time, timedelta

import httpx
import threading

from sqlalchemy import func, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.farm import service as farm_service
from app.garden import router, service
from app.garden.service import lock_quest_writes
from app.models import (
    Area,
    CareLog,
    CareProfile,
    Garden,
    LogAction,
    Plant,
    Pot,
    PotSize,
    Quest,
    QuestKind,
    QuestStatus,
    Stage,
    Sun,
    WeatherDay,
    WeatherHour,
)
from app.quests import actions
from app.quests import router as quests_router
from app.weather import service as weather_service
from app.weather.client import HourWeather
from tests.conftest import DEFAULT_NOW
from tests.fakes import forecast_body
from tests.test_beds import bed, plant as plant_bed  # noqa: F401

TODAY = date(2026, 1, 15)
GARDEN = {"name": "Home", "latitude": 40.0, "longitude": -100.0, "timezone": "America/Chicago"}


class Held:
    """The first request to take a lock keeps it until released, so the order of two requests is fixed by events,
    not by sleeping."""

    def __init__(self, monkeypatch, name: str, module=router) -> None:
        self.taken, self.release = asyncio.Event(), asyncio.Event()
        lock = getattr(module, name)

        async def hold(*args):
            result = await lock(*args)
            if not self.taken.is_set():
                self.taken.set()
                await self.release.wait()
            return result

        monkeypatch.setattr(module, name, hold)


async def waiting_on_a_lock(session, waiters: int = 1) -> bool:
    """A fresh connection each time: inside one transaction PostgreSQL keeps showing the first look at its activity."""
    waiting = text("SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'")
    async with session.bind.connect() as connection:
        return await connection.scalar(waiting) >= waiters


async def blocked_or_done(session, task: asyncio.Task, waiters: int = 1) -> None:
    async with asyncio.timeout(5):
        while not task.done() and not await waiting_on_a_lock(session, waiters):  # noqa: ASYNC110  # polls PostgreSQL, which has no event to wait on
            await asyncio.sleep(0.02)


async def in_order(session, held: Held, first, second) -> tuple:
    """Runs `first` until it holds the lock, then `second` until the database shows it waiting for that lock (or it
    has already answered), then lets `first` go on."""
    first_task = asyncio.create_task(first)
    try:
        async with asyncio.timeout(5):
            await held.taken.wait()
        second_task = asyncio.create_task(second)
        await blocked_or_done(session, second_task)
    finally:
        held.release.set()
    async with asyncio.timeout(10):
        return await first_task, await second_task


async def live_pots(session) -> int:
    return await session.scalar(select(func.count()).select_from(Pot).where(Pot.removed_at.is_(None)))


async def test_a_pot_saved_while_its_area_is_removed_goes_with_the_area(client, session, garden, area, monkeypatch):
    created, removed = await in_order(
        session, Held(monkeypatch, "lock_area"),
        client.post(f"/api/areas/{area.id}/pots", json={"x": 0, "y": 0, "size": "M"}),
        client.delete(f"/api/areas/{area.id}"),
    )

    assert (created.status_code, removed.status_code) == (201, 204)
    assert await live_pots(session) == 0
    assert (await client.get("/api/farm")).status_code == 200


async def test_a_pot_cannot_be_saved_into_an_area_removed_while_it_waited(client, session, garden, area, monkeypatch):
    removed, created = await in_order(
        session, Held(monkeypatch, "lock_area"),
        client.delete(f"/api/areas/{area.id}"),
        client.post(f"/api/areas/{area.id}/pots", json={"x": 0, "y": 0, "size": "M"}),
    )

    assert (removed.status_code, created.status_code) == (204, 404)
    assert await live_pots(session) == 0
    assert (await client.get("/api/farm")).status_code == 200


async def test_a_plant_added_while_its_pot_is_removed_goes_with_the_pot(client, session, pot, monkeypatch):
    added, removed = await in_order(
        session, Held(monkeypatch, "lock_pot"),
        client.post(f"/api/pots/{pot.id}/plants", json={"name": "mint", "stage": "growing"}),
        client.delete(f"/api/pots/{pot.id}"),
    )

    assert (added.status_code, removed.status_code) == (201, 204)
    assert await session.scalar(select(func.count()).select_from(Plant).where(Plant.removed_at.is_(None))) == 0


async def test_moving_a_pot_that_was_removed_meanwhile_is_a_404(client, session, pot, monkeypatch):
    removed, moved = await in_order(
        session, Held(monkeypatch, "lock_pot"),
        client.delete(f"/api/pots/{pot.id}"),
        client.patch(f"/api/pots/{pot.id}", json={"x": 3}),
    )

    assert (removed.status_code, moved.status_code) == (204, 404)


async def test_removing_a_pot_and_finishing_its_protect_quest_at_once_both_answer(
    client, session, garden, pot, plant, frosty_http
):
    protect = next(q for q in (await client.get("/api/today")).json()["quests"] if q["kind"] == "protect")

    async with asyncio.timeout(10):
        removed, completed = await asyncio.gather(
            client.delete(f"/api/pots/{pot.id}"), client.post(f"/api/quests/{protect['id']}/complete", json={"answer": "done"})
        )

    assert removed.status_code == 204 and completed.status_code in (200, 409)
    status = await session.scalar(select(Quest.status).where(Quest.id == protect["id"]))
    coins = await session.scalar(select(Garden.coins))
    assert (status, coins) == ((QuestStatus.done, 15) if completed.status_code == 200 else (QuestStatus.expired, 0))


async def test_two_first_runs_at_once_make_one_garden(client, session):
    async with asyncio.timeout(10):
        first, second = await asyncio.gather(client.post("/api/garden", json=GARDEN), client.post("/api/garden", json=GARDEN))

    assert sorted([first.status_code, second.status_code]) == [201, 409]
    assert await session.scalar(select(func.count()).select_from(Garden)) == 1


async def test_the_farm_is_read_from_one_snapshot(client, session, garden, area, pot, monkeypatch):
    load_layout = farm_service.load_layout

    async def then_another_device_adds_an_area_with_a_pot(*args):
        layout = await load_layout(*args)
        async with AsyncSession(session.bind) as other:
            added = Area(garden_id=garden.id, name="Bed", width_ft=4, depth_ft=2, sun=Sun.S, rain_reaches=True,
                         sort_order=1)
            other.add(added)
            await other.flush()
            other.add(Pot(area_id=added.id, x=0, y=0, size=PotSize.S, created_at=DEFAULT_NOW))
            await other.commit()
        return layout

    monkeypatch.setattr(farm_service, "load_layout", then_another_device_adds_an_area_with_a_pot)

    r = await client.get("/api/farm")

    assert r.status_code == 200 and [p["id"] for p in r.json()["pots"]] == [pot.id]
    assert len(r.json()["layout"]["yards"]) == 1


async def test_a_forecast_fetched_for_the_old_place_is_not_kept_after_a_move(
    client, session, garden, plant, set_weather, monkeypatch
):
    set_weather(hours=[HourWeather(datetime.combine(TODAY, time(hour)), 35.0, 5.0) for hour in range(24)])
    fetch_forecast = weather_service.fetch_forecast
    moved = asyncio.Event()

    async def slow_fetch(*args):
        forecast = await fetch_forecast(*args)
        await moved.wait()
        return forecast

    monkeypatch.setattr(weather_service, "fetch_forecast", slow_fetch)

    reading = asyncio.create_task(client.get("/api/today"))
    await asyncio.sleep(0.1)
    moving = asyncio.create_task(client.patch("/api/garden", json={"latitude": 41.0}))
    await asyncio.sleep(0.1)
    moved.set()

    async with asyncio.timeout(10):
        assert (await reading).status_code == 200 and (await moving).status_code == 200
    future = select(func.count()).select_from(WeatherDay).where(WeatherDay.day >= TODAY)
    assert await session.scalar(future) == 0
    assert await session.scalar(select(func.count()).select_from(WeatherHour)) == 0


async def test_current_conditions_for_the_old_place_are_not_served_after_a_move(garden, monkeypatch):
    places = []

    async def fetch_current(lat, lon, tz, http):
        places.append((lat, lon))
        raise httpx.ConnectError("offline")

    monkeypatch.setattr(weather_service, "fetch_current", fetch_current)
    async with httpx.AsyncClient() as http:
        await weather_service.current_weather(garden, DEFAULT_NOW, http)
        garden.latitude = 41.0
        await weather_service.current_weather(garden, DEFAULT_NOW, http)

    assert places == [(40.0, -100.0), (41.0, -100.0)]


async def test_two_stale_reads_at_once_fetch_the_forecast_once(client, session, garden, plant, monkeypatch):
    fetches = []
    fetch_forecast = weather_service.fetch_forecast

    async def counted(*args):
        fetches.append(args[:2])
        return await fetch_forecast(*args)

    monkeypatch.setattr(weather_service, "fetch_forecast", counted)

    async with asyncio.timeout(10):
        first, second = await asyncio.gather(client.get("/api/today"), client.get("/api/today"))

    assert (first.status_code, second.status_code) == (200, 200)
    assert len(fetches) == 1
    assert forecast_body(TODAY)["daily"]["time"][-1] == max(
        day.isoformat() for day in await session.scalars(select(WeatherDay.day))
    )


async def test_a_paid_quest_is_never_retargeted(client, session, garden, pot, plant, frosty_http):
    await client.post(f"/api/pots/{pot.id}/plants", json={"name": "mystery cutting", "stage": "growing"})
    protect = next(q for q in (await client.get("/api/today")).json()["quests"] if q["kind"] == "protect")
    await client.post(f"/api/quests/{protect['id']}/complete", json={"answer": "done"})
    await session.execute(update(Pot).values(sheltered=False))
    await session.commit()

    await client.delete(f"/api/plants/{plant.id}", params={"reason": "died"})
    await client.get("/api/today")

    rows = list(await session.execute(select(Quest.plant_id, Quest.status).where(Quest.kind == QuestKind.protect)))
    assert rows == [(plant.id, QuestStatus.done)]
    assert await session.scalar(select(Garden.coins)) == 15


async def test_one_answer_before_sheltering_them_all_is_paid_once(client, session, tender_pots, monkeypatch):
    protects = [q for q in (await client.get("/api/today")).json()["quests"] if q["kind"] == "protect"]

    one, every = await in_order(
        session, Held(monkeypatch, "lock_pots", actions),
        client.post(f"/api/quests/{protects[1]['id']}/complete", json={"answer": "done"}),
        client.post("/api/quests/protect/answer-all"),
    )

    assert one.status_code == every.status_code == 200
    assert [row["quest_id"] for row in every.json()["answered"]] == [protects[0]["id"], protects[2]["id"]]
    assert await session.scalar(select(Garden.coins)) == sum(q["reward_coins"] for q in protects)
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 3


async def test_one_answer_after_sheltering_them_all_is_refused(client, session, tender_pots, monkeypatch):
    protects = [q for q in (await client.get("/api/today")).json()["quests"] if q["kind"] == "protect"]

    every, one = await in_order(
        session, Held(monkeypatch, "lock_pots", actions),
        client.post("/api/quests/protect/answer-all"),
        client.post(f"/api/quests/{protects[1]['id']}/complete", json={"answer": "done"}),
    )

    assert (every.status_code, one.status_code) == (200, 409)
    assert len(every.json()["answered"]) == 3
    assert await session.scalar(select(Garden.coins)) == sum(q["reward_coins"] for q in protects)
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 3


async def test_two_sheltering_them_all_at_once_pay_once(client, session, tender_pots):
    protects = [q for q in (await client.get("/api/today")).json()["quests"] if q["kind"] == "protect"]

    first, second = await asyncio.gather(
        client.post("/api/quests/protect/answer-all"), client.post("/api/quests/protect/answer-all")
    )

    assert len(first.json()["answered"]) + len(second.json()["answered"]) == 3
    assert await session.scalar(select(Garden.coins)) == sum(q["reward_coins"] for q in protects)


async def todays_waters(client) -> list[dict]:
    return [q for q in (await client.get("/api/today")).json()["quests"] if q["kind"] == "water"]


def water_all(client, waters: list[dict]):
    return client.post("/api/quests/water/answer-all", json={"quest_ids": [q["id"] for q in waters]})


async def test_one_watering_before_watering_them_all_is_paid_once(client, session, tender_pots, monkeypatch):
    waters = await todays_waters(client)

    one, every = await in_order(
        session, Held(monkeypatch, "close_and_pay", actions),
        client.post(f"/api/pots/{waters[1]['pot_id']}/water", json={"answer": "watered"}),
        water_all(client, waters),
    )

    assert one.status_code == every.status_code == 200
    assert one.json()["coins_earned"] == waters[1]["reward_coins"]
    assert [row["quest_id"] for row in every.json()["answered"]] == [waters[0]["id"], waters[2]["id"]]
    assert await session.scalar(select(Garden.coins)) == sum(q["reward_coins"] for q in waters)
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 3


async def test_one_watering_after_watering_them_all_is_logged_once_and_paid_nothing(
    client, session, tender_pots, monkeypatch
):
    waters = await todays_waters(client)

    every, one = await in_order(
        session, Held(monkeypatch, "lock_pots", actions),
        water_all(client, waters),
        client.post(f"/api/pots/{waters[1]['pot_id']}/water", json={"answer": "watered"}),
    )

    assert (every.status_code, one.status_code) == (200, 200)
    assert len(every.json()["answered"]) == 3
    assert one.json()["coins_earned"] == 0 and one.json()["message"] == "Logged."
    assert await session.scalar(select(Garden.coins)) == sum(q["reward_coins"] for q in waters)
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 3


async def test_two_waterings_of_them_all_at_once_pay_once(client, session, tender_pots):
    waters = await todays_waters(client)

    first, second = await asyncio.gather(water_all(client, waters), water_all(client, waters))

    assert len(first.json()["answered"]) + len(second.json()["answered"]) == 3
    assert await session.scalar(select(Garden.coins)) == sum(q["reward_coins"] for q in waters)
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 3


async def test_watering_them_all_leaves_out_a_pot_whose_last_plant_was_removed_while_it_waited(
    client, session, tender_pots, monkeypatch
):
    waters = await todays_waters(client)
    plant_id = await session.scalar(select(Plant.id).where(Plant.pot_id == waters[2]["pot_id"]))

    removed, every = await in_order(
        session, Held(monkeypatch, "lock_pot"),
        client.delete(f"/api/plants/{plant_id}", params={"reason": "died"}),
        water_all(client, waters),
    )

    assert (removed.status_code, every.status_code) == (204, 200)
    assert [row["quest_id"] for row in every.json()["answered"]] == [waters[0]["id"], waters[1]["id"]]
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 2


async def test_watering_them_all_with_a_bed_while_today_syncs_never_deadlocks(
    client, session, bed, pot, plant, other_pot, monkeypatch  # noqa: F811  # a fixture imported from another test module
):
    session.add(Plant(pot_id=other_pot.id, care_profile_id=plant.care_profile_id, name="basil", stage=Stage.growing))
    await session.commit()
    await plant_bed(client, bed, "tomato", start="plant_out", on=TODAY - timedelta(days=30))
    waters = sorted(await todays_waters(client), key=lambda quest: quest["pot_id"])
    assert len(waters) == 3 and waters[0]["title"] == "Water the Vegetable bed"
    held, start = Held(monkeypatch, "lock_pots", actions), await session.scalar(select(Garden.coins))

    # The bulk answer pauses after its own sync, holding the bed's pot and the first pot. Meanwhile a sync from another
    # tab takes quest rows until it waits on the last pot's, which an outside transaction holds. Let go, the bulk
    # answer then waits on the sync for the bed's quest or the first pot's, and the sync goes on through the rest.
    every = asyncio.create_task(water_all(client, waters[:2]))
    async with asyncio.timeout(5):
        await held.taken.wait()
    async with AsyncSession(session.bind) as other:
        await other.execute(select(Quest.id).where(Quest.id == waters[2]["id"]).with_for_update())
        syncing = asyncio.create_task(client.get("/api/today"))
        await blocked_or_done(session, syncing)
        held.release.set()
        await blocked_or_done(session, every, waiters=2)
    async with asyncio.timeout(10):
        synced, every = await syncing, await every

    assert (synced.status_code, every.status_code) == (200, 200)
    assert [row["quest_id"] for row in every.json()["answered"]] == [quest["id"] for quest in waters[:2]]
    assert await session.scalar(select(Garden.coins)) == start + sum(quest["reward_coins"] for quest in waters[:2])


async def test_finishing_a_quest_while_its_pot_is_removed_never_deadlocks(
    client, session, garden, pot, plant, frosty_http, monkeypatch
):
    protect = next(q for q in (await client.get("/api/today")).json()["quests"] if q["kind"] == "protect")
    complete_quest = quests_router.complete_quest
    held, removing = Held(monkeypatch, "lock_pot"), []

    async def then_the_pot_is_removed_meanwhile(*args):
        # After this request's sync and before its own pot lock, the removal takes the pot and goes on to expire the
        # pot's quests, which the old code still held locked from the sync, until it finishes or waits on a lock.
        removing.append(asyncio.create_task(client.delete(f"/api/pots/{pot.id}")))
        await held.taken.wait()
        held.release.set()
        await blocked_or_done(session, removing[0])
        return await complete_quest(*args)

    monkeypatch.setattr(quests_router, "complete_quest", then_the_pot_is_removed_meanwhile)

    async with asyncio.timeout(10):
        completed = await client.post(f"/api/quests/{protect['id']}/complete", json={"answer": "done"})
        removed = await removing[0]

    assert (removed.status_code, completed.status_code) == (204, 409)
    assert await session.scalar(select(Garden.coins)) == 0


async def test_removing_a_pot_while_a_sync_reopens_its_quest_never_deadlocks(
    client, session, garden, pot, plant, frosty_http, monkeypatch
):
    protect = next(q for q in (await client.get("/api/today")).json()["quests"] if q["kind"] == "protect")
    await session.execute(update(Quest).where(Quest.kind != QuestKind.water).values(status=QuestStatus.expired))
    await session.commit()
    held = Held(monkeypatch, "lock_quests", service)

    # Only Water is open. A sync holds the pot's quests and reopens its Protect. The removal takes the pot and waits for
    # that sync, then pauses with the quests it locked. A second sync, which locks Protect before Water, starts until
    # it waits, and then the removal expires the pot's open quests, the reopened Protect among them.
    async with AsyncSession(session.bind) as first_sync:
        await lock_quest_writes(first_sync, garden.id)
        await first_sync.execute(
            select(Quest.id).where(Quest.pot_id == pot.id).order_by(Quest.kind, Quest.id).with_for_update()
        )
        await first_sync.execute(update(Quest).where(Quest.id == protect["id"]).values(status=QuestStatus.open))
        removing = asyncio.create_task(client.delete(f"/api/pots/{pot.id}"))
        await blocked_or_done(session, removing)
        await first_sync.commit()
    try:
        async with asyncio.timeout(5):
            await held.taken.wait()
        syncing = asyncio.create_task(client.get("/api/today"))
        await blocked_or_done(session, syncing)
    finally:
        held.release.set()
    async with asyncio.timeout(10):
        removed, synced = await removing, await syncing

    assert (removed.status_code, synced.status_code) == (204, 200)
    await client.get("/api/today")
    open_quests = select(func.count()).select_from(Quest).where(Quest.status == QuestStatus.open)
    assert await session.scalar(open_quests.where(Quest.pot_id == pot.id)) == 0


async def test_watering_a_pot_removed_while_it_waited_is_a_404(client, session, garden, pot, plant, monkeypatch):
    removed, watered = await in_order(
        session, Held(monkeypatch, "lock_pot"),
        client.delete(f"/api/pots/{pot.id}"),
        client.post(f"/api/pots/{pot.id}/water", json={"answer": "watered"}),
    )

    assert (removed.status_code, watered.status_code) == (204, 404)
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0


async def test_a_pot_move_acts_on_the_shelter_another_request_committed_while_it_waited(client, session, pot):
    async with AsyncSession(session.bind) as other:
        await other.execute(select(Pot.id).where(Pot.id == pot.id).with_for_update(key_share=True))
        await other.execute(update(Pot).where(Pot.id == pot.id).values(sheltered=True))
        patching = asyncio.create_task(client.patch(f"/api/pots/{pot.id}", json={"sheltered": False}))
        await blocked_or_done(session, patching)
        await other.commit()

    r = await patching

    assert r.status_code == 200 and r.json()["sheltered"] is False
    assert await session.scalar(select(Pot.sheltered).where(Pot.id == pot.id)) is False
    assert [log.action for log in await session.scalars(select(CareLog))] == [LogAction.unsheltered]


async def test_one_pot_and_a_batch_of_the_same_new_species_at_once_both_plant(client, session, garden, monkeypatch):
    session.add(Area(garden_id=garden.id, name="Bed", width_ft=6, depth_ft=4, sun=Sun.S, rain_reaches=True,
                     sort_order=0))
    await session.commit()
    plant = {"catalogue_key": "tulsi", "stage": "growing"}
    steps = []
    new_plant, lock_area = router.new_plant, router.lock_area

    async def recorded_new_plant(*args):
        steps.append("profile")
        return await new_plant(*args)

    async def recorded_lock_area(*args):
        result = await lock_area(*args)
        steps.append("area lock")
        return result

    monkeypatch.setattr(router, "new_plant", recorded_new_plant)
    monkeypatch.setattr(router, "lock_area", recorded_lock_area)
    held = Held(monkeypatch, "lock_area")

    single, batch = await in_order(
        session, held,
        client.post("/api/areas/1/pots", json={"x": 0, "y": 0, "size": "M", "plant": plant}),
        client.post("/api/areas/1/plantings", json={"items": [{**plant, "size": "S", "count": 3}]}),
    )

    assert (single.status_code, batch.status_code) == (201, 201)
    assert steps.index("area lock") < steps.index("profile")
    assert await session.scalar(select(func.count()).select_from(CareProfile)) == 1
    assert await session.scalar(select(func.count()).select_from(Plant)) == 4


async def test_two_batches_in_different_areas_adding_new_species_in_opposite_orders_both_plant(
    client, session, garden, monkeypatch
):
    session.add_all([Area(garden_id=garden.id, name=name, width_ft=4, depth_ft=2, sun=Sun.S, rain_reaches=True,
                          sort_order=order) for order, name in enumerate(("East", "West"))])
    await session.commit()
    both_made_one = asyncio.Barrier(2)
    first_profile_of = set()
    get_or_create_profile = router.get_or_create_profile

    async def then_wait_for_the_other(*args):
        profile = await get_or_create_profile(*args)
        if asyncio.current_task() not in first_profile_of:
            first_profile_of.add(asyncio.current_task())
            try:
                await asyncio.wait_for(both_made_one.wait(), 0.5)
            except (TimeoutError, asyncio.BrokenBarrierError):
                pass
        return profile

    monkeypatch.setattr(router, "get_or_create_profile", then_wait_for_the_other)
    item = {"stage": "growing", "size": "S", "count": 1}

    async with asyncio.timeout(10):
        east, west = await asyncio.gather(
            client.post("/api/areas/1/plantings", json={"items": [{**item, "catalogue_key": "basil"},
                                                                  {**item, "catalogue_key": "tulsi"}]}),
            client.post("/api/areas/2/plantings", json={"items": [{**item, "catalogue_key": "tulsi"},
                                                                  {**item, "catalogue_key": "basil"}]}),
        )

    assert (east.status_code, west.status_code) == (201, 201)
    assert await session.scalar(select(func.count()).select_from(CareProfile)) == 2
    assert [pot["plants"][0]["name"] for pot in west.json()] == ["Tulsi", "Basil"]


async def test_watering_a_pot_whose_last_plant_was_removed_while_it_waited_is_refused(
    client, session, garden, pot, plant, monkeypatch
):
    removed, watered = await in_order(
        session, Held(monkeypatch, "lock_pot"),
        client.delete(f"/api/plants/{plant.id}", params={"reason": "died"}),
        client.post(f"/api/pots/{pot.id}/water", json={"answer": "watered"}),
    )

    assert (removed.status_code, watered.status_code) == (204, 409)
    assert watered.json() == {"detail": "This pot has no plant."}
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0


async def test_two_uploads_never_both_pass_the_quota_check_before_writing(client, pot, media_dir, monkeypatch):
    from app.config import settings
    from app.quests import photos
    from tests.test_pot_photo import PNG

    monkeypatch.setattr(settings, "media_quota_bytes", len(PNG) + 10)
    media_bytes, both_scanned = photos.media_bytes, threading.Barrier(2, timeout=0.5)

    def scan_then_wait_for_the_other():
        size = media_bytes()
        try:
            both_scanned.wait()
        except threading.BrokenBarrierError:
            pass
        return size

    monkeypatch.setattr(photos, "media_bytes", scan_then_wait_for_the_other)
    upload = {"file": ("a.png", PNG, "image/png")}

    first, second = await asyncio.gather(*(client.post(f"/api/pots/{pot.id}/photo", files=upload) for _ in range(2)))

    assert sorted([first.status_code, second.status_code]) == [201, 507]
    assert len(list(media_dir.iterdir())) == 1
