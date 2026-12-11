"""Conformance with specs/beds: a bed's size and plantings, replayed against the real planting, resizing and plant
removal, and the planting and resizing interleavings of Beds.race.cfg played with two real requests."""

from pathlib import Path

import pytest
from sqlalchemy import delete, select, update

from app.beds import service as beds_service
from app.beds.models import BedPlanting, RaisedBed
from app.beds.store import live_plantings
from app.garden import router as garden_router
from app.models import Area, OwnedDecoration, Plant, Pot
from tests.test_beds import buy_bed, plant, resize
from tests.test_farm_api import LEVEL_FOUR_XP, give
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
        await self.session.commit()

    async def plantings(self) -> list[BedPlanting]:
        found = [planting for planting, _ in await live_plantings(self.session, [self.pot_id])]
        for planting in found:
            await self.session.refresh(planting)
        return found

    async def step(self, action: dict) -> None:
        if action["type"] == "plant":
            await plant(self.client, self.decoration, CROP, **action["at"])
        elif action["type"] == "resize":
            await resize(self.client, self.area_id, action["to"]["w"], action["to"]["h"])
        else:
            at = action["at"]
            for planting in await self.plantings():
                if (planting.x, planting.y, planting.w, planting.h) == (at["x"], at["y"], at["w"], at["h"]):
                    await self.client.delete(f"/api/plants/{planting.plant_id}", params={"reason": "removed"})

    async def view(self) -> dict:
        width, depth = (
            await self.session.execute(select(Area.width_ft, Area.depth_ft).where(Area.id == self.area_id))
        ).one()
        squares = [{"x": p.x, "y": p.y, "w": p.w, "h": p.h} for p in await self.plantings()]
        return {"size": {"x": 0, "y": 0, "w": width, "h": depth}, "plantings": sorted(squares, key=canonical)}


@pytest.fixture
async def bed(client, session, garden) -> Bed:
    await give(session, 2000, xp=LEVEL_FOUR_XP)
    decoration = await buy_bed(client, session)
    pot_id = await session.scalar(select(RaisedBed.pot_id).where(RaisedBed.decoration_id == decoration.id))
    return Bed(client, session, decoration, pot_id, await session.scalar(select(Pot.area_id).where(Pot.id == pot_id)))


async def test_a_bed_follows_the_spec(bed):
    graph = whole_requests(load(GRAPH), ("potLock", "areaLock"))

    replayed = await follow(graph, bed.reset, bed.step, bed.view)

    assert replayed["states"] >= 47 and replayed["transitions"] >= 196 and replayed["ignored"] >= 800


# Beds.race.cfg: the two orders in which a planting and a resize that cuts it off can meet on the bed's pot.

TWO_BY_ONE = {"size": {"w": 2, "h": 1}}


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
