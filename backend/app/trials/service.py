import logging
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.beds.service import claim_bed, get_bed
from app.beds.spacing import spacing
from app.beds.store import Bed, live_plantings
from app.catalogue import Entry, get, search
from app.clock import garden_today
from app.garden.footprints import Footprint
from app.garden.service import lock_pot
from app.models import Garden
from app.trials.models import TrialBed, TrialPlanting
from app.trials.schemas import TrialPlantingIn

logger = logging.getLogger(__name__)

# What a trial bed offers before any search: crops a gardener often wonders about trying, warm and cool.
TRY_FIRST = (
    "okra", "watermelon", "sweet-potato", "brinjal", "chilli", "muskmelon", "tomatillo", "artichoke", "celery",
    "cauliflower", "kale", "fenugreek",
)
FOUND = 12


def trial_plant(key: str) -> Entry:
    """Any catalogue plant with growing times to grow it on."""
    entry = get(key)
    if entry is None or entry.growth is None:
        raise HTTPException(422, "The catalogue has no growing times for that plant.")
    return entry


def trial_plants(q: str) -> list[Entry]:
    found = search(q, 4 * FOUND, seeds=True) if q.strip() else [entry for key in TRY_FIRST if (entry := get(key))]
    return [entry for entry in found if entry.growth][:FOUND]


async def locked_bed(session: AsyncSession, garden: Garden, decoration_id: int) -> Bed:
    bed = await get_bed(session, garden, decoration_id)
    await lock_pot(session, bed.pot_id)
    return bed


async def has_trials(session: AsyncSession, decoration_id: int) -> bool:
    tried = select(TrialPlanting.id).where(TrialPlanting.decoration_id == decoration_id).limit(1)
    return await session.scalar(tried) is not None


async def start_trials(session: AsyncSession, garden: Garden, decoration_id: int) -> None:
    """An empty bed given over to the farm's trials."""
    bed = await locked_bed(session, garden, decoration_id)
    if await session.get(TrialBed, decoration_id) is not None:
        raise HTTPException(409, "This bed is already the farm's trial bed.")
    if await live_plantings(session, [bed.pot_id]):
        raise HTTPException(409, "Clear the bed's plantings first: a trial bed holds trial plants only.")
    session.add(TrialBed(decoration_id=decoration_id))
    await session.commit()
    logger.info("[start_trials] garden=%s bed=%s", garden.id, decoration_id)


async def end_trials(session: AsyncSession, garden: Garden, decoration_id: int) -> None:
    """A trial bed with nothing on trial back to a vegetable bed."""
    await locked_bed(session, garden, decoration_id)
    trial = await session.get(TrialBed, decoration_id)
    if trial is None:
        raise HTTPException(409, "This bed is not a trial bed.")
    if await has_trials(session, decoration_id):
        raise HTTPException(409, "Clear its trials first.")
    await session.delete(trial)
    await session.commit()
    logger.info("[end_trials] garden=%s bed=%s", garden.id, decoration_id)


async def sow_trial(
    session: AsyncSession, garden: Garden, decoration_id: int, body: TrialPlantingIn, now: datetime
) -> None:
    """A trial of one catalogue plant over a block of free squares, going in today."""
    entry = trial_plant(body.catalogue_key)
    spot = Footprint(body.x, body.y, body.w, body.h)
    await claim_bed(session, garden, decoration_id, entry, spot, trial=True)
    tried = await session.scalars(select(TrialPlanting).where(TrialPlanting.decoration_id == decoration_id))
    if any(spot.overlaps(Footprint(p.x, p.y, p.w, p.h)) for p in tried):
        raise HTTPException(409, "Some of those squares are already on trial.")
    today = garden_today(garden.timezone, now)
    planting = TrialPlanting(
        decoration_id=decoration_id, catalogue_key=entry.key, x=body.x, y=body.y, w=body.w, h=body.h,
        count=spacing(entry).count(body.w, body.h), **{"sown_on" if body.start == "sow" else "planted_out_on": today},
    )
    session.add(planting)
    await session.commit()
    logger.info(
        "[sow_trial] garden=%s bed=%s trial=%s plant=%s squares=%sx%s at=%s,%s count=%s %s=%s",
        garden.id, decoration_id, planting.id, entry.key, body.w, body.h, body.x, body.y, planting.count, body.start,
        today,
    )


async def clear_trial(session: AsyncSession, garden: Garden, decoration_id: int, trial_id: int) -> None:
    await locked_bed(session, garden, decoration_id)
    cleared = await session.scalar(
        delete(TrialPlanting)
        .where(TrialPlanting.id == trial_id, TrialPlanting.decoration_id == decoration_id)
        .returning(TrialPlanting.catalogue_key)
    )
    if cleared is None:
        raise HTTPException(404, "Trial not found.")
    await session.commit()
    logger.info("[clear_trial] garden=%s bed=%s trial=%s plant=%s", garden.id, decoration_id, trial_id, cleared)
