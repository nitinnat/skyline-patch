import logging
from dataclasses import asdict
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import ColumnElement, delete, func, or_, select, true, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.models import Garden, WeatherDay, WeatherHour
from app.moths.models import NightHour
from app.moths.service import keep_night_hours
from app.outside import OPEN_METEO
from app.weather.client import (
    FORECAST_DAYS, PAST_DAYS, Current, DayWeather, HourWeather, fetch_current, fetch_forecast,
)
from app.weather.figures import Coming, coming

logger = logging.getLogger(__name__)

STALE_AFTER = timedelta(hours=3)
RETRY_AFTER = timedelta(minutes=10)
REFRESHED = (
    "temp_min_f", "temp_max_f", "precip_in", "wind_gust_mph", "weather_code", "wind_dir_deg", "fetched_at",
)
# The quests and the growth model read this far ahead; only the days ahead read the whole forecast.
QUEST_DAYS_AHEAD = 3
OUTLOOK_DAYS = FORECAST_DAYS - 1
# Hours are kept from the start of today for four days, so tomorrow night is still whole after midnight and
# through a day of failed fetches.
HOURLY_FOR = timedelta(days=4)
# A day with less than this is dry: the National Weather Service's smallest measurable amount, in inches.
MEASURABLE_IN = 0.01
DRY_LOOKBACK = 14

# Garden id to the earliest next attempt after a failed fetch. Process memory only: a restart allows one attempt.
retry_at: dict[int, datetime] = {}
CURRENT_FOR = timedelta(minutes=10)
# Garden id to the place asked about, its current conditions and when they go stale; None after a failed fetch,
# which is not retried sooner. An answer for a place the garden has since moved from is never used.
current_cache: dict[int, tuple[tuple[float, float, str], Current | None, datetime]] = {}
WEATHER_LOCK = 1


def place_of(garden: Garden) -> tuple[float, float, str]:
    return garden.latitude, garden.longitude, garden.timezone


async def lock_weather(session: AsyncSession, garden: Garden) -> None:
    """Refreshing the forecast and moving the garden take this lock until they commit, so a forecast fetched for the
    old place is never written after the move has forgotten it, and two stale reads fetch once."""
    await session.execute(select(func.pg_advisory_xact_lock(WEATHER_LOCK, garden.id)))


async def forecast_held(session: AsyncSession, garden: Garden, today: date) -> tuple[datetime | None, date | None]:
    """When the days after today were last fetched, and the last of them."""
    held = await session.execute(
        select(func.max(WeatherDay.fetched_at), func.max(WeatherDay.day))
        .where(WeatherDay.garden_id == garden.id, WeatherDay.day > today)
    )
    return tuple(held.one())


def measured_here(garden: Garden) -> ColumnElement[bool]:
    """The stored days that are the garden's own place: a moved garden keeps its old place's past days for the rain
    in the pots, but a day fetched after the move is the new place's whatever its date."""
    if garden.moved_on is None:
        return true()
    cut = WeatherDay.day >= garden.moved_on
    return cut if garden.moved_at is None else or_(cut, WeatherDay.fetched_at >= garden.moved_at)


async def stored_days(
    session: AsyncSession, garden: Garden, since: date, until: date, *where: ColumnElement[bool]
) -> dict[date, DayWeather]:
    rows = await session.execute(
        select(
            WeatherDay.day, WeatherDay.temp_min_f, WeatherDay.temp_max_f, WeatherDay.precip_in, WeatherDay.wind_gust_mph,
            WeatherDay.weather_code, WeatherDay.wind_dir_deg,
        )
        .where(WeatherDay.garden_id == garden.id, WeatherDay.day.between(since, until), *where)
        .order_by(WeatherDay.day)
    )
    return {row.day: DayWeather(*row) for row in rows}


async def refresh(session: AsyncSession, garden: Garden, now: datetime, http: httpx.AsyncClient) -> None:
    OPEN_METEO.draw(now)
    try:
        days, hours = await fetch_forecast(garden.latitude, garden.longitude, garden.timezone, http)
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
    start = datetime.combine(garden_today(garden.timezone, now), time())
    kept = [asdict(hour) for hour in hours if start <= hour.at < start + HOURLY_FOR]
    await session.execute(delete(WeatherHour).where(WeatherHour.garden_id == garden.id))
    if kept:
        await session.execute(insert(WeatherHour).values([{"garden_id": garden.id, **hour} for hour in kept]))
    await keep_night_hours(session, garden, [hour for hour in hours if hour.at < start + HOURLY_FOR], start)


