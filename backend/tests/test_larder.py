from datetime import date

from sqlalchemy import select

from app.kitchen.models import LarderUse
from app.models import LogAction, Plant
from tests.test_harvests import grow, pepper, pick  # noqa: F401
from tests.test_journal import at, log
from tests.test_undo import undo


async def larder(client) -> list[dict]:
    r = await client.get("/api/kitchen/larder")
    assert r.status_code == 200, r.text
    return r.json()["shelves"]


def lines(shelves: list[dict]) -> dict[str, list[tuple]]:
    return {
        shelf["category"]: [(row["name"], row["count"], row["unit"], row["first_picked"], row["last_picked"]) for row in shelf["lines"]]
        for shelf in shelves
    }


async def planted(client, session, pot, key: str) -> Plant:
    return await session.get(Plant, await grow(client, pot, key))


async def test_an_empty_larder_has_no_shelves(client, garden):
    assert await larder(client) == []


async def test_picks_count_fruit_cuts_bunches_and_whole_plants_one_each_by_plant_not_pot(client, session, pot, other_pot):
    tomatoes = [await planted(client, session, pot, "tomato"), await planted(client, session, other_pot, "tomato")]
    basil, radish = await planted(client, session, pot, "basil"), await planted(client, session, pot, "radish")
    cabbage, garlic = await planted(client, session, other_pot, "cabbage"), await planted(client, session, other_pot, "garlic")
    await log(session, pot, LogAction.picked, at(date(2026, 6, 2)), tomatoes[0], amount=4)
    await log(session, other_pot, LogAction.picked, at(date(2026, 7, 9)), tomatoes[1], amount=3)
    await log(session, other_pot, LogAction.picked, at(date(2026, 7, 10)), tomatoes[1])
    for day in (date(2026, 6, 1), date(2026, 6, 8)):
        await log(session, pot, LogAction.picked, at(day), basil)
    await log(session, pot, LogAction.picked, at(date(2026, 6, 20)), radish)
    await log(session, other_pot, LogAction.picked, at(date(2026, 7, 1)), cabbage)
    await log(session, other_pot, LogAction.picked, at(date(2026, 7, 2)), garlic)
    await log(session, pot, LogAction.watered, at(date(2026, 7, 3)), basil)

    shelves = await larder(client)

    assert [shelf["category"] for shelf in shelves] == ["fruiting", "leafy_herb"]
    assert lines(shelves) == {
        "fruiting": [("Tomato", 8, "fruit", "2026-06-02", "2026-07-10")],
        "leafy_herb": [
            ("Basil", 2, "bunches", "2026-06-01", "2026-06-08"),
            ("Cabbage", 1, "head", "2026-07-01", "2026-07-01"),
            ("Garlic", 1, "bulb", "2026-07-02", "2026-07-02"),
            ("Radish", 1, "root", "2026-06-20", "2026-06-20"),
        ],
    }
    tomato = shelves[0]["lines"][0]
    assert (tomato["plant_key"], tomato["plant"]["id"], tomato["plant"]["catalogue_key"]) == ("tomato", tomatoes[1].id, "tomato")
    assert {"model", "form", "look", "stage"} <= tomato["plant"].keys()


async def test_an_undone_pick_leaves_the_larder_and_a_removed_plants_picks_stay(client, session, pot, pepper):  # noqa: F811  # a fixture imported from another test module
    kept = await pick(client, pepper)
    undone = await pick(client, pepper)
    assert (await undo(client, undone["log_id"])).status_code == 200
    assert kept["log_id"] != undone["log_id"]
    assert [row["count"] for row in (await larder(client))[0]["lines"]] == [1]

    assert (await client.delete(f"/api/pots/{pot.id}")).status_code == 204

    assert [(row["count"], row["unit"]) for row in (await larder(client))[0]["lines"]] == [(1, "fruit")]


async def test_the_larder_agrees_with_the_harvest_record(client, session, pot, other_pot):
    tomato, basil = await planted(client, session, pot, "tomato"), await planted(client, session, other_pot, "basil")
    for day, amount in ((date(2026, 5, 30), 2), (date(2026, 6, 2), 5), (date(2026, 7, 1), 1)):
        await log(session, pot, LogAction.picked, at(day), tomato, amount=amount)
    for day in (date(2026, 6, 3), date(2026, 6, 9), date(2026, 8, 1)):
        await log(session, other_pot, LogAction.picked, at(day), basil)

    record = (await client.get("/api/harvests")).json()["years"]
    rows = [row for year in record for season in year["seasons"] for row in season["plants"]]
    picked = sum(row["picked"] for row in rows if row["plant"]["name"] == "Tomato")
    cut = sum(row["count"] for row in rows if row["plant"]["name"] == "Basil")

    assert lines(await larder(client)) == {
        "fruiting": [("Tomato", picked, "fruit", "2026-05-30", "2026-07-01")],
        "leafy_herb": [("Basil", cut, "bunches", "2026-06-03", "2026-08-01")],
    }


async def test_what_the_kitchen_took_comes_off_the_larder(client, session, garden, pot):
    tomato = await planted(client, session, pot, "tomato")
    await log(session, pot, LogAction.picked, at(date(2026, 6, 2)), tomato, amount=6)
    session.add(LarderUse(garden_id=garden.id, plant_key="tomato", amount=5, used_on=date(2026, 6, 3), reason="test"))
    await session.commit()

    assert lines(await larder(client)) == {"fruiting": [("Tomato", 1, "fruit", "2026-06-02", "2026-06-02")]}
    assert await session.scalar(select(LarderUse.amount)) == 5
