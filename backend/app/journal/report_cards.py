import logging
from collections import Counter, defaultdict
from datetime import date, datetime
from itertools import pairwise
from statistics import median
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.beds.models import BedPlanting
from app.catalogue import get
from app.catalogue.schemas import Days
from app.clock import garden_today
from app.garden.growth_model import in_hemisphere
from app.greenhouse.models import Sowing
from app.journal.record import HarvestedPlant, Removal, removal
from app.journal.service import Story, stories
from app.models import Area, AreaKind, CareLog, Garden, LogAction, Plant, Pot

logger = logging.getLogger(__name__)

# A month's watering pace is named only once it rests on this many gaps between watering days.
PACE_GAPS = 3
FIRST_HARVEST = ("first_fruit", "first_harvest")

# Against the catalogue: its day range from sowing where the sowing day is known, else its months for the plant's
# flowers or harvest. `later` is only as sure as the log: a stage is logged on or after the day it came.
Against = Literal["earlier", "within", "later", "in_season", "out_of_season"]


class Timing(BaseModel):
    on: date | None
    days: int | None
    books: Days | None
    months: list[int] | None
    against: Against | None


class WateringMonth(BaseModel):
    start: date
    waterings: int
    every_days: float | None


class PlantCard(BaseModel):
    plant: HarvestedPlant
    place: str
    removed: Removal | None
    sown_on: date | None
    day: int | None
    flowers: Timing
    harvest: Timing
    watering: list[WateringMonth]
    harvests: int
    picked: int | None
    frosts_sheltered: int
    sources: list[str]


class PlantCardsOut(BaseModel):
    plants: list[PlantCard]


def timing(on: date | None, sown_on: date | None, books: Days | None, months: list[int] | None) -> Timing:
    days = (on - sown_on).days if on and sown_on else None
    if days is not None and books:
        against = "earlier" if days < books[0] else "later" if days > books[1] else "within"
    elif on and months:
        against = "in_season" if on.month in months else "out_of_season"
    else:
        against = None
    return Timing(on=on, days=days, books=books, months=months, against=against)


def watering(days: list[date]) -> list[WateringMonth]:
    """Each month's waterings, newest first, and the usual gap between watering days that ended in it."""
    logged, gaps = Counter(day.replace(day=1) for day in days), defaultdict(list)
    for before, after in pairwise(sorted(set(days))):
        gaps[after.replace(day=1)].append((after - before).days)
    return [
        WateringMonth(
            start=start,
            waterings=logged[start],
            every_days=round(median(gaps[start]), 1) if len(gaps[start]) >= PACE_GAPS else None,
        )
        for start in sorted(logged, reverse=True)
    ]


def card(
    plant: Plant,
    place: str,
    story: Story,
    sown_on: date | None,
    removed: Removal | None,
    today: date,
    south: bool,
) -> PlantCard:
    """What a plant's own record says. A removed plant's card ends the day it went, so its pot's later care is not
    counted as its own."""
    end = removed.on if removed else today
    entry = get(plant.care_profile.catalogue_key) if plant.care_profile.catalogue_key else None
    growth = entry and entry.growth
    first = {milestone.kind: milestone.day for milestone in story.milestones}
    harvested = min((first[kind] for kind in FIRST_HARVEST if kind in first), default=None)
    return PlantCard(
        plant=HarvestedPlant.model_validate(plant),
        place=place,
        removed=removed,
        sown_on=sown_on,
        day=(today - sown_on).days if sown_on and not removed else None,
        flowers=timing(
            first.get("first_flower"),
            sown_on,
            growth and growth.flower_days,
            growth and in_hemisphere(growth.flower_months, south),
        ),
        harvest=timing(
            harvested,
            sown_on,
            growth and growth.harvest_days,
            growth and in_hemisphere(growth.harvest_months, south),
        ),
        watering=watering([day for day in story.watered_on if day <= end]),
        harvests=story.totals.harvests,
        picked=story.totals.picked,
        frosts_sheltered=sum(day <= end for day in story.sheltered_frosts),
        sources=growth.sources if growth else [],
    )


async def read_report_cards(session: AsyncSession, garden: Garden, now: datetime) -> PlantCardsOut:
    """A card for each plant growing outside the greenhouse trays, and for each since removed that gave a harvest."""
    today, zone = garden_today(garden.timezone, now), ZoneInfo(garden.timezone)
    last_pick = dict(
        (
            await session.execute(
                select(CareLog.plant_id, func.max(CareLog.created_at))
                .where(CareLog.garden_id == garden.id, CareLog.action == LogAction.picked, CareLog.plant_id.is_not(None))
                .group_by(CareLog.plant_id)
            )
        ).all()
    )
    rows = (
        await session.execute(
            select(Plant, Area.name)
            .join(Pot, Pot.id == Plant.pot_id)
            .join(Area, Area.id == Pot.area_id)
            .where(Area.garden_id == garden.id)
            .where(
                or_(
                    and_(
                        Plant.removed_at.is_(None),
                        Pot.removed_at.is_(None),
                        Area.removed_at.is_(None),
                        Area.kind != AreaKind.nursery,
                    ),
                    and_(Plant.removed_at.is_not(None), Plant.id.in_(last_pick)),
                )
            )
            .options(selectinload(Plant.care_profile))
        )
    ).all()
    plants = [plant for plant, _ in rows]
    ids = [plant.id for plant in plants]
    sown = dict((await session.execute(select(Sowing.plant_id, Sowing.sown_on).where(Sowing.plant_id.in_(ids)))).all())
    sown |= dict(
        (
            await session.execute(
                select(BedPlanting.plant_id, BedPlanting.sown_on).where(
                    BedPlanting.plant_id.in_(ids), BedPlanting.sown_on.is_not(None)
                )
            )
        ).all()
    )
    told = await stories(session, garden, plants, now)
    cards = [
        card(
            plant,
            place,
            told[plant.id],
            sown.get(plant.id),
            removal(plant, last_pick[plant.id], zone) if plant.removed_at else None,
            today,
            garden.latitude < 0,
        )
        for plant, place in rows
    ]
    growing = sorted((found for found in cards if not found.removed), key=lambda found: found.plant.name.casefold())
    gone = sorted((found for found in cards if found.removed), key=lambda found: found.removed.on, reverse=True)
    logger.info(
        "[read_report_cards] garden=%s growing=%s removed=%s sown=%s", garden.id, len(growing), len(gone), len(sown)
    )
    return PlantCardsOut(plants=growing + gone)
