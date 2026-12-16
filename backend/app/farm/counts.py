import logging
from collections import Counter
from collections.abc import Iterable
from datetime import date, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import DateTime, ForeignKey, Index, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from app.clock import garden_today
from app.db import Base
from app.models import Garden
from app.season import season_key, season_on, season_year

logger = logging.getLogger(__name__)

COUNT = timedelta(minutes=10)
# A last tally sent just as the ten minutes end still lands.
GRACE = timedelta(minutes=1)


class VisitorCount(Base):
    """A quiet count: every visitor he met on the farm in up to ten real minutes, by kind. The farm's own record."""

    __tablename__ = "visitor_counts"
    __table_args__ = (Index("ix_visitor_counts_garden", "garden_id", "counted_on"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id", ondelete="CASCADE"))
    counted_on: Mapped[date]
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    seconds: Mapped[int] = mapped_column(default=0)
    tally: Mapped[dict[str, int]] = mapped_column(JSONB, default=dict)


async def start_count(session: AsyncSession, garden: Garden, now: datetime) -> VisitorCount:
    count = VisitorCount(garden_id=garden.id, counted_on=garden_today(garden.timezone, now), started_at=now, tally={})
    session.add(count)
    await session.flush()
    logger.info("[start_count] garden=%s count=%s", garden.id, count.id)
    return count


async def keep_count(session: AsyncSession, garden: Garden, count_id: int, tally: dict[str, int], now: datetime) -> VisitorCount:
    count = await session.scalar(select(VisitorCount).where(VisitorCount.id == count_id, VisitorCount.garden_id == garden.id))
    if count is None:
        raise HTTPException(404, "Count not found.")
    if now > count.started_at + COUNT + GRACE:
        raise HTTPException(409, "This count has ended.")
    count.tally = tally
    count.seconds = min(int((now - count.started_at).total_seconds()), int(COUNT.total_seconds()))
    logger.info("[keep_count] garden=%s count=%s visitors=%s", garden.id, count.id, sum(tally.values()))
    return count


def season_of(counts: Iterable[VisitorCount], key: str, latitude: float) -> dict:
    kept = [count for count in counts if season_key(count.counted_on, latitude) == key]
    kinds = Counter[str]()
    for count in kept:
        kinds.update(count.tally)
    return {
        "year": int(key.split("-")[0]),
        "counts": len(kept),
        "days": len({count.counted_on for count in kept}),
        "visitors": kinds.total(),
        "kinds": dict(kinds),
    }


def compare_seasons(counts: list[VisitorCount], today: date, latitude: float) -> dict:
    """This season's counts beside the same season a year before."""
    season = season_on(today, latitude)
    year = season_year(today)
    return {
        "season": season,
        "now": season_of(counts, f"{year}-{season}", latitude),
        "before": season_of(counts, f"{year - 1}-{season}", latitude),
    }


async def counts_by_season(session: AsyncSession, garden: Garden, now: datetime) -> dict:
    today = garden_today(garden.timezone, now)
    counts = await session.scalars(
        select(VisitorCount).where(VisitorCount.garden_id == garden.id, VisitorCount.counted_on > today - timedelta(days=740))
    )
    return compare_seasons(list(counts), today, garden.latitude)
