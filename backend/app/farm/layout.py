"""The farm map, drawn from the garden's areas. Rows from the top, with x growing right and y growing down:

    y 0-1    trees (the border is two tiles on every side)
    y 2-4    cottage and shed from the left, then the greenhouse once built; the shop two tiles past the last yard's
             fence, and past the greenhouse
    y 5      grass, with a path tile under each door
    y 6      the path, from the left border to the shop's door column; the hero spawns on it below the cottage door
    y 7      the top fence of every yard, with a path tile as the gate above the middle column of its pot cells
    y 8      the top of each yard's ring: one tile of yard floor all the way round the pot cells
    y 9...   pot cells, side by side from x 5, with two grass columns between one fence and the next
    below    the ring, the bottom fences, then open grass down to the border

Doors, the spawn and the gates are path tiles and decorations only go on grass, so the path always joins them.
Pots stand only on pot cells, so the ring keeps every yard open from its gate however full it is.

Three plots of land lie beyond the border, each touching the clearing: a meadow to the east, and below the clearing an
orchard corner on the left and a brook clearing reaching under the meadow. Bought land joins the clearing and the map
grows so the border trees stand beyond it. Land for sale is wild ground in its own ring of trees, never part of the
map's grass, with a gap in the trees where the gardener stands at its stake."""

from collections.abc import Mapping, Sequence, Set
from dataclasses import dataclass

BORDER = 2
MIN_WIDTH, MIN_HEIGHT = 40, 30
OPEN_ROWS = 6
BUILDING_Y, BUILDING_H = 2, 3
DOOR_Y = BUILDING_Y + BUILDING_H
PATH_Y = DOOR_Y + 1
RING = 1
YARD_Y = PATH_Y + 2 + RING
COTTAGE_X, COTTAGE_W = 3, 5
SHED_X, SHED_W = 10, 3
GREENHOUSE_X, GREENHOUSE_W = SHED_X + SHED_W + 2, 4
SHOP_MIN_X, SHOP_W = 15, 5
FENCE_X = 3
LANE = 2
EAST_W, SOUTH_D = 12, 10
BROOK_W = EAST_W + 8
Feature = tuple[int, int, str]
Tile = tuple[int, int]
# Scenery that comes with the land, in tiles from its corner: o an old fruit tree, b the brook, k its footbridge, d a
# pond he digs. The brook runs on under the border trees to the edge of the map.
ORCHARD: tuple[Feature, ...] = ((3, 5, "o"), (7, 3, "o"), (9, 7, "o"))
BROOK = (
    *((13, y, "b") for y in (5, 6, 8, 9, 10, 11)),
    (13, 7, "k"),
    *((x, 5, "b") for x in range(14, BROOK_W + BORDER)),
)
# The pond lies above the brook in the clearing's far corner, fed from it through a short inlet, with grass all round
# so nothing is cut off.
POND_LAND = "brook_clearing"
POND: tuple[Feature, ...] = (
    *((x, 1, "d") for x in range(15, 18)),
    *((x, y, "d") for x in range(14, 19) for y in (2, 3)),
    (16, 4, "d"),
)


@dataclass(frozen=True)
class Rect:
    x: int
    y: int
    w: int
    h: int


@dataclass(frozen=True)
class Building:
    rect: Rect
    door: tuple[int, int]


@dataclass(frozen=True)
class Land:
    """`rect` joins the clearing once bought. Until then `wild` is overgrown, and the gardener stands on `stake` at
    the gap in the trees to buy it. A meadow on it can have a mown `trail` through it, its lookout bench on the last
    tile."""

    rect: Rect
    wild: Rect
    gap: Rect | None
    stake: tuple[int, int] | None
    features: tuple[Feature, ...]
    trail: tuple[Tile, ...] = ()


@dataclass(frozen=True)
class FarmLayout:
    width: int
    height: int
    rows: tuple[str, ...]
    yards: dict[int, Rect]
    cottage: Building
    shop: Building
    shed: Building
    greenhouse: Building | None
    spawn: tuple[int, int]
    land: dict[str, Land]
    owned: frozenset[str]


