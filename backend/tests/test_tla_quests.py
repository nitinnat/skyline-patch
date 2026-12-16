"""Conformance with specs/quests: the quest lifecycle and the coins, replayed against the real sync, answer, undo and
buy, and the two-request interleavings of Quests.race.cfg and Quests.undo.cfg played with two real transactions."""

import asyncio
import json
from datetime import date, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from fastapi import HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.farm.catalogue import ITEMS
from app.farm.service import buy_item
from app.garden.service import lock_pot, remove_plant
from app.models import AnswerUndo, CareLog, Garden, OwnedDecoration, Plant, Pot, Quest, QuestKind
from app.quests import sync as sync_module
from app.quests.actions import complete_quest, undo_answers
from app.quests.economy import REWARD
from app.quests.rules import draft
from app.quests.schemas import CompleteIn
from app.quests.sync import Synced, sync_quests
from tests.conftest import DEFAULT_NOW
from tests.fakes import open_meteo
from tests.test_races import blocked_or_done
from tests.tla import load
from tests.tla_requests import follow, whole_requests

GRAPHS = Path(__file__).parent
LOCKS = ("questLock", "gardenLock")
ITEM = ITEMS["stepping_stone"]
ANSWER = {"protect": "done", "look_in": "looks_good"}
MAX_DAY = 2


class Game:
    """The spec's steps as calls of the real services, each in a session of its own, as a request is."""

    def __init__(self, engine, monkeypatch, set_now, pot, plant) -> None:
        self.engine, self.monkeypatch, self.set_now, self.pot_id, self.plant_id = engine, monkeypatch, set_now, pot.id, plant.id
        self.now, self.replanting = DEFAULT_NOW, False

    def wind(self, now: datetime) -> None:
        self.now = now
        self.set_now(now)

    def session(self) -> AsyncSession:
        return AsyncSession(self.engine, expire_on_commit=False)

    def day(self, number: int) -> date:
        return garden_today("America/Chicago", DEFAULT_NOW) + timedelta(days=number - 1)

    async def reset(self, start: dict) -> None:
        self.wind(DEFAULT_NOW)
        async with self.session() as session:
            for table in (CareLog, AnswerUndo, Quest, OwnedDecoration):
                await session.execute(delete(table))
            await session.execute(update(Garden).values(coins=start["coins"], xp=0))
            await session.execute(update(Pot).values(sheltered=False))
            await session.execute(update(Plant).values(last_looked_on=None))
            await session.commit()

    async def replant(self) -> None:
        """Removing the plant and planting another in its pot is a step the spec does not see when the sync after it
        asks for the graph's slot: the sync retargets that slot's row to the new plant, and what the row has paid
        stays. A slot the sync does not ask for is expired with its plant instead, which the spec does not model."""
        async with self.session() as session:
            await lock_pot(session, self.pot_id)
            plant = await session.get_one(Plant, self.plant_id)
            await remove_plant(session, plant, "removed", self.now)
            replanted = Plant(pot_id=self.pot_id, care_profile_id=plant.care_profile_id, name="mint", stage=plant.stage)
            session.add(replanted)
            await session.commit()
            self.plant_id = replanted.id

    async def sync(self, asked: list[str]) -> None:
        """The rules are the spec's `asked`: whatever they are, they ask for these slots."""
        if self.replanting and asked:
            await self.replant()
        drafts = [draft(QuestKind(slot), self.pot_id, self.plant_id, "The spec asks for it.") for slot in asked]
        self.monkeypatch.setattr(sync_module, "generate_quests", lambda *_: drafts)
        async with self.session() as session, httpx.AsyncClient(transport=httpx.MockTransport(open_meteo)) as http:
            await sync_quests(session, await session.scalar(select(Garden)), self.now, http)
            await session.commit()

    async def answer(self, session: AsyncSession, slot: str, day: int) -> None:
        quest_id = await session.scalar(
            select(Quest.id).where(Quest.kind == QuestKind(slot), Quest.day == self.day(day))
        )
        if quest_id is None:
            raise HTTPException(404, "Quest not found.")
        garden = await session.scalar(select(Garden))
        synced = Synced(garden_today(garden.timezone, self.now), {}, [])
        await complete_quest(session, garden, synced, quest_id, CompleteIn(answer=ANSWER[slot]), self.now)

    async def undo(self, session: AsyncSession, slot: str, day: int) -> None:
        """The spec undoes a quest's answer, and the code the care log row that answer added."""
        log_id = await session.scalar(
            select(CareLog.id)
            .join(Quest, Quest.id == CareLog.quest_id)
            .where(Quest.kind == QuestKind(slot), Quest.day == self.day(day))
        )
        if log_id is None:
            raise HTTPException(404, "Entry not found.")
        await undo_answers(session, await session.scalar(select(Garden)), [log_id], self.now)

    async def buy(self, session: AsyncSession) -> None:
        await buy_item(session, await session.scalar(select(Garden)), ITEM.key, uuid4(), self.now)

    async def step(self, action: dict) -> None:
        if action["type"] == "sync":
            await self.sync(action["asked"])
        elif action["type"] == "next_day":
            if garden_today("America/Chicago", self.now) < self.day(MAX_DAY):
                self.wind(self.now + timedelta(days=1))
        else:
            async with self.session() as session:
                try:
                    if action["type"] == "buy":
                        await self.buy(session)
                    else:
                        await getattr(self, action["type"])(session, action["slot"], action["day"])
                    await session.commit()
                except HTTPException:
                    await session.rollback()

    async def view(self, slots: list[str]) -> dict:
        async with self.session() as session:
            quests = {(quest.kind, quest.day): quest for quest in await session.scalars(select(Quest))}
            rows = {
                json.dumps([slot, day]): quests.get((QuestKind(slot), self.day(day)))
                for slot in slots
                for day in range(1, MAX_DAY + 1)
            }
            return {
                "today": (garden_today("America/Chicago", self.now) - self.day(1)).days + 1,
                "status": {row: quest.status.value if quest else "none" for row, quest in rows.items()},
                "paid": {row: int(quest.paid) if quest else 0 for row, quest in rows.items()},
                "coins": await session.scalar(select(Garden.coins)),
                "bought": await session.scalar(select(func.count()).select_from(OwnedDecoration)),
            }


