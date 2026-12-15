from datetime import UTC, datetime

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.catalogue import get
from app.deps import get_http
from app.main import app
from app.models import Area, CareProfile, Category, Garden, Plant, Pot, Stage, Sun
from app.profiles import service
from tests.fakes import HERB_LOOK

NOW = datetime(2026, 1, 15, 18, 0, tzinfo=UTC)
GARDEN = {"name": "Home", "latitude": 40.0, "longitude": -100.0, "timezone": "America/Chicago"}
AREA = {"name": "Balcony", "width_ft": 10, "depth_ft": 3, "sun": "SE", "rain_reaches": True}
BASIL = {"display_name": "Basil", "category": "leafy_herb", "water_interval_days": 2,
         "min_temp_f": 50, "max_temp_f": 95, "max_wind_mph": 25, "details": {"light": "full sun"}}
PROFILE_SUMMARY = {"id": 1, "display_name": "Basil", "category": "leafy_herb", "water_interval_days": 2.0,
                   "min_temp_f": 50, "max_temp_f": 95, "max_wind_mph": 25, **HERB_LOOK}


def profile_row(**overrides) -> CareProfile:
    return CareProfile(**{"species_key": "basil", "needs_review": True, **BASIL, **overrides})


async def test_no_garden_is_404(client):
    r = await client.get("/api/garden")
    assert r.status_code == 404 and r.json() == {"detail": "No garden yet."}


async def test_create_garden_rounds_coordinates(client):
    r = await client.post("/api/garden", json={"name": "Home", "latitude": 40.12345, "longitude": -100.98765, "timezone": "America/Chicago"})
    assert r.status_code == 201 and r.json()["latitude"] == 40.12 and r.json()["longitude"] == -100.99
    assert r.json() == {"id": 1, "name": "Home", "latitude": 40.12, "longitude": -100.99,
                        "timezone": "America/Chicago", "place_name": None, "coins": 0, "xp": 0, "level": 1, "level_xp": 0, "next_level_xp": 160, 
                        "outfit": "everyday", "beard": True, "season_seen": None, "areas": []}
    assert (await client.get("/api/garden")).json() == r.json()


async def test_create_garden_with_its_place_name(client):
    r = await client.post("/api/garden", json={**GARDEN, "place_name": "Plainview, Nebraska"})
    assert r.status_code == 201 and r.json()["place_name"] == "Plainview, Nebraska"


async def test_second_garden_rejected(client, garden):
    r = await client.post("/api/garden", json={"name": "Home", "latitude": 40.0, "longitude": -100.0, "timezone": "America/Chicago"})
    assert r.status_code == 409 and r.json()["detail"] == "A garden already exists."


@pytest.mark.parametrize(
    "change",
    [
        {"timezone": "Mars/Olympus"},
        {"timezone": ""},
        {"latitude": 90.01},
        {"latitude": -90.01},
        {"longitude": 180.01},
        {"longitude": -180.01},
        {"name": ""},
        {"name": "   "},
    ],
)
async def test_garden_needs_a_real_place_and_a_name(client, session, change):
    r = await client.post("/api/garden", json={**GARDEN, **change})

    assert r.status_code == 422
    assert await session.scalar(select(func.count()).select_from(Garden)) == 0


async def test_garden_name_is_trimmed_and_edge_coordinates_are_kept(client):
    r = await client.post("/api/garden", json={**GARDEN, "name": "  Home ", "latitude": -90, "longitude": 180})
    assert r.status_code == 201 and (r.json()["name"], r.json()["latitude"], r.json()["longitude"]) == ("Home", -90, 180)


async def test_routes_need_a_garden(client):
    r = await client.post("/api/areas", json=AREA)
    assert r.status_code == 404 and r.json() == {"detail": "No garden yet."}


