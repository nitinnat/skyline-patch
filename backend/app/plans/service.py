import logging
from datetime import date, datetime

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.beds.service import bed_crop, claim_bed
from app.clock import garden_today
from app.garden.footprints import Footprint
from app.models import Garden
from app.plans.models import PlanItem
from app.plans.rotation import SOURCE, YEARS, grown_since
from app.plans.schemas import PlanItemIn
from app.season import season_key

logger = logging.getLogger(__name__)

AHEAD = 4


def open_seasons(today: date, latitude: float) -> dict[str, date]:
    """The season under way and the three after it, by the first day of each. Seasons turn on the first of March,
    June, September and December in either hemisphere."""
    start = today.year * 12 + today.month - 1 - (today.month - 3) % 3
    firsts = [date(month // 12, month % 12 + 1, 1) for month in range(start, start + 3 * AHEAD, 3)]
    return {season_key(day, latitude): day for day in firsts}


def seasons_now(garden: Garden, now: datetime) -> dict[str, date]:
    return open_seasons(garden_today(garden.timezone, now), garden.latitude)


async def plans_view(session: AsyncSession, garden: Garden, now: datetime) -> dict:
    seasons = seasons_now(garden, now)
    items = await session.scalars(
        select(PlanItem)
        .where(PlanItem.garden_id == garden.id, PlanItem.season.in_(seasons))
        .order_by(PlanItem.id)
    )
    first = next(iter(seasons.values()))
    return {
        "seasons": [{"key": key, "starts": day} for key, day in seasons.items()],
        "items": items.all(),
        "rotation": {
            "years": YEARS, "source": SOURCE,
            "grown": await grown_since(session, garden, first.replace(year=first.year - YEARS)),
        },
    }


async def add_item(session: AsyncSession, garden: Garden, season: str, body: PlanItemIn, now: datetime) -> PlanItem:
    """A crop planned over whole blocks of free squares of a bed, as many plants as square foot spacing puts there.
    The bed's pot is held, as a planting holds it, so two items of one season never take the same square."""
    if season not in seasons_now(garden, now):
        raise HTTPException(422, "That season is not open to plan.")
    entry = bed_crop(body.catalogue_key)
    spot = Footprint(body.x, body.y, body.w, body.h)
    _, rule = await claim_bed(session, garden, body.decoration_id, entry, spot, trial=False)
    planned = await session.scalars(
        select(PlanItem).where(PlanItem.decoration_id == body.decoration_id, PlanItem.season == season)
    )
    if any(spot.overlaps(Footprint(p.x, p.y, p.w, p.h)) for p in planned):
        raise HTTPException(409, "Some of those squares are already in the plan.")
    item = PlanItem(
        garden_id=garden.id, season=season, decoration_id=body.decoration_id, catalogue_key=entry.key,
        x=body.x, y=body.y, w=body.w, h=body.h, count=rule.count(body.w, body.h), created_at=now,
    )
    session.add(item)
    await session.commit()
    logger.info(
        "[plan_item] garden=%s season=%s bed=%s item=%s crop=%s squares=%sx%s at=%s,%s count=%s",
        garden.id, season, body.decoration_id, item.id, entry.key, body.w, body.h, body.x, body.y, item.count,
    )
    return item


async def remove_item(session: AsyncSession, garden: Garden, item_id: int) -> None:
    removed = await session.scalar(
        delete(PlanItem).where(PlanItem.id == item_id, PlanItem.garden_id == garden.id).returning(PlanItem.catalogue_key)
    )
    if removed is None:
        raise HTTPException(404, "That is not in the plan.")
    await session.commit()
    logger.info("[plan_item_removed] garden=%s item=%s crop=%s", garden.id, item_id, removed)
