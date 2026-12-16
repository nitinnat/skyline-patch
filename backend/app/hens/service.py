import logging
import math
from datetime import date, datetime, timedelta
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.hens.models import Coop
from app.models import Garden, OwnedDecoration

logger = logging.getLogger(__name__)

HENHOUSE = "henhouse"
HENS = 4
EGGS = "eggs"
EGG_NAME = "Eggs"
EGG_COLOR = "#efe2c6"
# Extension Foundation, "Raising chickens for egg production": "To keep the flock in lay year-round, you will need to
# maintain a schedule of at least 14 hours of light per day", "Decreases in the number of hours of light per day
# typically will put a flock out of production", and "it takes 26 hours for an egg to form fully". So a hen in full
# lay gives 24/26 of an egg a day; under 14 hours the farm's hens lay less, in step with the light.
STEADY_HOURS = 14
EGG_HOURS = 26
HOLDS = 12
SOURCE = "https://poultry.extension.org/articles/poultry-management/raising-chickens-for-egg-production/"
# Sunrise and sunset are when the sun's upper edge meets the horizon under standard refraction, 0.833 degrees below it.
HORIZON = math.radians(-0.833)


def day_length(latitude: float, day: date) -> float:
    """Hours from sunrise to sunset at `latitude` on `day`, from the sun's declination at noon UTC (as world/sun.ts)."""
    n = (datetime(day.year, day.month, day.day, 12) - datetime(2000, 1, 1, 12)).days
    anomaly = math.radians(357.528 + 0.9856003 * n)
    longitude = math.radians(280.46 + 0.9856474 * n + 1.915 * math.sin(anomaly) + 0.02 * math.sin(2 * anomaly))
    declination = math.asin(math.sin(math.radians(23.439 - 0.0000004 * n)) * math.sin(longitude))
    phi = math.radians(latitude)
    cos_hour = (math.sin(HORIZON) - math.sin(phi) * math.sin(declination)) / (math.cos(phi) * math.cos(declination))
    return 24 * math.acos(max(-1.0, min(1.0, cos_hour))) / math.pi


def laid(hours: float) -> float:
    return HENS * 24 / EGG_HOURS * min(1.0, hours / STEADY_HOURS)


async def has_henhouse(session: AsyncSession, garden: Garden) -> bool:
    return bool(
        await session.scalar(
            select(func.count(OwnedDecoration.id)).where(
                OwnedDecoration.garden_id == garden.id, OwnedDecoration.item_key == HENHOUSE, OwnedDecoration.x.is_not(None)
            )
        )
    )


async def tended(session: AsyncSession, garden: Garden, today: date) -> Coop:
    """The coop with the eggs of every day since it was last read added, each day's by its own day length, up to what
    the nest boxes hold. Nothing is lost by leaving them; a full coop simply stops filling."""
    if not await has_henhouse(session, garden):
        raise HTTPException(404, "No henhouse placed.")
    await session.execute(insert(Coop).values(garden_id=garden.id, since=today).on_conflict_do_nothing())
    coop = await session.scalar(select(Coop).where(Coop.garden_id == garden.id).with_for_update())
    on = coop.since
    while on < today and coop.eggs < HOLDS:
        coop.eggs = min(HOLDS, coop.eggs + laid(day_length(garden.latitude, on)))
        on += timedelta(days=1)
    coop.since = max(on, today)
    logger.info("[tended] garden=%s eggs=%.2f since=%s", garden.id, coop.eggs, coop.since)
    return coop


def coop_out(coop: Coop, garden: Garden, today: date) -> dict[str, Any]:
    hours = day_length(garden.latitude, today)
    return {
        "eggs": coop.eggs,
        "holds": HOLDS,
        "collected": coop.collected,
        "hens": HENS,
        "daylight": hours,
        "daily": laid(hours),
        "steady_hours": STEADY_HOURS,
        "source": SOURCE,
    }


async def read_coop(session: AsyncSession, garden: Garden, now: datetime) -> dict[str, Any]:
    today = garden_today(garden.timezone, now)
    return coop_out(await tended(session, garden, today), garden, today)


async def collect_eggs(session: AsyncSession, garden: Garden, now: datetime) -> dict[str, Any]:
    """Takes every whole egg into the larder. Nothing is paid for it, and a part-laid egg stays in the coop."""
    today = garden_today(garden.timezone, now)
    coop = await tended(session, garden, today)
    taken = math.floor(coop.eggs)
    if taken:
        coop.eggs -= taken
        coop.collected += taken
        coop.first_collected = coop.first_collected or today
        coop.last_collected = today
    logger.info("[collect_eggs] garden=%s taken=%s collected=%s left=%.2f", garden.id, taken, coop.collected, coop.eggs)
    return {**coop_out(coop, garden, today), "taken": taken}


async def collected_eggs(session: AsyncSession, garden: Garden) -> Coop | None:
    return await session.scalar(select(Coop).where(Coop.garden_id == garden.id, Coop.collected > 0))