async def test_garden_lists_areas_pots_and_live_plants_in_order(client, session, garden, area, pot, other_pot, plant):
    first = Area(garden_id=garden.id, name="Porch", width_ft=4, depth_ft=4, sun=Sun.N, rain_reaches=False, sort_order=-1)
    gone = Plant(pot_id=pot.id, care_profile_id=plant.care_profile_id, name="mint", stage=Stage.growing,
                 removed_at=NOW, removed_reason="died")
    session.add_all([first, gone])
    await session.commit()

    body = (await client.get("/api/garden")).json()

    assert [a["name"] for a in body["areas"]] == ["Porch", "Balcony"]
    assert body["areas"][0] == {"id": first.id, "name": "Porch", "width_ft": 4, "depth_ft": 4, "sun": "N",
                                "rain_reaches": False, "kind": "balcony", "room": None, "pots": []}
    assert [p["id"] for p in body["areas"][1]["pots"]] == [pot.id, other_pot.id]
    assert body["areas"][1]["pots"][0] == {
        "id": pot.id, "area_id": area.id, "x": 0, "y": 0, "w": 1, "h": 1, "size": "M", "sheltered": False,
        "plants": [{"id": plant.id, "pot_id": pot.id, "name": "basil", "variety": None, "stage": "growing",
                    "profile": {"id": plant.care_profile_id, "display_name": "Basil", "category": "leafy_herb",
                                "water_interval_days": 3.0, "min_temp_f": 40, "max_temp_f": 95, "max_wind_mph": 30,
                                **HERB_LOOK}}],
    }


async def test_create_area_takes_the_next_sort_order(client, session, area):
    r = await client.post("/api/areas", json={**AREA, "name": "Porch"})

    assert r.status_code == 201 and r.json() == {"id": 2, **AREA, "name": "Porch", "kind": "balcony", "room": None, "pots": []}
    assert await session.scalar(select(Area.sort_order).where(Area.id == 2)) == 1


LIVING_ROOM = {"name": "Living room", "width_ft": 8, "depth_ft": 6, "sun": "W", "rain_reaches": False,
               "kind": "indoor", "room": "living"}


async def test_an_indoor_area_is_a_cottage_room_with_plants_from_the_catalogue(client, session, area):
    r = await client.post("/api/areas", json=LIVING_ROOM)

    assert r.status_code == 201 and r.json() == {"id": 2, **LIVING_ROOM, "pots": []}
    planted = await client.post("/api/areas/2/plantings",
                                json={"items": [{"catalogue_key": "monstera", "stage": "growing", "size": "M", "count": 2}]})
    assert planted.status_code == 201 and [pot["plants"][0]["name"] for pot in planted.json()] == ["Monstera", "Monstera"]
    listed = (await client.get("/api/garden")).json()["areas"]
    assert [(a["kind"], a["room"], len(a["pots"])) for a in listed] == [("balcony", None, 0), ("indoor", "living", 2)]


@pytest.mark.parametrize(
    "body",
    [
        {**LIVING_ROOM, "room": None},
        {**LIVING_ROOM, "room": "attic"},
        {**AREA, "room": "kitchen"},
        {**AREA, "kind": "bed", "room": "living"},
    ],
    ids=["indoor without a room", "unknown room", "balcony in a room", "bed in a room"],
)
async def test_only_an_indoor_area_names_a_room_and_it_must_name_one(client, session, garden, body):
    assert (await client.post("/api/areas", json=body)).status_code == 422
    assert await session.scalar(select(func.count()).select_from(Area)) == 0


async def test_an_area_moved_indoors_names_its_room(client, session, area):
    assert (await client.patch(f"/api/areas/{area.id}", json={"kind": "indoor"})).status_code == 422
    assert (await client.patch(f"/api/areas/{area.id}", json={"room": "kitchen"})).status_code == 422

    moved = await client.patch(f"/api/areas/{area.id}", json={"kind": "indoor", "room": "kitchen"})
    assert moved.status_code == 200 and (moved.json()["kind"], moved.json()["room"]) == ("indoor", "kitchen")
    assert (await client.patch(f"/api/areas/{area.id}", json={"kind": "bed"})).status_code == 422
    back = await client.patch(f"/api/areas/{area.id}", json={"kind": "bed", "room": None})
    assert back.status_code == 200 and (back.json()["kind"], back.json()["room"]) == ("bed", None)
    await session.refresh(area)
    assert (area.kind, area.room) == ("bed", None)


