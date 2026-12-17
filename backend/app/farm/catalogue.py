from dataclasses import dataclass

from app.garden.footprints import Footprint, turned
from app.interior.catalogue import FURNITURE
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

    def tiles(self, x: int, y: int, turns: int = 0) -> list[tuple[int, int]]:
        return Footprint(x, y, *turned(self.w, self.h, turns)).tiles()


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
    Item("beehive", "Beehive", 650, 10, False),
    Item("trellis_arch", "Trellis arch", 400, 12, True),
    Item("henhouse", "Henhouse", 900, 12, False, 3, 2),
    Item("sundial", "Sundial", 600, 16, False),
    Item("lamp_post", "Lamp post", 500, 20, False),
    Item("pond", "Pond", 700, 24, False, 2, 2),
    Item("mailbox", "Mailbox", 140, 2, False),
    Item("garden_chair", "Garden chair", 160, 2, False),
    Item("garden_table", "Garden table", 220, 3, False),
    Item("picnic_blanket", "Picnic blanket", 180, 3, False, 2, 1),
    Item("raised_bed", "Raised bed", 260, 4, False, 2, 1),
    Item("watering_can_stand", "Watering-can stand", 80, 2, False),
    Item("adirondack_chair", "Adirondack chair", 320, 5, False),
    Item("large_planter", "Large planter", 100, 3, False),
    Item("bird_feeder", "Bird feeder", 90, 3, False),
    Item("log_pile", "Log pile", 120, 3, False),
    Item("nest_box", "Nest box", 160, 4, False),
    Item("bee_hotel", "Bee hotel", 180, 5, False),
    Item("winter_feeder", "Winter feeder", 220, 6, False),
    Item("garden_barrow", "Garden wheelbarrow", 300, 8, False),
    Item("bistro_set", "Bistro set", 420, 9, False, 2, 1),
    Item("trough_planter", "Trough planter", 340, 11, False, 2, 1),
    Item("lantern_trio", "Lantern trio", 360, 13, False),
    Item("parasol", "Parasol", 380, 14, False),
    Item("fire_pit", "Fire pit", 600, 17, False),
    Item("potting_bench", "Potting bench", 520, 19, False, 2, 1),
    Item("bird_table", "Bird table", 380, 21, False),
    Item("string_lights", "String-light poles", 600, 23, False, 2, 1),
    Item("sundial_planter", "Sundial planter", 520, 26, False),
    Item("porch_swing", "Porch swing", 850, 29, False, 2, 1),
    Item("heron_statue", "Heron statue", 650, 32, False),
    Item("hammock_stand", "Hammock stand", 900, 35, False, 2, 1),
    Item("armillary", "Armillary sphere", 900, 38, False),
    Item("pergola", "Pergola", 1200, 40, True, 2, 2),
    Item("fountain", "Fountain", 1400, 45, False, 2, 2),
    Item("gazebo", "Gazebo", 1900, 50, False, 3, 3),
    Item("sky_watch", "Sky-watch blanket", 340, 1, False, 2, 1),
    Item("moth_sheet", "Moth sheet", 280, 1, False),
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
# Real growing areas, planted square by square: each bought bed gets its own area and pot (app.beds). The size bought
# is the largest the bed can be set to.
BEDS = (
    Item("veg_bed_4x4", "Vegetable bed, 4 x 4 ft", 300, 4, False, 4, 4),
    Item("veg_bed_4x8", "Vegetable bed, 4 x 8 ft", 440, 6, False, 8, 4),
    Item("veg_bed_8x8", "Vegetable plot, 8 x 8 ft", 780, 12, False, 8, 8),
    Item("veg_plot_16x16", "Vegetable plot, 16 x 16 ft", 3600, 28, False, 16, 16),
)
CATALOGUE += BEDS


@dataclass(frozen=True)
class Landmark(Item):
    project: str = ""


