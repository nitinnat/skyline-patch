from enum import StrEnum

from app.catalogue.service import get
from app.models import Category


class Harvest(StrEnum):
    """How a crop is taken: fruit picked as it ripens, leaves cut while the plant grows on, or the whole plant lifted,
    which ends it."""

    pick = "pick"
    cut = "cut"
    lift = "lift"


def harvest_of(category: Category, catalogue_key: str | None) -> Harvest | None:
    """A fruiting plant is picked whatever the catalogue knows of it. Any other plant is harvested only where its
    entry gives a harvest time."""
    entry = get(catalogue_key) if catalogue_key else None
    growth = entry and entry.growth
    if growth and growth.lifted:
        return Harvest.lift
    if category is Category.fruiting:
        return Harvest.pick
    return Harvest.cut if growth and (growth.harvest_days or growth.harvest_months) else None
