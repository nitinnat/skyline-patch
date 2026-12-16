"""Conformance with specs/larder: picks of tomatoes, their counts corrected and undone, and batches of tomato sauce,
replayed against the real routes. The spec counts in batches, so a pick of `n` takes `n` batches' worth."""

from pathlib import Path

import pytest
from sqlalchemy import delete, func, select

from app.journal import router as journal_router
from app.kitchen.methods import BY_KEY
from app.kitchen.models import LarderUse, PantryItem
from app.models import AnswerUndo, CareLog, LogAction
from tests.test_larder import planted
from tests.tla import load
from tests.tla_requests import follow, whole_requests

GRAPH = Path(__file__).parent / "larder.tla.json"
LOCKS = ("rowLock", "gardenLock")
METHOD = "tomato-sauce"
BATCH = BY_KEY[METHOD].amount


class Kitchen:
    """The spec's picks are slots: each holds the latest pick made in it."""

    def __init__(self, client, session, plant) -> None:
        self.client, self.session, self.plant = client, session, plant

    async def reset(self, _: dict) -> None:
        self.slots: dict[int, int] = {}
        for table in (PantryItem, LarderUse, AnswerUndo):
            await self.session.execute(delete(table))
        await self.session.execute(delete(CareLog).where(CareLog.action == LogAction.picked))
        await self.session.commit()

    async def counts(self) -> dict[int, int]:
        rows = await self.session.execute(
            select(CareLog.id, CareLog.amount).where(CareLog.id.in_(self.slots.values()))
            .execution_options(populate_existing=True)
        )
        amounts = dict(rows.all())
        return {slot: amounts.get(log_id, 0) // BATCH for slot, log_id in self.slots.items()}

    async def step(self, action: dict) -> None:
        held = (await self.counts()).get(action.get("pick"), 0)
        match action["type"]:
            case "pick" if held == 0:
                picked = await self.client.post(f"/api/plants/{self.plant.id}/picked", json={"count": action["amount"] * BATCH})
                self.slots[action["pick"]] = picked.json()["log_id"]
            case "correct" if held and action["amount"]:
                await self.client.patch(f"/api/picked/{self.slots[action['pick']]}", json={"count": action["amount"] * BATCH})
            case "correct" if held:
                await self.client.post("/api/answers/undo", json={"log_ids": [self.slots[action["pick"]]]})
            case "batch":
                await self.client.post("/api/kitchen/batches", json={"method": METHOD, "plant_key": "tomato"})

    async def view(self) -> dict:
        counts = await self.counts()
        used = await self.session.scalar(select(func.coalesce(func.sum(LarderUse.amount), 0)))
        return {"picks": [counts.get(slot, 0) for slot in (1, 2)], "used": used // BATCH}


async def test_the_larder_follows_the_spec(client, session, pot, monkeypatch):
    monkeypatch.setattr(journal_router, "harvest_now", lambda *_: True)
    kitchen = Kitchen(client, session, await planted(client, session, pot, "tomato"))

    replayed = await follow(whole_requests(load(GRAPH), LOCKS), kitchen.reset, kitchen.step, kitchen.view)

    assert (replayed["states"], replayed["transitions"], replayed["ignored"]) == (27, 102, 195)
