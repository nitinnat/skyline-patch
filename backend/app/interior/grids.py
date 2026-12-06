import json
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

InteriorKey = Literal["cottage"]

# Which way a piece faces for each wall it can hang on: turned a quarter from facing south, its back is to the west.
TURN_OF_WALL = {"north": 0, "west": 1, "south": 2, "east": 3}


@dataclass(frozen=True)
class Grid:
    floor: frozenset[tuple[int, int]]
    walls: frozenset[tuple[int, int, int]]
    windows: frozenset[tuple[int, int, int]]


def grid_of(plan: dict) -> Grid:
    def slots(of: list) -> frozenset[tuple[int, int, int]]:
        return frozenset((x, y, TURN_OF_WALL[side]) for x, y, side in of)

    floor = frozenset((x, y) for y, row in enumerate(plan["floor"]) for x, tile in enumerate(row) if tile == ".")
    return Grid(floor, slots(plan["walls"]), slots(plan["windows"]))


# The floor furniture may stand on, the walls art may hang on and the windows curtains may hang at, inside each
# building. The frontend derives the same grid from the building's plan and fixtures and checks it against its copy
# of this file, `frontend/src/interior/interiors.json`.
GRIDS: dict[str, Grid] = {
    key: grid_of(plan) for key, plan in json.loads(Path(__file__).with_name("grids.json").read_text()).items()
}
