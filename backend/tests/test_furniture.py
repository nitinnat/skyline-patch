import asyncio
from itertools import pairwise

import pytest
from sqlalchemy import select, update

from app.interior.catalogue import FURNITURE, MADE, PIECES
from app.interior.grids import GRIDS
from app.interior.models import OwnedFurniture
from app.models import Garden
from app.quests.economy import level_need

TAKEN = {"detail": "That spot is taken."}


def xp_for(level: int) -> int:
    return sum(level_need(earlier) for earlier in range(1, level))


async def give(session, coins: int, level: int = 40) -> None:
    await session.execute(update(Garden).values(coins=coins, xp=xp_for(level)))
    await session.commit()


async def owned(session, *keys: str) -> list[int]:
    pieces = [OwnedFurniture(garden_id=1, item_key=key) for key in keys]
    session.add_all(pieces)
    await session.commit()
    return [piece.id for piece in pieces]


async def place(client, furniture_id: int, x: int, y: int, turns: int = 0):
    return await client.post(
        f"/api/farm/furniture/{furniture_id}/place", json={"interior": "cottage", "x": x, "y": y, "turns": turns}
    )


async def where(session) -> list[tuple]:
    rows = await session.execute(
        select(OwnedFurniture.item_key, OwnedFurniture.interior, OwnedFurniture.x, OwnedFurniture.y, OwnedFurniture.turns)
        .order_by(OwnedFurniture.id)
    )
    return [tuple(row) for row in rows]


def test_the_catalogue_furnishes_a_home_with_every_kind_of_piece():
    keys = {piece.key for piece in FURNITURE}

    assert len(FURNITURE) >= 25 and keys == set(PIECES) - {piece.key for piece in MADE}
    assert {"sofa", "armchair", "braided_rug", "coffee_table", "dining_table", "dining_chair", "bookshelf", "floor_lamp",
            "kitchen_dresser", "landscape", "wood_stove", "linen_curtains", "quilted_bed", "plant_stand"} <= keys
    assert {piece.spot for piece in FURNITURE} == {"floor", "rug", "wall", "window"}
    assert all(piece.w == piece.h == 1 for piece in FURNITURE if piece.spot in ("wall", "window"))


def test_no_shop_piece_is_named_after_the_cottage_stove_built_into_the_home():
    names = {piece.name for piece in FURNITURE}

    assert "Wood stove" not in names
    assert {"Enamel stove"} <= names


def test_prices_start_small_and_rise_with_the_level_and_something_unlocks_every_few_levels():
    levels = sorted({piece.level for piece in FURNITURE})
    first = [piece.price for piece in FURNITURE if piece.level == 1]

    assert levels[0] == 1 and max(first) <= 50
    assert max(later - earlier for earlier, later in pairwise(levels)) <= 4
    assert all(30 <= piece.price <= 600 for piece in FURNITURE)
    assert all(piece.price <= 120 for piece in FURNITURE if piece.level <= 4)
    assert all(piece.price >= 120 for piece in FURNITURE if piece.level >= 16)


def test_a_turned_piece_swaps_its_width_and_depth():
    sofa = PIECES["sofa"]

    assert sofa.tiles(2, 3, 0) == sofa.tiles(2, 3, 2) == [(2, 3), (3, 3)]
    assert sofa.tiles(2, 3, 1) == sofa.tiles(2, 3, 3) == [(2, 3), (2, 4)]


def test_the_cottage_grid_keeps_the_doorways_clear_and_offers_open_wall_and_windows():
    cottage = GRIDS["cottage"]
    assert (3, 5) not in cottage.floor and (7, 2) not in cottage.floor and (0, 0) not in cottage.floor
    assert (5, 3) in cottage.floor and (7, 0) in cottage.floor
    assert (7, 0, 0) in cottage.walls and (0, 4, 3) in cottage.walls and (13, 4, 1) in cottage.walls
    assert (6, 0, 0) in cottage.windows


async def test_the_farm_lists_the_furniture_catalogue_and_what_is_owned(client, session, garden):
    [chair] = await owned(session, "armchair")

    payload = (await client.get("/api/farm")).json()

    assert payload["pieces"][0] == {
        "key": "plant_stand", "name": "Plant stand", "price": 35, "level": 1, "spot": "floor", "w": 1, "h": 1,
        "made": False,
    }
    assert len(payload["pieces"]) == len(FURNITURE) + len(MADE)
    assert payload["furniture"] == [{"id": chair, "item_key": "armchair", "interior": None, "x": None, "y": None, "turns": 0}]


async def test_buying_a_piece_spends_coins_and_keeps_it_to_place(client, session, garden):
    await give(session, 290)

    response = await client.post("/api/farm/furniture/buy", json={"item_key": "sofa"})

    assert response.status_code == 200
    assert response.json() == {
        "coins": 50, "furniture": {"id": 1, "item_key": "sofa", "interior": None, "x": None, "y": None, "turns": 0}
    }
    assert await where(session) == [("sofa", None, None, None, 0)]


@pytest.mark.parametrize(
    ("coins", "level", "detail"),
    [(5000, 8, "Unlocks at level 9."), (239, 40, "Not enough coins.")],
)
async def test_a_piece_above_the_level_or_the_coins_is_refused_calmly(client, session, garden, coins, level, detail):
    await give(session, coins, level)

    response = await client.post("/api/farm/furniture/buy", json={"item_key": "sofa"})

    assert response.status_code == 409 and response.json() == {"detail": detail}
    assert (await session.scalar(select(Garden.coins))) == coins and await where(session) == []


