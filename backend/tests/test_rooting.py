from datetime import timedelta

import pytest

from app.journal.lineage import SILL
from tests.conftest import DEFAULT_NOW
from tests.test_parentage import pot_from
from tests.test_propagation import propagate


@pytest.fixture
async def planted_long_ago(session, plant):
    plant.created_at = DEFAULT_NOW - timedelta(days=60)
    await session.commit()


async def rooting(client) -> list[dict]:
    r = await client.get("/api/farm")
    assert r.status_code == 200, r.text
    return r.json()["rooting"]


async def test_a_logged_cutting_stands_in_a_jar_until_a_pot_is_set_up_from_it(client, area, pot, plant, planted_long_ago):
    log_id = (await propagate(client, plant.id, "cutting")).json()["log_id"]

    [jar] = await rooting(client)
    assert (jar["log_id"], jar["method"], jar["plant"]["name"]) == (log_id, "cutting", plant.name)
    assert jar["plant"]["look"]["leaf_color"]

    assert (await pot_from(client, area, log_id)).status_code == 201
    assert await rooting(client) == []


async def test_only_cuttings_root_in_jars(client, pot, plant, planted_long_ago):
    for method in ("division", "seed"):
        assert (await propagate(client, plant.id, method)).status_code == 201

    assert await rooting(client) == []


async def test_undoing_a_cutting_takes_its_jar_away(client, pot, plant):
    log_id = (await propagate(client, plant.id, "cutting")).json()["log_id"]

    assert (await client.post("/api/answers/undo", json={"log_ids": [log_id]})).status_code == 200
    assert await rooting(client) == []


async def test_the_sill_holds_the_newest_cuttings_first(client, pot, plant, planted_long_ago):
    days = [(DEFAULT_NOW - timedelta(days=back)).date().isoformat() for back in range(SILL + 1)]
    logged = [(await propagate(client, plant.id, "cutting", day)).json()["log_id"] for day in reversed(days)]

    assert [jar["log_id"] for jar in await rooting(client)] == logged[::-1][:SILL]
