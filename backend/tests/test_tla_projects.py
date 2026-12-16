"""Conformance with specs/projects: Winter Keeper's claims over two winters, replayed against the real claim route,
and the race of Projects.race.cfg between two claims played with two real transactions."""

import asyncio
from dataclasses import replace
from datetime import date, datetime, timedelta
from pathlib import Path

import pytest
from fastapi import HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.farm.catalogue import LANDMARK_FOR
from app.models import Garden, Limit, OwnedDecoration, Quest, QuestKind, QuestStatus
from app.projects.catalogue import PROJECTS
from app.projects.models import ProjectClaim
from app.projects.service import claim_project
from tests.conftest import DEFAULT_NOW
from tests.test_races import blocked_or_done
from tests.tla import load
from tests.tla_requests import follow, whole_requests

GRAPH = Path(__file__).parent / "projects.tla.json"
KEY, TARGET = "winter_keeper", 2
PURSE = PROJECTS[KEY].purse
# The spec's season-years 1 and 2: a day inside each winter, and the winter's first day.
WINTERS = {1: (DEFAULT_NOW, date(2025, 12, 1)), 2: (datetime(2026, 12, 15, 18, tzinfo=DEFAULT_NOW.tzinfo), date(2026, 12, 1))}


@pytest.fixture
def keeper(monkeypatch):
    project = PROJECTS[KEY]
    monkeypatch.setitem(PROJECTS, KEY, replace(project, steps=(replace(project.steps[0], target=TARGET),)))


class Winters:
    def __init__(self, client, session, set_now, garden, pot, plant) -> None:
        self.client, self.session, self.set_now = client, session, set_now
        self.garden, self.pot, self.plant = garden, pot, plant
        self.year = 1

    def nights(self, year: int):
        return select(Quest).where(Quest.kind == QuestKind.protect, Quest.day >= WINTERS[year][1]).where(
            Quest.day < WINTERS[year][1] + timedelta(days=90)
        )

    async def reset(self, _: dict) -> None:
        self.year = 1
        self.set_now(WINTERS[1][0])
        for table in (ProjectClaim, OwnedDecoration, Quest):
            await self.session.execute(delete(table))
        await self.session.execute(update(Garden).values(coins=0, xp=0))
        await self.session.commit()

    async def step(self, action: dict) -> None:
        nights = (await self.session.scalars(self.nights(self.year).order_by(Quest.day))).all()
        match action["type"]:
            case "gain" if len(nights) < TARGET:
                self.session.add(Quest(
                    garden_id=self.garden.id, day=WINTERS[self.year][1] + timedelta(days=len(nights) + 1),
                    kind=QuestKind.protect, pot_id=self.pot.id, plant_id=self.plant.id, reason="Frost", reward_coins=5,
                    status=QuestStatus.done, answer="done", cause=Limit.cold,
                ))
            case "lose" if nights:
                await self.session.delete(nights[-1])
            case "season" if self.year < len(WINTERS):
                self.year += 1
                self.set_now(WINTERS[self.year][0])
            case "claim":
                await self.client.post(f"/api/projects/{KEY}/claim")
        await self.session.commit()

    async def view(self) -> dict:
        listed = {project["key"]: project for project in (await self.client.get("/api/projects")).json()}
        claims = dict((await self.session.execute(select(ProjectClaim.year, func.count()).group_by(ProjectClaim.year))).all())
        coins = await self.session.scalar(select(Garden.coins))
        assert coins % PURSE == 0
        return {
            "year": self.year,
            "have": listed[KEY]["steps"][0]["have"],
            "claims": [claims.get(WINTERS[year][1].year, 0) for year in WINTERS],
            "coins": coins // PURSE,
            "landmark": await self.session.scalar(
                select(func.count()).where(OwnedDecoration.item_key == LANDMARK_FOR[KEY].key)
            ),
        }


async def test_claiming_follows_the_spec(keeper, client, session, set_now, garden, pot, plant):
    winters = Winters(client, session, set_now, garden, pot, plant)

    replayed = await follow(whole_requests(load(GRAPH), ("gardenLock",)), winters.reset, winters.step, winters.view)

    assert (replayed["states"], replayed["transitions"], replayed["ignored"]) == (18, 33, 39)


# Projects.race.cfg: two claims at once, played with two transactions. Each comment names the spec's step.


async def test_a_second_claim_while_the_first_is_under_way_waits_and_is_refused(keeper, engine, session, garden, pot, plant):
    session.add_all(
        Quest(garden_id=garden.id, day=date(2025, 12, day), kind=QuestKind.protect, pot_id=pot.id, plant_id=plant.id,
              reason="Frost", reward_coins=5, status=QuestStatus.done, answer="done", cause=Limit.cold)
        for day in (2, 3)
    )
    await session.commit()
    async with AsyncSession(engine, expire_on_commit=False) as first, AsyncSession(engine, expire_on_commit=False) as second:
        await claim_project(first, await first.get(Garden, garden.id), KEY, DEFAULT_NOW)  # Lock(t1)
        waiting = asyncio.create_task(claim_project(second, await second.get(Garden, garden.id), KEY, DEFAULT_NOW))
        await blocked_or_done(session, waiting)
        assert not waiting.done()  # Lock(t2) is not enabled while t1 holds the garden row
        await first.commit()  # Commit(t1)
        with pytest.raises(HTTPException, match="already claimed"):  # Lock(t2) finds the claim
            async with asyncio.timeout(5):
                await waiting

    landmarks = select(func.count()).where(OwnedDecoration.item_key == LANDMARK_FOR[KEY].key)
    assert (await session.scalar(select(Garden.coins)), await session.scalar(landmarks)) == (PURSE, 1)