@pytest.mark.parametrize("size", [{"width_ft": 0}, {"width_ft": 61}, {"depth_ft": 0}, {"depth_ft": 61}, {"width_ft": 2.5}])
async def test_area_size_must_be_whole_feet_from_1_to_60(client, garden, size):
    assert (await client.post("/api/areas", json={**AREA, **size})).status_code == 422


@pytest.mark.parametrize("name", ["", "  "])
async def test_names_cannot_be_blank(client, session, area, pot, plant, name):
    assert (await client.post("/api/areas", json={**AREA, "name": name})).status_code == 422
    assert (await client.patch(f"/api/areas/{area.id}", json={"name": name})).status_code == 422
    assert (await client.post(f"/api/pots/{pot.id}/plants", json={"name": name, "stage": "growing"})).status_code == 422
    assert (await client.patch(f"/api/plants/{plant.id}", json={"name": name})).status_code == 422

    assert await session.scalar(select(func.count()).select_from(Area)) == 1
    assert await session.scalar(select(func.count()).select_from(Plant)) == 1
    assert await session.scalar(select(func.count()).select_from(CareProfile)) == 1
    assert (await session.scalar(select(Area.name)), await session.scalar(select(Plant.name))) == ("Balcony", "basil")


async def test_names_are_trimmed(client, session, area, pot, plant):
    assert (await client.post("/api/areas", json={**AREA, "name": " Porch "})).json()["name"] == "Porch"
    assert (await client.patch(f"/api/areas/{area.id}", json={"name": " Deck "})).json()["name"] == "Deck"
    added = await client.post(f"/api/pots/{pot.id}/plants", json={"name": " Mint ", "stage": "growing"})
    assert added.json()["name"] == "Mint"
    assert (await client.patch(f"/api/plants/{plant.id}", json={"name": " Thai basil "})).json()["name"] == "Thai basil"


async def test_update_area(client, session, area, pot):
    r = await client.patch(f"/api/areas/{area.id}", json={"name": "Porch", "sun": "W", "rain_reaches": False, "depth_ft": 1})

    assert r.status_code == 200
    assert r.json() == {"id": area.id, "name": "Porch", "width_ft": 10, "depth_ft": 1, "sun": "W", "rain_reaches": False,
                        "kind": "balcony", "room": None,
                        "pots": [{"id": pot.id, "area_id": area.id, "x": 0, "y": 0, "w": 1, "h": 1, "size": "M", "sheltered": False,
                                  "plants": []}]}
    await session.refresh(area)
    assert (area.name, area.depth_ft) == ("Porch", 1)
    assert (await client.patch(f"/api/areas/{area.id}", json={"name": None})).status_code == 422
    assert (await client.patch(f"/api/areas/{area.id}", json={"width_ft": 61})).status_code == 422
    assert (await client.patch("/api/areas/99", json={"name": "Porch"})).status_code == 404


async def test_shrinking_area_below_pots_rejected(client, session, area):
    await client.post(f"/api/areas/{area.id}/pots", json={"x": 9, "y": 2, "size": "M"})
    r = await client.patch(f"/api/areas/{area.id}", json={"width_ft": 5})
    assert r.status_code == 409 and r.json()["detail"] == "Move or remove the pots outside the new size first."
    assert (await client.patch(f"/api/areas/{area.id}", json={"depth_ft": 2})).status_code == 409
    await session.refresh(area)
    assert (area.width_ft, area.depth_ft) == (10, 3)