async def get_weather(
    session: AsyncSession, garden: Garden, now: datetime, http: httpx.AsyncClient, ahead: int = QUEST_DAYS_AHEAD
) -> dict[date, DayWeather]:
    today = garden_today(garden.timezone, now)

    def stale(held: tuple[datetime | None, date | None]) -> bool:
        """A forecast that ends before the day asked for is fetched again sooner, as one cached when the app read
        fewer days ahead is, but no more often than a failed fetch is retried."""
        newest, last = held
        short = last is None or last < today + timedelta(days=ahead)
        fresh_for = RETRY_AFTER if short else STALE_AFTER
        return (newest is None or now - newest > fresh_for) and now >= retry_at.get(garden.id, now)

    if stale(await forecast_held(session, garden, today)):
        await lock_weather(session, garden)
        moved = await session.scalar(
            select(tuple_(Garden.latitude, Garden.longitude, Garden.timezone) != place_of(garden))
            .where(Garden.id == garden.id)
        )
        if not moved and stale(await forecast_held(session, garden, today)):
            await refresh(session, garden, now, http)
    return await stored_days(session, garden, today - timedelta(days=PAST_DAYS), today + timedelta(days=ahead))


async def stored_hours(session: AsyncSession, garden: Garden) -> list[HourWeather]:
    """The hours `get_weather` last stored, on the garden's wall clock, so call it after."""
    rows = await session.execute(
        select(WeatherHour.at, WeatherHour.temp_f, WeatherHour.gust_mph)
        .where(WeatherHour.garden_id == garden.id)
        .order_by(WeatherHour.at)
    )
    return [HourWeather(*row) for row in rows]


async def coming_weather(session: AsyncSession, garden: Garden, now: datetime) -> Coming | None:
    return coming(await stored_hours(session, garden), now.astimezone(ZoneInfo(garden.timezone)).replace(tzinfo=None))


async def forget_forecast(session: AsyncSession, garden: Garden, now: datetime, old_timezone: str) -> None:
    """For a garden that moved: a day that is past for either the old place or the new one stays, as the rain that
    fell then is still in the pots. With every future day gone, the next read fetches the new place. The growth
    estimates and the plant stories read only `measured_here` days: the kept days are another place's weather."""
    since = max(garden_today(old_timezone, now), garden_today(garden.timezone, now))
    garden.moved_on, garden.moved_at = since, now
    await session.execute(delete(WeatherDay).where(WeatherDay.garden_id == garden.id, WeatherDay.day >= since))
    await session.execute(delete(WeatherHour).where(WeatherHour.garden_id == garden.id))
    await session.execute(delete(NightHour).where(NightHour.garden_id == garden.id))
    retry_at.pop(garden.id, None)
    current_cache.pop(garden.id, None)
    logger.info("[forget_forecast] garden=%s from=%s", garden.id, since)


async def current_weather(garden: Garden, now: datetime, http: httpx.AsyncClient) -> Current | None:
    place = place_of(garden)
    cached = current_cache.get(garden.id)
    if cached is not None and cached[0] == place and now < cached[2]:
        return cached[1]
    OPEN_METEO.draw(now)
    try:
        current = await fetch_current(garden.latitude, garden.longitude, garden.timezone, http)
    except httpx.HTTPStatusError as exc:
        current, failure = None, f"HTTPStatusError {exc.response.status_code}"
    except (httpx.HTTPError, ValueError, TimeoutError) as exc:
        current, failure = None, type(exc).__name__
    current_cache[garden.id] = (place, current, now + CURRENT_FOR)
    if current is None:
        logger.warning("[current_weather] garden=%s fetch failed (%s), no retry before %s", garden.id, failure,
                       (now + CURRENT_FOR).isoformat())
    else:
        logger.info("[current_weather] garden=%s code=%s observed=%s", garden.id, current.weather_code,
                    current.time.isoformat())
    return current


async def dry_days(session: AsyncSession, garden: Garden, now: datetime) -> int | None:
    """Whole days in a row before today without measurable rain, from the stored days; None with no day stored."""
    yesterday = garden_today(garden.timezone, now) - timedelta(days=1)
    days = await stored_days(session, garden, yesterday - timedelta(days=DRY_LOOKBACK - 1), yesterday, measured_here(garden))
    if not days:
        return None
    dry = 0
    while (day := days.get(yesterday - timedelta(days=dry))) is not None and day.precip_in < MEASURABLE_IN:
        dry += 1
    return dry


async def yesterday_wind(session: AsyncSession, garden: Garden, now: datetime) -> float | None:
    """Yesterday's dominant wind direction, in degrees it blew from, from the stored days: the wind migrants flew on."""
    yesterday = garden_today(garden.timezone, now) - timedelta(days=1)
    day = (await stored_days(session, garden, yesterday, yesterday, measured_here(garden))).get(yesterday)
    return day.wind_dir_deg if day else None
