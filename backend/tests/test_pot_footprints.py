import asyncio

import pytest
from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.garden import router
from app.garden.service import commit_pot
from app.models import Pot, PotSize
from tests.conftest import DEFAULT_NOW

OUTSIDE = {"detail": "The pot must sit inside the area."}
TAKEN = {"detail": "That spot already has a pot."}


async def add(client, area, **footprint):
    return await client.post(f"/api/areas/{area.id}/pots", json={"size": "L", **footprint})


async def footprints(session) -> list[tuple[int, int, int, int]]:
    rows = await session.execute(select(Pot.x, Pot.y, Pot.w, Pot.h).where(Pot.removed_at.is_(None)).order_by(Pot.id))
    return [tuple(row) for row in rows]


async def test_only_a_taken_spot_is_reported_as_one_and_any_other_broken_rule_is_logged(session, garden, caplog):
    session.add(Pot(area_id=0, x=0, y=0, size=PotSize.L, created_at=DEFAULT_NOW))

    with pytest.raises(IntegrityError):
        await commit_pot(session)
    await session.rollback()

    assert "[commit_pot] constraint=pots_area_id_fkey" in caplog.messages
    assert "ForeignKeyViolationError" in caplog.text


async def test_a_spot_taken_past_the_area_lock_is_still_reported_as_taken(session, area):
    session.add_all(Pot(area_id=area.id, x=0, y=0, size=PotSize.L, created_at=DEFAULT_NOW) for _ in range(2))

    with pytest.raises(HTTPException) as refused:
        await commit_pot(session)
    await session.rollback()

    assert (refused.value.status_code, refused.value.detail) == (409, TAKEN["detail"])


async def test_a_pot_covers_a_rectangle_of_cells(client, session, area):
    r = await add(client, area, x=8, y=1, w=2, h=2)

    assert r.status_code == 201 and (r.json()["x"], r.json()["y"], r.json()["w"], r.json()["h"]) == (8, 1, 2, 2)
    assert await footprints(session) == [(8, 1, 2, 2)]
    garden_pot = (await client.get("/api/garden")).json()["areas"][0]["pots"][0]
    today_pot = (await client.get("/api/today")).json()["areas"][0]["pots"][0]
    assert (garden_pot["w"], garden_pot["h"], today_pot["w"], today_pot["h"]) == (2, 2, 2, 2)


async def test_a_pot_is_one_cell_unless_told(client, area):
    r = await add(client, area, x=0, y=0)
    assert (r.json()["w"], r.json()["h"]) == (1, 1)


@pytest.mark.parametrize(
    "footprint",
    [{"x": 9, "y": 0, "w": 2}, {"x": 0, "y": 2, "h": 2}, {"x": -1, "y": 0}, {"x": 0, "y": 3}, {"x": 10, "y": 0}],
)
async def test_a_footprint_must_stay_inside_the_area(client, session, area, footprint):
    r = await add(client, area, **footprint)

    assert r.status_code == 409 and r.json() == OUTSIDE
    assert await footprints(session) == []


@pytest.mark.parametrize("size", [{"w": 0}, {"h": 0}, {"w": 61}, {"w": 1.5}])
async def test_a_footprint_is_whole_cells(client, area, size):
    assert (await add(client, area, x=0, y=0, **size)).status_code == 422


@pytest.mark.parametrize("footprint", [{"x": 1, "y": 1}, {"x": 0, "y": 0, "w": 2, "h": 2}, {"x": 2, "y": 0, "h": 3}])
async def test_footprints_never_overlap(client, session, area, footprint):
    await add(client, area, x=1, y=0, w=2, h=2)

    r = await add(client, area, **footprint)

    assert r.status_code == 409 and r.json() == TAKEN
    assert await footprints(session) == [(1, 0, 2, 2)]


async def test_a_removed_pot_never_blocks(client, session, area):
    session.add(Pot(area_id=area.id, x=0, y=0, w=3, h=3, size=PotSize.L, created_at=DEFAULT_NOW, removed_at=DEFAULT_NOW))
    await session.commit()

    assert (await add(client, area, x=1, y=1, w=2, h=2)).status_code == 201


async def test_moving_and_resizing_a_pot(client, session, area):
    pot = (await add(client, area, x=0, y=0)).json()
    await add(client, area, x=4, y=0, w=2, h=1)

    grown = await client.patch(f"/api/pots/{pot['id']}", json={"w": 2, "h": 3})
    moved = await client.patch(f"/api/pots/{pot['id']}", json={"x": 1})
    onto_the_other = await client.patch(f"/api/pots/{pot['id']}", json={"x": 3})
    too_wide = await client.patch(f"/api/pots/{pot['id']}", json={"w": 10})

    assert grown.status_code == 200 and (grown.json()["w"], grown.json()["h"]) == (2, 3)
    assert moved.status_code == 200 and moved.json()["x"] == 1
    assert onto_the_other.status_code == 409 and onto_the_other.json() == TAKEN
    assert too_wide.status_code == 409 and too_wide.json() == OUTSIDE
    assert await footprints(session) == [(1, 0, 2, 3), (4, 0, 2, 1)]


async def test_an_area_will_not_shrink_through_a_footprint(client, session, area):
    await add(client, area, x=7, y=1, w=2, h=2)

    narrower = await client.patch(f"/api/areas/{area.id}", json={"width_ft": 8})
    shallower = await client.patch(f"/api/areas/{area.id}", json={"depth_ft": 2})
    still_fits = await client.patch(f"/api/areas/{area.id}", json={"width_ft": 9})

    assert narrower.status_code == shallower.status_code == 409
    assert narrower.json()["detail"] == "Move or remove the pots outside the new size first."
    assert still_fits.status_code == 200


async def test_two_overlapping_pots_at_once_only_one_lands(client, session, area, monkeypatch):
    both_read = asyncio.Barrier(2)
    lock_area = router.lock_area

    async def read_then_wait_for_the_other(*args):
        taken = await lock_area(*args)
        try:
            await asyncio.wait_for(both_read.wait(), 0.5)
        except (TimeoutError, asyncio.BrokenBarrierError):
            pass
        return taken

    monkeypatch.setattr(router, "lock_area", read_then_wait_for_the_other)

    first, second = await asyncio.gather(add(client, area, x=0, y=0, w=2, h=2), add(client, area, x=1, y=1, w=2, h=2))

    assert sorted([first.status_code, second.status_code]) == [201, 409]
    assert await session.scalar(select(func.count()).select_from(Pot)) == 1


async def test_farm_pots_carry_their_footprint_and_every_tile(client, session, area):
    await add(client, area, x=2, y=1, w=2, h=2)

    farm = (await client.get("/api/farm")).json()
    yard = farm["layout"]["yards"][0]
    [pot] = farm["pots"]

    assert (pot["tile_x"], pot["tile_y"], pot["w"], pot["h"]) == (yard["x"] + 2, yard["y"] + 1, 2, 2)
    assert pot["tiles"] == [[yard["x"] + dx, yard["y"] + dy] for dy in (1, 2) for dx in (2, 3)]
