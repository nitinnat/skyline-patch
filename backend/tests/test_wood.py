from datetime import date, timedelta
from uuid import uuid4

from sqlalchemy import func, select

from app.farm.catalogue import MADE
from app.models import CareLog, Garden, OwnedDecoration, WeatherDay
from app.quests.economy import WINDY_MPH
from tests.conftest import DEFAULT_NOW
from tests.test_farm_api import FREE, farm, spots

TODAY = date(2026, 1, 15)


async def blow(session, garden, *gusts: tuple[int, float]) -> None:
    for back, gust in gusts:
        session.add(WeatherDay(garden_id=garden.id, day=TODAY - timedelta(days=back), temp_min_f=30, temp_max_f=40,
                               precip_in=0.4, wind_gust_mph=gust, fetched_at=DEFAULT_NOW))
    await session.commit()


async def gather(client):
    return await client.post("/api/farm/wood/gather")


async def make(client, key: str, request_id=None):
    return await client.post("/api/farm/wood/make", json={"key": key, "request_id": str(request_id or uuid4())})


async def test_sticks_lie_only_after_a_past_day_whose_stored_gust_reached_the_gale_threshold(client, session, garden):
    await blow(session, garden, (3, WINDY_MPH - 0.1), (2, WINDY_MPH), (1, 44), (0, 60), (-1, 70))

    wood = (await farm(client))["wood"]

    assert wood == {"lying": [(TODAY - timedelta(days=2)).isoformat(), (TODAY - timedelta(days=1)).isoformat()],
                    "bundles": 0, "gale_mph": WINDY_MPH}


async def test_ungathered_sticks_lie_for_months_and_gathering_takes_a_bundle_a_gale(client, session, garden, set_now, caplog):
    caplog.set_level("INFO", logger="app")
    await blow(session, garden, (5, 41), (2, 35))
    set_now(DEFAULT_NOW + timedelta(days=90))

    assert len((await farm(client))["wood"]["lying"]) == 2
    took = await gather(client)
    again = await gather(client)

    assert took.status_code == 200 and took.json() == {"lying": [], "bundles": 2, "gale_mph": WINDY_MPH, "gathered": 2}
    assert again.status_code == 409
    assert "[gather_wood]" in caplog.text


async def test_making_a_piece_takes_its_bundles_and_puts_it_in_the_shed_once_per_request(client, session, garden, caplog):
    caplog.set_level("INFO", logger="app")
    await blow(session, garden, (4, 40), (3, 40), (1, 40))
    await gather(client)
    request = uuid4()

    first = await make(client, "willow_obelisk", request)
    again = await make(client, "willow_obelisk", request)

    assert first.status_code == 201, first.text
    assert again.json()["decoration"] == first.json()["decoration"]
    assert first.json()["decoration"] | {"id": 0} == {"id": 0, "item_key": "willow_obelisk", "x": None, "y": None, "turns": 0, "lit": True}
    assert again.json()["wood"]["bundles"] == 1
    assert await session.scalar(select(func.count(OwnedDecoration.id))) == 1
    assert "[make_piece]" in caplog.text


async def test_a_piece_needs_its_bundles_and_an_unknown_piece_is_refused(client, session, garden):
    await blow(session, garden, (1, 40), (2, 40))
    await gather(client)

    short = await make(client, "bean_tepee")
    unknown = await make(client, "bench")

    assert short.status_code == 409 and short.json() == {"detail": "Bean tepee takes 3 bundles of sticks."}
    assert unknown.status_code == 422
    assert await session.scalar(select(func.count(OwnedDecoration.id))) == 0
    assert (await farm(client))["wood"]["bundles"] == 2


async def test_wood_pays_nothing_writes_no_care_and_the_made_piece_places_like_any(client, session, garden, area):
    await blow(session, garden, *((back, 40) for back in range(1, 5)))
    await gather(client)
    made = (await make(client, "rustic_bench")).json()["decoration"]

    placed = await client.post(f"/api/farm/decorations/{made['id']}/place", json={"x": FREE[0], "y": FREE[1], "turns": 0})

    assert placed.status_code == 200, placed.text
    assert await spots(session) == [("rustic_bench", *FREE)]
    assert await session.scalar(select(Garden.coins)) == 0
    assert await session.scalar(select(func.count(CareLog.id))) == 0
    payload = await farm(client)
    assert [piece["key"] for piece in payload["made"]] == [piece.key for piece in MADE]
    assert payload["made"][2] == {"key": "rustic_bench", "name": "Rustic bench", "price": 0, "level": 0,
                                  "walkable": False, "w": 2, "h": 1, "season": None, "bundles": 4}
    assert not {piece.key for piece in MADE} & {item["key"] for item in payload["catalogue"]}
