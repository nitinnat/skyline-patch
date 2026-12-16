from collections.abc import Sequence, Set
from itertools import pairwise

from app.farm.layout import FarmLayout, Tile, tile_at

WALKABLE = "gpyk"
STEPS = ((0, -1), (-1, 0), (1, 0), (0, 1))
# More than any meadow has tiles: the largest is the east meadow beside the tallest farm.
MAX_TILES = 600


def crossing(a: Tile, b: Tile) -> tuple[int, int, str]:
    return (a[0], max(a[1], b[1]), "edge_n") if a[0] == b[0] else (max(a[0], b[0]), a[1], "edge_w")


def walked(layout: FarmLayout, blocked: Set[Tile], hedges: Set[tuple[int, int, str]]) -> set[Tile]:
    """The tiles the gardener can walk to from where he starts the day, as the farm's own walker steps them."""
    seen = {layout.spawn}
    queue = [layout.spawn]
    for x, y in queue:
        for dx, dy in STEPS:
            step = (x + dx, y + dy)
            if step in seen or step in blocked or tile_at(layout, *step) not in WALKABLE:
                continue
            if crossing((x, y), step) in hedges:
                continue
            seen.add(step)
            queue.append(step)
    return seen


def trail_fault(
    layout: FarmLayout, key: str, tiles: Sequence[Tile], taken: Set[Tile], hedges: Set[tuple[int, int, str]]
) -> str | None:
    """Why a trail cannot go through `key`'s meadow, or None. It runs tile by tile over the meadow's open grass, and the
    bench at its end must not cut the gardener off from any door, gate or path he could reach before."""
    land = layout.land[key]
    rect = land.rect
    if len(tiles) < 2:
        return "A trail needs two tiles or more."
    if len(set(tiles)) < len(tiles):
        return "A trail cannot cross itself."
    if any(abs(ax - bx) + abs(ay - by) != 1 for (ax, ay), (bx, by) in pairwise(tiles)):
        return "Each tile of a trail must follow on from the last."
    if not all(
        rect.x <= x < rect.x + rect.w and rect.y <= y < rect.y + rect.h and tile_at(layout, x, y) == "g"
        and (x, y) not in taken
        for x, y in tiles
    ):
        return "A trail runs only over the meadow's open grass."
    benches = {plot.trail[-1] for other, plot in layout.land.items() if other != key and plot.trail}
    blocked = set(taken) | benches
    paths = {(x, y) for y, row in enumerate(layout.rows) for x, tile in enumerate(row) if tile == "p"}
    paths |= {plot.stake for plot in layout.land.values() if plot.stake}
    before = walked(layout, blocked, hedges) & paths
    if before - walked(layout, blocked | {tiles[-1]}, hedges):
        return "The bench there would cut off a door, a gate or the path."
    return None