@pytest.fixture
def game(engine, session, monkeypatch, set_now, garden, pot, plant) -> Game:
    return Game(engine, monkeypatch, set_now, pot, plant)


@pytest.mark.parametrize("replanting", [False, True], ids=["same plant", "replanted before each sync"])
@pytest.mark.parametrize(
    ("name", "slot", "states", "transitions"), [("quests", "protect", 70, 150), ("quests_steady", "look_in", 44, 82)]
)
async def test_quests_and_coins_follow_the_spec(game, name, slot, states, transitions, replanting):
    game.replanting = replanting
    graph = whole_requests(load(GRAPHS / f"{name}.tla.json"), LOCKS)
    start = graph["states"][graph["init"][0]]
    assert (start["coins"], REWARD[QuestKind(slot)]) == (ITEM.price, 15 if slot == "protect" else 5)

    replayed = await follow(graph, game.reset, game.step, lambda: game.view([slot]))

    assert replayed["states"] >= states and replayed["transitions"] >= transitions and replayed["ignored"] >= 100


# Quests.race.cfg: the interleavings of two requests, played with two transactions. Each comment names the spec's step.


async def balance(session) -> tuple[int, int]:
    coins = await session.scalar(select(Garden.coins))
    return coins, await session.scalar(select(func.count()).select_from(OwnedDecoration))


