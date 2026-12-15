from fastapi import Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.deps import current_garden, get_session
from app.ids import RowId
from app.models import Area, Garden, Plant, Pot

LIVE_PLANTS = selectinload(Pot.plants.and_(Plant.removed_at.is_(None))).selectinload(Plant.care_profile)
POTS = selectinload(Area.pots.and_(Pot.removed_at.is_(None))).options(LIVE_PLANTS)


async def get_area(
    area_id: RowId, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> Area:
    area = await session.scalar(
        select(Area).where(Area.id == area_id, Area.garden_id == garden.id, Area.removed_at.is_(None)).options(POTS)
    )
    if area is None:
        raise HTTPException(404, "Area not found.")
    return area


async def get_pot(
    pot_id: RowId, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> Pot:
    pot = await session.scalar(
        select(Pot)
        .join(Area)
        .where(Pot.id == pot_id, Pot.removed_at.is_(None), Area.garden_id == garden.id)
        .options(LIVE_PLANTS)
    )
    if pot is None:
        raise HTTPException(404, "Pot not found.")
    return pot


async def get_plant(
    plant_id: RowId, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> Plant:
    plant = await session.scalar(
        select(Plant)
        .join(Pot)
        .join(Area)
        .where(Plant.id == plant_id, Plant.removed_at.is_(None), Area.garden_id == garden.id)
        .options(selectinload(Plant.care_profile))
    )
    if plant is None:
        raise HTTPException(404, "Plant not found.")
    return plant
