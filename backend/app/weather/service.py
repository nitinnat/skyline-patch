import logging
from dataclasses import asdict
from datetime import date, datetime, timedelta

import httpx
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.models import Garden, WeatherDay
from app.weather.client import PAST_DAYS, Current, DayWeather, fetch_current, fetch_daily

logger = logging.getLogger(__name__)

STALE_AFTER = timedelta(hours=3)
RETRY_AFTER = timedelta(minutes=10)
REFRESHED = ("temp_min_f", "temp_max_f", "precip_in", "wind_gust_mph", "fetched_at")

# Garden id to the earliest next attempt after a failed fetch. Process memory only: a restart allows one attempt.
retry_at: dict[int, datetime] = {}
CURRENT_FOR = timedelta(minutes=10)
# Garden id to the current conditions and when they go stale; None after a failed fetch, which is not retried sooner.
current_cache: dict[int, tuple[Current | None, datetime]] = {}


async def refresh(session: AsyncSession, garden: Garden, now: datetime, http: httpx.AsyncClient) -> None:
    try:
        days = await fetch_daily(garden.latitude, garden.longitude, garden.timezone, http)
    except httpx.HTTPStatusError as exc:
        failure = f"HTTPStatusError {exc.response.status_code}"
    except (httpx.HTTPError, ValueError, TimeoutError) as exc:
        failure = type(exc).__name__
    else:
        failure = "" if days else "no usable days"
    if failure:
        retry_at[garden.id] = now + RETRY_AFTER
        logger.warning(
            "[get_weather] garden=%s fetch failed (%s), no retry before %s",
            garden.id, failure, retry_at[garden.id].isoformat(),
        )
        return
    retry_at.pop(garden.id, None)
    upsert = insert(WeatherDay).values([{"garden_id": garden.id, "fetched_at": now, **asdict(day)} for day in days])
    await session.execute(
        upsert.on_conflict_do_update(
            index_elements=["garden_id", "day"], set_={name: upsert.excluded[name] for name in REFRESHED}
        )
    )


async def get_weather(
    session: AsyncSession, garden: Garden, now: datetime, http: httpx.AsyncClient
) -> dict[date, DayWeather]:
    today = garden_today(garden.timezone, now)
    newest = await session.scalar(
        select(func.max(WeatherDay.fetched_at)).where(WeatherDay.garden_id == garden.id, WeatherDay.day > today)
    )
    if (newest is None or now - newest > STALE_AFTER) and now >= retry_at.get(garden.id, now):
        await refresh(session, garden, now, http)
    rows = await session.execute(
        select(
            WeatherDay.day, WeatherDay.temp_min_f, WeatherDay.temp_max_f, WeatherDay.precip_in, WeatherDay.wind_gust_mph
        )
        .where(WeatherDay.garden_id == garden.id)
        .where(WeatherDay.day.between(today - timedelta(days=PAST_DAYS), today + timedelta(days=3)))
        .order_by(WeatherDay.day)
    )
    return {row.day: DayWeather(*row) for row in rows}


async def forget_forecast(session: AsyncSession, garden: Garden, now: datetime, old_timezone: str) -> None:
    """For a garden that moved: a day that is past for either the old place or the new one stays, as the rain that
    fell then is still in the pots. With every future day gone, the next read fetches the new place."""
    since = max(garden_today(old_timezone, now), garden_today(garden.timezone, now))
    await session.execute(delete(WeatherDay).where(WeatherDay.garden_id == garden.id, WeatherDay.day >= since))
    retry_at.pop(garden.id, None)
    current_cache.pop(garden.id, None)
    logger.info("[forget_forecast] garden=%s from=%s", garden.id, since)


async def current_weather(garden: Garden, now: datetime, http: httpx.AsyncClient) -> Current | None:
    if garden.id in current_cache and now < current_cache[garden.id][1]:
        return current_cache[garden.id][0]
    try:
        current = await fetch_current(garden.latitude, garden.longitude, garden.timezone, http)
    except httpx.HTTPStatusError as exc:
        current, failure = None, f"HTTPStatusError {exc.response.status_code}"
    except (httpx.HTTPError, ValueError, TimeoutError) as exc:
        current, failure = None, type(exc).__name__
    current_cache[garden.id] = (current, now + CURRENT_FOR)
    if current is None:
        logger.warning("[current_weather] garden=%s fetch failed (%s), no retry before %s", garden.id, failure,
                       (now + CURRENT_FOR).isoformat())
    else:
        logger.info("[current_weather] garden=%s code=%s observed=%s", garden.id, current.weather_code,
                    current.time.isoformat())
    return current