def building(x: int, w: int) -> Building:
    return Building(Rect(x, BUILDING_Y, w, BUILDING_H), (x + w // 2, DOOR_Y))


def lands(
    width: int, height: int, owned: Set[str], trails: Mapping[str, Sequence[Sequence[int]]], pond: bool
) -> dict[str, Land]:
    """`width` and `height` are the map's before any land is bought. A trail is kept in tiles from its land's corner."""
    east, south = width - BORDER, height - BORDER
    brook = east - (BROOK_W - EAST_W)
    orchard_gap, brook_gap = (BORDER + brook) // 2, (brook + east) // 2

    def land(
        key: str, rect: Rect, wild: Rect, gap: Rect, stake: tuple[int, int], features: tuple[Feature, ...] = ()
    ) -> Land:
        placed = tuple((rect.x + x, rect.y + y, kind) for x, y, kind in features)
        if key not in owned:
            return Land(rect, wild, gap, stake, placed)
        return Land(rect, wild, None, None, placed, tuple((rect.x + x, rect.y + y) for x, y in trails.get(key, ())))

    return {
        "east_meadow": land(
            "east_meadow",
            Rect(east, BORDER, EAST_W, height - 2 * BORDER),
            Rect(width, BORDER, EAST_W - BORDER, height - 3 * BORDER),
            Rect(east, PATH_Y - 1, BORDER, 3),
            (east - 1, PATH_Y),
        ),
        "south_orchard": land(
            "south_orchard",
            Rect(BORDER, south, brook - BORDER, SOUTH_D),
            Rect(BORDER, height, brook - 2 * BORDER, SOUTH_D - BORDER),
            Rect(orchard_gap - 1, south, 3, BORDER),
            (orchard_gap, south - 1),
            ORCHARD,
        ),
        "brook_clearing": land(
            "brook_clearing",
            Rect(brook, south, BROOK_W, SOUTH_D),
            Rect(brook + BORDER, height, BROOK_W - BORDER, SOUTH_D - BORDER),
            Rect(brook_gap - 1, south, 3, BORDER),
            (brook_gap, south - 1),
            BROOK + (POND if pond else ()),
        ),
    }


def build_layout(
    areas: Sequence[tuple[int, int, int]],
    owned: Set[str] = frozenset(),
    greenhouse: bool = False,
    trails: Mapping[str, Sequence[Sequence[int]]] | None = None,
    pond: bool = False,
) -> FarmLayout:
    yards = {}
    fence_x = FENCE_X
    for area_id, width_ft, depth_ft in areas:
        yards[area_id] = Rect(fence_x + 1 + RING, YARD_Y, width_ft, depth_ft)
        fence_x += width_ft + 2 * RING + 2 + LANE
    cottage, shed = building(COTTAGE_X, COTTAGE_W), building(SHED_X, SHED_W)
    glass = building(GREENHOUSE_X, GREENHOUSE_W) if greenhouse else None
    shop = building(max(SHOP_MIN_X, fence_x, GREENHOUSE_X + GREENHOUSE_W + 2 if glass else 0), SHOP_W)
    width = max(MIN_WIDTH, shop.rect.x + SHOP_W + 1 + BORDER)
    deepest = max((yard.h for yard in yards.values()), default=0)
    height = max(MIN_HEIGHT, YARD_Y + deepest + RING + 1 + OPEN_ROWS + BORDER)
    land = lands(width, height, owned, trails or {}, pond)
    clearing = [Rect(BORDER, BORDER, width - 2 * BORDER, height - 2 * BORDER)]
    clearing += [plot.rect for key, plot in land.items() if key in owned]
    width = max(rect.x + rect.w for rect in clearing) + BORDER
    height = max(rect.y + rect.h for rect in clearing) + BORDER

    grid = [["t"] * width for _ in range(height)]

    def fill(rect: Rect, tile: str) -> None:
        for y in range(rect.y, rect.y + rect.h):
            grid[y][rect.x : rect.x + rect.w] = tile * rect.w

    for rect in clearing:
        fill(rect, "g")
    fill(Rect(BORDER, PATH_Y, shop.door[0] + 1 - BORDER, 1), "p")
    for house, tile in [(cottage, "C"), (shop, "S"), (shed, "H")] + ([(glass, "G")] if glass else []):
        fill(house.rect, tile)
        grid[DOOR_Y][house.door[0]] = "p"
    for yard in yards.values():
        ring = Rect(yard.x - RING, yard.y - RING, yard.w + 2 * RING, yard.h + 2 * RING)
        fill(Rect(ring.x - 1, ring.y - 1, ring.w + 2, ring.h + 2), "f")
        fill(ring, "y")
        grid[ring.y - 1][yard.x + yard.w // 2] = "p"
    for key in owned:
        for x, y, tile in land[key].features:
            grid[y][x] = tile
    return FarmLayout(
        width,
        height,
        tuple("".join(row) for row in grid),
        yards,
        cottage,
        shop,
        shed,
        glass,
        (cottage.door[0], PATH_Y),
        land,
        frozenset(owned),
    )


def tile_at(layout: FarmLayout, x: int, y: int) -> str:
    return layout.rows[y][x] if 0 <= y < layout.height and 0 <= x < layout.width else "t"


def can_landscape(layout: FarmLayout, x: int, y: int, layer: str, taken: set[tuple[int, int]]) -> bool:
    """Ground goes on grass and a plant where a decoration could stand. An edge needs grass on one side and no building
    or stake on either, so a hedge can line the path but never cut a door, a gate or the path itself off."""
    if layer == "ground":
        return tile_at(layout, x, y) == "g"
    if layer == "plant":
        return can_place(layout, x, y, taken)
    sides = ((x, y - 1), (x, y)) if layer == "edge_n" else ((x - 1, y), (x, y))
    kinds = [tile_at(layout, *side) for side in sides]
    stakes = {plot.stake for plot in layout.land.values()}
    return "g" in kinds and not any(kind in "CSHG" for kind in kinds) and not any(side in stakes for side in sides)


def can_place(layout: FarmLayout, x: int, y: int, taken: set[tuple[int, int]]) -> bool:
    spot = (x, y)
    return (
        BORDER <= x < layout.width - BORDER
        and BORDER <= y < layout.height - BORDER
        and layout.rows[y][x] == "g"
        and spot not in taken
        and spot != layout.spawn
        and spot not in (layout.cottage.door, layout.shop.door, layout.shed.door)
        and spot not in {plot.stake for plot in layout.land.values()}
        and not any(spot in plot.trail for plot in layout.land.values())
    )
