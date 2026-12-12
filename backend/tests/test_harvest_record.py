from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import select

from app.db import Base
from app.models import Garden, LogAction, Plant
from tests.test_beds import bed, bed_of, plant as plant_bed  # noqa: F401
from tests.test_harvests import grow, harvest, pepper  # noqa: F401
from tests.test_journal import at, log


async def record(client) -> list[dict]:
    r = await client.get("/api/harvests")
    assert r.status_code == 200, r.text
    return r.json()["years"]


def rows(season: dict) -> list[tuple]:
    return [
        (row["plant"]["name"], row["count"], row["first_on"], row["last_on"], row["place"], row["removed_on"])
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
    client, session, pot, pepper, bed, set_now
):
    lettuce = await session.get(Plant, await grow(client, pot, "lettuce"))
    assert (await plant_bed(client, bed, "radish")).status_code == 201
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
        ("Radish", 2, "2026-06-20", "2026-07-04", "the 4 x 4 bed", "2026-07-04"),
    ]
    assert [row["bed"] for row in summer["plants"]] == [False, True]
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


async def test_a_plant_removed_with_its_pot_stays_in_the_record(client, session, pot, pepper):
    await log(session, pot, LogAction.picked, at(date(2026, 1, 10)), pepper)
    assert (await client.delete(f"/api/pots/{pot.id}")).status_code == 204

    (year,) = await record(client)

    assert rows(year["seasons"][0]) == [("Banana pepper", 1, "2026-01-10", "2026-01-10", "Balcony", "2026-01-15")]


async def test_reading_the_record_writes_nothing_and_pays_nothing(client, session, pot, pepper):
    for day in (date(2025, 8, 1), date(2026, 1, 10)):
        await log(session, pot, LogAction.picked, at(day), pepper)
    before = await everything(session)

    assert len(await record(client)) == 2

    assert await everything(session) == before
    assert tuple((await session.execute(select(Garden.coins, Garden.xp))).one()) == (0, 0)
