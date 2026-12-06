import asyncio

from sqlalchemy import select, update

from app.farm.catalogue import LANDSCAPING, MATERIALS
from app.farm.layout import PATH_Y, build_layout
from app.models import Garden, LandPlot, LandscapeTile, OwnedDecoration
from tests.conftest import DEFAULT_NOW

NOT_ENOUGH = {"detail": "Not enough coins."}
NOWHERE = {"detail": "That can't go there."}
LAYOUT = build_layout([])


async def give(session, coins: int) -> None:
    await session.execute(update(Garden).values(coins=coins))
    await session.commit()


async def landscape(client, kind: str | None, *spots: tuple[int, int, str]):
    return await client.post(
        "/api/farm/landscape", json={"kind": kind, "spots": [{"x": x, "y": y, "layer": layer} for x, y, layer in spots]}
    )


async def stored(session) -> list[tuple[int, int, str, str]]:
    rows = await session.execute(
        select(LandscapeTile.x, LandscapeTile.y, LandscapeTile.layer, LandscapeTile.kind).order_by(
            LandscapeTile.layer, LandscapeTile.y, LandscapeTile.x
        )
    )
    return [tuple(row) for row in rows]


async def coins(session) -> int:
    return await session.scalar(select(Garden.coins))


async def test_the_farm_lists_the_landscaping_and_starts_bare(client, garden):
    payload = (await client.get("/api/farm")).json()

    assert payload["landscape"] == []
    assert payload["landscaping"] == [
        {"key": m.key, "name": m.name, "layer": m.layer, "price": m.price} for m in LANDSCAPING
    ]
    assert {m.layer for m in LANDSCAPING} == {"ground", "path", "edge", "plant"}
    assert all(m.key not in {item["key"] for item in payload["catalogue"]} for m in LANDSCAPING)


async def test_painting_tiles_charges_each_changed_tile_and_saves_it(client, session, garden):
    await give(session, 100)
    price = MATERIALS["gravel"].price

    response = await landscape(client, "gravel", (10, 20, "ground"), (11, 20, "ground"), (11, 20, "ground"))

    assert response.status_code == 200 and response.json() == {"coins": 100 - 2 * price, "spent": 2 * price}
    assert await stored(session) == [(10, 20, "ground", "gravel"), (11, 20, "ground", "gravel")]
    landscape_out = (await client.get("/api/farm")).json()["landscape"]
    assert landscape_out == [
        {"x": 10, "y": 20, "layer": "ground", "kind": "gravel"},
        {"x": 11, "y": 20, "layer": "ground", "kind": "gravel"},
    ]


async def test_repainting_charges_only_tiles_that_change(client, session, garden):
    await give(session, 100)
    await landscape(client, "gravel", (10, 20, "ground"))

    response = await landscape(client, "brick", (10, 20, "ground"), (11, 20, "ground"))
    again = await landscape(client, "brick", (10, 20, "ground"), (11, 20, "ground"))

    spent = MATERIALS["gravel"].price + 2 * MATERIALS["brick"].price
    assert response.json()["spent"] == 2 * MATERIALS["brick"].price and again.json() == {"coins": 100 - spent, "spent": 0}
    assert await stored(session) == [(10, 20, "ground", "brick"), (11, 20, "ground", "brick")]


async def test_a_path_shares_the_tile_floor_with_paint(client, session, garden):
    await give(session, 100)
    await landscape(client, "mulch", (10, 20, "ground"))

    await landscape(client, "stone_path", (10, 20, "ground"), (10, 21, "ground"))

    assert await stored(session) == [(10, 20, "ground", "stone_path"), (10, 21, "ground", "stone_path")]


async def test_painting_grass_back_clears_the_tile_for_free(client, session, garden):
    await give(session, 100)
    await landscape(client, "gravel", (10, 20, "ground"), (11, 20, "ground"))
    before = await coins(session)

    response = await landscape(client, None, (10, 20, "ground"))

    assert response.json() == {"coins": before, "spent": 0}
    assert await stored(session) == [(11, 20, "ground", "gravel")]


