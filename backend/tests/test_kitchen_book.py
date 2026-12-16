from datetime import date

import pytest
from sqlalchemy import func, select

from app.catalogue.service import get
from app.hens.service import EGGS
from app.kitchen.methods import METHODS
from app.kitchen.models import LarderUse, PantryItem
from app.models import CareLog, LogAction
from tests.test_harvests import grow, harvest
from tests.test_journal import at, log
from tests.test_larder import larder, planted
from tests.test_undo import undo


async def make(client, method: str, plant_key: str):
    return await client.post("/api/kitchen/batches", json={"method": method, "plant_key": plant_key})


async def book(client) -> dict[str, dict]:
    r = await client.get("/api/kitchen/book")
    assert r.status_code == 200, r.text
    return {page["key"]: page for page in r.json()["methods"]}


def test_fourteen_methods_each_with_a_source_and_produce_from_the_catalogue_or_the_farm():
    assert len(METHODS) == len({method.key for method in METHODS}) == 14
    assert {method.kind for method in METHODS} == {"dry", "pickle", "preserve", "freeze", "infuse", "ferment"}
    for method in METHODS:
        assert method.source.url.startswith("https://") and method.source.title
        assert method.amount > 0 and method.takes
        assert [key for key in method.takes if get(key) is None and key != EGGS] == []


async def test_a_batch_takes_from_the_larder_and_the_book_records_the_first(client, session, pot, caplog):
    caplog.set_level("INFO", logger="app")
    tomato = await planted(client, session, pot, "tomato")
    await log(session, pot, LogAction.picked, at(date(2026, 7, 1)), tomato, amount=32)

    r = await make(client, "tomato-sauce", "tomato")

    assert r.status_code == 201, r.text
    assert {k: r.json()[k] for k in ("method", "plant_key")} == {"method": "tomato-sauce", "plant_key": "tomato"}
    assert (await larder(client))[0]["lines"][0]["count"] == 17
    first = (await book(client))["tomato-sauce"]
    assert (first["batches"], first["first_made"]) == (1, r.json()["made_on"])
    assert (await make(client, "tomato-sauce", "tomato")).status_code == 201
    pages = await book(client)
    assert (pages["tomato-sauce"]["batches"], pages["tomato-sauce"]["first_made"]) == (2, first["first_made"])
    assert all(page["batches"] == 0 and page["first_made"] is None for key, page in pages.items() if key != "tomato-sauce")
    assert (await larder(client))[0]["lines"][0]["count"] == 2
    use = await session.scalar(select(LarderUse).order_by(LarderUse.id))
    assert (use.amount, use.reason) == (15, "tomato-sauce")
    assert "[make_batch]" in caplog.text


async def test_you_cannot_make_what_you_do_not_have_and_the_count_never_goes_negative(client, session, pot):
    basil = await planted(client, session, pot, "basil")
    await log(session, pot, LogAction.picked, at(date(2026, 6, 1)), basil)

    assert (await make(client, "pesto", "basil")).status_code == 409
    assert (await make(client, "dried-herbs", "basil")).status_code == 201
    assert (await make(client, "dried-herbs", "basil")).status_code == 409
    assert (await make(client, "strawberry-jam", "strawberry")).status_code == 409

    assert (await larder(client))[0]["lines"][0]["count"] == 0
    assert await session.scalar(select(func.count()).select_from(PantryItem)) == 1


@pytest.mark.parametrize(
    "body",
    [
        {"method": "pesto", "plant_key": "tomato"},
        {"method": "boiled", "plant_key": "basil"},
        {"method": "pesto", "plant_key": ""},
        {"method": "pesto", "plant_key": "b" * 81},
        {"method": "pesto"},
    ],
)
async def test_a_batch_of_the_wrong_produce_or_an_unknown_method_is_refused(client, session, pot, body):
    tomato = await planted(client, session, pot, "tomato")
    await log(session, pot, LogAction.picked, at(date(2026, 7, 1)), tomato, amount=40)

    assert (await client.post("/api/kitchen/batches", json=body)).status_code == 422
    assert await session.scalar(select(func.count()).select_from(LarderUse)) == 0


async def test_the_book_lists_every_method_unmade_with_its_source(client, garden):
    pages = await book(client)

    assert list(pages) == [method.key for method in METHODS]
    assert all(page["batches"] == 0 and page["first_made"] is None and page["source"]["url"] for page in pages.values())
    assert pages["pesto"]["takes"][0] == "basil" and pages["pesto"]["amount"] == 2


async def test_a_pick_the_kitchen_used_cannot_be_corrected_below_what_it_took(client, session, pot):
    tomato = await planted(client, session, pot, "tomato")
    await log(session, pot, LogAction.picked, at(date(2026, 7, 1)), tomato, amount=32)
    log_id = await session.scalar(select(CareLog.id).where(CareLog.action == LogAction.picked))
    assert (await make(client, "tomato-sauce", "tomato")).status_code == 201

    refused = await client.patch(f"/api/picked/{log_id}", json={"count": 3})

    assert refused.status_code == 409
    assert "kitchen" in refused.json()["detail"]
    assert (await larder(client))[0]["lines"][0]["count"] == 17
    assert (await client.patch(f"/api/picked/{log_id}", json={"count": 15})).status_code == 204
    assert (await larder(client))[0]["lines"][0]["count"] == 0


async def test_a_pick_the_kitchen_used_cannot_be_undone_unless_enough_stays(client, session, pot):
    basil = await grow(client, pot, "basil")
    picks = [(await harvest(client, basil)).json()["log_id"] for _ in range(2)]
    assert (await make(client, "dried-herbs", "basil")).status_code == 201

    assert (await undo(client, picks[1])).status_code == 200
    assert (await undo(client, picks[0])).status_code == 409
    assert (await larder(client))[0]["lines"][0]["count"] == 0


async def test_the_pantry_lists_each_batch_in_its_vessel_and_the_colour_of_what_went_in(client, session, pot):
    assert (await client.get("/api/kitchen/pantry")).json() == []
    tomato, basil = await planted(client, session, pot, "tomato"), await planted(client, session, pot, "basil")
    await log(session, pot, LogAction.picked, at(date(2026, 7, 1)), tomato, amount=15)
    await log(session, pot, LogAction.picked, at(date(2026, 7, 1)), basil)
    assert (await make(client, "tomato-sauce", "tomato")).status_code == 201
    assert (await make(client, "dried-herbs", "basil")).status_code == 201

    r = await client.get("/api/kitchen/pantry")

    assert r.status_code == 200, r.text
    jars = [{k: jar[k] for k in ("name", "method", "vessel", "plant_key", "color")} for jar in r.json()]
    assert jars == [
        {"name": "Tomato sauce", "method": "tomato-sauce", "vessel": "bottle", "plant_key": "tomato", "color": get("tomato").look.fruit_color},
        {"name": "Dried herbs", "method": "dried-herbs", "vessel": "bunch", "plant_key": "basil", "color": get("basil").look.leaf_color},
    ]