async def test_pot_must_fit_area(client, session, area):
    for cell in [{"x": 10, "y": 0}, {"x": 0, "y": 3}, {"x": -1, "y": 0}, {"x": 0, "y": -1}]:
        r = await client.post(f"/api/areas/{area.id}/pots", json={**cell, "size": "M"})
        assert r.status_code == 409 and r.json()["detail"] == "The pot must sit inside the area."

    r = await client.post(f"/api/areas/{area.id}/pots", json={"x": 9, "y": 2, "size": "M"})

    assert r.status_code == 201
    assert r.json() == {"id": 1, "area_id": area.id, "x": 9, "y": 2, "w": 1, "h": 1, "size": "M", "sheltered": False,
                        "plants": []}
    assert await session.scalar(select(Pot.created_at).where(Pot.id == 1)) == NOW
    assert (await client.post("/api/areas/99/pots", json={"x": 0, "y": 0, "size": "M"})).status_code == 404
    assert (await client.post(f"/api/areas/{area.id}/pots", json={"x": 0, "y": 0, "size": "XL"})).status_code == 422


async def test_pot_cell_must_be_free(client, session, pot):
    r = await client.post(f"/api/areas/{pot.area_id}/pots", json={"x": 0, "y": 0, "size": "S"})
    assert r.status_code == 409 and r.json()["detail"] == "That spot already has a pot."
    assert await session.scalar(select(func.count()).select_from(Pot)) == 1


async def test_update_pot(client, session, pot, other_pot, plant):
    r = await client.patch(f"/api/pots/{pot.id}", json={"x": 9, "y": 2, "size": "L"})

    assert r.status_code == 200 and (r.json()["x"], r.json()["y"], r.json()["size"]) == (9, 2, "L")
    assert [p["id"] for p in r.json()["plants"]] == [plant.id]
    await session.refresh(pot)
    assert (pot.x, pot.y, pot.size) == (9, 2, "L")

    r = await client.patch(f"/api/pots/{pot.id}", json={"x": 10})
    assert r.status_code == 409 and r.json()["detail"] == "The pot must sit inside the area."
    r = await client.patch(f"/api/pots/{pot.id}", json={"x": other_pot.x, "y": other_pot.y})
    assert r.status_code == 409 and r.json()["detail"] == "That spot already has a pot."
    assert (await client.patch(f"/api/pots/{pot.id}", json={"size": None})).status_code == 422
    assert (await client.patch("/api/pots/99", json={"size": "S"})).status_code == 404
    await session.refresh(pot)
    assert (pot.x, pot.y) == (9, 2)


def catalogue_profile(key: str) -> dict:
    entry = get(key)
    return {
        "display_name": entry.name, "category": entry.category, "water_interval_days": entry.water_interval_days,
        "min_temp_f": entry.min_temp_f, "max_temp_f": entry.max_temp_f, "max_wind_mph": entry.max_wind_mph,
        "catalogue_key": entry.key, "model": entry.model, "form": entry.form,
        "look": {**dict.fromkeys(["flower_color", "fruit_color", "fruit_unripe_color", "fruit_size", "fruit_length_in"]),
                 **entry.look.model_dump(mode="json", exclude_none=True)},
        "light": entry.light, "notes": entry.notes, "estimated": False,
    }


def without_id(profile: dict) -> dict:
    return {key: value for key, value in profile.items() if key != "id"}


async def test_add_plant_by_catalogue_key(client, session, pot):
    r = await client.post(f"/api/pots/{pot.id}/plants", json={"catalogue_key": "tulsi", "variety": "Krishna", "stage": "seedling"})

    assert r.status_code == 201
    assert (r.json()["name"], r.json()["variety"], r.json()["stage"]) == ("Tulsi", "Krishna", "seedling")
    assert without_id(r.json()["profile"]) == catalogue_profile("tulsi")
    assert await session.scalar(select(CareProfile.species_key)) == "tulsi"

    again = await client.post(f"/api/pots/{pot.id}/plants", json={"catalogue_key": "tulsi", "stage": "growing"})
    assert again.status_code == 201 and again.json()["profile"]["id"] == r.json()["profile"]["id"]
    assert await session.scalar(select(func.count()).select_from(CareProfile)) == 1