async def test_hedges_and_edging_stand_on_tile_edges(client, session, garden):
    await give(session, 100)

    await landscape(client, "hedge", (10, 20, "edge_n"), (10, 20, "edge_w"))
    await landscape(client, "edging", (11, 20, "edge_w"))
    await landscape(client, None, (10, 20, "edge_n"))

    assert await stored(session) == [(10, 20, "edge_w", "hedge"), (11, 20, "edge_w", "edging")]


async def test_a_hedge_may_line_the_path_but_never_cross_it(client, session, garden):
    await give(session, 100)
    door = LAYOUT.cottage.door

    beside = await landscape(client, "hedge", (10, PATH_Y + 1, "edge_n"))
    across = await landscape(client, "hedge", (10, PATH_Y, "edge_w"))
    at_door = await landscape(client, "hedge", (door[0], door[1], "edge_n"))

    assert beside.status_code == 200
    assert across.status_code == 409 and across.json() == NOWHERE
    assert at_door.status_code == 409
    assert await stored(session) == [(10, PATH_Y + 1, "edge_n", "hedge")]


async def test_scenery_plants_take_a_free_tile_and_keep_decorations_off_it(client, session, garden):
    await give(session, 1000)
    session.add(OwnedDecoration(garden_id=garden.id, item_key="lantern", x=12, y=20))
    bench = OwnedDecoration(garden_id=garden.id, item_key="bench")
    session.add(bench)
    await session.commit()

    planted = await landscape(client, "box_shrub", (10, 20, "plant"))
    on_lantern = await landscape(client, "box_shrub", (12, 20, "plant"))
    on_spawn = await landscape(client, "box_shrub", (*LAYOUT.spawn, "plant"))
    bench_on_shrub = await client.post(f"/api/farm/decorations/{bench.id}/place", json={"x": 10, "y": 20})

    assert planted.status_code == 200
    assert on_lantern.json() == NOWHERE and on_spawn.json() == NOWHERE
    assert bench_on_shrub.status_code == 409
    assert await stored(session) == [(10, 20, "plant", "box_shrub")]


async def test_landscaping_reaches_bought_land_only(client, session, garden):
    await give(session, 100)
    meadow = LAYOUT.land["east_meadow"].rect
    spot = (meadow.x + 3, meadow.y + 3, "ground")

    before = await landscape(client, "gravel", spot)
    session.add(LandPlot(garden_id=garden.id, plot_key="east_meadow", bought_at=DEFAULT_NOW))
    await session.commit()
    after = await landscape(client, "gravel", spot)

    assert before.status_code == 409 and after.status_code == 200
    assert await stored(session) == [(meadow.x + 3, meadow.y + 3, "ground", "gravel")]


async def test_nothing_is_painted_off_the_grass(client, session, garden):
    await give(session, 100)

    on_path = await landscape(client, "gravel", (10, PATH_Y, "ground"), (10, 20, "ground"))
    on_trees = await landscape(client, "gravel", (0, 0, "ground"))

    assert on_path.json() == NOWHERE and on_trees.json() == NOWHERE
    assert await stored(session) == [] and await coins(session) == 100


async def test_a_material_goes_only_on_its_own_layer(client, session, garden):
    await give(session, 100)

    response = await landscape(client, "hedge", (10, 20, "ground"))

    assert response.status_code == 409 and response.json() == NOWHERE


async def test_unknown_material(client, session, garden):
    response = await landscape(client, "lava", (10, 20, "ground"))

    assert response.status_code == 404 and response.json() == {"detail": "Material not found."}


async def test_a_stroke_without_enough_coins_changes_nothing(client, session, garden):
    await give(session, MATERIALS["brick"].price)

    response = await landscape(client, "brick", (10, 20, "ground"), (11, 20, "ground"))

    assert response.status_code == 409 and response.json() == NOT_ENOUGH
    assert await stored(session) == [] and await coins(session) == MATERIALS["brick"].price


async def test_two_strokes_at_once_pay_once_per_tile(client, session, garden):
    await give(session, 100)

    await asyncio.gather(*(landscape(client, "gravel", (10, 20, "ground")) for _ in range(2)))

    assert await coins(session) == 100 - MATERIALS["gravel"].price
    assert await stored(session) == [(10, 20, "ground", "gravel")]
