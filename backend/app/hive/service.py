import logging
import math
from collections import Counter
from datetime import date, datetime, timedelta
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.clock import garden_today
from app.hive.models import Hive, HoneyJar
from app.hive.varieties import NOTES, Variety, bloom_variety, variety_of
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


async def blooms_outdoors(session: AsyncSession, garden: Garden) -> Counter[Variety]:
    plants = await session.scalars(
        select(Plant)
        .join(Pot, Pot.id == Plant.pot_id)
        .join(Area, Area.id == Pot.area_id)
        .where(Area.garden_id == garden.id, Area.kind != AreaKind.indoor, Area.removed_at.is_(None))
        .where(Pot.removed_at.is_(None), Plant.removed_at.is_(None), Plant.stage == Stage.blooming)
        .options(selectinload(Plant.care_profile))
    )
    return Counter(bloom_variety(plant.care_profile) for plant in plants)


def blended(blend: dict[str, float], added: float, blooms: Counter[Variety]) -> dict[str, float]:
    """The honey added shared among the varieties by how many of the blooms each had."""
    total = blooms.total()
    return {key: blend.get(key, 0) + added * blooms[key] / total for key in {*blend, *blooms}} if added else blend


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
    count now and in its varieties' shares. A day not yet measured is added once a later forecast brings it: the count stops short of it while a
    forecast can still bring it, PAST_DAYS back, and passes over one older than that."""
    if not await has_hive(session, garden):
        raise HTTPException(404, "No hive placed.")
    await session.execute(insert(Hive).values(garden_id=garden.id, since=today).on_conflict_do_nothing())
    hive = await session.scalar(select(Hive).where(Hive.garden_id == garden.id).with_for_update())
    by_variety = await blooms_outdoors(session, garden)
    blooms = by_variety.total()
    days = await stored_days(session, garden, hive.since, today, measured_here(garden))
    lost = today - timedelta(days=PAST_DAYS)
    past: list[DayWeather] = []
    on = hive.since
    while on < today and (on in days or on < lost):
        past += [days[on]] if on in days else []
        on += timedelta(days=1)
    flown = [day for day in past if flying(day)]
    honey = min(HOLDS, hive.honey + made(blooms) * len(flown))
    hive.blend = blended(hive.blend, honey - hive.honey, by_variety)
    hive.honey = honey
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
        "blend": hive.blend,
        "variety": variety_out(variety_of(hive.blend, hive.honey)),
    }


def variety_out(variety: Variety) -> dict[str, str]:
    note = NOTES[variety]
    return {"key": variety, "name": note.name, "note": note.note, "source": note.source}


async def read_hive(session: AsyncSession, garden: Garden, now: datetime) -> dict[str, Any]:
    return hive_out(*await tended(session, garden, garden_today(garden.timezone, now)))


async def collect_honey(session: AsyncSession, garden: Garden, now: datetime) -> dict[str, Any]:
    """Takes out every whole jar to the larder, named for the blooms most of the honey in the hive came from. Nothing
    is paid for it, and honey left in the hive keeps its blend."""
    on = garden_today(garden.timezone, now)
    hive, blooms, today = await tended(session, garden, on)
    taken = math.floor(hive.honey)
    variety = variety_of(hive.blend, hive.honey)
    if taken:
        session.add(HoneyJar(garden_id=garden.id, variety=variety, jars=taken, collected_on=on))
        left = (hive.honey - taken) / hive.honey
        hive.blend = {key: amount * left for key, amount in hive.blend.items()}
    hive.honey -= taken
    hive.jars += taken
    logger.info("[collect_honey] garden=%s taken=%s variety=%s jars=%s left=%.2f", garden.id, taken, variety, hive.jars, hive.honey)
    return {**hive_out(hive, blooms, today), "taken": taken, "taken_variety": variety_out(variety) if taken else None}


async def read_honey(session: AsyncSession, garden: Garden) -> list[dict[str, Any]]:
    """The farm's honey in the larder, a line for each variety in the order it was first collected. Nothing goes off."""
    rows = await session.execute(
        select(HoneyJar.variety, func.sum(HoneyJar.jars), func.min(HoneyJar.collected_on), func.max(HoneyJar.collected_on))
        .where(HoneyJar.garden_id == garden.id)
        .group_by(HoneyJar.variety)
        .order_by(func.min(HoneyJar.collected_on), HoneyJar.variety)
    )
    return [
        {"variety": variety_out(Variety(variety)), "count": count, "first_collected": first, "last_collected": last}
        for variety, count, first, last in rows
    ]
