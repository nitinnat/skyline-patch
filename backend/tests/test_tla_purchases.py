"""Conformance with specs/purchases: a buy delivered any number of times, replayed against the two real buy routes,
and the interleavings of Purchases.race.cfg played with two real transactions."""

import asyncio
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.farm.catalogue import ITEMS
from app.farm.service import buy_item
from app.interior.catalogue import PIECES
from app.interior.models import OwnedFurniture
from app.interior.service import buy_piece
from app.models import Garden, OwnedDecoration
from app.quests.economy import level_need
from tests.conftest import DEFAULT_NOW
from tests.test_races import blocked_or_done
from tests.tla import load
from tests.tla_requests import follow, whole_requests

GRAPH = Path(__file__).parent / "purchases.tla.json"
LOCKS = ("claim", "gardenLock")
REQUESTS = {name: uuid4() for name in "abc"}
LEVEL_TWO = level_need(1)


class Shop:
    """One of the two shops. The spec counts coins in prices, so its balance is the garden's over the ware's price."""

    def __init__(self, engine, path: str, ware, table) -> None:
        self.engine, self.path, self.ware, self.table = engine, path, ware, table

    def session(self) -> AsyncSession:
        return AsyncSession(self.engine, expire_on_commit=False)

    async def reset(self, start: dict) -> None:
        async with self.session() as session:
            await session.execute(delete(self.table))
            await session.execute(update(Garden).values(coins=start["coins"] * self.ware.price, xp=LEVEL_TWO))
            await session.commit()

    async def buy(self, session: AsyncSession, request: UUID) -> dict:
        garden = await session.scalar(select(Garden))
        if self.table is OwnedDecoration:
            return await buy_item(session, garden, self.ware.key, request, DEFAULT_NOW)
        return await buy_piece(session, garden, self.ware.key, request)

    async def view(self) -> dict:
        async with self.session() as session:
            rows = dict((await session.execute(select(self.table.request_id, func.count()).group_by(self.table.request_id))).all())
            coins = await session.scalar(select(Garden.coins))
            assert coins % self.ware.price == 0
            return {"coins": coins // self.ware.price, "owned": {name: rows.get(request, 0) for name, request in REQUESTS.items()}}


@pytest.fixture(params=["decorations", "furniture"])
def shop(request, engine, session, garden) -> Shop:
    if request.param == "decorations":
        return Shop(engine, "/api/farm/buy", ITEMS["stepping_stone"], OwnedDecoration)
    return Shop(engine, "/api/farm/furniture/buy", PIECES["plant_stand"], OwnedFurniture)


async def test_buying_follows_the_spec(shop, client):
    graph = whole_requests(load(GRAPH), LOCKS)

    async def deliver(action: dict) -> None:
        await client.post(shop.path, json={"item_key": shop.ware.key, "request_id": str(REQUESTS[action["request"]])})

    replayed = await follow(graph, shop.reset, deliver, shop.view)

    assert (replayed["states"], replayed["transitions"], replayed["ignored"]) == (7, 9, 12)


# Purchases.race.cfg: the interleavings of two deliveries, played with two transactions. Each comment names the spec's step.


async def test_a_buy_delivered_again_while_the_first_is_under_way_waits_and_pays_nothing(shop, session):
    await shop.reset({"coins": 2})
    async with shop.session() as first, shop.session() as second:
        bought = await shop.buy(first, REQUESTS["a"])  # Buy(t1, a) and Spend(t1): the row is in the index, uncommitted
        waiting = asyncio.create_task(shop.buy(second, REQUESTS["a"]))
        await blocked_or_done(session, waiting)
        assert not waiting.done()  # Buy(t2, a) is not enabled while t1 holds the claim
        await first.commit()  # Commit(t1)
        async with asyncio.timeout(5):
            repeated = await waiting  # Buy(t2, a) finds the request bought
        await second.commit()

    first_piece, piece = (next(value for name, value in answer.items() if name != "coins") for answer in (bought, repeated))
    assert (repeated["coins"], piece.id, piece.request_id) == (shop.ware.price, first_piece.id, REQUESTS["a"])
    assert await shop.view() == {"coins": 1, "owned": {"a": 1, "b": 0, "c": 0}}


async def test_a_buy_delivered_again_while_the_first_is_refused_is_refused_too(shop, session):
    await shop.reset({"coins": 1})
    async with shop.session() as other, shop.session() as first, shop.session() as second:
        await shop.buy(other, REQUESTS["b"])  # Buy(t3, b) and Spend(t3) take the garden row
        refused = asyncio.create_task(shop.buy(first, REQUESTS["a"]))  # Buy(t1, a); Spend(t1) waits for the garden row
        await blocked_or_done(session, refused)
        waiting = asyncio.create_task(shop.buy(second, REQUESTS["a"]))
        await asyncio.sleep(0.2)
        assert not refused.done() and not waiting.done()  # Buy(t2, a) is not enabled while t1 holds the claim
        await other.commit()  # Commit(t3)
        with pytest.raises(HTTPException, match="Not enough coins"):  # Spend(t1) finds the balance spent
            async with asyncio.timeout(5):
                await refused
        await first.rollback()  # the refusal lets the claim go
        with pytest.raises(HTTPException, match="Not enough coins"):  # Buy(t2, a) and Spend(t2)
            async with asyncio.timeout(5):
                await waiting

    assert await shop.view() == {"coins": 0, "owned": {"a": 0, "b": 1, "c": 0}}
