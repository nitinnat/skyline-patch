import logging
from datetime import datetime
from typing import Any

from fastapi import HTTPException
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.beds.models import BedPlanting
from app.beds.schemas import PlantingIn
from app.beds.spacing import Spacing, crop, spacing
from app.beds.store import Bed, bed_areas, bed_out, live_plantings, load_beds
from app.catalogue import Entry
from app.clock import garden_today
from app.farm.catalogue import ITEMS
from app.farm.service import decoration_tiles, fits, ground_pot_tiles, landscape_plants, load_layout, lock_farm
from app.garden.footprints import Footprint
from app.garden.service import lock_pot
from app.models import Area, AreaKind, Garden, Plant, Pot
from app.profiles.service import get_or_create_profile
from app.trials.models import TrialBed

logger = logging.getLogger(__name__)

TRIAL_ONLY = "This is the farm's trial bed, for trial plants only."


async def get_bed(session: AsyncSession, garden: Garden, decoration_id: int) -> Bed:
    bed = next((bed for bed in await load_beds(session, garden) if bed.decoration.id == decoration_id), None)
    if bed is None:
        raise HTTPException(404, "Bed not found.")
    return bed


def bed_crop(key: str | None) -> Entry:
    entry = crop(key) if key else None
    if entry is None:
        raise HTTPException(422, "That plant is not grown in a vegetable bed.")
    return entry


async def claim_bed(
    session: AsyncSession, garden: Garden, decoration_id: int, entry: Entry, spot: Footprint, trial: bool
) -> tuple[Bed, Spacing]:
    """The bed and the crop's spacing, once `spot` is whole blocks of squares inside it and the bed is a trial bed
    exactly when `trial` says. Plantings on one bed queue on its pot, so two never take the same square. A resize
    takes that lock too, and so do putting the bed away and turning it to trials or back, so the bed is read again
    under it."""
    rule = spacing(entry)
    if spot.w % rule.span or spot.h % rule.span:
        raise HTTPException(409, f"Each {entry.name} needs a block of {rule.span} x {rule.span} squares.")
    bed = await get_bed(session, garden, decoration_id)
    await lock_pot(session, bed.pot_id)
    await session.refresh(bed.area)
    await session.refresh(bed.decoration)
    if bed.footprint is None:
        raise HTTPException(409, "Put the bed on the farm before planting in it.")
    if not spot.inside(bed.area.width_ft, bed.area.depth_ft):
        raise HTTPException(409, "Those squares are outside the bed.")
    tried = await session.get(TrialBed, decoration_id, populate_existing=True) is not None
    if tried is not trial:
        raise HTTPException(409, TRIAL_ONLY if tried else "Only a trial bed takes trial plantings.")
    return bed, rule


async def claim_squares(
    session: AsyncSession, garden: Garden, decoration_id: int, entry: Entry, spot: Footprint
) -> tuple[Bed, list[BedPlanting], Spacing]:
    """The bed's live plantings and the crop's spacing, once `spot` is whole blocks of free squares inside it."""
    bed, rule = await claim_bed(session, garden, decoration_id, entry, spot, trial=False)
    planted = [planting for planting, _ in await live_plantings(session, [bed.pot_id])]
    if any(spot.overlaps(Footprint(p.x, p.y, p.w, p.h)) for p in planted):
        raise HTTPException(409, "Some of those squares are already planted.")
    return bed, planted, rule


async def plant_squares(
    session: AsyncSession, garden: Garden, decoration_id: int, body: PlantingIn, now: datetime
) -> dict[str, Any]:
    """One planting of one crop over a block of squares, as many plants as square foot spacing puts there."""
    entry = bed_crop(body.catalogue_key)
    if body.on > garden_today(garden.timezone, now):
        raise HTTPException(422, "Pick today or a day before.")
    spot = Footprint(body.x, body.y, body.w, body.h)
    bed, planted, rule = await claim_squares(session, garden, decoration_id, entry, spot)
    profile = await get_or_create_profile(session, entry)
    plant = Plant(pot_id=bed.pot_id, care_profile=profile, name=entry.name, stage=body.stage, created_at=now)
    session.add(plant)
    await session.flush()
    started = {"sown_on" if body.start == "sow" else "planted_out_on": body.on}
    planting = BedPlanting(
        plant_id=plant.id, x=body.x, y=body.y, w=body.w, h=body.h, count=rule.count(body.w, body.h), **started
    )
    session.add(planting)
    await session.commit()
    logger.info(
        "[plant_bed] bed=%s pot=%s plant=%s crop=%s squares=%sx%s at=%s,%s count=%s %s=%s",
        decoration_id, bed.pot_id, plant.id, entry.key, body.w, body.h, body.x, body.y, planting.count,
        body.start, body.on,
    )
    return bed_out(bed, [*planted, planting])


async def fit_bed(session: AsyncSession, garden: Garden, area: Area) -> bool:
    """Whether `area` is a bed's. A bed is resized through its area, in Setup or from the bed itself: it stays a bed
    no bigger than the size bought, keeps its plantings, and still fits where it stands on the farm. Its pot covers
    it all."""
    bed = next((bed for bed in await load_beds(session, garden) if bed.area.id == area.id), None)
    if bed is None:
        return False
    if area.kind is not AreaKind.bed:
        raise HTTPException(422, "A vegetable bed stays a bed.")
    bought = ITEMS[bed.decoration.item_key]
    if area.width_ft > bought.w or area.depth_ft > bought.h:
        raise HTTPException(409, f"This bed can be at most {bought.w} x {bought.h} ft.")
    # The pot before its plantings are read: a planting under way holds it, and is seen once it has committed.
    await lock_pot(session, bed.pot_id)
    planted = [planting for planting, _ in await live_plantings(session, [bed.pot_id])]
    if not all(Footprint(p.x, p.y, p.w, p.h).inside(area.width_ft, area.depth_ft) for p in planted):
        raise HTTPException(409, "Clear the plantings outside the new size first.")
    resized = Bed(bed.decoration, bed.pot_id, area)
    if resized.footprint is not None:
        await lock_farm(session, garden)
        taken = (
            await decoration_tiles(session, garden, bed.decoration.id)
            | await landscape_plants(session, garden)
            | await ground_pot_tiles(session, garden)
        )
        x, y, turns = bed.decoration.x, bed.decoration.y, bed.decoration.turns
        if not fits(await load_layout(session, garden), resized.item, x, y, turns, taken):
            raise HTTPException(409, "There is no room for the bed to grow where it stands.")
    await session.execute(update(Pot).where(Pot.id == bed.pot_id).values(w=area.width_ft, h=area.depth_ft))
    logger.info("[fit_bed] bed=%s area=%s size=%sx%s", bed.decoration.id, area.id, area.width_ft, area.depth_ft)
    return True


async def keep_bed(session: AsyncSession, area: Area) -> None:
    """A bed is bought, like a decoration, so it is kept: put away in the shed rather than removed."""
    if await session.scalar(bed_areas().where(Pot.area_id == area.id)) is not None:
        raise HTTPException(409, "This is a vegetable bed. Put it away from Arrange instead.")


async def keep_bed_pot(session: AsyncSession, pot: Pot) -> None:
    """A bed's one pot is the bed: its plantings live in it, and it is sized with the bed's area and nowhere else.
    Its shelter flag, the frost cover, is the one thing set on the pot itself."""
    if await session.scalar(bed_areas().where(Pot.id == pot.id)) is not None:
        raise HTTPException(409, "This pot is the whole vegetable bed. Resize the bed, or put it away from Arrange.")
