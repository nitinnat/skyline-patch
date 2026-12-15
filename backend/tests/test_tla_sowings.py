"""Conformance with specs/sowings: one tray's sowings, replayed against the real sowing, sprouting, potting up and
planting out, and the race of Sowings.race.cfg between two moves of one sowing played with two real requests."""

from pathlib import Path

import pytest
from sqlalchemy import delete, func, select

from app.beds.models import BedPlanting, RaisedBed
from app.farm.catalogue import GREENHOUSE
from app.greenhouse import service as greenhouse_service
from app.greenhouse.models import Sowing
from app.models import CareLog, Plant
from tests.test_beds import SPOT, buy_bed
from tests.test_farm_api import place
from tests.test_greenhouse import give
from tests.test_races import Held, in_order
from tests.tla import load
from tests.tla_requests import follow, whole_requests

GRAPH = Path(__file__).parent / "sowings.tla.json"
CELLS, MAX_SEEDS = 2, 3
# One plant to a square, so a block of squares takes as many plants as it has squares.
CROP = "tomato"


class Tray:
    """The spec numbers its plants in the order they come to be, as the database does."""

    def __init__(self, client, session, tray_id: int, pot_id: int, bed_id: int, bed_pot_id: int) -> None:
        self.client, self.session = client, session
        self.tray_id, self.pot_id, self.bed_id, self.bed_pot_id = tray_id, pot_id, bed_id, bed_pot_id
        self.sown = 0

    async def reset(self, _: dict) -> None:
        self.sown = 0
        await self.session.execute(delete(CareLog))
        await self.session.execute(delete(Plant))
        await self.session.commit()

    async def plant_id(self, number: int) -> int:
        """0 for a plant the spec has not sown yet, which no request finds."""
        ids = (await self.session.scalars(select(Sowing.plant_id).order_by(Sowing.plant_id))).all()
        return ids[number - 1] if number <= len(ids) else 0

    def pot_up(self, plant_id: int):
        return self.client.post(f"/api/greenhouse/sowings/{plant_id}/pot-up", json={"pot_id": self.pot_id})

    async def plant_out(self, plant_id: int, squares: int):
        """Each plant-out takes a row of its own, so the bed's squares never run out: they are the beds spec's part."""
        row = await self.session.scalar(select(func.count()).select_from(BedPlanting))
        return await self.client.post(
            f"/api/greenhouse/sowings/{plant_id}/plant-out",
            json={"decoration_id": self.bed_id, "x": 0, "y": row, "w": squares, "h": 1},
        )

    async def step(self, action: dict) -> None:
        if action["type"] == "sow":
            if self.sown + action["cells"] <= MAX_SEEDS:
                sowing = {"catalogue_key": CROP, "cells": action["cells"]}
                response = await self.client.post(f"/api/greenhouse/trays/{self.tray_id}/sowings", json=sowing)
                self.sown += action["cells"] * (response.status_code == 201)
            return
        plant_id = await self.plant_id(action["id"])
        if action["type"] == "sprout":
            await self.client.post(f"/api/greenhouse/sowings/{plant_id}/sprouted")
        elif action["type"] == "pot_up":
            await self.pot_up(plant_id)
        else:
            await self.plant_out(plant_id, action["squares"])

    async def view(self) -> dict:
        rows = await self.session.execute(
            select(Sowing.first_cell, Sowing.cells, Sowing.sprouted_on, Plant.pot_id, BedPlanting.count)
            .join(Plant, Plant.id == Sowing.plant_id)
            .outerjoin(BedPlanting, BedPlanting.plant_id == Sowing.plant_id)
            .order_by(Sowing.plant_id)
        )
        homes = {self.tray_id: "tray", self.bed_pot_id: "bed", self.pot_id: "pot"}
        found = [(homes[pot_id], first, cells, up is not None, count or 0) for first, cells, up, pot_id, count in rows]
        found += [("none", 0, 0, False, 0)] * (MAX_SEEDS - len(found))
        home, first, cells, up, bed_count = (list(column) for column in zip(*found, strict=True))
        return {"home": home, "first": first, "cells": cells, "up": up, "bedCount": bed_count, "sown": self.sown}


@pytest.fixture
async def tray(client, session, garden, pot, monkeypatch) -> Tray:
    monkeypatch.setattr(greenhouse_service, "TRAY_CELLS", CELLS)
    await give(session, GREENHOUSE.price + 300)
    assert (await client.post("/api/greenhouse/build")).status_code == 200
    tray_id = (await client.post("/api/greenhouse/trays")).json()["id"]
    bed = await buy_bed(client, session)
    assert (await place(client, bed, SPOT)).status_code == 200
    bed_pot_id = await session.scalar(select(RaisedBed.pot_id).where(RaisedBed.decoration_id == bed.id))
    return Tray(client, session, tray_id, pot.id, bed.id, bed_pot_id)


async def test_a_tray_follows_the_spec(tray):
    graph = whole_requests(load(GRAPH))

    replayed = await follow(graph, tray.reset, tray.step, tray.view)

    assert replayed["states"] >= 161 and replayed["transitions"] >= 302 and replayed["ignored"] >= 1900


async def test_seedlings_potted_up_and_planted_out_at_once_go_one_way(tray, session, monkeypatch):
    await tray.step({"type": "sow", "cells": 2})
    await tray.step({"type": "sprout", "id": 1})
    plant_id = await tray.plant_id(1)

    # StartMove(t1), StartMove(t2), Move(t2), then Move(t1): the first to read is the last to move.
    potted, planted = await in_order(
        session, Held(monkeypatch, "lock_pot", greenhouse_service), tray.pot_up(plant_id), tray.plant_out(plant_id, 1)
    )

    assert (potted.status_code, planted.status_code) == (409, 200)
    assert await tray.view() == {
        "home": ["bed", "tray", "none"], "first": [0, 1, 0], "cells": [1, 1, 0], "up": [True, True, False],
        "bedCount": [1, 0, 0], "sown": 2,
    }