async def test_an_unknown_piece_is_not_found(client, session, garden):
    await give(session, 5000)

    assert (await client.post("/api/farm/furniture/buy", json={"item_key": "throne"})).status_code == 404
    assert (await place(client, 99, 5, 3)).status_code == 404
    assert (await client.post("/api/farm/furniture/99/store")).status_code == 404


async def test_a_piece_is_placed_on_free_floor_and_turned(client, session, garden):
    [sofa] = await owned(session, "sofa")

    response = await place(client, sofa, 4, 2, 1)

    assert response.status_code == 200
    assert response.json() == {"id": sofa, "item_key": "sofa", "interior": "cottage", "x": 4, "y": 2, "turns": 1}
    assert await where(session) == [("sofa", "cottage", 4, 2, 1)]


@pytest.mark.parametrize(
    ("x", "y", "turns"),
    [(3, 5, 0), (2, 5, 0), (6, 2, 0), (7, 1, 1), (0, 0, 0), (13, 4, 0), (13, 5, 1), (-1, 3, 0)],
    ids=["doorway", "into the doorway", "into the arch", "turned into the arch", "stairs corner", "past the east wall",
         "turned past the south wall", "outside"],
)
async def test_a_piece_never_blocks_a_doorway_the_arch_or_the_stairs_or_leaves_the_floor(client, session, garden, x, y, turns):
    [sofa] = await owned(session, "sofa")

    response = await place(client, sofa, x, y, turns)

    assert response.status_code == 409 and response.json() == TAKEN
    assert await where(session) == [("sofa", None, None, None, 0)]


async def test_furniture_cannot_overlap_but_stands_on_a_rug_and_rugs_cannot_overlap(client, session, garden):
    sofa, chair, rug, runner = await owned(session, "sofa", "armchair", "braided_rug", "striped_runner")
    assert (await place(client, sofa, 4, 2, 1)).status_code == 200

    on_turned_sofa = await place(client, chair, 4, 3)
    beside = await place(client, chair, 5, 3)
    rug_under = await place(client, rug, 4, 2)
    rug_over_rug = await place(client, runner, 5, 3)

    assert on_turned_sofa.json() == TAKEN and beside.status_code == 200
    assert rug_under.status_code == 200 and rug_over_rug.json() == TAKEN


async def test_moving_a_piece_ignores_the_spot_it_leaves(client, session, garden):
    [sofa] = await owned(session, "sofa")
    await place(client, sofa, 4, 2)

    assert (await place(client, sofa, 5, 2)).status_code == 200
    assert (await place(client, sofa, 5, 2, 1)).status_code == 200
    assert await where(session) == [("sofa", "cottage", 5, 2, 1)]


async def test_wall_pieces_snap_to_open_wall_facing_into_the_room(client, session, garden):
    art, mirror = await owned(session, "landscape", "round_mirror")

    floor = await place(client, art, 5, 3)
    wrong_way = await place(client, art, 7, 0, 3)
    on_the_window = await place(client, art, 6, 0)
    north = await place(client, art, 7, 0)
    same_slot = await place(client, mirror, 7, 0)
    round_the_corner = await place(client, mirror, 7, 0, 1)

    assert [floor.json(), wrong_way.json(), on_the_window.json()] == [TAKEN] * 3
    assert north.status_code == 200 and same_slot.json() == TAKEN
    assert round_the_corner.status_code == 200
    assert await where(session) == [("landscape", "cottage", 7, 0, 0), ("round_mirror", "cottage", 7, 0, 1)]


async def test_wall_art_hangs_over_furniture_and_curtains_hang_only_at_windows(client, session, garden):
    chair, art, curtains, more = await owned(session, "armchair", "landscape", "linen_curtains", "velvet_curtains")
    await place(client, chair, 0, 4)

    over_chair = await place(client, art, 0, 4, 3)
    on_wall = await place(client, curtains, 0, 5, 3)
    at_window = await place(client, curtains, 0, 3, 3)
    second_pair = await place(client, more, 0, 3, 3)

    assert over_chair.status_code == 200 and at_window.status_code == 200
    assert on_wall.json() == TAKEN and second_pair.json() == TAKEN


async def test_a_turn_is_a_quarter_from_zero_to_three(client, session, garden):
    [sofa] = await owned(session, "sofa")

    assert (await place(client, sofa, 4, 2, 4)).status_code == 422
    assert (await client.post(f"/api/farm/furniture/{sofa}/place", json={"interior": "attic", "x": 4, "y": 2, "turns": 0})).status_code == 422


async def test_storing_a_piece_takes_it_out_of_the_room(client, session, garden):
    sofa, table = await owned(session, "sofa", "coffee_table")
    await place(client, sofa, 4, 2, 1)

    response = await client.post(f"/api/farm/furniture/{sofa}/store")

    assert response.status_code == 200
    assert response.json() == {"id": sofa, "item_key": "sofa", "interior": None, "x": None, "y": None, "turns": 1}
    assert (await place(client, table, 4, 2, 1)).status_code == 200


async def test_two_pieces_placed_on_one_spot_at_once_leave_one_there(client, session, garden):
    first, second = await owned(session, "armchair", "side_table")

    results = await asyncio.gather(place(client, first, 5, 3), place(client, second, 5, 3))

    assert sorted(response.status_code for response in results) == [200, 409]
    assert sum(row[2] == 5 for row in await where(session)) == 1
