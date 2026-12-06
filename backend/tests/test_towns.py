import pytest
from sqlalchemy import select, update

from app.main import app
from app.models import Garden
from app.towns.lookup import Town, bundled_towns, get_towns, nearest_town
from tests.fakes import TOWNS


@pytest.mark.parametrize(
    ("lat", "lon", "name"),
    [(12.52, 45.27, "Bramblecombe"), (12.8, 45.5, "Thistlewick"), (-8.1, -179.95, "Wrenford")],
)
def test_nearest_town_picks_the_closest(lat, lon, name):
    assert nearest_town(lat, lon, TOWNS).name == name


def test_no_town_when_none_is_near():
    assert nearest_town(40.0, -100.0, TOWNS) is None
    assert nearest_town(40.0, -100.0, []) is None


def test_a_town_is_labelled_by_its_region_or_else_its_country():
    assert [town.label for town in TOWNS] == [
        "Bramblecombe, Hollowmere",
        "Thistlewick, Hollowmere",
        "Wrenford, Isle of Quill",
    ]


def test_the_bundled_towns_load():
    towns = bundled_towns()
    assert len(towns) > 30000
    assert all(town.name and town.country for town in towns)


async def test_town_route_finds_the_nearest_town(client):
    r = await client.get("/api/town", params={"lat": 12.52, "lon": 45.27})
    assert r.json() == {"name": "Bramblecombe", "region": "Hollowmere", "country": "Fernland",
                        "latitude": 12.5, "longitude": 45.25}


async def test_town_route_is_null_far_from_any_town(client):
    assert (await client.get("/api/town", params={"lat": 40.0, "lon": -100.0})).json() is None


@pytest.mark.parametrize("params", [{"lat": 91, "lon": 0}, {"lat": 0, "lon": -181}, {"lat": 0}])
async def test_town_route_rejects_bad_coordinates(client, params):
    assert (await client.get("/api/town", params=params)).status_code == 422


async def test_reading_an_unnamed_garden_names_it_after_the_nearest_town(client, session, garden):
    await session.execute(update(Garden).values(latitude=12.52, longitude=45.27))
    await session.commit()

    r = await client.get("/api/garden")

    assert r.json()["place_name"] == "Bramblecombe, Hollowmere"
    assert await session.scalar(select(Garden.place_name)) == "Bramblecombe, Hollowmere"


async def test_reading_never_renames_a_named_garden(client, session, garden):
    await session.execute(update(Garden).values(latitude=12.52, longitude=45.27, place_name="Our terrace"))
    await session.commit()

    assert (await client.get("/api/garden")).json()["place_name"] == "Our terrace"


async def test_an_unnamed_garden_far_from_any_town_stays_unnamed(client, session, garden):
    await session.execute(update(Garden).values(latitude=-30.0, longitude=10.0))
    await session.commit()

    assert (await client.get("/api/garden")).json()["place_name"] is None


async def test_a_garden_still_at_the_placeholder_is_never_named(client, garden):
    near = Town(name="Puddlestone", region="Hollowmere", country="Fernland", latitude=40.01, longitude=-100.01)
    app.dependency_overrides[get_towns] = lambda: [near]

    assert (await client.get("/api/garden")).json()["place_name"] is None


async def test_moving_without_a_place_name_takes_the_nearest_town(client, garden):
    r = await client.patch("/api/garden", json={"latitude": 12.8, "longitude": 45.5})
    assert r.json()["place_name"] == "Thistlewick, Hollowmere"
