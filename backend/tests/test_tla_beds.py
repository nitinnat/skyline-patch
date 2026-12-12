"""Conformance with specs/beds: a bed's size, plantings, place on the farm and pot, replayed against the real
planting, resizing, plant removal, harvesting the lot, storing, placing and pot editing, and the interleavings of
Beds.race.cfg that a planting has with a resize and with storing the bed, played with two real requests. The two
harvests of one planting at once are played in tests/test_harvests.py."""

from pathlib import Path

import pytest
from sqlalchemy import delete, select, update

from app.beds import service as beds_service
from app.beds.models import BedPlanting, RaisedBed
from app.beds.store import live_plantings
from app.farm import service as farm_service
from app.garden import router as garden_router
from app.models import Area, OwnedDecoration, Plant, Pot
from tests.test_beds import SPOT, buy_bed, plant, resize
from tests.test_farm_api import LEVEL_FOUR_XP, give, place, store
from tests.test_races import Held, in_order
from tests.tla import canonical, load
from tests.tla_requests import follow, whole_requests

GRAPH = Path(__file__).parent / "beds.tla.json"
CROP = "lettuce"


class Bed:
    """The spec's bed is the corner of a bought bed: the model's largest size is smaller than any the shop sells."""

    def __init__(self, client, session, decoration: OwnedDecoration, pot_id: int, area_id: int) -> None:
        self.client, self.session, self.decoration, self.pot_id, self.area_id = client, session, decoration, pot_id, area_id

    async def reset(self, start: dict) -> None:
        await self.session.execute(delete(Plant).where(Plant.pot_id == self.pot_id))
        size = start["size"]
        await self.session.execute(update(Area).where(Area.id == self.area_id).values(width_ft=size["w"], depth_ft=size["h"]))
        await self.session.execute(update(Pot).where(Pot.id == self.pot_id).values(w=size["w"], h=size["h"]))
        x, y = SPOT if start["placed"] else (None, None)
        await self.session.execute(update(OwnedDecoration).where(OwnedDecoration.id == self.decoration.id).values(x=x, y=y))
        await self.session.commit()

    async def plantings(self) -> list[BedPlanting]:
        found = [planting for planting, _ in await live_plantings(self.session, [self.pot_id])]
        for planting in found:
            await self.session.refresh(planting)
        return found

    async def step(self, action: dict) -> None:
        if action["type"] == "plant":
            await plant(self.client, self.decoration, CROP, **action["at"], stage="growing")
        elif action["type"] == "resize":
            await resize(self.client, self.area_id, action["to"]["w"], action["to"]["h"])
        elif action["type"] == "store":
            await store(self.client, self.decoration)
        elif action["type"] == "place":
            await place(self.client, self.decoration, SPOT)
        elif action["type"] == "removePot":
            await self.client.delete(f"/api/pots/{self.pot_id}")
        elif action["type"] == "patchPot":
            await self.client.patch(f"/api/pots/{self.pot_id}", json={"w": 1, "h": 1})
        else:
            at = action["at"]
            for planting in await self.plantings():
                if (planting.x, planting.y, planting.w, planting.h) != (at["x"], at["y"], at["w"], at["h"]):
                    continue
                if action["type"] == "harvest":
                    await self.client.post(f"/api/plants/{planting.plant_id}/picked", json={"lot": True})
                else:
                    await self.client.delete(f"/api/plants/{planting.plant_id}", params={"reason": "removed"})

    async def view(self) -> dict:
        width, depth = (
            await self.session.execute(select(Area.width_ft, Area.depth_ft).where(Area.id == self.area_id))
        ).one()
        squares = [{"x": p.x, "y": p.y, "w": p.w, "h": p.h} for p in await self.plantings()]
        removed_at, *footprint = (
            await self.session.execute(select(Pot.removed_at, Pot.x, Pot.y, Pot.w, Pot.h).where(Pot.id == self.pot_id))
        ).one()
        return {
            "size": {"x": 0, "y": 0, "w": width, "h": depth},
            "plantings": sorted(squares, key=canonical),
            "placed": await self.session.scalar(select(OwnedDecoration.x).where(OwnedDecoration.id == self.decoration.id)) is not None,
            "pot": "removed" if removed_at else "whole" if footprint == [0, 0, width, depth] else "cut",
        }


@pytest.fixture
async def bed(client, session, garden) -> Bed:
    await give(session, 2000, xp=LEVEL_FOUR_XP)
    decoration = await buy_bed(client, session)
    assert (await place(client, decoration, SPOT)).status_code == 200
    pot_id = await session.scalar(select(RaisedBed.pot_id).where(RaisedBed.decoration_id == decoration.id))
    return Bed(client, session, decoration, pot_id, await session.scalar(select(Pot.area_id).where(Pot.id == pot_id)))


async def test_a_bed_follows_the_spec(bed):
    graph = whole_requests(load(GRAPH), ("potLock", "areaLock"))

    replayed = await follow(graph, bed.reset, bed.step, bed.view)

    assert replayed["states"] >= 51 and replayed["transitions"] >= 398 and replayed["ignored"] >= 1000


# Beds.race.cfg: the two orders in which a planting and a resize that cuts it off can meet on the bed's pot.

TWO_BY_ONE = {"size": {"w": 2, "h": 1}, "placed": True}


def inside_the_bed(state: dict) -> bool:
    return all(p["x"] + p["w"] <= state["size"]["w"] and p["y"] + p["h"] <= state["size"]["h"] for p in state["plantings"])


async def test_a_resize_waits_for_a_planting_under_way_and_then_sees_it(bed, session, monkeypatch):
    await bed.reset(TWO_BY_ONE)

    planted, resized = await in_order(
        session, Held(monkeypatch, "get_or_create_profile", beds_service),
        plant(bed.client, bed.decoration, CROP, x=1),
        resize(bed.client, bed.area_id, 1, 1),
    )

    assert (planted.status_code, resized.status_code) == (201, 409)
    assert inside_the_bed(await bed.view())


async def test_a_planting_waits_for_a_resize_under_way_and_then_sees_the_new_size(bed, session, monkeypatch):
    await bed.reset(TWO_BY_ONE)

    resized, planted = await in_order(
        session, Held(monkeypatch, "reconcile_decorations", garden_router),
        resize(bed.client, bed.area_id, 1, 1),
        plant(bed.client, bed.decoration, CROP, x=1),
    )

    assert (resized.status_code, planted.status_code) == (200, 409)
    assert inside_the_bed(await bed.view())


# Beds.race.cfg: the two orders in which a planting and putting the bed away can meet on the bed's pot.


async def test_storing_a_bed_waits_for_a_planting_under_way_and_then_sees_it(bed, session, monkeypatch):
    await bed.reset(TWO_BY_ONE)

    planted, stored = await in_order(
        session, Held(monkeypatch, "get_or_create_profile", beds_service),
        plant(bed.client, bed.decoration, CROP),
        store(bed.client, bed.decoration),
    )

    assert (planted.status_code, stored.status_code) == (201, 409)
    assert (await bed.view())["placed"]


async def test_a_planting_waits_for_the_bed_being_put_away_and_is_then_refused(bed, session, monkeypatch):
    await bed.reset(TWO_BY_ONE)

    stored, planted = await in_order(
        session, Held(monkeypatch, "get_decoration", farm_service),
        store(bed.client, bed.decoration),
        plant(bed.client, bed.decoration, CROP),
    )

    assert (stored.status_code, planted.status_code) == (200, 409)
    assert await bed.view() == {"size": {"x": 0, "y": 0, "w": 2, "h": 1}, "plantings": [], "placed": False, "pot": "whole"}
