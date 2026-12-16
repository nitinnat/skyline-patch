from datetime import timedelta

from sqlalchemy import func, select

from app.farm.visitors import VISITORS
from app.models import Garden, Sighting
from tests.conftest import DEFAULT_NOW


def test_the_guide_has_forty_three_distinct_visitors():
    assert len(VISITORS) == len(set(VISITORS)) == 43


async def test_meeting_the_firefly_swarm_saves_the_firefly(client, garden):
    response = await client.post("/api/farm/sightings/common_eastern_firefly")

    assert response.status_code == 200
    assert response.json()["kind"] == "common_eastern_firefly"


async def test_meeting_a_hunting_bat_saves_it(client, garden):
    response = await client.post("/api/farm/sightings/eastern_red_bat")

    assert response.status_code == 200
    assert response.json()["kind"] == "eastern_red_bat"


async def test_the_guide_starts_empty(client, garden):
    response = await client.get("/api/farm/sightings")

    assert response.status_code == 200
    assert response.json() == []


async def test_meeting_a_visitor_saves_the_moment_it_was_first_seen(client, garden):
    response = await client.post("/api/farm/sightings/american_goldfinch")

    assert response.status_code == 200
    assert response.json() == {
        "kind": "american_goldfinch",
        "first_seen_at": "2026-01-15T18:00:00Z",
        "real_count": 0,
        "real_last_seen_on": None,
        "real_photo_url": None,
    }


async def test_recording_a_sighting_twice_stores_it_once_and_keeps_the_first_time(client, session, garden, set_now):
    await client.post("/api/farm/sightings/luna_moth")
    set_now(DEFAULT_NOW + timedelta(days=3))

    again = await client.post("/api/farm/sightings/luna_moth")

    assert again.status_code == 200
    assert again.json()["first_seen_at"] == "2026-01-15T18:00:00Z"
    assert await session.scalar(select(func.count()).select_from(Sighting)) == 1


async def test_the_guide_lists_sightings_in_the_order_they_were_met(client, garden, set_now):
    await client.post("/api/farm/sightings/monarch")
    set_now(DEFAULT_NOW + timedelta(hours=2))
    await client.post("/api/farm/sightings/american_robin")

    listed = (await client.get("/api/farm/sightings")).json()

    assert [(sighting["kind"], sighting["first_seen_at"]) for sighting in listed] == [
        ("monarch", "2026-01-15T18:00:00Z"),
        ("american_robin", "2026-01-15T20:00:00Z"),
    ]


async def test_an_unknown_visitor_is_not_recorded(client, session, garden):
    response = await client.post("/api/farm/sightings/dodo")

    assert response.status_code == 404
    assert response.json() == {"detail": "Visitor not found."}
    assert await session.scalar(select(func.count()).select_from(Sighting)) == 0


async def test_sightings_need_a_garden(client):
    for response in [await client.get("/api/farm/sightings"), await client.post("/api/farm/sightings/monarch")]:
        assert response.status_code == 404 and response.json() == {"detail": "No garden yet."}


async def test_meeting_a_visitor_pays_nothing(client, session, garden):
    await client.post("/api/farm/sightings/blue_jay")

    assert await session.scalar(select(Garden.coins).where(Garden.id == garden.id)) == 0
