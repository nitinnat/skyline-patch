from dataclasses import dataclass

from app.season import Season


@dataclass(frozen=True)
class Item:
    key: str
    name: str
    price: int
    level: int
    walkable: bool
    w: int = 1
    h: int = 1
    season: Season | None = None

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
    Item("blossom_planter", "Blossom planter", 200, 1, False, season=Season.spring),
    Item("birdhouse", "Birdhouse", 240, 1, False, season=Season.spring),
    Item("bulb_basket", "Basket of bulbs", 160, 1, False, season=Season.spring),
    Item("deck_chair", "Deck chair", 260, 1, False, season=Season.summer),
    Item("hammock", "Hammock", 380, 1, False, 2, 1, Season.summer),
    Item("citrus_crate", "Citrus crate", 220, 1, False, season=Season.summer),
    Item("pumpkin_stack", "Pumpkin stack", 250, 1, False, season=Season.autumn),
    Item("leaf_pile", "Leaf pile", 200, 1, True, season=Season.autumn),
    Item("wheelbarrow", "Harvest wheelbarrow", 310, 1, False, season=Season.autumn),
    Item("frosted_evergreen", "Frosted evergreen", 320, 1, False, season=Season.winter),
    Item("brazier", "Brazier", 420, 1, False, season=Season.winter),
    Item("woodpile", "Woodpile", 260, 1, False, season=Season.winter),
)
ITEMS = {item.key: item for item in CATALOGUE}


@dataclass(frozen=True)
class Upgrade:
    key: str
    name: str
    level: int
    price: int


# Bought in this order; the garden's home_level is how many are built.
HOME = (
    Upgrade("window_boxes", "Window boxes and shutters", 4, 400),
    Upgrade("porch", "Covered porch", 8, 900),
    Upgrade("chimney", "Stone chimney and hearth", 13, 1500),
    Upgrade("loft", "Loft with a dormer window", 19, 2400),
)


def unlocked_between(before: int, after: int) -> list[str]:
    return [item.name for item in CATALOGUE if before < item.level <= after]
