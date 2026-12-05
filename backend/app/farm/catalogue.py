from dataclasses import dataclass


@dataclass(frozen=True)
class Item:
    key: str
    name: str
    price: int
    level: int
    walkable: bool


CATALOGUE = (
    Item("fence", "Fence", 40, 1, False),
    Item("stepping_stone", "Stepping stone", 30, 1, True),
    Item("flower_bed", "Flower bed", 80, 1, False),
    Item("signpost", "Signpost", 120, 2, False),
    Item("barrel", "Barrel", 150, 2, False),
    Item("lantern", "Lantern", 240, 3, False),
    Item("bench", "Bench", 380, 3, False),
    Item("well", "Well", 520, 4, False),
)
ITEMS = {item.key: item for item in CATALOGUE}


def unlocked_between(before: int, after: int) -> list[str]:
    return [item.name for item in CATALOGUE if before < item.level <= after]
