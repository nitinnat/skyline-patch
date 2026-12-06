from dataclasses import dataclass
from typing import Literal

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
class Plot:
    key: str
    name: str
    blurb: str
    price: int
    level: int


LAND = (
    Plot("east_meadow", "East Meadow", "Open grass past the trees, east of the shop.", 800, 5),
    Plot("south_orchard", "South Orchard Corner", "Grass below the yards, with three old fruit trees.", 2000, 10),
    Plot("brook_clearing", "Brook Clearing", "The far corner, where a shallow brook runs under a footbridge.", 3800, 16),
)
PLOTS = {plot.key: plot for plot in LAND}


@dataclass(frozen=True)
class Upgrade:
    key: str
    name: str
    level: int
    price: int


# Bought in this order; the garden's home_level is how many are built.
HOME = (
    Upgrade("window_boxes", "Window boxes and shutters", 4, 250),
    Upgrade("porch", "Covered porch", 8, 600),
    Upgrade("chimney", "Stone chimney and hearth", 13, 1000),
    Upgrade("loft", "Loft with a dormer window", 19, 1200),
)


# Where an indoor piece goes: furniture stands on the floor, a rug lies under it, art hangs on a wall and curtains
# over a window.
Spot = Literal["floor", "rug", "wall", "window"]


@dataclass(frozen=True)
class Piece:
    key: str
    name: str
    price: int
    level: int
    spot: Spot
    w: int = 1
    h: int = 1

    def tiles(self, x: int, y: int, turn: int) -> list[tuple[int, int]]:
        """Turned a quarter, a piece swaps its width and depth about its north-west tile."""
        w, h = (self.h, self.w) if turn % 2 else (self.w, self.h)
        return [(x + dx, y + dy) for dy in range(h) for dx in range(w)]


FURNITURE = (
    Piece("plant_stand", "Plant stand", 35, 1, "floor"),
    Piece("side_table", "Side table", 45, 1, "floor"),
    Piece("landscape", "Framed landscape", 55, 2, "wall"),
    Piece("braided_rug", "Braided rug", 70, 2, "rug", 2, 2),
    Piece("armchair", "Reading armchair", 90, 2, "floor"),
    Piece("floor_lamp", "Floor lamp", 110, 3, "floor"),
    Piece("dining_chair", "Dining chair", 80, 4, "floor"),
    Piece("linen_curtains", "Linen curtains", 100, 4, "window"),
    Piece("bookshelf", "Bookshelf", 200, 5, "floor", 2, 1),
    Piece("coffee_table", "Coffee table", 140, 6, "floor", 2, 1),
    Piece("dining_table", "Dining table", 240, 7, "floor", 2, 1),
    Piece("round_mirror", "Round mirror", 160, 8, "wall"),
    Piece("sofa", "Sofa", 320, 9, "floor", 2, 1),
    Piece("kitchen_dresser", "Kitchen dresser", 300, 11, "floor", 2, 1),
    Piece("striped_runner", "Striped runner", 120, 12, "rug", 2, 1),
    Piece("wall_clock", "Wall clock", 150, 13, "wall"),
    Piece("blanket_chest", "Blanket chest", 180, 14, "floor"),
    Piece("butcher_block", "Butcher block", 220, 15, "floor"),
    Piece("kitchen_stool", "Kitchen stool", 75, 15, "floor"),
    Piece("wall_shelf", "Wall shelf", 130, 17, "wall"),
    Piece("writing_desk", "Writing desk", 280, 18, "floor", 2, 1),
    Piece("velvet_curtains", "Velvet curtains", 240, 20, "window"),
    Piece("wool_rug", "Wool rug", 300, 22, "rug", 3, 2),
    Piece("wood_stove", "Wood stove", 460, 24, "floor"),
    Piece("botanical_prints", "Botanical prints", 180, 26, "wall"),
    Piece("tall_clock", "Tall clock", 380, 28, "floor"),
    Piece("daybed", "Daybed", 400, 30, "floor", 2, 1),
    Piece("upright_piano", "Upright piano", 520, 34, "floor", 2, 1),
    Piece("quilted_bed", "Quilted bed", 560, 38, "floor", 2, 2),
)
PIECES = {piece.key: piece for piece in FURNITURE}


def unlocked_between(before: int, after: int) -> list[str]:
    return [ware.name for ware in (*CATALOGUE, *FURNITURE) if before < ware.level <= after]
