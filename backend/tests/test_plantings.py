import time

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.garden import router
from app.models import Area, CareProfile, Plant, Pot, PotSize, Sun
from tests.conftest import DEFAULT_NOW

BASIL = {"catalogue_key": "basil", "stage": "growing", "size": "M", "count": 2}
MINT = {"catalogue_key": "mint", "stage": "seedling", "size": "S", "count": 1}


@pytest.fixture
async def small_area(session, garden):
    area = Area(garden_id=garden.id, name="Sill", width_ft=3, depth_ft=2, sun=Sun.S, rain_reaches=True, sort_order=0)
    session.add(area)
    await session.commit()
    return area


async def counts(session) -> tuple[int, int, int]:
    return tuple([await session.scalar(select(func.count()).select_from(model)) for model in (Pot, Plant, CareProfile)])


async def test_plantings_fill_free_cells_from_the_back_row_left_to_right(client, session, small_area):
    session.add(Pot(area_id=small_area.id, x=1, y=0, size=PotSize.L, created_at=DEFAULT_NOW))
    session.add(Pot(area_id=small_area.id, x=0, y=1, size=PotSize.L, created_at=DEFAULT_NOW, removed_at=DEFAULT_NOW))
    await session.commit()

    r = await client.post(f"/api/areas/{small_area.id}/plantings", json={"items": [BASIL, MINT]})

    assert r.status_code == 201
    placed = [(pot["x"], pot["y"], pot["size"], pot["plants"][0]["name"], pot["plants"][0]["stage"]) for pot in r.json()]
    assert placed == [(0, 0, "M", "Basil", "growing"), (2, 0, "M", "Basil", "growing"), (0, 1, "S", "Mint", "seedling")]
    assert [pot["plants"][0]["profile"]["catalogue_key"] for pot in r.json()] == ["basil", "basil", "mint"]
    assert await counts(session) == (5, 3, 2)
    assert set(await session.scalars(select(Pot.created_at).where(Pot.removed_at.is_(None)))) == {DEFAULT_NOW}
    garden_pots = (await client.get("/api/garden")).json()["areas"][0]["pots"]
    assert len(garden_pots) == 4


async def test_plantings_find_room_for_bigger_footprints(client, session, small_area):
    items = [{**BASIL, "count": 1, "w": 2, "h": 2}, {**MINT, "count": 2}]

    r = await client.post(f"/api/areas/{small_area.id}/plantings", json={"items": items})

    assert r.status_code == 201
    assert [(pot["x"], pot["y"], pot["w"], pot["h"]) for pot in r.json()] == [(0, 0, 2, 2), (2, 0, 1, 1), (2, 1, 1, 1)]


async def test_plantings_that_do_not_fit_together_are_refused(client, session, small_area):
    items = [{**MINT, "count": 2}, {**BASIL, "count": 1, "w": 2, "h": 2}]

    r = await client.post(f"/api/areas/{small_area.id}/plantings", json={"items": items})

    assert r.status_code == 409 and r.json() == {"detail": "There is not room for all of these."}
    assert await counts(session) == (0, 0, 0)


async def test_plantings_need_room_for_all(client, session, small_area):
    r = await client.post(f"/api/areas/{small_area.id}/plantings", json={"items": [{**BASIL, "count": 6}, MINT]})

    assert r.status_code == 409 and r.json() == {"detail": "There is not room for all of these."}
    assert await counts(session) == (0, 0, 0)


async def test_plantings_exactly_filling_the_area(client, session, small_area):
    r = await client.post(f"/api/areas/{small_area.id}/plantings", json={"items": [{**BASIL, "count": 6}]})

    assert r.status_code == 201 and len(r.json()) == 6
    assert [(pot["x"], pot["y"]) for pot in r.json()] == [(0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (2, 1)]


async def test_plantings_are_one_transaction(client, session, small_area, monkeypatch):
    get_or_create_profile = router.get_or_create_profile

    async def then_someone_takes_a_cell(request_session, source):
        profile = await get_or_create_profile(request_session, source)
        async with AsyncSession(session.bind) as other_request:
            other_request.add(Pot(area_id=small_area.id, x=1, y=1, size=PotSize.S, created_at=DEFAULT_NOW))
            await other_request.commit()
        return profile

    monkeypatch.setattr(router, "get_or_create_profile", then_someone_takes_a_cell)

    r = await client.post(f"/api/areas/{small_area.id}/plantings", json={"items": [{**BASIL, "count": 5}]})

    assert r.status_code == 409 and r.json() == {"detail": "That spot already has a pot."}
    assert await counts(session) == (1, 0, 0)


@pytest.mark.parametrize(
    "body",
    [
        {"items": []},
        {"items": [{**BASIL, "catalogue_key": "banana-tree"}]},
        {"items": [MINT, {**BASIL, "catalogue_key": "banana-tree"}]},
        {"items": [{**BASIL, "count": 0}]},
        {"items": [{**BASIL, "size": "XL"}]},
        {"items": [{**BASIL, "stage": "huge"}]},
        {"items": [{key: value for key, value in BASIL.items() if key != "catalogue_key"}]},
        {"items": [{**BASIL, "count": 1}] * 51},
    ],
)
async def test_plantings_are_checked_before_anything_is_placed(client, session, small_area, body):
    assert (await client.post(f"/api/areas/{small_area.id}/plantings", json=body)).status_code == 422
    assert await counts(session) == (0, 0, 0)


async def test_plantings_need_a_live_area(client, session, small_area):
    assert (await client.post("/api/areas/99/plantings", json={"items": [MINT]})).status_code == 404
    await client.delete(f"/api/areas/{small_area.id}")
    assert (await client.post(f"/api/areas/{small_area.id}/plantings", json={"items": [MINT]})).status_code == 404


async def test_a_large_planting_is_placed_quickly(client, session, garden):
    session.add(Area(garden_id=garden.id, name="Field", width_ft=60, depth_ft=60, sun=Sun.S, rain_reaches=True,
                     sort_order=0))
    await session.commit()
    items = [{**BASIL, "count": 100}] * 36

    started = time.perf_counter()
    r = await client.post("/api/areas/1/plantings", json={"items": items})

    assert r.status_code == 201 and len(r.json()) == 3600
    assert time.perf_counter() - started < 30
    assert {(pot["x"], pot["y"]) for pot in r.json()} == {(x, y) for x in range(60) for y in range(60)}


async def test_a_planting_too_big_for_the_area_is_refused_without_placing_anything(client, session, small_area):
    r = await client.post(f"/api/areas/{small_area.id}/plantings", json={"items": [{**BASIL, "count": 100}] * 50})

    assert r.status_code == 409 and await counts(session) == (0, 0, 0)
