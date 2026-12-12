from uuid import uuid4

import pytest
from sqlalchemy import func, select, update

from app.beds.models import RaisedBed
from app.farm.catalogue import BEDS, GREENHOUSE, HOME, ITEMS, LAND, MATERIALS
from app.interior.catalogue import PIECES
from app.interior.models import OwnedFurniture
from app.models import Garden, OwnedDecoration
from app.quests.economy import level_need

SHOPS = {
    "/api/farm/buy": (ITEMS["lantern"], OwnedDecoration, "decoration"),
    "/api/farm/furniture/buy": (PIECES["plant_stand"], OwnedFurniture, "furniture"),
}


async def give(session, coins: int) -> None:
    await session.execute(update(Garden).values(coins=coins, xp=sum(level_need(level) for level in range(1, 40))))
    await session.commit()


async def coins(session) -> int:
    return await session.scalar(select(Garden.coins))


async def count(session, table) -> int:
    return await session.scalar(select(func.count()).select_from(table))


@pytest.mark.parametrize("path", SHOPS)
async def test_a_buy_delivered_twice_pays_once_and_answers_with_the_same_piece(client, session, garden, path):
    ware, table, name = SHOPS[path]
    await give(session, ware.price * 3)
    tap = {"item_key": ware.key, "request_id": str(uuid4())}

    first = await client.post(path, json=tap)
    again = await client.post(path, json=tap)

    assert (first.status_code, again.status_code) == (200, 200)
    assert again.json() == first.json() == {"coins": ware.price * 2, name: first.json()[name]}
    assert await coins(session) == ware.price * 2 and await count(session, table) == 1


@pytest.mark.parametrize("path", SHOPS)
async def test_each_new_buy_of_the_same_piece_pays_again(client, session, garden, path):
    ware, table, _ = SHOPS[path]
    await give(session, ware.price * 3)

    for _ in range(2):
        await client.post(path, json={"item_key": ware.key, "request_id": str(uuid4())})
    await client.post(path, json={"item_key": ware.key})

    assert await coins(session) == 0 and await count(session, table) == 3


@pytest.mark.parametrize("path", SHOPS)
async def test_a_refused_buy_sent_again_once_the_coins_are_there_buys_once(client, session, garden, path):
    ware, table, _ = SHOPS[path]
    await give(session, ware.price - 1)
    tap = {"item_key": ware.key, "request_id": str(uuid4())}

    refused = await client.post(path, json=tap)
    await give(session, ware.price * 2)
    bought = [await client.post(path, json=tap) for _ in range(2)]

    assert refused.status_code == 409 and await count(session, table) == 1
    assert [response.json()["coins"] for response in bought] == [ware.price, ware.price]


async def test_a_repeated_buy_answers_with_the_balance_as_it_is_now(client, session, garden):
    ware = ITEMS["lantern"]
    await give(session, ware.price)
    tap = {"item_key": ware.key, "request_id": str(uuid4())}

    await client.post("/api/farm/buy", json=tap)
    await give(session, 500)
    again = await client.post("/api/farm/buy", json=tap)

    assert again.json()["coins"] == 500


async def test_a_vegetable_bed_bought_twice_by_one_tap_is_one_bed(client, session, garden):
    bed = BEDS[0]
    await give(session, bed.price * 2)
    tap = {"item_key": bed.key, "request_id": str(uuid4())}

    for _ in range(2):
        assert (await client.post("/api/farm/buy", json=tap)).status_code == 200

    assert await count(session, RaisedBed) == 1 and await coins(session) == bed.price


async def test_a_request_id_that_is_no_uuid_is_refused(client, session, garden):
    await give(session, 500)

    response = await client.post("/api/farm/buy", json={"item_key": "lantern", "request_id": "tap"})

    assert response.status_code == 422 and await coins(session) == 500


@pytest.mark.parametrize(
    ("path", "body", "price"),
    [
        ("/api/farm/buy", {"item_key": "lantern"}, ITEMS["lantern"].price),
        ("/api/farm/furniture/buy", {"item_key": "plant_stand"}, PIECES["plant_stand"].price),
        ("/api/farm/home/upgrade", {"key": HOME[0].key}, HOME[0].price),
        (f"/api/farm/land/{LAND[0].key}", None, LAND[0].price),
        ("/api/farm/landscape", {"kind": "gravel", "spots": [{"x": 10, "y": 20, "layer": "ground"}]}, MATERIALS["gravel"].price),
        ("/api/greenhouse/build", None, GREENHOUSE.price),
    ],
)
async def test_everything_coins_buy_refuses_a_short_balance_the_same_way(client, session, garden, path, body, price):
    await give(session, price - 1)

    response = await client.post(path, json=body)

    assert (response.status_code, response.json()) == (409, {"detail": "Not enough coins."})
    assert await coins(session) == price - 1
