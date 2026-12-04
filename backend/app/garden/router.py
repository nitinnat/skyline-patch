import logging
from datetime import datetime
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.catalogue.schemas import Entry
from app.catalogue.service import catalogue
from app.deps import current_garden, get_http, get_now, get_session
from app.farm.service import reconcile_decorations
from app.garden.schemas import (
    AreaCreate,
    AreaOut,
    AreaPatch,
    GardenCreate,
    GardenOut,
    PlantCreate,
    PlantOut,
    PlantPatch,
    PotCreate,
    PotOut,
    PotPatch,
)
from app.models import Area, CareLog, Garden, LogAction, Plant, Pot
from app.profiles.service import get_or_create_profile, profile_for_entry
from app.weather.client import Place, search_places

logger = logging.getLogger(__name__)
router = APIRouter()

LIVE_PLANTS = selectinload(Pot.plants.and_(Plant.removed_at.is_(None))).selectinload(Plant.care_profile)
POTS = selectinload(Area.pots).options(LIVE_PLANTS)


async def get_area(
    area_id: int, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> Area:
    area = await session.scalar(select(Area).where(Area.id == area_id, Area.garden_id == garden.id).options(POTS))
    if area is None:
        raise HTTPException(404, "Area not found.")
    return area


async def get_pot(
    pot_id: int, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> Pot:
    pot = await session.scalar(
        select(Pot).join(Area).where(Pot.id == pot_id, Area.garden_id == garden.id).options(LIVE_PLANTS)
    )
    if pot is None:
        raise HTTPException(404, "Pot not found.")
    return pot


async def get_plant(
    plant_id: int, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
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


def require_inside(pot: Pot, area: Area) -> None:
    if not (0 <= pot.x < area.width_ft and 0 <= pot.y < area.depth_ft):
        raise HTTPException(422, "The pot must sit inside the area.")


async def commit_pot(session: AsyncSession) -> None:
    try:
        await session.commit()
    except IntegrityError:
        raise HTTPException(409, "That spot already has a pot.") from None


@router.get("/garden", response_model=GardenOut)
async def read_garden(garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)) -> Garden:
    tree = select(Garden).where(Garden.id == garden.id).options(selectinload(Garden.areas).options(POTS))
    return (await session.execute(tree)).scalar_one()


@router.post("/garden", response_model=GardenOut, status_code=201)
async def create_garden(body: GardenCreate, session: AsyncSession = Depends(get_session)) -> Garden:
    if await session.scalar(select(Garden.id)) is not None:
        raise HTTPException(409, "A garden already exists.")
    garden = Garden(**body.model_dump(), areas=[])
    session.add(garden)
    await session.commit()
    return garden


@router.get("/geocode")
async def geocode(q: str, http: httpx.AsyncClient = Depends(get_http)) -> list[Place]:
    try:
        return await search_places(q, http)
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("[geocode] place search failed with %s", type(exc).__name__)
        raise HTTPException(502, "Place search is unavailable.") from None


@router.post("/areas", response_model=AreaOut, status_code=201)
async def create_area(
    body: AreaCreate, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> Area:
    count = await session.scalar(select(func.count()).select_from(Area).where(Area.garden_id == garden.id))
    area = Area(garden_id=garden.id, sort_order=count, pots=[], **body.model_dump())
    session.add(area)
    await reconcile_decorations(session, garden)
    await session.commit()
    return area


@router.patch("/areas/{area_id}", response_model=AreaOut)
async def update_area(
    body: AreaPatch,
    area: Area = Depends(get_area),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> Area:
    for field, value in body.changes().items():
        setattr(area, field, value)
    if any(pot.x >= area.width_ft or pot.y >= area.depth_ft for pot in area.pots):
        raise HTTPException(409, "Move or remove the pots outside the new size first.")
    await reconcile_decorations(session, garden)
    await session.commit()
    return area


@router.delete("/areas/{area_id}", status_code=204)
async def delete_area(
    area: Area = Depends(get_area),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> None:
    await session.delete(area)
    await reconcile_decorations(session, garden)
    await session.commit()


@router.post("/areas/{area_id}/pots", response_model=PotOut, status_code=201)
async def create_pot(
    body: PotCreate,
    area: Area = Depends(get_area),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> Pot:
    pot = Pot(area_id=area.id, created_at=now, plants=[], **body.model_dump())
    require_inside(pot, area)
    session.add(pot)
    await commit_pot(session)
    return pot


@router.patch("/pots/{pot_id}", response_model=PotOut)
async def update_pot(
    body: PotPatch,
    pot: Pot = Depends(get_pot),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> Pot:
    area = await session.get_one(Area, pot.area_id)
    changes = body.changes()
    moved = changes.get("sheltered", pot.sheltered) != pot.sheltered
    for field, value in changes.items():
        setattr(pot, field, value)
    require_inside(pot, area)
    if moved:
        # The watering rules rebuild the days a pot spent inside from these rows: one for each change of the flag.
        action = LogAction.sheltered if pot.sheltered else LogAction.unsheltered
        session.add(CareLog(garden_id=area.garden_id, pot_id=pot.id, action=action, created_at=now))
        logger.info("[shelter] pot=%s action=%s", pot.id, action)
    await commit_pot(session)
    return pot


@router.delete("/pots/{pot_id}", status_code=204)
async def delete_pot(pot: Pot = Depends(get_pot), session: AsyncSession = Depends(get_session)) -> None:
    await session.delete(pot)
    await session.commit()


def catalogue_entry(key: str) -> Entry:
    entry = catalogue().by_key.get(key)
    if entry is None:
        raise HTTPException(422, "That plant is not in the catalogue.")
    return entry


@router.post("/pots/{pot_id}/plants", response_model=PlantOut, status_code=201)
async def create_plant(
    body: PlantCreate, pot: Pot = Depends(get_pot), session: AsyncSession = Depends(get_session)
) -> Plant:
    if body.catalogue_key is None:
        name, profile = body.name, await get_or_create_profile(session, body.name)
    else:
        entry = catalogue_entry(body.catalogue_key)
        name, profile = entry.name, await profile_for_entry(session, entry)
    plant = Plant(pot_id=pot.id, care_profile=profile, name=name, variety=body.variety, stage=body.stage)
    session.add(plant)
    await session.commit()
    return plant


@router.patch("/plants/{plant_id}", response_model=PlantOut)
async def update_plant(
    body: PlantPatch,
    plant: Plant = Depends(get_plant),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> Plant:
    changes = body.changes()
    if changes.get("stage", plant.stage) != plant.stage:
        session.add(
            CareLog(
                garden_id=garden.id,
                pot_id=plant.pot_id,
                plant_id=plant.id,
                action=LogAction.stage_changed,
                note=changes["stage"].value,
                created_at=now,
            )
        )
        logger.info("[stage] plant=%s stage=%s", plant.id, changes["stage"])
    for field, value in changes.items():
        setattr(plant, field, value)
    await session.commit()
    return plant


@router.delete("/plants/{plant_id}", status_code=204)
async def remove_plant(
    reason: Literal["died", "removed"],
    plant: Plant = Depends(get_plant),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> None:
    plant.removed_at = now
    plant.removed_reason = reason
    await session.commit()
