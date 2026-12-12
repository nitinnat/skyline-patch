from enum import StrEnum

from app.catalogue.schemas import Growth, Life
from app.catalogue.service import get
from app.models import Category


class Harvest(StrEnum):
    """How a crop is taken: fruit picked as it ripens, leaves cut while the plant grows on, or the whole plant, lifted
    from the soil or cut at its base."""

    pick = "pick"
    cut = "cut"
    whole = "whole"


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
