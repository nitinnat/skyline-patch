from collections import deque
from dataclasses import replace
from itertools import combinations, pairwise

import pytest

from app.farm.catalogue import PLOTS
from app.farm.layout import Building, FarmLayout, Rect, build_layout, can_place

TWO = [(1, 10, 3), (2, 9, 9)]
MIXED = [(3, 1, 1), (1, 60, 2), (7, 2, 60), (4, 10, 3), (9, 9, 9)]
GARDENS = {
    "no areas": [],
    "one tiny": [(1, 1, 1)],
    "one huge": [(1, 60, 60)],
    "one large": [(1, 30, 20)],
    "two": TWO,
    "mixed": MIXED,
}
all_gardens = pytest.mark.parametrize("areas", GARDENS.values(), ids=GARDENS.keys())
OWNED = {"no land": set(), **{key: {key} for key in PLOTS}, "all land": set(PLOTS)}
any_land = pytest.mark.parametrize("owned", OWNED.values(), ids=OWNED.keys())

WALKABLE = "gpy"
TWO_AREAS = """
tttttttttttttttttttttttttttttttttttttttttt
tttttttttttttttttttttttttttttttttttttttttt
ttgCCCCCggHHHgggggggggggggggggggggSSSSSgtt
ttgCCCCCggHHHgggggggggggggggggggggSSSSSgtt
ttgCCCCCggHHHgggggggggggggggggggggSSSSSgtt
ttgggpgggggpggggggggggggggggggggggggpgggtt
ttpppppppppppppppppppppppppppppppppppgggtt
ttgfffffffpffffffggffffffpffffffggggggggtt
ttgfyyyyyyyyyyyyfggfyyyyyyyyyyyfggggggggtt
ttgfyyyyyyyyyyyyfggfyyyyyyyyyyyfggggggggtt
ttgfyyyyyyyyyyyyfggfyyyyyyyyyyyfggggggggtt
ttgfyyyyyyyyyyyyfggfyyyyyyyyyyyfggggggggtt
ttgfyyyyyyyyyyyyfggfyyyyyyyyyyyfggggggggtt
ttgffffffffffffffggfyyyyyyyyyyyfggggggggtt
ttgggggggggggggggggfyyyyyyyyyyyfggggggggtt
ttgggggggggggggggggfyyyyyyyyyyyfggggggggtt
ttgggggggggggggggggfyyyyyyyyyyyfggggggggtt
ttgggggggggggggggggfyyyyyyyyyyyfggggggggtt
ttgggggggggggggggggfyyyyyyyyyyyfggggggggtt
ttgggggggggggggggggfffffffffffffggggggggtt
ttggggggggggggggggggggggggggggggggggggggtt
ttggggggggggggggggggggggggggggggggggggggtt
ttggggggggggggggggggggggggggggggggggggggtt
ttggggggggggggggggggggggggggggggggggggggtt
ttggggggggggggggggggggggggggggggggggggggtt
ttggggggggggggggggggggggggggggggggggggggtt
ttggggggggggggggggggggggggggggggggggggggtt
ttggggggggggggggggggggggggggggggggggggggtt
tttttttttttttttttttttttttttttttttttttttttt
tttttttttttttttttttttttttttttttttttttttttt
"""
BUILDING_TILES = {"cottage": "C", "shop": "S", "shed": "H"}


def tile(layout: FarmLayout, spot: tuple[int, int]) -> str:
    return layout.rows[spot[1]][spot[0]]


def tiles(rect: Rect) -> set[tuple[int, int]]:
    return {(x, y) for x in range(rect.x, rect.x + rect.w) for y in range(rect.y, rect.y + rect.h)}


def ringed(yard: Rect) -> Rect:
    return Rect(yard.x - 1, yard.y - 1, yard.w + 2, yard.h + 2)


def fenced(yard: Rect) -> Rect:
    return ringed(ringed(yard))


def buildings(layout: FarmLayout) -> dict[str, Building]:
    return {name: getattr(layout, name) for name in BUILDING_TILES}


def beside(spot: tuple[int, int]) -> list[tuple[int, int]]:
    x, y = spot
    return [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]


