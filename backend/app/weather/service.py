import logging
from dataclasses import asdict
from datetime import date, datetime, timedelta

import httpx
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.models import Garden, WeatherDay
from app.weather.client import DayWeather, fetch_daily

logger = logging.getLogger(__name__)

STALE_AFTER = timedelta(hours=3)
REFRESHED = ("temp_min_f", "temp_max_f", "precip_in", "wind_gust_mph", "fetched_at")


async def refresh(session: AsyncSession, garden: Garden, now: datetime, http: httpx.AsyncClient) -> None:
    try:
        days = await fetch_daily(garden.latitude, garden.longitude, garden.timezone, http)
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("[get_weather] garden=%s fetch failed with %s", garden.id, type(exc).__name__)
        return
    if days:
        upsert = insert(WeatherDay).values([{"garden_id": garden.id, "fetched_at": now, **asdict(day)} for day in days])
        await session.execute(
            upsert.on_conflict_do_update(
                index_elements=["garden_id", "day"], set_={name: upsert.excluded[name] for name in REFRESHED}
            )
        )


async def get_weather(
    session: AsyncSession, garden: Garden, now: datetime, http: httpx.AsyncClient
) -> dict[date, DayWeather]:
    newest = await session.scalar(select(func.max(WeatherDay.fetched_at)).where(WeatherDay.garden_id == garden.id))
    if newest is None or now - newest > STALE_AFTER:
        await refresh(session, garden, now, http)
    today = garden_today(garden.timezone, now)
    rows = await session.execute(
        select(
            WeatherDay.day, WeatherDay.temp_min_f, WeatherDay.temp_max_f, WeatherDay.precip_in, WeatherDay.wind_gust_mph
        )
        .where(WeatherDay.garden_id == garden.id)
        .where(WeatherDay.day.between(today - timedelta(days=2), today + timedelta(days=3)))
        .order_by(WeatherDay.day)
    )
    return {row.day: DayWeather(*row) for row in rows}
