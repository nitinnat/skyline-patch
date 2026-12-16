from datetime import timedelta

import pytest
from sqlalchemy import func, select

from app.hive.models import Hive
from app.models import CareLog, OwnedDecoration
from app.workshop.candles import CANDLE_OZ, OUNCES, WAX_PER_POUND
from tests.conftest import DEFAULT_NOW

TODAY = DEFAULT_NOW.date()


async def collected(session, garden, jars: int) -> None:
    session.add(Hive(garden_id=garden.id, since=TODAY, jars=jars))
    await session.commit()


async def pour(client):
    return await client.post("/api/workshop/candles")


def test_the_wax_ratio_is_the_middle_of_the_sourced_range():
    assert 0.01 <= WAX_PER_POUND <= 0.02


async def test_no_honey_collected_means_no_wax_and_no_candle(client, garden):
    view = (await client.get("/api/workshop/candles")).json()

    assert (view["jars"], view["wax_oz"], view["candles"]) == (0, 0, [])
    assert view["source"].startswith("https://extension.usu.edu/")
    assert (await pour(client)).status_code == 409


async def test_collected_jars_give_wax_at_the_ratio_and_each_candle_takes_its_share(client, session, garden):
    await collected(session, garden, 12)

    assert (await client.get("/api/workshop/candles")).json()["wax_oz"] == round(12 * WAX_PER_POUND * OUNCES, 2)
    first = await pour(client)
    second = await pour(client)

    assert first.status_code == 201 and second.status_code == 409
    assert first.json() | {"id": 0} == {"id": 0, "poured_on": TODAY.isoformat(),
                                        "ready_on": (TODAY + timedelta(days=1)).isoformat(), "ready": False,
                                        "decoration_id": None}
    assert (await client.get("/api/workshop/candles")).json()["wax_oz"] == round(12 * WAX_PER_POUND * OUNCES - CANDLE_OZ, 2)


async def test_a_candle_cures_a_day_then_goes_to_the_shed_as_a_farm_piece_once(client, session, garden, set_now):
    await collected(session, garden, 10)
    candle = (await pour(client)).json()
    url = f"/api/workshop/candles/{candle['id']}/set-out"

    assert (await client.post(url)).status_code == 409
    set_now(DEFAULT_NOW + timedelta(days=1))
    out = await client.post(url)

    assert out.status_code == 200 and out.json()["ready"]
    decoration = await session.get(OwnedDecoration, out.json()["decoration_id"])
    assert (decoration.item_key, decoration.x, decoration.y) == ("beeswax_candles", None, None)
    assert (await client.post(url)).status_code == 409
    farm = (await client.get("/api/farm")).json()
    assert {"key": "beeswax_candles", "price": 0} | farm["made"][0] == farm["made"][0]
    assert all(item["key"] != "beeswax_candles" for item in farm["catalogue"])


async def test_a_made_candle_cannot_be_bought(client, garden):
    assert (await client.post("/api/farm/buy", json={"item_key": "beeswax_candles"})).status_code == 404


async def test_an_unknown_candle_is_not_found_and_pouring_writes_no_care(client, session, garden):
    await collected(session, garden, 10)
    candle = (await pour(client)).json()

    assert (await client.post(f"/api/workshop/candles/{candle['id'] + 1000}/set-out")).status_code == 404
    assert await session.scalar(select(func.count(CareLog.id))) == 0


@pytest.mark.parametrize("candle_id", ["0", "-1", "x", str(2**31)])
async def test_bad_candle_ids_are_refused(client, garden, candle_id):
    assert (await client.post(f"/api/workshop/candles/{candle_id}/set-out")).status_code == 422
