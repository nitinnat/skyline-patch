from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import select

from app.db import Base
from app.models import Garden, LogAction, Plant
from tests.test_beds import bed, bed_of, plant as plant_bed, resize  # noqa: F401
from tests.test_harvests import grow, harvest, pepper  # noqa: F401
from tests.test_journal import at, log


async def record(client) -> list[dict]:
    r = await client.get("/api/harvests")
    assert r.status_code == 200, r.text
    return r.json()["years"]


def rows(season: dict) -> list[tuple]:
    return [
        (row["plant"]["name"], row["count"], row["first_on"], row["last_on"], row["place"], row["removed"])
        for row in season["plants"]
    ]


async def everything(session) -> dict[str, list[tuple]]:
    return {
        table.name: [tuple(row) for row in await session.execute(select(table).order_by(*table.primary_key))]
        for table in Base.metadata.sorted_tables
    }


async def test_nothing_harvested_is_an_empty_record(client, garden):
    assert await record(client) == []


async def test_the_record_keeps_every_harvest_by_year_and_season_with_plants_since_cleared(
    client, session, pot, pepper, bed, set_now  # noqa: F811  # a fixture imported from another test module
):
    lettuce = await session.get(Plant, await grow(client, pot, "lettuce"))
    assert (await plant_bed(client, bed, "radish", stage="growing")).status_code == 201
    radish = (await bed_of(client, bed))["plantings"][0]["plant_id"]
    # Half past eleven on New Year's Eve in the garden is already January in UTC.
    new_years_eve = datetime(2025, 12, 31, 23, 30, tzinfo=ZoneInfo("America/Chicago"))
    await log(session, pot, LogAction.picked, new_years_eve, lettuce)
    for day in (date(2026, 5, 30), date(2026, 6, 2), date(2026, 7, 1)):
        await log(session, pot, LogAction.picked, at(day), pepper)
    set_now(at(date(2026, 6, 20)))
    assert (await harvest(client, radish)).status_code == 200
    set_now(at(date(2026, 7, 4)))
    assert (await harvest(client, radish, lot=True)).status_code == 200

    this_year, last_year = await record(client)

    assert {key: this_year[key] for key in ("year", "plants", "harvests", "first")} == {
        "year": 2026, "plants": 2, "harvests": 5, "first": {"name": "Banana pepper", "day": "2026-05-30"},
    }
    summer, spring = this_year["seasons"]
    assert (summer["season"], summer["start"], spring["season"], spring["start"]) == (
        "summer", "2026-06-01", "spring", "2026-03-01",
    )
    assert rows(summer) == [
        ("Banana pepper", 2, "2026-06-02", "2026-07-01", "Balcony", None),
        ("Radish", 2, "2026-06-20", "2026-07-04", "Vegetable bed", {"on": "2026-07-04", "how": "harvested"}),
    ]
    assert rows(spring) == [("Banana pepper", 1, "2026-05-30", "2026-05-30", "Balcony", None)]
    assert {key: last_year[key] for key in ("year", "plants", "harvests", "first")} == {
        "year": 2025, "plants": 1, "harvests": 1, "first": {"name": "Lettuce", "day": "2025-12-31"},
    }
    (winter,) = last_year["seasons"]
    assert (winter["season"], rows(winter)) == (
        "winter", [("Lettuce", 1, "2025-12-31", "2025-12-31", "Balcony", None)],
    )
    pictured = winter["plants"][0]["plant"]
    assert (pictured["id"], pictured["stage"], pictured["catalogue_key"]) == (lettuce.id, "growing", "lettuce")
    assert {"model", "form", "look"} <= pictured.keys()


async def test_resizing_a_bed_after_its_harvest_leaves_the_record_as_logged(client, session, bed):  # noqa: F811  # a fixture imported from another test module
    assert (await plant_bed(client, bed, "radish", stage="growing")).status_code == 201
    planted = await bed_of(client, bed)
    assert (await harvest(client, planted["plantings"][0]["plant_id"], lot=True)).status_code == 200
    before = await record(client)

    assert (await resize(client, planted["area_id"], 2, 3)).status_code == 200

    assert await record(client) == before
    assert rows(before[0]["seasons"][0])[0][4:] == ("Vegetable bed", {"on": "2026-01-15", "how": "harvested"})


async def test_a_plant_removed_after_its_harvests_reads_cleared_or_died(client, session, pot, pepper):  # noqa: F811  # a fixture imported from another test module
    lettuce = await session.get(Plant, await grow(client, pot, "lettuce"))
    await log(session, pot, LogAction.picked, at(date(2026, 1, 10)), pepper)
    await log(session, pot, LogAction.picked, at(date(2026, 1, 11)), lettuce)
    assert (await client.delete(f"/api/plants/{lettuce.id}", params={"reason": "died"})).status_code == 204
    assert (await client.delete(f"/api/pots/{pot.id}")).status_code == 204

    (year,) = await record(client)

    assert rows(year["seasons"][0]) == [
        ("Banana pepper", 1, "2026-01-10", "2026-01-10", "Balcony", {"on": "2026-01-15", "how": "cleared"}),
        ("Lettuce", 1, "2026-01-11", "2026-01-11", "Balcony", {"on": "2026-01-15", "how": "died"}),
    ]


async def test_the_record_totals_what_each_plant_picked_leaving_out_picks_that_said_no_amount(
    client, session, pot, pepper  # noqa: F811  # a fixture imported from another test module
):
    lettuce = await session.get(Plant, await grow(client, pot, "lettuce"))
    for day, amount in ((date(2026, 5, 30), 5), (date(2026, 6, 2), 4), (date(2026, 6, 3), None), (date(2026, 6, 9), 2)):
        await log(session, pot, LogAction.picked, at(day), pepper, amount=amount)
    await log(session, pot, LogAction.picked, at(date(2026, 6, 4)), lettuce)

    (year,) = await record(client)

    assert (year["harvests"], year["picked"]) == (5, 11)
    summer, spring = year["seasons"]
    assert [(row["plant"]["name"], row["count"], row["picked"]) for row in summer["plants"]] == [
        ("Banana pepper", 3, 6), ("Lettuce", 1, None),
    ]
    assert [(row["count"], row["picked"]) for row in spring["plants"]] == [(1, 5)]


async def test_a_year_with_no_amount_said_totals_none(client, session, pot, pepper):  # noqa: F811  # a fixture imported from another test module
    await log(session, pot, LogAction.picked, at(date(2026, 1, 10)), pepper)

    (year,) = await record(client)

    assert (year["harvests"], year["picked"], year["seasons"][0]["plants"][0]["picked"]) == (1, None, None)


async def test_reading_the_record_writes_nothing_and_pays_nothing(client, session, pot, pepper):  # noqa: F811  # a fixture imported from another test module
    for day in (date(2025, 8, 1), date(2026, 1, 10)):
        await log(session, pot, LogAction.picked, at(day), pepper)
    before = await everything(session)

    assert len(await record(client)) == 2

    assert await everything(session) == before
    assert tuple((await session.execute(select(Garden.coins, Garden.xp))).one()) == (0, 0)