async def test_add_plant_by_a_catalogue_name_or_alias_uses_the_catalogue(client, session, pot):
    r = await client.post(f"/api/pots/{pot.id}/plants", json={"name": " Holy  Basil ", "variety": "Rama", "stage": "seedling"})

    assert r.status_code == 201 and (r.json()["name"], r.json()["variety"]) == ("Holy  Basil", "Rama")
    assert without_id(r.json()["profile"]) == catalogue_profile("tulsi")

    again = await client.post(f"/api/pots/{pot.id}/plants", json={"catalogue_key": "tulsi", "stage": "growing"})
    assert again.json()["profile"]["id"] == r.json()["profile"]["id"]
    assert await session.scalar(select(func.count()).select_from(CareProfile)) == 1


async def test_an_existing_profile_keeps_its_numbers_and_gains_the_look(client, session, pot):
    session.add(profile_row(species_key="aloe", display_name="Aloe", category=Category.succulent, water_interval_days=10,
                            needs_review=False))
    await session.commit()

    r = await client.post(f"/api/pots/{pot.id}/plants", json={"catalogue_key": "aloe-vera", "stage": "growing"})

    expected = catalogue_profile("aloe-vera")
    assert r.status_code == 201 and r.json()["profile"]["id"] == 1
    assert without_id(r.json()["profile"]) == {**expected, **{key: BASIL[key] for key in ["min_temp_f", "max_temp_f", "max_wind_mph"]},
                                               "display_name": "Aloe", "category": "succulent", "water_interval_days": 10.0}
    assert await session.scalar(select(func.count()).select_from(CareProfile)) == 1


async def test_a_name_outside_the_catalogue_gets_standard_numbers_marked_estimated(client, session, pot):
    r = await client.post(f"/api/pots/{pot.id}/plants", json={"name": "Mystery cutting", "stage": "growing"})

    assert r.status_code == 201
    profile = r.json()["profile"]
    assert (profile["display_name"], profile["category"], profile["estimated"], profile["catalogue_key"]) == (
        "Mystery cutting", "generic", True, None)
    assert (profile["water_interval_days"], profile["min_temp_f"], profile["max_temp_f"], profile["max_wind_mph"]) == (3, 40, 95, 30)
    assert await session.scalar(select(CareProfile.species_key)) == "mystery cutting"

    again = await client.post(f"/api/pots/{pot.id}/plants", json={"name": "mystery  CUTTING", "stage": "growing"})
    assert again.json()["profile"]["id"] == profile["id"]


@pytest.mark.parametrize(
    "body",
    [
        {"catalogue_key": "banana-tree", "stage": "growing"},
        {"name": "basil", "catalogue_key": "basil", "stage": "growing"},
        {"stage": "growing"},
        {"name": "basil", "stage": "huge"},
    ],
)
async def test_add_plant_needs_one_known_plant_and_stage(client, session, pot, body):
    r = await client.post(f"/api/pots/{pot.id}/plants", json=body)

    assert r.status_code == 422
    assert await session.scalar(select(func.count()).select_from(Plant)) == 0
    assert await session.scalar(select(func.count()).select_from(CareProfile)) == 0


async def test_add_plant_to_an_unknown_pot(client, garden):
    assert (await client.post("/api/pots/99/plants", json={"name": "basil", "stage": "growing"})).status_code == 404


@pytest.mark.parametrize("body", [{"name": "basil"}, {"name": "mystery cutting"}, {"catalogue_key": "basil"}])
async def test_add_plant_uses_the_profile_another_request_just_created(client, session, pot, monkeypatch, body):
    insert_profile = service.insert_profile

    async def racing(request_session, profile):
        async with AsyncSession(session.bind) as other_request:
            other_request.add(profile_row(species_key=profile.species_key, display_name="Theirs"))
            await other_request.commit()
        return await insert_profile(request_session, profile)

    monkeypatch.setattr(service, "insert_profile", racing)

    r = await client.post(f"/api/pots/{pot.id}/plants", json={**body, "stage": "growing"})

    assert r.status_code == 201 and r.json()["profile"]["display_name"] == "Theirs"
    assert await session.scalar(select(func.count()).select_from(CareProfile)) == 1
    assert await session.scalar(select(Plant.care_profile_id)) == r.json()["profile"]["id"]


