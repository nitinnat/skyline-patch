from datetime import date, timedelta

import pytest
from sqlalchemy import func, select

from app.models import Area, AreaKind, CareLog, Garden, LogAction, Outfit, WeatherDay
from app.weather.service import retry_at
from tests.conftest import DEFAULT_NOW

TODAY = date(2026, 1, 15)
AREA = {"name": "Herb bed", "width_ft": 4, "depth_ft": 2, "sun": "S", "rain_reaches": True}


async def stored_days(session) -> list[date]:
    return list(await session.scalars(select(WeatherDay.day).order_by(WeatherDay.day)))


@pytest.fixture
async def stored_forecast(session, garden):
    session.add_all(
        WeatherDay(garden_id=garden.id, day=TODAY + timedelta(days=offset), temp_min_f=50, temp_max_f=70, precip_in=0,
                   wind_gust_mph=5, fetched_at=DEFAULT_NOW)
        for offset in range(-2, 4)
    )
    session.add(CareLog(garden_id=garden.id, action=LogAction.watered, created_at=DEFAULT_NOW))
    await session.commit()


async def test_edit_garden_details_and_the_hero(client, session, garden):
    r = await client.patch("/api/garden", json={"name": " Terrace ", "outfit": "gardening", "beard": False})

    assert r.status_code == 200
    assert r.json() == {"id": garden.id, "name": "Terrace", "latitude": 40.0, "longitude": -100.0,
                        "timezone": "America/Chicago", "place_name": None, "coins": 0, "xp": 0, "level": 1, "level_xp": 0, "next_level_xp": 160, 
                        "outfit": "gardening", "beard": False, "season_seen": None, "areas": []}
    await session.refresh(garden)
    assert (garden.name, garden.outfit, garden.beard) == ("Terrace", Outfit.gardening, False)


async def test_edit_garden_returns_the_whole_tree(client, area, pot, plant):
    r = await client.patch("/api/garden", json={"outfit": "weekend"})

    assert r.json()["areas"][0]["pots"][0]["plants"][0]["name"] == "basil"


@pytest.mark.parametrize(
    "change",
    [
        {"name": ""},
        {"name": None},
        {"outfit": "suit"},
        {"beard": None},
        {"latitude": 90.5},
        {"longitude": -181},
        {"timezone": "Mars/Olympus"},
    ],
)
async def test_garden_edits_are_checked(client, session, garden, change):
    r = await client.patch("/api/garden", json=change)

    assert r.status_code == 422
    await session.refresh(garden)
    assert (garden.name, garden.latitude, garden.timezone, garden.coins) == ("Test Garden", 40.0, "America/Chicago", 0)


async def test_edit_garden_needs_a_garden(client):
    assert (await client.patch("/api/garden", json={"name": "Home"})).status_code == 404


async def test_a_new_place_forgets_the_forecast_but_keeps_the_past(client, session, garden, stored_forecast):
    retry_at[garden.id] = DEFAULT_NOW + timedelta(minutes=5)

    r = await client.patch("/api/garden", json={"latitude": 41.239, "longitude": -101.5, "timezone": "America/Denver"})

    assert (r.json()["latitude"], r.json()["longitude"], r.json()["timezone"]) == (41.24, -101.5, "America/Denver")
    assert await stored_days(session) == [TODAY - timedelta(days=2), TODAY - timedelta(days=1)]
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 1
    assert (await session.execute(select(Garden.moved_on, Garden.moved_at))).one() == (TODAY, DEFAULT_NOW)
    assert garden.id not in retry_at


async def test_the_next_today_fetches_the_new_place(client, session, garden, stored_forecast):
    await client.patch("/api/garden", json={"latitude": 41.0})

    assert (await client.get("/api/today")).json()["weather"] is not None
    assert TODAY in await stored_days(session)


