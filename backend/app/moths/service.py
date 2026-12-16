import logging
from collections.abc import Sequence
from datetime import datetime, time, timedelta
from typing import Any

from fastapi import HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.models import Garden, OwnedDecoration
from app.moths.models import MothSheet, NightHour
from app.weather.client import HourWeather

logger = logging.getLogger(__name__)

MOTH_SHEET = "moth_sheet"
# From mid-afternoon, so the earliest winter dusk is in, to the morning after.
EVENING, MORNING = time(15), time(9)
KEPT = timedelta(days=30)
SHOWN = timedelta(days=14)


def evening_or_night(at: datetime) -> bool:
    return at.time() >= EVENING or at.time() < MORNING


async def keep_night_hours(session: AsyncSession, garden: Garden, hours: Sequence[HourWeather], start: datetime) -> None:
    """Every evening and night hour of a fetch, the past ones Open-Meteo sends with it among them, replacing what an
    earlier fetch said of the same hour; hours older than KEPT go."""
    rows = [
        {"garden_id": garden.id, "at": hour.at, "temp_f": hour.temp_f, "gust_mph": hour.gust_mph}
        for hour in hours
        if evening_or_night(hour.at) and start - KEPT <= hour.at
    ]
    await session.execute(delete(NightHour).where(NightHour.garden_id == garden.id, NightHour.at < start - KEPT))
    if rows:
        upsert = insert(NightHour).values(rows)
        await session.execute(
            upsert.on_conflict_do_update(
                index_elements=["garden_id", "at"],
                set_={"temp_f": upsert.excluded.temp_f, "gust_mph": upsert.excluded.gust_mph},
            )
        )


async def read_moth_sheet(session: AsyncSession, garden: Garden, now: datetime) -> dict[str, Any]:
    """The kept night hours since the sheet went out, at most SHOWN back. The first read after it is placed puts it
    out from that evening on. 404 when no sheet is placed."""
    placed = await session.scalar(
        select(func.count(OwnedDecoration.id)).where(
            OwnedDecoration.garden_id == garden.id, OwnedDecoration.item_key == MOTH_SHEET, OwnedDecoration.x.is_not(None)
        )
    )
    if not placed:
        raise HTTPException(404, "No moth sheet is out.")
    today = garden_today(garden.timezone, now)
    await session.execute(insert(MothSheet).values(garden_id=garden.id, since=today).on_conflict_do_nothing())
    since = max(await session.scalar(select(MothSheet.since).where(MothSheet.garden_id == garden.id)), today - SHOWN)
    rows = await session.execute(
        select(NightHour.at, NightHour.temp_f, NightHour.gust_mph)
        .where(NightHour.garden_id == garden.id, NightHour.at >= datetime.combine(since, EVENING))
        .order_by(NightHour.at)
    )
    hours = [{"at": at, "temp_f": temp_f, "gust_mph": gust_mph} for at, temp_f, gust_mph in rows]
    logger.info("[read_moth_sheet] garden=%s since=%s hours=%s", garden.id, since, len(hours))
    return {"since": since, "hours": hours}
