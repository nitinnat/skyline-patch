import logging
from datetime import date, timedelta
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.farm.catalogue import CANDLES
from app.farm.service import lock_farm
from app.hive.models import Hive
from app.models import Garden, OwnedDecoration
from app.workshop.models import Candle

logger = logging.getLogger(__name__)

# Utah State University Extension, "Processing and Using Beeswax": "a beekeeper can usually harvest about 1-2 pounds of
# wax for every 100 pounds of honey harvested", and a poured candle should "cure for at least 24 hours". The farm takes
# the middle of that range and counts each of its honey jars as a pound.
WAX_PER_POUND = 0.015
WAX_SOURCE = "https://extension.usu.edu/beekeeping/research/processing-and-using-beeswax"
CURE_DAYS = 1
OUNCES = 16
# The farm's own measure: one candle is poured from two ounces of wax.
CANDLE_OZ = 2


def candle_out(candle: Candle, today: date) -> dict[str, Any]:
    return {"id": candle.id, "poured_on": candle.poured_on, "ready_on": candle.ready_on,
            "ready": today >= candle.ready_on, "decoration_id": candle.decoration_id}


async def wax_left(session: AsyncSession, garden: Garden) -> tuple[int, float]:
    """The jars of honey he has collected, and the ounces of their wax not yet poured. Nothing is lost if he never
    pours it."""
    jars = await session.scalar(select(Hive.jars).where(Hive.garden_id == garden.id)) or 0
    poured = await session.scalar(select(func.count(Candle.id)).where(Candle.garden_id == garden.id))
    return jars, round(jars * WAX_PER_POUND * OUNCES - poured * CANDLE_OZ, 2)


async def candles_view(session: AsyncSession, garden: Garden, today: date) -> dict[str, Any]:
    jars, wax = await wax_left(session, garden)
    candles = await session.scalars(select(Candle).where(Candle.garden_id == garden.id).order_by(Candle.id))
    return {"jars": jars, "wax_oz": wax, "candle_oz": CANDLE_OZ, "wax_per_pound": WAX_PER_POUND,
            "candles": [candle_out(candle, today) for candle in candles], "source": WAX_SOURCE}


async def pour(session: AsyncSession, garden: Garden, today: date) -> dict[str, Any]:
    await lock_farm(session, garden)
    jars, wax = await wax_left(session, garden)
    if wax < CANDLE_OZ:
        raise HTTPException(409, "Not enough wax for a candle yet.")
    candle = Candle(garden_id=garden.id, poured_on=today, ready_on=today + timedelta(days=CURE_DAYS))
    session.add(candle)
    await session.flush()
    logger.info("[pour] garden=%s candle=%s jars=%s wax_left=%.2f", garden.id, candle.id, jars, wax - CANDLE_OZ)
    return candle_out(candle, today)


async def set_out(session: AsyncSession, garden: Garden, candle_id: int, today: date) -> dict[str, Any]:
    await lock_farm(session, garden)
    candle = await session.scalar(select(Candle).where(Candle.id == candle_id, Candle.garden_id == garden.id))
    if candle is None:
        raise HTTPException(404, "No such candle.")
    if today < candle.ready_on:
        raise HTTPException(409, "The candle is still curing.")
    if candle.decoration_id is not None:
        raise HTTPException(409, "That candle is already out.")
    decoration = OwnedDecoration(garden_id=garden.id, item_key=CANDLES.key)
    session.add(decoration)
    await session.flush()
    candle.decoration_id = decoration.id
    logger.info("[set_out] garden=%s candle=%s decoration=%s", garden.id, candle.id, decoration.id)
    return candle_out(candle, today)
