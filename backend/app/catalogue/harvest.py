from datetime import date
from enum import StrEnum

from app.catalogue.schemas import Growth, Life, WholePlant
from app.catalogue.service import get
from app.models import Category, Plant, Stage
from app.season import Season, plant_season


class Harvest(StrEnum):
    """How a crop is taken: fruit picked as it ripens, leaves cut while the plant grows on, or the whole plant, lifted
    from the soil or cut at its base."""

    pick = "pick"
    cut = "cut"
    whole = "whole"


# What one harvest of a whole plant is called where it is neither a root lifted nor a head cut.
WHOLE_WORDS = {"onion": "bulb", "shallot": "bulb", "garlic": "bulb", "florence-fennel": "bulb", "kohlrabi": "bulb", "leek": "stalk"}
PLURALS = {"fruit": "fruit", "bunch": "bunches"}


def growth_of(catalogue_key: str | None) -> Growth | None:
    entry = get(catalogue_key) if catalogue_key else None
    return entry and entry.growth


def harvest_of(category: Category, catalogue_key: str | None) -> Harvest | None:
    """A fruiting plant is picked whatever the catalogue knows of it. Any other plant is harvested only where its
    entry gives a harvest time."""
    growth = growth_of(catalogue_key)
    if growth and growth.whole_plant:
        return Harvest.whole
    if category is Category.fruiting:
        return Harvest.pick
    return Harvest.cut if growth and (growth.harvest_days or growth.harvest_months) else None


def ends_with_harvest(category: Category, catalogue_key: str | None) -> bool:
    """Whether harvesting the lot can end the plant: a crop taken whole, or any other the catalogue knows is not a
    perennial. A perennial crops again next year, and a plant the catalogue does not know is never ended by a guess."""
    growth = growth_of(catalogue_key)
    return harvest_of(category, catalogue_key) is not None and growth is not None and (
        growth.whole_plant is not None or growth.life is not Life.perennial
    )


def leafless(catalogue_key: str | None, indoor: bool, day: date, latitude: float, plant_id: int) -> bool:
    """A deciduous plant out in its winter, as the farm draws it."""
    entry = get(catalogue_key) if catalogue_key else None
    return (
        entry is not None
        and entry.deciduous is not None
        and not indoor
        and plant_season(day, latitude, plant_id) is Season.winter
    )


def harvest_now(plant: Plant, indoor: bool, day: date, latitude: float) -> Harvest | None:
    """The harvest there is to take from a plant today: none from a seedling, nor from a plant standing bare outside
    its harvest months, since fruit can hang on after the leaves fall; and fruit only once it flowers, unless the
    catalogue gives the months a perennial crops in. The months are the northern hemisphere's, turned half a year in
    the south."""
    category, key = plant.care_profile.category, plant.care_profile.catalogue_key
    growth = growth_of(key)
    months = growth and growth.harvest_months
    month = day.month if latitude >= 0 else (day.month + 5) % 12 + 1
    if plant.stage is Stage.seedling or (
        leafless(key, indoor, day, latitude, plant.id) and month not in (months or ())
    ):
        return None
    kind = harvest_of(category, key)
    return None if kind is Harvest.pick and plant.stage is not Stage.blooming and not months else kind


def unit_of(kind: Harvest | None, catalogue_key: str | None, count: int) -> str:
    """The word `count` of a crop is counted in: fruit picked, bunches cut, and a whole plant as the head, bulb or root
    it is taken for."""
    if kind is Harvest.whole:
        growth = growth_of(catalogue_key)
        word = WHOLE_WORDS.get(catalogue_key) or ("head" if growth and growth.whole_plant is WholePlant.cut else "root")
    else:
        word = {Harvest.pick: "fruit", Harvest.cut: "bunch"}.get(kind, "harvest")
    return word if count == 1 else PLURALS.get(word, f"{word}s")
