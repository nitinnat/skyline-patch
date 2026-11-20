"""The farm map, drawn from the garden's areas. Rows from the top, with x growing right and y growing down:

    y 0-1    trees (the border is two tiles on every side)
    y 2-4    cottage and shed from the left; the shop two tiles past the last yard's fence
    y 5      grass, with a path tile under each door
    y 6      the path, from the left border to the shop's door column; the hero spawns on it below the cottage door
    y 7      the top fence of every yard, with a path tile as the gate above the yard's middle
    y 8...   yard floors, side by side from x 4, with two grass columns between one fence and the next
    below    the bottom fences, then open grass down to the border

Doors, the spawn and the gates are path tiles and decorations only go on grass, so the path always joins them."""

from collections.abc import Sequence
from dataclasses import dataclass

BORDER = 2
MIN_WIDTH, MIN_HEIGHT = 40, 30
OPEN_ROWS = 6
BUILDING_Y, BUILDING_H = 2, 3
DOOR_Y = BUILDING_Y + BUILDING_H
PATH_Y = DOOR_Y + 1
YARD_Y = PATH_Y + 2
COTTAGE_X, COTTAGE_W = 3, 5
SHED_X, SHED_W = 10, 3
SHOP_MIN_X, SHOP_W = 15, 5
FENCE_X = 3
LANE = 2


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
class FarmLayout:
    width: int
    height: int
    rows: tuple[str, ...]
    yards: dict[int, Rect]
    cottage: Building
    shop: Building
    shed: Building
    spawn: tuple[int, int]


def building(x: int, w: int) -> Building:
    return Building(Rect(x, BUILDING_Y, w, BUILDING_H), (x + w // 2, DOOR_Y))


def build_layout(areas: Sequence[tuple[int, int, int]]) -> FarmLayout:
    yards = {}
    fence_x = FENCE_X
    for area_id, width_ft, depth_ft in areas:
        yards[area_id] = Rect(fence_x + 1, YARD_Y, width_ft, depth_ft)
        fence_x += width_ft + 2 + LANE
    cottage, shed = building(COTTAGE_X, COTTAGE_W), building(SHED_X, SHED_W)
    shop = building(max(SHOP_MIN_X, fence_x), SHOP_W)
    width = max(MIN_WIDTH, shop.rect.x + SHOP_W + 1 + BORDER)
    height = max(MIN_HEIGHT, YARD_Y + max((yard.h for yard in yards.values()), default=0) + 1 + OPEN_ROWS + BORDER)

    grid = [["t"] * width for _ in range(height)]

    def fill(rect: Rect, tile: str) -> None:
        for y in range(rect.y, rect.y + rect.h):
            grid[y][rect.x : rect.x + rect.w] = tile * rect.w

    fill(Rect(BORDER, BORDER, width - 2 * BORDER, height - 2 * BORDER), "g")
    fill(Rect(BORDER, PATH_Y, shop.door[0] + 1 - BORDER, 1), "p")
    for house, tile in ((cottage, "C"), (shop, "S"), (shed, "H")):
        fill(house.rect, tile)
        grid[DOOR_Y][house.door[0]] = "p"
    for yard in yards.values():
        fill(Rect(yard.x - 1, yard.y - 1, yard.w + 2, yard.h + 2), "f")
        fill(yard, "y")
        grid[yard.y - 1][yard.x + yard.w // 2] = "p"
    return FarmLayout(
        width, height, tuple("".join(row) for row in grid), yards, cottage, shop, shed, (cottage.door[0], PATH_Y)
    )


def can_place(layout: FarmLayout, x: int, y: int, taken: set[tuple[int, int]]) -> bool:
    spot = (x, y)
    return (
        BORDER <= x < layout.width - BORDER
        and BORDER <= y < layout.height - BORDER
        and layout.rows[y][x] == "g"
        and spot not in taken
        and spot != layout.spawn
        and spot not in (layout.cottage.door, layout.shop.door, layout.shed.door)
    )
