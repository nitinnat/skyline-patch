import asyncio
from datetime import date

import httpx
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.farm import service as farm_service
from app.garden import router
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
    Sun,
    WeatherDay,
)
from app.quests import router as quests_router
from app.weather import service as weather_service
from tests.conftest import DEFAULT_NOW
from tests.fakes import forecast_body

TODAY = date(2026, 1, 15)
GARDEN = {"name": "Home", "latitude": 40.0, "longitude": -100.0, "timezone": "America/Chicago"}


def first_caller_holds(monkeypatch, name: str, seconds: float = 0.3) -> None:
    """The first request to take this lock keeps it a while, so the second one arrives while it is held."""
    lock = getattr(router, name)
    held = []

    async def hold(*args):
        result = await lock(*args)
        if not held:
            held.append(True)
            await asyncio.sleep(seconds)
        return result

    monkeypatch.setattr(router, name, hold)


async def started(request) -> asyncio.Task:
    task = asyncio.create_task(request)
    await asyncio.sleep(0.1)
    return task


async def live_pots(session) -> int:
    return await session.scalar(select(func.count()).select_from(Pot).where(Pot.removed_at.is_(None)))


async def test_a_pot_saved_while_its_area_is_removed_goes_with_the_area(client, session, garden, area, monkeypatch):
    first_caller_holds(monkeypatch, "lock_area")

    creating = await started(client.post(f"/api/areas/{area.id}/pots", json={"x": 0, "y": 0, "size": "M"}))
    removed = await client.delete(f"/api/areas/{area.id}")

    assert ((await creating).status_code, removed.status_code) == (201, 204)
    assert await live_pots(session) == 0
    assert (await client.get("/api/farm")).status_code == 200


async def test_a_pot_cannot_be_saved_into_an_area_removed_while_it_waited(client, session, garden, area, monkeypatch):
    first_caller_holds(monkeypatch, "lock_area")

    removing = await started(client.delete(f"/api/areas/{area.id}"))
    created = await client.post(f"/api/areas/{area.id}/pots", json={"x": 0, "y": 0, "size": "M"})

    assert ((await removing).status_code, created.status_code) == (204, 404)
    assert await live_pots(session) == 0
    assert (await client.get("/api/farm")).status_code == 200


async def test_a_plant_added_while_its_pot_is_removed_goes_with_the_pot(client, session, pot, monkeypatch):
    first_caller_holds(monkeypatch, "lock_pot")

    adding = await started(client.post(f"/api/pots/{pot.id}/plants", json={"name": "mint", "stage": "growing"}))
    removed = await client.delete(f"/api/pots/{pot.id}")

    assert ((await adding).status_code, removed.status_code) == (201, 204)
    assert await session.scalar(select(func.count()).select_from(Plant).where(Plant.removed_at.is_(None))) == 0


async def test_moving_a_pot_that_was_removed_meanwhile_is_a_404(client, session, pot, monkeypatch):
    first_caller_holds(monkeypatch, "lock_pot")

    removing = await started(client.delete(f"/api/pots/{pot.id}"))
    moved = await client.patch(f"/api/pots/{pot.id}", json={"x": 3})

    assert ((await removing).status_code, moved.status_code) == (204, 404)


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


async def test_a_forecast_fetched_for_the_old_place_is_not_kept_after_a_move(client, session, garden, plant, monkeypatch):
    fetch_daily = weather_service.fetch_daily
    moved = asyncio.Event()

    async def slow_fetch(*args):
        days = await fetch_daily(*args)
        await moved.wait()
        return days

    monkeypatch.setattr(weather_service, "fetch_daily", slow_fetch)

    reading = asyncio.create_task(client.get("/api/today"))
    await asyncio.sleep(0.1)
    moving = asyncio.create_task(client.patch("/api/garden", json={"latitude": 41.0}))
    await asyncio.sleep(0.1)
    moved.set()

    async with asyncio.timeout(10):
        assert (await reading).status_code == 200 and (await moving).status_code == 200
    future = select(func.count()).select_from(WeatherDay).where(WeatherDay.day >= TODAY)
    assert await session.scalar(future) == 0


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
    fetch_daily = weather_service.fetch_daily

    async def counted(*args):
        fetches.append(args[:2])
        return await fetch_daily(*args)

    monkeypatch.setattr(weather_service, "fetch_daily", counted)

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


async def test_finishing_a_quest_while_its_pot_is_removed_never_deadlocks(
    client, session, garden, pot, plant, frosty_http, monkeypatch
):
    protect = next(q for q in (await client.get("/api/today")).json()["quests"] if q["kind"] == "protect")
    complete_quest = quests_router.complete_quest
    removing = []

    async def then_the_pot_is_removed_meanwhile(*args):
        removing.append(asyncio.create_task(client.delete(f"/api/pots/{pot.id}")))
        await asyncio.sleep(0.3)
        return await complete_quest(*args)

    monkeypatch.setattr(quests_router, "complete_quest", then_the_pot_is_removed_meanwhile)

    async with asyncio.timeout(10):
        completed = await client.post(f"/api/quests/{protect['id']}/complete", json={"answer": "done"})
        removed = await removing[0]

    assert (removed.status_code, completed.status_code) == (204, 409)
    assert await session.scalar(select(Garden.coins)) == 0


async def test_watering_a_pot_removed_while_it_waited_is_a_404(client, session, garden, pot, plant, monkeypatch):
    first_caller_holds(monkeypatch, "lock_pot")

    removing = await started(client.delete(f"/api/pots/{pot.id}"))
    watered = await client.post(f"/api/pots/{pot.id}/water", json={"answer": "watered"})

    assert ((await removing).status_code, watered.status_code) == (204, 404)
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0


async def test_a_pot_move_acts_on_the_shelter_another_request_committed_while_it_waited(client, session, pot):
    async with AsyncSession(session.bind) as other:
        await other.execute(select(Pot.id).where(Pot.id == pot.id).with_for_update(key_share=True))
        await other.execute(update(Pot).where(Pot.id == pot.id).values(sheltered=True))
        patching = await started(client.patch(f"/api/pots/{pot.id}", json={"sheltered": False}))
        await other.commit()

    r = await patching

    assert r.status_code == 200 and r.json()["sheltered"] is False
    assert await session.scalar(select(Pot.sheltered).where(Pot.id == pot.id)) is False
    assert [log.action for log in await session.scalars(select(CareLog))] == [LogAction.unsheltered]


async def test_one_pot_and_a_batch_of_the_same_new_species_at_once_both_plant(client, session, garden, monkeypatch):
    session.add(Area(garden_id=garden.id, name="Bed", width_ft=6, depth_ft=4, sun=Sun.S, rain_reaches=True,
                     sort_order=0))
    await session.commit()
    first_caller_holds(monkeypatch, "lock_area")
    plant = {"catalogue_key": "tulsi", "stage": "growing"}

    single = await started(client.post("/api/areas/1/pots", json={"x": 0, "y": 0, "size": "M", "plant": plant}))
    batch = await client.post("/api/areas/1/plantings",
                              json={"items": [{**plant, "size": "S", "count": 3}]})

    assert ((await single).status_code, batch.status_code) == (201, 201)
    assert await session.scalar(select(func.count()).select_from(CareProfile)) == 1
    assert await session.scalar(select(func.count()).select_from(Plant)) == 4