async def test_update_plant(client, session, plant):
    r = await client.patch(f"/api/plants/{plant.id}", json={"name": "Sweet basil", "variety": "Genovese"})

    assert r.status_code == 200 and (r.json()["name"], r.json()["variety"]) == ("Sweet basil", "Genovese")
    assert r.json()["profile"]["id"] == plant.care_profile_id

    r = await client.patch(f"/api/plants/{plant.id}", json={"variety": None})
    assert (r.json()["name"], r.json()["variety"]) == ("Sweet basil", None)
    await session.refresh(plant)
    assert (plant.name, plant.variety) == ("Sweet basil", None)
    assert (await client.patch(f"/api/plants/{plant.id}", json={"name": None})).status_code == 422
    assert (await client.patch("/api/plants/99", json={"name": "mint"})).status_code == 404


async def test_remove_plant_is_soft(client, session, plant):
    assert (await client.delete(f"/api/plants/{plant.id}", params={"reason": "died"})).status_code == 204

    await session.refresh(plant)
    assert plant.removed_at == NOW and plant.removed_reason == "died"
    assert (await client.get("/api/garden")).json()["areas"][0]["pots"][0]["plants"] == []
    assert (await client.delete(f"/api/plants/{plant.id}", params={"reason": "removed"})).status_code == 404
    assert (await client.patch(f"/api/plants/{plant.id}", json={"name": "mint"})).status_code == 404
    assert await session.scalar(select(Plant.removed_reason)) == "died"


@pytest.mark.parametrize("params", [{}, {"reason": "eaten"}])
async def test_remove_plant_needs_a_known_reason(client, session, plant, params):
    assert (await client.delete(f"/api/plants/{plant.id}", params=params)).status_code == 422
    assert await session.scalar(select(Plant.removed_at)) is None


async def test_editing_profile_clears_review_flag_and_answers_the_whole_profile(client, session):
    profile = profile_row()
    session.add(profile)
    await session.commit()

    r = await client.patch(f"/api/care-profiles/{profile.id}", json={"category": "fruiting", "water_interval_days": 1.5, "min_temp_f": 45})

    assert r.status_code == 200
    shape = {**PROFILE_SUMMARY, "category": "fruiting", "water_interval_days": 1.5, "min_temp_f": 45,
             "species_key": "basil", "details": {"light": "full sun"}}
    assert r.json().keys() == shape.keys()
    assert {key: r.json()[key] for key in shape if key not in ("form", "look")} == {
        key: value for key, value in shape.items() if key not in ("form", "look")}
    await session.refresh(profile)
    assert profile.needs_review is False and profile.category is Category.fruiting
    assert (profile.water_interval_days, profile.min_temp_f, profile.max_temp_f, profile.max_wind_mph) == (1.5, 45, 95, 25)
    assert (await client.patch("/api/care-profiles/99", json={})).status_code == 404


@pytest.mark.parametrize(
    "change",
    [
        {"water_interval_days": 0.5},
        {"water_interval_days": 31},
        {"min_temp_f": -21},
        {"min_temp_f": 61},
        {"max_temp_f": 69},
        {"max_temp_f": 121},
        {"max_wind_mph": 9},
        {"max_wind_mph": 61},
        {"category": "tree"},
        {"category": None},
    ],
)
async def test_profile_edits_keep_the_profile_bounds(client, session, change):
    session.add(profile_row())
    await session.commit()

    assert (await client.patch("/api/care-profiles/1", json=change)).status_code == 422
    assert await session.scalar(select(CareProfile.needs_review)) is True


async def test_geocode_returns_places(client):
    r = await client.get("/api/geocode", params={"q": "plainview"})

    assert r.status_code == 200
    assert r.json() == [{"name": "Plainview", "region": "Nebraska", "country": "United States",
                         "latitude": 40.0, "longitude": -100.0, "timezone": "America/Chicago"}]


async def test_geocode_with_no_matches_is_empty(client):
    r = await client.get("/api/geocode", params={"q": "nowhere"})
    assert r.status_code == 200 and r.json() == []