@pytest.mark.parametrize(("before", "after"), [("America/Chicago", "Asia/Tokyo"), ("Asia/Tokyo", "America/Chicago")])
async def test_a_move_across_the_date_line_keeps_every_day_that_is_past_for_either_place(
    client, session, garden, stored_forecast, before, after
):
    garden.timezone = before
    await session.commit()

    await client.patch("/api/garden", json={"timezone": after})

    assert await stored_days(session) == [TODAY + timedelta(days=offset) for offset in (-2, -1, 0)]
    assert (await client.get("/api/today")).status_code == 200
    assert TODAY + timedelta(days=1) in await stored_days(session)


async def test_the_same_place_keeps_the_forecast(client, session, garden, stored_forecast):
    await client.patch("/api/garden", json={"name": "Home", "latitude": 40.001, "timezone": "America/Chicago"})

    assert len(await stored_days(session)) == 6
    assert await session.scalar(select(Garden.moved_on)) is None


async def test_area_kind(client, session, garden):
    bed = await client.post("/api/areas", json={**AREA, "kind": "bed"})
    balcony = await client.post("/api/areas", json={**AREA, "name": "Balcony"})

    assert bed.status_code == 201 and bed.json()["kind"] == "bed"
    assert balcony.json()["kind"] == "balcony"
    assert (await client.post("/api/areas", json={**AREA, "kind": "roof"})).status_code == 422

    r = await client.patch(f"/api/areas/{balcony.json()['id']}", json={"kind": "bed"})
    assert r.status_code == 200 and r.json()["kind"] == "bed"
    assert (await client.patch(f"/api/areas/{balcony.json()['id']}", json={"kind": None})).status_code == 422
    assert list(await session.scalars(select(Area.kind).order_by(Area.id))) == [AreaKind.bed, AreaKind.bed]
    assert [area["kind"] for area in (await client.get("/api/today")).json()["areas"]] == ["bed", "bed"]


async def test_garden_responses_carry_the_hero(client, session, garden):
    await client.patch("/api/garden", json={"beard": False})

    assert (await client.get("/api/garden")).json()["beard"] is False
    assert await session.scalar(select(Garden.beard)) is False


async def test_a_garden_keeps_the_name_of_its_place(client, session, garden):
    named = await client.patch("/api/garden", json={"place_name": " Plainview, Nebraska "})
    renamed = await client.patch("/api/garden", json={"name": "Terrace", "timezone": "America/Denver"})

    assert named.json()["place_name"] == "Plainview, Nebraska"
    assert renamed.json()["place_name"] == "Plainview, Nebraska"
    assert await session.scalar(select(Garden.place_name)) == "Plainview, Nebraska"


@pytest.mark.parametrize("move", [{"latitude": 41.0}, {"longitude": -101.0}])
async def test_moving_without_a_place_name_forgets_the_old_one(client, session, garden, move):
    await client.patch("/api/garden", json={"place_name": "Plainview, Nebraska"})

    r = await client.patch("/api/garden", json=move)

    assert r.json()["place_name"] is None
    assert await session.scalar(select(Garden.place_name)) is None


async def test_moving_with_a_place_name_takes_the_new_one(client, garden):
    await client.patch("/api/garden", json={"place_name": "Plainview, Nebraska"})

    r = await client.patch("/api/garden", json={"latitude": 39.74, "longitude": -104.99, "place_name": "Denver"})
    same_spot = await client.patch("/api/garden", json={"latitude": 39.74})
    cleared = await client.patch("/api/garden", json={"place_name": None})

    assert r.json()["place_name"] == "Denver" and same_spot.json()["place_name"] == "Denver"
    assert cleared.json()["place_name"] is None


@pytest.mark.parametrize("place_name", ["", "   ", "x" * 201])
async def test_a_place_name_has_words_and_an_end(client, session, garden, place_name):
    assert (await client.patch("/api/garden", json={"place_name": place_name})).status_code == 422
    assert await session.scalar(select(Garden.place_name)) is None