# Each Garden Project leaves one of these when it is claimed. They are placed like any piece but never sold.
LANDMARKS = (
    Landmark("harvest_cairn", "Harvest cairn", 0, 0, False, project="first_fruits"),
    Landmark("herb_drying_frame", "Herb drying frame", 0, 0, False, project="herb_shelf"),
    Landmark("skep_plinth", "Bee skep plinth", 0, 0, False, project="pollinator_patch"),
    Landmark("perch_post", "Perch post", 0, 0, False, project="bird_table"),
    Landmark("keepers_lamp", "Keeper's lamp stone", 0, 0, False, project="winter_keeper"),
    Landmark("milestone", "Settler's milestone", 0, 0, False, project="settled_in"),
    Landmark("meadow_stile", "Meadow stile", 0, 0, False, project="wild_acre"),
    Landmark("seed_chest", "Seed chest", 0, 0, False, project="seed_keeper"),
    Landmark("trial_board", "Trial board", 0, 0, False, project="tested_first"),
)
LANDMARK_FOR = {landmark.project: landmark for landmark in LANDMARKS}
# The Garden Year's pavilion: one piece, built up a stage for each season with a seasonal project claimed.
PAVILION = tuple(
    Landmark(f"pavilion_{stage}", name, 0, 0, False, 3, 3, project="garden_year")
    for stage, name in enumerate(("Pavilion footings", "Pavilion frame", "Roofed pavilion", "Garden pavilion"), 1)
)
LANDMARKS += PAVILION


@dataclass(frozen=True)
class Made(Item):
    bundles: int = 0


# What he makes rather than buys, placed like any piece and never sold: the beeswax candles poured at the workshop
# bench, and the pieces made in the shed from the bundles of sticks gathered after a gale (app.wood).
CANDLES = Made("beeswax_candles", "Beeswax candles", 0, 0, False)
WOODEN = (
    Made("willow_obelisk", "Woven obelisk", 0, 0, False, bundles=2),
    Made("bean_tepee", "Bean tepee", 0, 0, False, bundles=3),
    Made("rustic_bench", "Rustic bench", 0, 0, False, 2, 1, bundles=4),
)
MADE = (*WOODEN, CANDLES)
MADE_BY_KEY = {piece.key: piece for piece in MADE}
SHOP = {item.key: item for item in CATALOGUE}
ITEMS = SHOP | {landmark.key: landmark for landmark in LANDMARKS} | MADE_BY_KEY
# The pieces that light at dusk and that he can switch off and on.
LAMPS = frozenset({"lantern", "lamp_post", "lantern_trio", "string_lights", CANDLES.key})


@dataclass(frozen=True)
class Material:
    key: str
    name: str
    layer: str
    price: int


# Bought by the tile in Arrange, apart from the shop's catalogue and the year simulation. Ground and paths share a
# tile's floor, hedges and edging stand on its edges, and scenery plants are decorations: no quests, never a real plant.
LANDSCAPING = (
    Material("gravel", "Gravel", "ground", 2),
    Material("mulch", "Bark mulch", "ground", 2),
    Material("flagstone", "Flagstone", "ground", 4),
    Material("brick", "Brick", "ground", 4),
    Material("flower_border", "Flower border", "ground", 6),
    Material("gravel_path", "Gravel path", "path", 3),
    Material("stone_path", "Stone path", "path", 5),
    Material("edging", "Stone edging", "edge", 2),
    Material("hedge", "Hedge", "edge", 8),
    Material("box_shrub", "Box ball", "plant", 15),
    Material("flowering_shrub", "Bigleaf hydrangea", "plant", 20),
    Material("conifer", "Slim conifer", "plant", 25),
    Material("ornamental_tree", "Ornamental tree", "plant", 40),
)
MATERIALS = {material.key: material for material in LANDSCAPING}
# Where each kind of material is stored on a tile.
LAYERS = {"ground": ("ground",), "path": ("ground",), "edge": ("edge_n", "edge_w"), "plant": ("plant",)}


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
    Plot("brook_clearing", "Brook Clearing", "The far corner, where a shallow brook runs under a footbridge.", 3400, 16),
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
GREENHOUSE = Upgrade("greenhouse", "Glass greenhouse", 5, 200)


def unlocked_between(before: int, after: int) -> list[str]:
    return [item.name for item in (*CATALOGUE, *FURNITURE, GREENHOUSE) if before < item.level <= after]
