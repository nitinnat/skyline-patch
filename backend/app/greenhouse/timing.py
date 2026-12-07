import math
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

from app.catalogue.schemas import Growth
from app.garden.growth_model import middle

Phase = Literal["sown", "sprouted", "ready"]
# How grown a seedling with no transplant timing is drawn once it is up.
UNTIMED_GROWTH = 0.5


@dataclass(frozen=True)
class SowingOutlook:
    """Estimates from the catalogue's day counts, and none where it has no numbers. The gardener's word that the
    seeds are up always wins over the estimate, and the day they will be ready to move on is counted from it."""

    sprouts_on: date | None
    ready_on: date | None
    phase: Phase
    growth: float


def after(day: date, days: float) -> date:
    return day + timedelta(days=math.ceil(days))


def sowing_outlook(growth: Growth | None, sown_on: date, sprouted_on: date | None, today: date) -> SowingOutlook:
    germinate = middle(growth.germinate_days) if growth else None
    transplant = middle(growth.transplant_days) if growth else None
    sprouts_on = None if germinate is None else after(sown_on, germinate)
    if transplant is None:
        ready_on = None
    elif sprouted_on and germinate is not None:
        ready_on = after(sprouted_on, transplant - germinate)
    else:
        ready_on = after(sown_on, transplant)
    up = sprouted_on or (sprouts_on if sprouts_on and sprouts_on <= today else None)
    if up is None:
        return SowingOutlook(sprouts_on, ready_on, "sown", 0.0)
    if ready_on is None:
        return SowingOutlook(sprouts_on, None, "sprouted", UNTIMED_GROWTH)
    if today >= ready_on:
        return SowingOutlook(sprouts_on, ready_on, "ready", 1.0)
    grown = (today - up).days / max((ready_on - up).days, 1)
    return SowingOutlook(sprouts_on, ready_on, "sprouted", min(max(grown, 0.0), 1.0))
