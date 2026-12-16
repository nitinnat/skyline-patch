"""Planting straight onto the farm. A tile in a yard plants in that yard's area; any other grass he owns plants in the
open ground, an area of its own made the first time, whose pots stand at their farm tiles. Every writer here locks
the areas, then the pot, then the garden row, the order `garden.service` keeps."""

import logging
from collections.abc import Iterable
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.beds.service import keep_bed_pot
from app.beds.store import bed_areas
from app.catalogue import Entry
from app.catalogue.lookup import OnlinePlant
from app.farm.layout import FarmLayout
from app.farm.service import (
    decoration_tiles,
    footprint_on_farm,
    ground_pot_tiles,
    landscape_plants,
    load_layout,
    lock_farm,
    nearest_ground,
    on_ground,
)
from app.garden.footprints import Footprint, place_all
from app.garden.schemas import PlantCreate
from app.garden.service import Propagated, lock_area, lock_pot, new_plant, require_free
from app.models import Area, AreaKind, Garden, Pot, PotSize, Sun

logger = logging.getLogger(__name__)

GROUND_LOCK = 3
GROUND_NAME = "Garden"
OUTDOORS = (AreaKind.balcony, AreaKind.bed, AreaKind.ground)
CHANGED = "The garden changed while you chose. Try again."


def yard_at(layout: FarmLayout, x: int, y: int) -> int | None:
    tile = Footprint(x, y, 1, 1)
    return next(
        (area_id for area_id, yard in layout.yards.items() if Footprint(yard.x, yard.y, yard.w, yard.h).overlaps(tile)),
        None,
    )


async def ground_area(session: AsyncSession, garden: Garden) -> Area:
    """Made once: first plantings that race wait on the advisory lock, and the second finds the first's area."""
    await session.execute(select(func.pg_advisory_xact_lock(GROUND_LOCK, garden.id)))
    area = await session.scalar(
        select(Area).where(Area.garden_id == garden.id, Area.kind == AreaKind.ground, Area.removed_at.is_(None))
    )
    if area is None:
        count = await session.scalar(select(func.count()).select_from(Area).where(Area.garden_id == garden.id))
        area = Area(
            garden_id=garden.id, name=GROUND_NAME, width_ft=1, depth_ft=1, sun=Sun.S, rain_reaches=True,
            sort_order=count, kind=AreaKind.ground, pots=[],
        )
        session.add(area)
        await session.flush()
        logger.info("[ground_area] garden=%s area=%s", garden.id, area.id)
    return area


async def require_ground(
    session: AsyncSession, garden: Garden, layout: FarmLayout, spot: Footprint, others: Iterable[Footprint]
) -> None:
    """Open grass no decoration, planting or other pot stands on, off the doors, the spawn and the stakes."""
    taken = await decoration_tiles(session, garden) | await landscape_plants(session, garden)
    taken |= {tile for other in others for tile in other.tiles()}
    if not on_ground(layout, spot, taken):
        raise HTTPException(409, "Nothing can be planted there.")


async def require_ground_move(
    session: AsyncSession, garden: Garden, spot: Footprint, others: Iterable[Footprint]
) -> None:
    """A pot on the open ground moved or resized, after its area and pot locks."""
    await lock_farm(session, garden)
    await require_ground(session, garden, await load_layout(session, garden), spot, others)


async def plant_at(
    session: AsyncSession,
    garden: Garden,
    x: int,
    y: int,
    size: PotSize,
    body: PlantCreate,
    source: Entry | OnlinePlant | str | Propagated,
    now: datetime,
) -> Pot:
    yard_id = yard_at(await load_layout(session, garden), x, y)
    area = await ground_area(session, garden) if yard_id is None else await session.get_one(Area, yard_id)
    taken = (await lock_area(session, area)).values()
    await lock_farm(session, garden)
    layout = await load_layout(session, garden)
    if yard_at(layout, x, y) != yard_id:
        raise HTTPException(409, CHANGED)
    if yard_id is None:
        spot = Footprint(x, y, 1, 1)
        await require_ground(session, garden, layout, spot, taken)
    else:
        yard = layout.yards[yard_id]
        spot = Footprint(x - yard.x, y - yard.y, 1, 1)
        require_free(spot, area, taken)
    pot = Pot(area_id=area.id, x=spot.x, y=spot.y, w=1, h=1, size=size, created_at=now, plants=[])
    pot.plants.append(await new_plant(session, body, source, now))
    session.add(pot)
    logger.info("[plant_at] garden=%s area=%s kind=%s tile=%s,%s", garden.id, area.id, area.kind, x, y)
    return pot


async def move_to_area(session: AsyncSession, garden: Garden, pot: Pot, area_id: int) -> Pot:
    """Into a yard the pot takes its first free cells; onto the open ground, the free grass nearest where it stood."""
    await keep_bed_pot(session, pot)
    target = await session.scalar(
        select(Area).where(Area.id == area_id, Area.garden_id == garden.id, Area.removed_at.is_(None))
    )
    if target is None:
        raise HTTPException(404, "Area not found.")
    source = await session.get_one(Area, pot.area_id)
    if target.id == source.id:
        return pot
    beds = set(await session.scalars(bed_areas()))
    if {source.kind, target.kind} - set(OUTDOORS) or target.id in beds:
        raise HTTPException(422, "A pot moves between the yards and the open ground.")
    first, second = sorted([source, target], key=lambda area: area.id)
    locked = {first.id: await lock_area(session, first), second.id: await lock_area(session, second)}
    await lock_pot(session, pot.id)
    await lock_farm(session, garden)
    layout = await load_layout(session, garden)
    origin = footprint_on_farm(layout, pot, source.kind)
    if target.kind is AreaKind.ground:
        taken = (
            await decoration_tiles(session, garden)
            | await landscape_plants(session, garden)
            | await ground_pot_tiles(session, garden, pot.id)
        )
        spot = nearest_ground(layout, origin, taken)
    else:
        spots = place_all(target.width_ft, target.depth_ft, list(locked[target.id].values()), [(pot.w, pot.h)])
        spot = spots[0] if spots else None
    if not spot:
        raise HTTPException(409, f"There is no room for it in {target.name}.")
    pot.area_id, pot.x, pot.y = target.id, spot.x, spot.y
    logger.info("[move_to_area] pot=%s from=%s to=%s at=%s,%s", pot.id, source.id, target.id, spot.x, spot.y)
    return pot
