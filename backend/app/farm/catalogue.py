from dataclasses import dataclass


@dataclass(frozen=True)
class Item:
    key: str
    name: str
    price: int
    level: int
    walkable: bool
    w: int = 1
    h: int = 1

    def tiles(self, x: int, y: int) -> list[tuple[int, int]]:
        return [(x + dx, y + dy) for dy in range(self.h) for dx in range(self.w)]


CATALOGUE = (
    Item("fence", "Fence", 40, 1, False),
    Item("stepping_stone", "Stepping stone", 30, 1, True),
    Item("flower_bed", "Flower bed", 80, 1, False),
    Item("signpost", "Signpost", 120, 2, False),
    Item("barrel", "Barrel", 150, 2, False),
    Item("lantern", "Lantern", 240, 3, False),
    Item("bench", "Bench", 380, 3, False),
    Item("well", "Well", 520, 4, False),
    Item("wind_chime", "Wind chime", 300, 6, False),
    Item("bird_bath", "Bird bath", 450, 9, False),
    Item("trellis_arch", "Trellis arch", 400, 12, True),
    Item("sundial", "Sundial", 600, 16, False),
    Item("lamp_post", "Lamp post", 500, 20, False),
    Item("pond", "Pond", 700, 24, False, 2, 2),
)
ITEMS = {item.key: item for item in CATALOGUE}


@dataclass(frozen=True)
class Plot:
    key: str
    name: str
    blurb: str
    price: int
    level: int


LAND = (
    Plot("east_meadow", "East Meadow", "Open grass past the trees, east of the shop.", 900, 5),
    Plot("south_orchard", "South Orchard Corner", "Grass below the yards, with three old fruit trees.", 2200, 10),
    Plot("brook_clearing", "Brook Clearing", "The far corner, where a shallow brook runs under a footbridge.", 4800, 16),
)
PLOTS = {plot.key: plot for plot in LAND}


def unlocked_between(before: int, after: int) -> list[str]:
    return [item.name for item in CATALOGUE if before < item.level <= after]
