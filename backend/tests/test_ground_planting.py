import pytest
from sqlalchemy import select

from app.farm.layout import build_layout
from app.models import Area, AreaKind, Pot
from tests.test_farm_api import FREE, own, place

BASIL = {"catalogue_key": "basil", "stage": "growing"}
NOT_THERE = {"detail": "Nothing can be planted there."}


async def plant_at(client, spot: tuple[int, int], size: str = "M"):
    return await client.post("/api/farm/plant", json={"x": spot[0], "y": spot[1], "size": size, "plant": BASIL})


async def farm_pot(client, pot_id: int) -> dict:
    return next(pot for pot in (await client.get("/api/farm")).json()["pots"] if pot["id"] == pot_id)


def yard_of(area: Area):
    return build_layout([(area.id, area.width_ft, area.depth_ft)]).yards[area.id]


async def ground_areas(session) -> list[Area]:
    return (await session.scalars(select(Area).where(Area.kind == AreaKind.ground))).all()


async def test_planting_on_open_grass_makes_the_garden_area_once(client, session, area):
    first = await plant_at(client, FREE)
    second = await plant_at(client, (FREE[0] + 1, FREE[1]))
    assert first.status_code == second.status_code == 201
    [ground] = await ground_areas(session)
    assert (ground.name, first.json()["area_id"], second.json()["area_id"]) == ("Garden", ground.id, ground.id)
    pot = await farm_pot(client, first.json()["id"])
    assert (pot["tile_x"], pot["tile_y"], pot["plants"][0]["name"]) == (*FREE, "Basil")


async def test_a_ground_area_draws_no_yard_and_no_greenhouse(client, area):
    await plant_at(client, FREE)
    layout = (await client.get("/api/farm")).json()["layout"]
    assert ([yard["area_id"] for yard in layout["yards"]], layout["greenhouse"]) == ([area.id], None)


async def test_planting_in_a_yard_goes_into_its_area(client, area):
    yard = yard_of(area)
    response = await plant_at(client, (yard.x + 2, yard.y + 1))
    assert response.status_code == 201
    assert (response.json()["area_id"], response.json()["x"], response.json()["y"]) == (area.id, 2, 1)


@pytest.mark.parametrize("where", ["path", "tree", "yard ring", "spawn"])
async def test_nothing_is_planted_off_the_open_grass(client, area, where):
    yard = yard_of(area)
    layout = build_layout([(area.id, area.width_ft, area.depth_ft)])
    spot = {"path": (12, layout.spawn[1]), "tree": (0, 0), "yard ring": (yard.x - 1, yard.y), "spawn": layout.spawn}
    response = await plant_at(client, spot[where])
    assert (response.status_code, response.json()) == (409, NOT_THERE)


async def test_nothing_is_planted_on_a_decoration_or_another_pot(client, session, garden, area):
    await own(session, garden, "bench", FREE)
    assert (await plant_at(client, FREE)).json() == NOT_THERE
    beside = (FREE[0] + 1, FREE[1])
    assert (await plant_at(client, beside)).status_code == 201
    assert (await plant_at(client, beside)).json() == NOT_THERE


async def test_a_taken_yard_cell_is_refused(client, area, pot):
    yard = yard_of(area)
    response = await plant_at(client, (yard.x, yard.y))
    assert (response.status_code, response.json()) == (409, {"detail": "That spot already has a pot."})


@pytest.mark.parametrize("body", [{"x": -1, "y": 3}, {"x": 3, "y": 501}, {"x": 3, "y": 3, "size": "XL"}])
async def test_a_bad_spot_is_refused_at_the_boundary(client, area, body):
    response = await client.post("/api/farm/plant", json={"size": "M", "plant": BASIL, **body})
    assert response.status_code == 422


async def test_a_decoration_cannot_go_on_a_pot_in_the_open_ground(client, session, garden, area):
    await plant_at(client, FREE)
    response = await place(client, await own(session, garden, "lantern"), FREE)
    assert (response.status_code, response.json()) == (409, {"detail": "That spot is taken."})


async def test_a_ground_pot_moves_to_free_grass_only(client, area):
    pot = (await plant_at(client, FREE)).json()
    moved = await client.patch(f"/api/pots/{pot['id']}", json={"x": FREE[0] + 2, "y": FREE[1]})
    assert moved.status_code == 200
    assert (await farm_pot(client, pot["id"]))["tile_x"] == FREE[0] + 2
    refused = await client.patch(f"/api/pots/{pot['id']}", json={"x": 0, "y": 0})
    assert (refused.status_code, refused.json()) == (409, NOT_THERE)


async def test_a_ground_pot_changes_area_into_a_yard_and_back(client, area, pot):
    planted = (await plant_at(client, FREE)).json()
    into = await client.post(f"/api/pots/{planted['id']}/area", json={"area_id": area.id})
    assert (into.status_code, into.json()["area_id"], into.json()["x"], into.json()["y"]) == (200, area.id, 1, 0)
    back = await client.post(f"/api/pots/{planted['id']}/area", json={"area_id": planted["area_id"]})
    assert back.json()["area_id"] == planted["area_id"]
    landed = await farm_pot(client, planted["id"])
    assert build_layout([(area.id, area.width_ft, area.depth_ft)]).rows[landed["tile_y"]][landed["tile_x"]] == "g"


async def test_a_pot_cannot_change_into_another_gardens_area_or_a_room(client, session, area, pot):
    kitchen = Area(garden_id=area.garden_id, name="Kitchen", width_ft=4, depth_ft=4, sun=area.sun,
                   rain_reaches=False, sort_order=1, kind=AreaKind.indoor, room="kitchen")
    session.add(kitchen)
    await session.commit()
    assert (await client.post(f"/api/pots/{pot.id}/area", json={"area_id": kitchen.id})).status_code == 422
    assert (await client.post(f"/api/pots/{pot.id}/area", json={"area_id": 99999})).status_code == 404


async def test_the_ground_area_takes_no_pots_or_sizes_through_its_area(client, session, area):
    ground = (await plant_at(client, FREE)).json()["area_id"]
    made = await client.post(f"/api/areas/{ground}/pots", json={"x": 3, "y": 3, "size": "M"})
    assert made.status_code == 409
    assert (await client.patch(f"/api/areas/{ground}", json={"width_ft": 4})).status_code == 422
    assert (await client.patch(f"/api/areas/{ground}", json={"sun": "E"})).status_code == 200


async def test_a_yard_grown_over_a_ground_pot_moves_it_to_grass(client, session, area):
    yard = yard_of(area)
    below = (yard.x, yard.y + yard.h + 3)
    planted = (await plant_at(client, below)).json()
    assert (await client.patch(f"/api/areas/{area.id}", json={"depth_ft": 12})).status_code == 200
    moved = await session.get(Pot, planted["id"], populate_existing=True)
    grown = build_layout([(area.id, area.width_ft, 12)])
    assert grown.rows[moved.y][moved.x] == "g"
    assert (await farm_pot(client, planted["id"]))["tiles"] == [[moved.x, moved.y]]
