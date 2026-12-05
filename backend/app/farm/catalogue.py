from dataclasses import dataclass


@dataclass(frozen=True)
class Item:
    key: str
    name: str
    price: int
    walkable: bool


CATALOGUE = (
    Item("fence", "Fence", 30, False),
    Item("stepping_stone", "Stepping stone", 30, True),
    Item("flower_bed", "Flower bed", 40, False),
    Item("signpost", "Signpost", 40, False),
    Item("barrel", "Barrel", 50, False),
    Item("lantern", "Lantern", 60, False),
    Item("bench", "Bench", 80, False),
    Item("well", "Well", 120, False),
)
ITEMS = {item.key: item for item in CATALOGUE}
