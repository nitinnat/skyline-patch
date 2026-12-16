import logging
import math
from datetime import date, datetime, timedelta
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.hive.models import Hive
from app.models import Area, AreaKind, Garden, OwnedDecoration, Plant, Pot, Stage
from app.weather.client import PAST_DAYS, DayWeather
from app.weather.service import measured_here, stored_days

logger = logging.getLogger(__name__)

HIVE = "beehive"
# University of Maine Cooperative Extension, "Background: Honeybee Flight Activity Index": "The minimum temperature for
# honeybee flight is 54º F", and "rain and wind speed above 15 mph can cause honeybees to stop foraging".
FLIGHT_F = 54
# The day's figures are totals, so the farm reads a day with more than a quarter inch of rain as one the bees sat out.
WET_IN = 0.25
PER_BLOOM = 0.1
MOST_A_DAY = 1.0
HOLDS = 12
SOURCE = "https://extension.umaine.edu/ipm/?p=15134"


def flying(day: DayWeather) -> bool:
    return day.temp_max_f >= FLIGHT_F and day.precip_in <= WET_IN


def made(blooms: int) -> float:
    return min(blooms * PER_BLOOM, MOST_A_DAY)


async def blooms_outdoors(session: AsyncSession, garden: Garden) -> int:
    return await session.scalar(
        select(func.count(Plant.id))
        .join(Pot, Pot.id == Plant.pot_id)
        .join(Area, Area.id == Pot.area_id)
        .where(Area.garden_id == garden.id, Area.kind != AreaKind.indoor, Area.removed_at.is_(None))
        .where(Pot.removed_at.is_(None), Plant.removed_at.is_(None), Plant.stage == Stage.blooming)
    )


async def has_hive(session: AsyncSession, garden: Garden) -> bool:
    return bool(
        await session.scalar(
            select(func.count(OwnedDecoration.id)).where(
                OwnedDecoration.garden_id == garden.id, OwnedDecoration.item_key == HIVE, OwnedDecoration.x.is_not(None)
            )
        )
    )


async def tended(session: AsyncSession, garden: Garden, today: date) -> tuple[Hive, int, DayWeather | None]:
    """The hive with the honey of every measured flying day since it was last read added, each day's at the bloom
    count now. A day not yet measured is added once a later forecast brings it: the count stops short of it while a
    forecast can still bring it, PAST_DAYS back, and passes over one older than that."""
    if not await has_hive(session, garden):
        raise HTTPException(404, "No hive placed.")
    await session.execute(insert(Hive).values(garden_id=garden.id, since=today).on_conflict_do_nothing())
    hive = await session.scalar(select(Hive).where(Hive.garden_id == garden.id).with_for_update())
    blooms = await blooms_outdoors(session, garden)
    days = await stored_days(session, garden, hive.since, today, measured_here(garden))
    lost = today - timedelta(days=PAST_DAYS)
    past: list[DayWeather] = []
    on = hive.since
    while on < today and (on in days or on < lost):
        past += [days[on]] if on in days else []
        on += timedelta(days=1)
    flown = [day for day in past if flying(day)]
    hive.honey = min(HOLDS, hive.honey + made(blooms) * len(flown))
    hive.since = on
    logger.info(
        "[tended] garden=%s blooms=%s days=%s flown=%s honey=%.2f since=%s",
        garden.id, blooms, len(past), len(flown), hive.honey, hive.since,
    )
    return hive, blooms, days.get(today)


def hive_out(hive: Hive, blooms: int, today: DayWeather | None) -> dict[str, Any]:
    return {
        "honey": hive.honey,
        "holds": HOLDS,
        "jars": hive.jars,
        "blooms": blooms,
        "daily": made(blooms),
        "flying_today": today is not None and flying(today),
        "flight_f": FLIGHT_F,
        "source": SOURCE,
    }


async def read_hive(session: AsyncSession, garden: Garden, now: datetime) -> dict[str, Any]:
    return hive_out(*await tended(session, garden, garden_today(garden.timezone, now)))


async def collect_honey(session: AsyncSession, garden: Garden, now: datetime) -> dict[str, Any]:
    """Takes out every whole jar. Nothing is paid for it, and honey left in the hive keeps."""
    hive, blooms, today = await tended(session, garden, garden_today(garden.timezone, now))
    taken = math.floor(hive.honey)
    hive.honey -= taken
    hive.jars += taken
    logger.info("[collect_honey] garden=%s taken=%s jars=%s left=%.2f", garden.id, taken, hive.jars, hive.honey)
    return {**hive_out(hive, blooms, today), "taken": taken}