def reachable(
    layout: FarmLayout,
    start: tuple[int, int],
    walkable: str = WALKABLE,
    blocked: frozenset[tuple[int, int]] = frozenset(),
) -> set[tuple[int, int]]:
    seen, queue = {start}, deque([start])
    while queue:
        for step in beside(queue.popleft()):
            inside = 0 <= step[0] < layout.width and 0 <= step[1] < layout.height
            if inside and step not in seen | blocked and tile(layout, step) in walkable:
                seen.add(step)
                queue.append(step)
    return seen


def beside_all(spots: set[tuple[int, int]]) -> set[tuple[int, int]]:
    return {step for spot in spots for step in beside(spot)}


def gaps(layout: FarmLayout, yard: Rect) -> list[tuple[int, int]]:
    return sorted(spot for spot in tiles(fenced(yard)) - tiles(ringed(yard)) if tile(layout, spot) != "f")


def assert_grid(layout: FarmLayout) -> None:
    assert len(layout.rows) == layout.height and {len(row) for row in layout.rows} == {layout.width}
    assert set("".join(layout.rows)) <= set("gptfyCSHobk")


def assert_tree_border(layout: FarmLayout) -> None:
    inside = tiles(Rect(2, 2, layout.width - 4, layout.height - 4))
    border = tiles(Rect(0, 0, layout.width, layout.height)) - inside
    assert {tile(layout, spot) for spot in border} == {"t"}


