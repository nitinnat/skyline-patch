from dataclasses import dataclass


@dataclass(frozen=True)
class Item:
    key: str
    name: str
    price: int
    sprite: str
    walkable: bool


CATALOGUE = (
    Item("fence", "Fence", 30, "deco_fence", False),
    Item("stepping_stone", "Stepping stone", 30, "deco_stepping_stone", True),
    Item("flower_bed", "Flower bed", 40, "deco_flower_bed", False),
    Item("signpost", "Signpost", 40, "deco_signpost", False),
    Item("barrel", "Barrel", 50, "deco_barrel", False),
    Item("lantern", "Lantern", 60, "deco_lantern", False),
    Item("bench", "Bench", 80, "deco_bench", False),
    Item("well", "Well", 120, "deco_well", False),
)
ITEMS = {item.key: item for item in CATALOGUE}