async def test_geocode_skips_results_a_garden_cannot_use(client):
    r = await client.get("/api/geocode", params={"q": "partial"})

    assert r.status_code == 200
    place = {"name": "Plainview", "latitude": 40.0, "longitude": -100.0, "timezone": "America/Chicago"}
    assert r.json() == [{**place, "region": "Nebraska", "country": "United States"}, {**place, "region": None, "country": None}]


async def test_geocode_asks_open_meteo_for_five_matches(client):
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url)
        return httpx.Response(200, json={})

    async def get_recording_http():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
            yield http

    app.dependency_overrides[get_http] = get_recording_http

    await client.get("/api/geocode", params={"q": "plain view"})

    assert str(seen[0].copy_with(query=None)) == "https://geocoding-api.open-meteo.com/v1/search"
    assert dict(seen[0].params) == {"name": "plain view", "count": "5"}


@pytest.mark.parametrize(
    "failure",
    [
        httpx.Response(500),
        httpx.ConnectError("down"),
        httpx.Response(200, text="<html>Service unavailable</html>"),
        httpx.Response(200, json=["unexpected"]),
        httpx.Response(200, json={"results": "unexpected"}),
        httpx.Response(200, json={"results": [{"name": "Plainview", "latitude": "north", "longitude": -100.0,
                                               "timezone": "America/Chicago"}]}),
    ],
)
async def test_geocode_failure_is_502(client, failure):
    def handler(request: httpx.Request) -> httpx.Response:
        if isinstance(failure, Exception):
            raise failure
        return failure

    async def get_failing_http():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
            yield http

    app.dependency_overrides[get_http] = get_failing_http

    r = await client.get("/api/geocode", params={"q": "plainview"})

    assert r.status_code == 502 and r.json() == {"detail": "Place search is unavailable."}


async def test_a_pot_made_with_its_plant_is_one_write(client, session, area):
    r = await client.post(
        f"/api/areas/{area.id}/pots",
        json={"x": 2, "y": 1, "w": 2, "h": 1, "size": "L", "plant": {"catalogue_key": "tulsi", "stage": "seedling"}},
    )

    assert r.status_code == 201
    pot = r.json()
    assert (pot["x"], pot["y"], pot["w"], pot["size"]) == (2, 1, 2, "L")
    assert [(plant["name"], plant["stage"], plant["profile"]["catalogue_key"]) for plant in pot["plants"]] == [
        ("Tulsi", "seedling", "tulsi")
    ]
    assert (await client.get("/api/garden")).json()["areas"][0]["pots"] == [pot]


@pytest.mark.parametrize(
    "plant", [{"catalogue_key": "banana-tree", "stage": "growing"}, {"name": "basil", "stage": "huge"}, {"stage": "growing"}]
)
async def test_a_pot_whose_plant_is_refused_is_not_made(client, session, area, plant):
    r = await client.post(f"/api/areas/{area.id}/pots", json={"x": 0, "y": 0, "size": "M", "plant": plant})

    assert r.status_code == 422
    assert await session.scalar(select(func.count()).select_from(Pot)) == 0
    assert await session.scalar(select(func.count()).select_from(CareProfile)) == 0


async def test_a_pot_with_a_plant_on_a_taken_spot_leaves_no_profile_behind(client, session, pot):
    r = await client.post(
        f"/api/areas/{pot.area_id}/pots", json={"x": 0, "y": 0, "size": "M", "plant": {"name": "mint", "stage": "growing"}}
    )

    assert r.status_code == 409
    assert await session.scalar(select(func.count()).select_from(Pot)) == 1
    assert await session.scalar(select(func.count()).select_from(CareProfile)) == 0


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("/api/areas", {**AREA, "name": "x" * 101}),
        ("/api/pots/1/plants", {"name": "x" * 101, "stage": "growing"}),
        ("/api/pots/1/plants", {"name": "basil", "variety": "x" * 101, "stage": "growing"}),
        ("/api/pots/1/water", {"answer": "watered", "note": "x" * 1001}),
    ],
)
async def test_free_text_has_a_length_limit(client, session, pot, plant, path, body):
    assert (await client.post(path, json=body)).status_code == 422
