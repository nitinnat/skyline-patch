import logging
from datetime import datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.farm.sketches import Sketch
from app.models import CareLog, Garden, Sighting, WeatherDay, WeatherHour
from tests.conftest import DEFAULT_NOW

# DEFAULT_NOW is noon on the 15th on the test garden's wall clock.
NOON = datetime(2026, 1, 15, 12)


@pytest.fixture
async def weather(session, garden):
    session.add_all([
        WeatherHour(garden_id=garden.id, at=NOON - timedelta(hours=1), temp_f=38, gust_mph=4),
        WeatherHour(garden_id=garden.id, at=NOON, temp_f=41.5, gust_mph=6),
        WeatherDay(garden_id=garden.id, day=NOON.date(), temp_min_f=30, temp_max_f=45, precip_in=0.3,
                   wind_gust_mph=8, fetched_at=DEFAULT_NOW),
    ])
    await session.commit()


async def test_a_watched_act_is_kept_with_the_stored_weather_of_its_hour(client, garden, weather, caplog):
    caplog.set_level(logging.INFO, logger="app")

    response = await client.post("/api/farm/sketches", json={"visitor_key": "american_robin", "act": "preen"})

    assert response.status_code == 201
    assert response.json() == {
        "visitor_key": "american_robin",
        "act": "preen",
        "seen_at": "2026-01-15T18:00:00Z",
        "temp_f": 41.5,
        "precip_in": 0.3,
    }
    assert f"[sketch] garden={garden.id} visitor=american_robin act=preen new=True" in caplog.text


async def test_without_stored_weather_the_sketch_is_kept_without_it(client, garden):
    response = await client.post("/api/farm/sketches", json={"visitor_key": "gray_squirrel", "act": "sitUp"})

    assert response.status_code == 201
    assert (response.json()["temp_f"], response.json()["precip_in"]) == (None, None)


async def test_an_act_already_sketched_answers_200_and_changes_nothing(client, session, garden, weather, set_now):
    await client.post("/api/farm/sketches", json={"visitor_key": "monarch", "act": "bask"})
    set_now(DEFAULT_NOW + timedelta(hours=3))

    again = await client.post("/api/farm/sketches", json={"visitor_key": "monarch", "act": "bask"})

    assert again.status_code == 200
    assert again.json()["seen_at"] == "2026-01-15T18:00:00Z"
    assert again.json()["temp_f"] == 41.5
    assert await session.scalar(select(func.count()).select_from(Sketch)) == 1


@pytest.mark.parametrize("body", [
    {"visitor_key": "secret-dodo-xyz", "act": "preen"},
    {"visitor_key": "american_robin", "act": "secret-dance-xyz"},
    {"visitor_key": "american_robin"},
])
async def test_an_unknown_visitor_or_act_is_refused_without_echo(client, session, garden, body):
    response = await client.post("/api/farm/sketches", json=body)

    assert response.status_code == 422
    assert "secret" not in response.text
    assert await session.scalar(select(func.count()).select_from(Sketch)) == 0


async def test_the_book_lists_sketches_in_the_order_they_were_seen(client, garden, set_now):
    await client.post("/api/farm/sketches", json={"visitor_key": "american_toad", "act": "croak"})
    set_now(DEFAULT_NOW + timedelta(minutes=5))
    await client.post("/api/farm/sketches", json={"visitor_key": "american_robin", "act": "ground"})

    listed = (await client.get("/api/farm/sketches")).json()

    assert [(sketch["visitor_key"], sketch["act"]) for sketch in listed] == [
        ("american_toad", "croak"),
        ("american_robin", "ground"),
    ]


async def test_sketching_pays_nothing_and_writes_no_care_or_sighting(client, session, garden):
    await client.post("/api/farm/sketches", json={"visitor_key": "blue_jay", "act": "bathe"})

    assert await session.scalar(select(Garden.coins).where(Garden.id == garden.id)) == 0
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0
    assert await session.scalar(select(func.count()).select_from(Sighting)) == 0


async def test_sketches_need_a_garden(client):
    for response in [
        await client.get("/api/farm/sketches"),
        await client.post("/api/farm/sketches", json={"visitor_key": "monarch", "act": "bask"}),
    ]:
        assert response.status_code == 404 and response.json() == {"detail": "No garden yet."}
