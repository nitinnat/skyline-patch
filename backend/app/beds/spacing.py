import json
from dataclasses import asdict, dataclass
from functools import cache
from typing import Any

from app.catalogue import Entry, get
from app.catalogue.lookup.estimate import family
from app.catalogue.schemas import Form
from app.catalogue.service import PLANTS_DIR

# Square foot gardening: a bed is planted by the square foot, so many plants to a square by how far apart each grows.
# The counts follow Mel Bartholomew's charts (All New Square Foot Gardening): 16 for 3 inches apart, 9 for 4, 4 for 6
# and 1 for 12; 8 peas or pole beans and 2 cucumbers along a trellis; and the sprawling squash, one to a 3x3 block.
BY_KEY = {
    "carrot": 16, "radish": 16, "red-radish": 16, "spring-onion": 16,
    "beetroot": 9, "turnip": 9, "parsnip": 9, "garlic": 9, "onion": 9, "leek": 9,
    "garden-pea": 8, "snow-pea": 8, "sugar-snap-pea": 8, "dwarf-pea": 8,
    "lettuce": 4, "romaine-lettuce": 4, "butterhead-lettuce": 4, "red-leaf-lettuce": 4, "iceberg-lettuce": 4,
    "swiss-chard": 4, "rainbow-chard": 4, "celery": 4, "parsley": 4, "flat-leaf-parsley": 4, "kohlrabi": 4,
    "sweet-corn": 4, "baby-corn": 4,
    "broccoli": 1, "cabbage": 1, "red-cabbage": 1, "cauliflower": 1, "brussels-sprouts": 1, "kale": 1,
    "collard-greens": 1, "chinese-cabbage": 1, "tomatillo": 1,
}
BY_MODEL = {
    "tomato": 1, "chilli": 1, "capsicum": 1, "brinjal": 1, "okra": 1, "cucumber": 2, "spinach": 9, "coriander": 9,
    "basil": 4, "strawberry": 4,
}
SPANS = {"zucchini": 3, "yellow-squash": 3, "pumpkin": 3, "butternut-squash": 3}
CLIMBING_BEANS = 8
BUSH_BEANS = 9
CROP_FILES = ("vegetables", "greens", "herbs")
FRUIT_CROPS = (
    "strawberry", "alpine-strawberry", "everbearing-strawberry", "white-strawberry", "watermelon", "muskmelon",
    "honeydew-melon",
)


@dataclass(frozen=True)
class Spacing:
    """`span` squares a side for one plant: a crop with a span of 3 takes a 3x3 block."""

    per_square: int
    span: int = 1

    def count(self, w: int, h: int) -> int:
        return self.per_square * w * h if self.span == 1 else (w // self.span) * (h // self.span)


def from_spread(spread_in: float) -> Spacing:
    """Bartholomew's rule for a crop his charts leave out: the spacing a seed packet thins to, read here from how
    wide the plant grows."""
    if spread_in < 9:
        return Spacing(16)
    if spread_in < 12:
        return Spacing(9)
    if spread_in < 16:
        return Spacing(4)
    if spread_in < 30:
        return Spacing(1)
    return Spacing(1, 2 if spread_in < 48 else 3)


def spacing(entry: Entry) -> Spacing:
    if entry.key in SPANS:
        return Spacing(1, SPANS[entry.key])
    if entry.key in BY_KEY:
        return Spacing(BY_KEY[entry.key])
    if entry.model == "beans":
        return Spacing(CLIMBING_BEANS if entry.form is Form.climber else BUSH_BEANS)
    if entry.model in BY_MODEL:
        return Spacing(BY_MODEL[entry.model])
    if entry.form is Form.climber:
        return Spacing(1)
    return from_spread(entry.look.spread_in)


@cache
def crops() -> tuple[Entry, ...]:
    keys = [item["key"] for name in CROP_FILES for item in json.loads((PLANTS_DIR / f"{name}.json").read_bytes())]
    return tuple(sorted((get(key) for key in (*keys, *FRUIT_CROPS)), key=lambda entry: entry.name.lower()))


def crop(key: str) -> Entry | None:
    return next((entry for entry in crops() if entry.key == key), None)


def crop_out(entry: Entry) -> dict[str, Any]:
    return {**entry.model_dump(), **asdict(spacing(entry)), "family": family(entry.scientific_name)}