def assert_yards(layout: FarmLayout, areas: list[tuple[int, int, int]]) -> None:
    assert list(layout.yards) == [area_id for area_id, _, _ in areas]
    for area_id, width_ft, depth_ft in areas:
        yard = layout.yards[area_id]
        assert (yard.w, yard.h) == (width_ft, depth_ft)
        assert {tile(layout, spot) for spot in tiles(ringed(yard))} == {"y"}
        assert tiles(fenced(yard)) <= tiles(Rect(2, 2, layout.width - 4, layout.height - 4))
        (gap,) = gaps(layout, yard)
        assert gap == (yard.x + yard.w // 2, yard.y - 2)
        assert tile(layout, gap) == "p" and tile(layout, (gap[0], gap[1] - 1)) == "p"
    assert "".join(layout.rows).count("y") == sum((w + 2) * (d + 2) for _, w, d in areas)
    assert "".join(layout.rows).count("f") == sum(2 * (w + d) + 12 - 1 for _, w, d in areas)


def assert_buildings(layout: FarmLayout) -> None:
    for name, building in buildings(layout).items():
        rect = building.rect
        assert {tile(layout, spot) for spot in tiles(rect)} == {BUILDING_TILES[name]}
        assert "".join(layout.rows).count(BUILDING_TILES[name]) == rect.w * rect.h
        assert building.door == (rect.x + rect.w // 2, rect.y + rect.h)
        assert tile(layout, building.door) in WALKABLE
    assert tile(layout, layout.spawn) in WALKABLE
    assert layout.spawn not in {building.door for building in buildings(layout).values()}


def assert_nothing_overlaps(layout: FarmLayout) -> None:
    blocks = [fenced(yard) for yard in layout.yards.values()] + [b.rect for b in buildings(layout).values()]
    for one, other in combinations(blocks, 2):
        assert not tiles(one) & tiles(other)


def assert_reachable(layout: FarmLayout) -> None:
    """Over path and yard tiles alone, so no decoration on the grass can ever wall the hero in or out."""
    walked = reachable(layout, layout.spawn, walkable="py")
    assert {layout.cottage.door, layout.shop.door, layout.shed.door} <= walked
    for yard in layout.yards.values():
        assert tiles(ringed(yard)) <= walked


def open_rows_at_the_bottom(layout: FarmLayout) -> int:
    count = 0
    for row in reversed(layout.rows[2:-2]):
        if set(row[2:-2]) != {"g"}:
            break
        count += 1
    return count


def test_minimum_size_and_tree_border():
    layout = build_layout([])

    assert (layout.width, layout.height) == (40, 30) and layout.yards == {}
    assert_grid(layout)
    assert_tree_border(layout)
    assert_buildings(layout)


def test_yards_match_area_sizes():
    layout = build_layout(TWO)

    assert (layout.yards[1].w, layout.yards[1].h) == (10, 3) and (layout.yards[2].w, layout.yards[2].h) == (9, 9)
    assert_yards(layout, TWO)


def test_nothing_overlaps():
    assert_nothing_overlaps(build_layout(TWO))


def test_everything_reachable():
    layout = build_layout(TWO)
    walked = reachable(layout, layout.spawn)

    assert layout.shop.door in walked and layout.shed.door in walked
    assert all((yard.x, yard.y) in walked for yard in layout.yards.values())
    assert_reachable(layout)


def test_first_yard_stays_put_when_second_added():
    assert build_layout(TWO[:1]).yards[1] == build_layout(TWO).yards[1]


def test_large_area_grows_map():
    layout = build_layout([(1, 30, 20)])

    assert layout.width >= 40 and layout.height > 30
    assert tiles(fenced(layout.yards[1])) <= tiles(Rect(2, 2, layout.width - 4, layout.height - 4))
    assert_reachable(layout)


def test_deterministic():
    assert build_layout(TWO) == build_layout(TWO)


def test_can_place_rules():
    layout = build_layout(TWO)
    yard = layout.yards[1]
    free = (yard.x, yard.y + yard.h + 3)
    path = (layout.spawn[0] + 1, layout.spawn[1])

    assert tile(layout, free) == "g" and tile(layout, path) == "p"
    assert can_place(layout, *free, set())
    assert can_place(layout, *free, {(free[0] + 1, free[1])})
    assert not can_place(layout, *free, {free})
    assert not can_place(layout, 0, 0, set())
    assert not can_place(layout, 1, 10, set())
    assert not can_place(layout, layout.width - 2, 10, set())
    assert not can_place(layout, 10, layout.height - 2, set())
    assert not can_place(layout, yard.x - 2, yard.y - 2, set())
    assert not can_place(layout, yard.x - 1, yard.y - 1, set())
    assert not can_place(layout, yard.x, yard.y, set())
    assert not can_place(layout, *path, set())
    assert not can_place(layout, layout.shop.rect.x, layout.shop.rect.y, set())
    for door in (layout.cottage.door, layout.shop.door, layout.shed.door):
        assert not can_place(layout, *door, set())
    assert not can_place(layout, *layout.spawn, set())


@pytest.mark.parametrize("spot", [(-1, 10), (10, -1), (-5, -5), (40, 10), (10, 30), (10**12, 10), (10, 10**12)])
def test_cannot_place_outside_the_map(spot):
    layout = build_layout([])

    assert (layout.width, layout.height) == (40, 30)
    assert not can_place(layout, *spot, set())


def test_door_and_spawn_are_refused_whatever_tile_they_are_on():
    layout = build_layout(TWO)
    free = (layout.yards[1].x, layout.yards[1].y + layout.yards[1].h + 3)

    assert can_place(layout, *free, set())
    assert not can_place(replace(layout, spawn=free), *free, set())
    for name, building in buildings(layout).items():
        assert not can_place(replace(layout, **{name: Building(building.rect, free)}), *free, set())


def test_every_placeable_tile_is_open_grass():
    layout = build_layout(MIXED)
    placeable = {
        (x, y) for x in range(layout.width) for y in range(layout.height) if can_place(layout, x, y, set())
    }
    grass = {(x, y) for y, row in enumerate(layout.rows) for x, char in enumerate(row) if char == "g"}
    stakes = {land.stake for land in layout.land.values()}

    assert placeable == grass - stakes and stakes <= grass
    assert not placeable & {layout.spawn, layout.cottage.door, layout.shop.door, layout.shed.door}
    assert placeable <= tiles(Rect(2, 2, layout.width - 4, layout.height - 4))


@all_gardens
def test_layout_holds_for_any_garden(areas):
    layout = build_layout(areas)

    assert layout.width >= 40 and layout.height >= 30
    assert_grid(layout)
    assert_tree_border(layout)
    assert_yards(layout, areas)
    assert_buildings(layout)
    assert_nothing_overlaps(layout)
    assert_reachable(layout)
    assert layout == build_layout(areas)


@all_gardens
def test_a_yard_full_of_pots_can_still_be_walked_round(areas):
    layout = build_layout(areas)
    pots = frozenset().union(*(tiles(yard) for yard in layout.yards.values()))
    walked = reachable(layout, layout.spawn, blocked=pots)

    for yard in layout.yards.values():
        edge = tiles(yard) - tiles(Rect(yard.x + 1, yard.y + 1, yard.w - 2, yard.h - 2))
        assert tiles(ringed(yard)) - tiles(yard) <= walked
        assert all(walked & set(beside(pot)) for pot in edge)


@pytest.mark.parametrize(
    ("areas", "size"),
    [
        ([], (40, 30)),
        ([(1, 1, 1)], (40, 30)),
        (TWO, (42, 30)),
        ([(1, 30, 20)], (47, 39)),
        ([(1, 60, 60)], (77, 79)),
        (MIXED, (123, 79)),
    ],
)
def test_map_grows_only_as_far_as_needed(areas, size):
    layout = build_layout(areas)

    assert (layout.width, layout.height) == size


@all_gardens
def test_six_open_rows_below_the_yards(areas):
    layout = build_layout(areas)
    lowest_fence = max((yard.y + yard.h + 1 for yard in layout.yards.values()), default=0)

    assert open_rows_at_the_bottom(layout) >= 6
    assert layout.height - 2 - open_rows_at_the_bottom(layout) > lowest_fence
    assert reachable(layout, layout.spawn) >= {(x, layout.height - 3) for x in range(2, layout.width - 2)}


@all_gardens
def test_buildings_and_path_follow_the_recipe(areas):
    layout, empty = build_layout(areas), build_layout([])
    path_y = layout.cottage.door[1] + 1
    last_fence = max((yard.x + yard.w + 1 for yard in layout.yards.values()), default=0)

    assert (layout.cottage, layout.shed, layout.spawn) == (empty.cottage, empty.shed, empty.spawn)
    assert layout.cottage.rect.x < layout.shed.rect.x < layout.shop.rect.x
    assert layout.shop.rect.x > last_fence
    assert layout.shop.rect.x + layout.shop.rect.w <= layout.width - 2
    assert layout.rows[path_y][2 : layout.shop.door[0] + 1] == "p" * (layout.shop.door[0] - 1)
    assert "p" not in layout.rows[path_y][layout.shop.door[0] + 1 :]
    for building in buildings(layout).values():
        assert building.rect.y + building.rect.h <= path_y
    for yard in layout.yards.values():
        assert fenced(yard).y == path_y + 1


@all_gardens
def test_yards_run_left_to_right_from_a_fixed_origin(areas):
    layout = build_layout(areas)
    yards = list(layout.yards.values())

    assert all(fenced(left).x + fenced(left).w + 2 == fenced(right).x for left, right in pairwise(yards))
    assert len({yard.y for yard in yards}) <= 1
    if yards:
        assert (yards[0].x, yards[0].y) == (build_layout(TWO).yards[1].x, build_layout(TWO).yards[1].y)
    for count in range(len(areas)):
        earlier = build_layout(areas[:count]).yards
        assert earlier == {area_id: layout.yards[area_id] for area_id in earlier}


def test_two_area_example_as_a_picture():
    layout = build_layout(TWO)

    assert layout.yards == {1: Rect(5, 9, 10, 3), 2: Rect(21, 9, 9, 9)}
    assert layout.cottage == Building(Rect(3, 2, 5, 3), (5, 5))
    assert layout.shed == Building(Rect(10, 2, 3, 3), (11, 5))
    assert layout.shop == Building(Rect(34, 2, 5, 3), (36, 5))
    assert layout.spawn == (5, 6)
    assert (layout.width, layout.height) == (42, 30)
    assert layout.rows == tuple(TWO_AREAS.split())


@all_gardens
@any_land
def test_bought_land_moves_only_the_border(areas, owned):
    bare, layout = build_layout(areas), build_layout(areas, owned)
    wider, deeper = owned & {"east_meadow", "brook_clearing"}, owned & {"south_orchard", "brook_clearing"}
    clearing = tiles(Rect(2, 2, bare.width - 4, bare.height - 4))

    assert (layout.width, layout.height) == (bare.width + 12 * bool(wider), bare.height + 10 * bool(deeper))
    assert (layout.yards, layout.cottage, layout.shop, layout.shed, layout.spawn) == (
        bare.yards, bare.cottage, bare.shop, bare.shed, bare.spawn
    )
    assert all(tile(layout, spot) == tile(bare, spot) for spot in clearing)
    assert_grid(layout)
    assert_yards(layout, areas)
    assert_buildings(layout)
    assert_reachable(layout)
    border = tiles(Rect(0, 0, layout.width, layout.height)) - tiles(Rect(2, 2, layout.width - 4, layout.height - 4))
    assert {tile(layout, spot) for spot in border} <= {"t", "b"}


@all_gardens
@any_land
def test_bought_land_is_open_grass_with_its_scenery_and_land_for_sale_stays_wild(areas, owned):
    layout = build_layout(areas, owned)

    for key, land in layout.land.items():
        bare = build_layout(areas).land[key]
        assert (land.rect, land.wild, land.features) == (bare.rect, bare.wild, bare.features)
        scenery = {(x, y): kind for x, y, kind in land.features}
        inside = tiles(land.rect) & tiles(Rect(0, 0, layout.width, layout.height))
        if key in owned:
            assert all(tile(layout, spot) == scenery.get(spot, "g") for spot in inside)
            assert land.stake is None and land.gap is None
        else:
            assert land == bare
            assert {tile(layout, spot) for spot in inside} <= {"t"}
            assert tiles(land.wild) <= tiles(land.rect)
            assert set(scenery) - tiles(land.rect) <= {(x, y) for x, y, kind in land.features if kind == "b"}


@all_gardens
@any_land
def test_every_tile_of_grass_can_be_walked_to(areas, owned):
    layout = build_layout(areas, owned)
    grass = {(x, y) for y, row in enumerate(layout.rows) for x, char in enumerate(row) if char in "gk"}

    assert reachable(layout, layout.spawn, walkable="gpyk") >= grass


@all_gardens
def test_each_stake_stands_on_the_clearing_in_front_of_its_gap_and_takes_no_decoration(areas):
    layout = build_layout(areas)

    for land in layout.land.values():
        assert tile(layout, land.stake) == "g" and not can_place(layout, *land.stake, set())
        assert set(beside(land.stake)) & tiles(land.gap)
        assert tiles(land.gap) <= tiles(land.rect) and tiles(land.gap) & beside_all(tiles(land.wild))
        assert {tile(layout, spot) for spot in tiles(land.gap)} == {"t"}


@any_land
def test_a_stake_tile_takes_decorations_once_its_land_is_bought(owned):
    layout, bare = build_layout(TWO, owned), build_layout(TWO)

    for key, land in bare.land.items():
        assert can_place(layout, *land.stake, set()) is (key in owned)


def test_the_land_around_the_two_area_example():
    land = build_layout(TWO).land

    assert land["east_meadow"].rect == Rect(40, 2, 12, 26) and land["east_meadow"].wild == Rect(42, 2, 10, 24)
    assert land["east_meadow"].gap == Rect(40, 5, 2, 3) and land["east_meadow"].stake == (39, 6)
    assert land["south_orchard"].rect == Rect(2, 28, 30, 10) and land["south_orchard"].wild == Rect(2, 30, 28, 8)
    assert land["south_orchard"].gap == Rect(16, 28, 3, 2) and land["south_orchard"].stake == (17, 27)
    assert land["brook_clearing"].rect == Rect(32, 28, 20, 10) and land["brook_clearing"].wild == Rect(34, 30, 18, 8)
    assert land["brook_clearing"].gap == Rect(35, 28, 3, 2) and land["brook_clearing"].stake == (36, 27)
    assert {kind for _, _, kind in land["south_orchard"].features} == {"o"}
    assert [spot for spot in land["brook_clearing"].features if spot[2] == "k"] == [(45, 35, "k")]
