"""Conformance with specs/picks: picks and feeds, their undo, and whose journal each one is in as plants are potted up
from a tray, removed and replaced, replayed against the real routes and `owned_logs`."""

from datetime import timedelta
from pathlib import Path

import pytest
from sqlalchemy import delete, func, select, update

from app.farm.catalogue import GREENHOUSE
from app.journal import router as journal_router
from app.journal.service import owned_logs
from app.models import AnswerUndo, CareLog, LogAction, Plant
from tests.conftest import DEFAULT_NOW
from tests.test_greenhouse import give
from tests.tla import load
from tests.tla_requests import follow

# Each graph with its bounds (plants, entries and days) and the states, transitions and steps left out it replays.
GRAPHS = {"picks.tla.json": (3, 1, 1), "picks.days.tla.json": (1, 1, 2)}
REPLAYED = {"picks.tla.json": (205, 573, 1682), "picks.days.tla.json": (22, 33, 99)}
KINDS = {LogAction.picked: "pick", LogAction.fed: "feed"}
UNDONE = {"kind": "undone", "day": 0, "pot": "none", "plant": 0}


class Bench:
    """The spec's plants are sown at the start, numbered in the order the database numbers them, and its entries in the
    order they are written. Each step is a minute after the one before, so entries and moves keep their order in time.
    A reset puts the seedlings back in their tray and takes away what the steps wrote."""

    def __init__(self, client, session, set_now, garden, tray_id: int, pot_id: int, bounds: tuple[int, int, int]) -> None:
        self.client, self.session, self.set_now, self.garden = client, session, set_now, garden
        self.plants_most, self.logs_most, self.days = bounds
        self.pots = {tray_id: "tray", pot_id: "pot"}
        self.ids = {name: pot for pot, name in self.pots.items()}

    async def sow(self) -> None:
        self.set_now(DEFAULT_NOW - timedelta(hours=1))
        sowing = {"catalogue_key": "tomato", "cells": 1, "sown_on": str(DEFAULT_NOW.date() - timedelta(days=7))}
        for _ in range(self.plants_most):
            sown = await self.client.post(f"/api/greenhouse/trays/{self.ids['tray']}/sowings", json=sowing)
            await self.client.post(f"/api/greenhouse/sowings/{sown.json()['plant_id']}/sprouted")
        self.sown = await self.session.scalar(select(func.max(CareLog.id)))

    async def reset(self, _: dict) -> None:
        self.day, self.now, self.written = 1, DEFAULT_NOW, []
        self.set_now(self.now)
        await self.session.execute(delete(AnswerUndo))
        await self.session.execute(delete(CareLog).where(CareLog.id > self.sown))
        await self.session.execute(update(Plant).values(pot_id=self.ids["tray"], removed_at=None, removed_reason=None))
        await self.session.commit()

    async def plants(self) -> list[Plant]:
        return (await self.session.scalars(select(Plant).order_by(Plant.id).execution_options(populate_existing=True))).all()

    async def write(self, response) -> None:
        if response.status_code in (200, 201) and (log_id := response.json()["log_id"]) not in self.written:
            self.written.append(log_id)

    async def step(self, action: dict) -> None:
        self.now += timedelta(minutes=1)
        self.set_now(self.now)
        plants = await self.plants()
        plant = plants[action["plant"] - 1] if "plant" in action and action["plant"] <= len(plants) else None
        match action["type"]:
            case "potUp" if plant:
                await self.client.post(f"/api/greenhouse/sowings/{plant.id}/pot-up", json={"pot_id": self.ids["pot"]})
            case "remove" if plant and plant.pot_id == self.ids["pot"]:
                await self.client.delete(f"/api/plants/{plant.id}", params={"reason": "removed"})
            case "pick" if plant and plant.pot_id == self.ids["pot"] and len(self.written) < self.logs_most:
                await self.write(await self.client.post(f"/api/plants/{plant.id}/picked"))
            case "feed" if len(self.written) < self.logs_most:
                await self.write(await self.client.post(f"/api/pots/{self.ids['pot']}/fed", json={}))
            case "undo" if action["log"] <= len(self.written):
                await self.client.post("/api/answers/undo", json={"log_ids": [self.written[action["log"] - 1]]})
            case "day" if self.day < self.days:
                self.day += 1
                self.now += timedelta(days=1)
                self.set_now(self.now)

    async def view(self) -> dict:
        plants = await self.plants()
        number = {plant.id: n for n, plant in enumerate(plants, 1)}
        rows = {log.id: log for log in await self.session.scalars(select(CareLog).where(CareLog.id.in_(self.written)))}
        owned = (await self.session.execute(owned_logs(self.garden, plants, CareLog.id.in_(self.written)))).all()
        first = DEFAULT_NOW.date()

        def entry(log: CareLog | None) -> dict:
            if log is None:
                return UNDONE
            day = (log.created_at.astimezone(DEFAULT_NOW.tzinfo).date() - first).days + 1
            return {"kind": KINDS[log.action], "day": day, "pot": self.pots[log.pot_id], "plant": number.get(log.plant_id, 0)}

        def home(plant: Plant) -> dict:
            return {"pot": self.pots[plant.pot_id], "gone": plant.removed_at is not None}

        return {
            "day": self.day,
            "home": [home(plant) for plant in plants],
            "logs": [entry(rows.get(log_id)) for log_id in self.written],
            "owns": [sorted(self.written.index(row.id) + 1 for row in owned if row.owner == plant.id) for plant in plants],
        }


@pytest.fixture(params=GRAPHS)
async def bench(request, client, session, set_now, garden, pot, monkeypatch) -> Bench:
    monkeypatch.setattr(journal_router, "harvest_now", lambda *_: True)
    await give(session, GREENHOUSE.price)
    assert (await client.post("/api/greenhouse/build")).status_code == 200
    tray_id = (await client.post("/api/greenhouse/trays")).json()["id"]
    bench = Bench(client, session, set_now, garden, tray_id, pot.id, GRAPHS[request.param])
    bench.graph = request.param
    await bench.sow()
    return bench


async def test_picks_feeds_and_their_owners_follow_the_spec(bench):
    replayed = await follow(load(Path(__file__).parent / bench.graph), bench.reset, bench.step, bench.view)

    assert (replayed["states"], replayed["transitions"], replayed["ignored"]) == REPLAYED[bench.graph]


@pytest.mark.parametrize("bench", ["picks.tla.json"], indirect=True)
async def test_a_pot_feed_is_owned_by_the_plants_in_the_pot_then_and_no_others(bench):
    await bench.reset({})
    for action in ({"type": "potUp", "plant": 1}, {"type": "potUp", "plant": 2}, {"type": "remove", "plant": 1},
                   {"type": "potUp", "plant": 3}, {"type": "feed"}):
        await bench.step(action)

    assert (await bench.view())["owns"] == [[], [1], [1]]
    await bench.reset({})
    for action in ({"type": "potUp", "plant": 1}, {"type": "potUp", "plant": 2}, {"type": "feed"},
                   {"type": "potUp", "plant": 3}):
        await bench.step(action)

    assert (await bench.view())["owns"] == [[1], [1], []]
