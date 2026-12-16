from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.catalogue.service import catalogue
from app.catalogue.propagation import viability, viability_of
from app.models import CareLog, CareProfile, LogAction, Plant
from tests.conftest import DEFAULT_NOW
from tests.test_greenhouse import built, greenhouse, sow, tray  # noqa: F401
from tests.test_propagation import propagate


@pytest.fixture
async def basil(session, plant):
    plant.created_at = DEFAULT_NOW - timedelta(days=400)
    plant.variety = "Genovese"
    await session.execute(
        update(CareProfile).where(CareProfile.id == plant.care_profile_id).values(catalogue_key="basil")
    )
    await session.commit()
    return plant


async def tin(client) -> list[dict]:
    r = await client.get("/api/seed-tin")
    assert r.status_code == 200, r.text
    return r.json()


async def test_each_saved_seed_is_a_packet_with_its_year_parent_and_sourced_viability(client, pot, basil, set_now):
    set_now(datetime(2025, 9, 20, 18, 0, tzinfo=UTC))
    older = (await propagate(client, basil.id, "seed")).json()["log_id"]
    set_now(DEFAULT_NOW)
    newer = (await propagate(client, basil.id, "seed")).json()["log_id"]
    await propagate(client, basil.id, "cutting")

    packets = await tin(client)

    assert [p["log_id"] for p in packets] == [newer, older]
    packet = packets[1]
    assert packet["saved_on"] == "2025-09-20"
    assert (packet["parent"]["id"], packet["parent"]["name"], packet["parent"]["growing"]) == (basil.id, "basil", True)
    assert (packet["viability"]["low"], packet["viability"]["high"]) == (3, 5)
    assert packet["viability"]["sources"]
    assert packet["sown"] == 0


async def test_a_packet_from_a_plant_with_no_sourced_years_shows_none(client, session, pot, plant):
    plant.created_at = DEFAULT_NOW - timedelta(days=30)
    await session.commit()
    await propagate(client, plant.id, "seed")

    [packet] = await tin(client)

    assert packet["viability"] is None


async def test_a_tray_sown_from_a_packet_grows_its_parents_seed_and_names_the_packet(
    client, session, pot, basil, tray  # noqa: F811
):
    log_id = (await propagate(client, basil.id, "seed")).json()["log_id"]

    r = await client.post(f"/api/greenhouse/trays/{tray}/sowings", json={"packet": log_id, "cells": 4})

    assert r.status_code == 201, r.text
    sown = await session.get(Plant, r.json()["plant_id"])
    assert (sown.name, sown.variety, sown.parent_log_id, sown.care_profile_id) == (
        "basil", None, log_id, basil.care_profile_id
    )
    [sowing] = (await greenhouse(client))["trays"][0]["sowings"]
    assert (sowing["name"], sowing["cells"]) == ("basil", 4)
    assert (await tin(client))[0]["sown"] == 1
    logs = await session.scalars(select(CareLog.action).where(CareLog.plant_id == sown.id))
    assert list(logs) == [LogAction.sown]


async def test_only_a_saved_seed_packet_of_this_garden_sows(client, session, pot, basil, tray):  # noqa: F811
    cutting = (await propagate(client, basil.id, "cutting")).json()["log_id"]

    for packet in (cutting, 999_999):
        r = await client.post(f"/api/greenhouse/trays/{tray}/sowings", json={"packet": packet, "cells": 2})
        assert r.status_code == 422, r.text


@pytest.mark.parametrize(
    "body",
    [
        {"cells": 2},
        {"catalogue_key": "tomato", "packet": 1, "cells": 2},
        {"packet": 0, "cells": 2},
        {"packet": "one", "cells": 2},
    ],
)
async def test_a_sowing_names_exactly_one_seed(client, tray, body):  # noqa: F811
    r = await client.post(f"/api/greenhouse/trays/{tray}/sowings", json=body)

    assert r.status_code == 422, r.text


async def test_catalogue_sowing_still_works(client, tray):  # noqa: F811
    assert (await sow(client, tray)).status_code == 201


def test_viability_matches_a_species_then_its_genus():
    assert (viability_of("basil").low, viability_of("basil").high) == (3, 5)
    assert viability_of("habanero").species == "Capsicum"
    assert viability_of("snake-plant") is None
    assert viability_of(None) is None


def test_every_viability_has_a_range_a_source_and_a_catalogue_plant():
    names = {entry.scientific_name for entry in catalogue().by_key.values()}
    for species, fact in viability().items():
        assert 1 <= fact.low <= fact.high <= 10, species
        assert fact.sources, species
        assert any(name == species or name.startswith(f"{species} ") for name in names), species