async def test_two_buys_at_once_spend_the_coins_once(game, session):
    await game.reset({"coins": ITEM.price})
    async with game.session() as first, game.session() as second:
        await game.buy(first)  # Buy(t1) takes the garden row
        waiting = asyncio.create_task(game.buy(second))
        await blocked_or_done(session, waiting)
        assert not waiting.done()  # Buy(t2) is not enabled while t1 holds the row
        await first.commit()  # BuyCommit(t1)
        with pytest.raises(HTTPException, match="Not enough coins"):  # Buy(t2) finds the balance spent
            async with asyncio.timeout(5):
                await waiting

    assert await balance(session) == (0, 1)


async def test_a_buy_the_balance_cannot_cover_is_refused_without_waiting_for_a_reward(game, session):
    await game.reset({"coins": ITEM.price - REWARD[QuestKind.protect]})
    await game.sync(["protect"])
    async with game.session() as first, game.session() as second:
        await game.answer(first, "protect", 1)  # Answer(t1) and Pay(t1): the reward is written, not committed
        with pytest.raises(HTTPException, match="Not enough coins"):  # Buy(t2) reads the committed balance
            async with asyncio.timeout(5):
                await game.buy(second)
        await first.commit()  # AnswerCommit(t1)

    assert await balance(session) == (ITEM.price, 0)


async def test_two_answers_at_once_pay_the_quest_once(game, session):
    await game.reset({"coins": 0})
    await game.sync(["protect"])
    async with game.session() as first, game.session() as second:
        await game.answer(first, "protect", 1)  # Answer(t1) takes the quest row, Pay(t1) the garden row
        waiting = asyncio.create_task(game.answer(second, "protect", 1))
        await blocked_or_done(session, waiting)
        assert not waiting.done()  # Answer(t2) is not enabled while t1 holds the quest
        await first.commit()  # AnswerCommit(t1)
        with pytest.raises(HTTPException, match="already closed"):  # Answer(t2) finds it done
            async with asyncio.timeout(5):
                await waiting

    assert (await game.view(["protect"]))["paid"] == {'["protect", 1]': 1, '["protect", 2]': 0}
    assert await balance(session) == (REWARD[QuestKind.protect], 0)


# Quests.undo.cfg: an undo beside another request for the same quest.


async def answered_protect(game) -> None:
    await game.reset({"coins": 0})
    await game.sync(["protect"])
    async with game.session() as session:
        await game.answer(session, "protect", 1)
        await session.commit()


async def test_two_undos_at_once_reopen_the_quest_once(game, session):
    await answered_protect(game)
    async with game.session() as first, game.session() as second:
        await game.undo(first, "protect", 1)  # Undo(t1) takes the quest row
        waiting = asyncio.create_task(game.undo(second, "protect", 1))
        await blocked_or_done(session, waiting)
        assert not waiting.done()  # Undo(t2) is not enabled while t1 holds the quest
        await first.commit()  # UndoCommit(t1)
        with pytest.raises(HTTPException, match="already undone"):  # Undo(t2) finds it open
            async with asyncio.timeout(5):
                await waiting

    view = await game.view(["protect"])
    assert (view["status"]['["protect", 1]'], view["paid"]['["protect", 1]']) == ("open", 1)
    assert await balance(session) == (REWARD[QuestKind.protect], 0)


async def test_an_answer_waits_for_an_undo_and_then_earns_nothing(game, session):
    await answered_protect(game)
    async with game.session() as first, game.session() as second:
        await game.undo(first, "protect", 1)  # Undo(t1) takes the quest row
        waiting = asyncio.create_task(game.answer(second, "protect", 1))
        await blocked_or_done(session, waiting)
        assert not waiting.done()  # Answer(t2) is not enabled while t1 holds the quest
        await first.commit()  # UndoCommit(t1)
        async with asyncio.timeout(5):
            await waiting  # Answer(t2) finds it open and paid, and Pay(t2) adds nothing
        await second.commit()  # AnswerCommit(t2)

    view = await game.view(["protect"])
    assert (view["status"]['["protect", 1]'], view["paid"]['["protect", 1]']) == ("done", 1)
    assert await balance(session) == (REWARD[QuestKind.protect], 0)
