import asyncio

import pytest
from sqlalchemy import select, update

from app.farm.catalogue import HOME
from app.models import Garden
from app.quests.economy import level_need

NOT_ENOUGH = {"detail": "Not enough coins."}


def xp_for(level: int) -> int:
    return sum(level_need(earlier) for earlier in range(1, level))


async def give(session, coins: int, level: int = 30, home_level: int = 0) -> None:
    await session.execute(update(Garden).values(coins=coins, xp=xp_for(level), home_level=home_level))
    await session.commit()


async def upgrade(client, key: str):
    return await client.post("/api/farm/home/upgrade", json={"key": key})


async def home(session) -> tuple[int, int]:
    return tuple((await session.execute(select(Garden.coins, Garden.home_level))).one())


async def test_the_farm_lists_the_home_upgrades_and_starts_with_none_built(client, garden):
    payload = (await client.get("/api/farm")).json()

    assert payload["home_level"] == 0
    assert payload["home"] == [
        {"key": "window_boxes", "name": "Window boxes and shutters", "level": 4, "price": 250},
        {"key": "porch", "name": "Covered porch", "level": 8, "price": 600},
        {"key": "chimney", "name": "Stone chimney and hearth", "level": 13, "price": 1000},
        {"key": "loft", "name": "Loft with a dormer window", "level": 19, "price": 1200},
    ]


async def test_each_upgrade_is_bought_in_turn_at_its_level(client, session, garden):
    for built, step in enumerate(HOME):
        await give(session, step.price + 5, step.level, built)

        response = await upgrade(client, step.key)

        assert response.status_code == 200 and response.json() == {"coins": 5, "home_level": built + 1}
        assert await home(session) == (5, built + 1)
    assert (await client.get("/api/farm")).json()["home_level"] == len(HOME)


async def test_an_upgrade_waits_for_its_level(client, session, garden):
    await give(session, 5000, HOME[1].level - 1, 1)

    response = await upgrade(client, "porch")

    assert response.status_code == 409 and response.json() == {"detail": "Unlocks at level 8."}
    assert await home(session) == (5000, 1)


@pytest.mark.parametrize("balance", [0, 599])
async def test_an_upgrade_without_the_coins_is_refused_calmly(client, session, garden, balance):
    await give(session, balance, home_level=1)

    response = await upgrade(client, "porch")

    assert response.status_code == 409 and response.json() == NOT_ENOUGH
    assert await home(session) == (balance, 1)


async def test_an_upgrade_cannot_be_bought_before_the_one_before_it(client, session, garden):
    await give(session, 5000, home_level=1)

    response = await upgrade(client, "chimney")

    assert response.status_code == 409 and response.json() == {"detail": "Covered porch comes first."}
    assert await home(session) == (5000, 1)


async def test_a_built_upgrade_is_not_bought_again(client, session, garden):
    await give(session, 5000, home_level=2)

    response = await upgrade(client, "window_boxes")

    assert response.status_code == 409 and response.json() == {"detail": "Window boxes and shutters is already built."}
    assert await home(session) == (5000, 2)


async def test_an_unknown_upgrade(client, session, garden):
    await give(session, 5000)

    response = await upgrade(client, "moat")

    assert response.status_code == 404 and response.json() == {"detail": "Upgrade not found."}


async def test_two_taps_on_the_same_upgrade_at_once_build_it_once(client, session, garden):
    await give(session, 5000)

    async with asyncio.timeout(10):
        responses = await asyncio.gather(upgrade(client, "window_boxes"), upgrade(client, "window_boxes"))

    assert sorted(response.status_code for response in responses) == [200, 409]
    assert await home(session) == (4750, 1)


async def test_two_upgrades_at_once_with_coins_for_one_spend_once(client, session, garden):
    await give(session, 1000, home_level=1)

    async with asyncio.timeout(10):
        responses = await asyncio.gather(upgrade(client, "porch"), upgrade(client, "chimney"))

    assert [response.status_code for response in responses] == [200, 409]
    assert await home(session) == (400, 2)


async def test_an_upgrade_and_a_shop_buy_at_once_never_overspend(client, session, garden):
    await give(session, 500)

    async with asyncio.timeout(10):
        responses = await asyncio.gather(
            upgrade(client, "window_boxes"), client.post("/api/farm/buy", json={"item_key": "bench"})
        )

    assert sorted(response.status_code for response in responses) == [200, 409]
    assert (await home(session))[0] in (250, 120)


async def test_upgrading_leaves_experience_alone(client, session, garden):
    await give(session, HOME[0].price, HOME[0].level)

    await upgrade(client, "window_boxes")

    assert await session.scalar(select(Garden.xp)) == xp_for(HOME[0].level)
