import logging
from collections.abc import Iterable
from datetime import datetime
from itertools import islice
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.catalogue import Entry, get, match_scientific_name
from app.catalogue.lookup import OnlinePlant, look_up
from app.deps import current_garden, get_http, get_now, get_session
from app.farm.service import reconcile_decorations
from app.garden.footprints import Footprint, place_all
from app.garden.schemas import (
    AreaCreate,
    AreaOut,
    AreaPatch,
    GardenCreate,
    GardenOut,
    GardenPatch,
    PlantCreate,
    PlantOut,
    PlantPatch,
    PlantingsCreate,
    PotCreate,
    PotOut,
    PotPatch,
)
from app.models import Area, CareLog, Garden, LogAction, Plant, Pot, Quest, QuestStatus
from app.profiles.service import get_or_create_profile
from app.weather.client import Place, search_places
from app.weather.service import forget_forecast

logger = logging.getLogger(__name__)
router = APIRouter()

REMOVED_WITH_POT = "Removed with its pot"
LIVE_PLANTS = selectinload(Pot.plants.and_(Plant.removed_at.is_(None))).selectinload(Plant.care_profile)
POTS = selectinload(Area.pots.and_(Pot.removed_at.is_(None))).options(LIVE_PLANTS)


async def get_area(
    area_id: int, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> Area:
    area = await session.scalar(
        select(Area).where(Area.id == area_id, Area.garden_id == garden.id, Area.removed_at.is_(None)).options(POTS)
    )
    if area is None:
        raise HTTPException(404, "Area not found.")
    return area


async def get_pot(
    pot_id: int, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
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


async def lock_area(session: AsyncSession, area: Area) -> dict[int, Footprint]:
    """Pots in one area are placed one request at a time: the area's row stays locked until the commit, and the
    footprints are read after the lock, so two requests never both find the same cells free."""
    await session.execute(
        select(Area)
        .where(Area.id == area.id)
        .with_for_update(key_share=True)
        .options(POTS)
        .execution_options(populate_existing=True)
    )
    rows = await session.execute(
        select(Pot.id, Pot.x, Pot.y, Pot.w, Pot.h).where(Pot.area_id == area.id, Pot.removed_at.is_(None))
    )
    return {pot_id: Footprint(x, y, w, h) for pot_id, x, y, w, h in rows}


def require_free(spot: Footprint, area: Area, taken: Iterable[Footprint]) -> None:
    if not spot.inside(area.width_ft, area.depth_ft):
        raise HTTPException(409, "The pot must sit inside the area.")
    if any(spot.overlaps(other) for other in taken):
        raise HTTPException(409, "That spot already has a pot.")


async def commit_pot(session: AsyncSession) -> None:
    try:
        await session.commit()
    except IntegrityError:
        raise HTTPException(409, "That spot already has a pot.") from None


def catalogue_entry(key: str) -> Entry:
    entry = get(key)
    if entry is None:
        raise HTTPException(422, "That plant is not in the catalogue.")
    return entry


async def remove_pots(session: AsyncSession, pots: list[Pot], now: datetime) -> None:
    plants = [plant for pot in pots for plant in pot.plants]
    for removed in (*pots, *plants):
        removed.removed_at = now
    for plant in plants:
        plant.removed_reason = REMOVED_WITH_POT
    expired = await session.execute(
        update(Quest)
        .where(Quest.pot_id.in_([pot.id for pot in pots]), Quest.status == QuestStatus.open)
        .values(status=QuestStatus.expired)
    )
    logger.info(
        "[remove_pots] pots=%s plants=%s expired=%s",
        [pot.id for pot in pots], [plant.id for plant in plants], expired.rowcount,
    )


async def garden_tree(session: AsyncSession, garden: Garden) -> Garden:
    areas = selectinload(Garden.areas.and_(Area.removed_at.is_(None))).options(POTS)
    return (await session.execute(select(Garden).where(Garden.id == garden.id).options(areas))).scalar_one()


@router.get("/garden", response_model=GardenOut)
async def read_garden(garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)) -> Garden:
    return await garden_tree(session, garden)


@router.patch("/garden", response_model=GardenOut)
async def update_garden(
    body: GardenPatch,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> Garden:
    place = (garden.latitude, garden.longitude, garden.timezone)
    changes = body.changes()
    for field, value in changes.items():
        setattr(garden, field, value)
    if (garden.latitude, garden.longitude) != place[:2] and "place_name" not in changes:
        garden.place_name = None
    if (garden.latitude, garden.longitude, garden.timezone) != place:
        await forget_forecast(session, garden, now, place[2])
    await session.commit()
    return await garden_tree(session, garden)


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
    footprints = await lock_area(session, area)
    for field, value in body.changes().items():
        setattr(area, field, value)
    if not all(footprint.inside(area.width_ft, area.depth_ft) for footprint in footprints.values()):
        raise HTTPException(409, "Move or remove the pots outside the new size first.")
    await reconcile_decorations(session, garden)
    await session.commit()
    return area


@router.delete("/areas/{area_id}", status_code=204)
async def delete_area(
    area: Area = Depends(get_area),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> None:
    area.removed_at = now
    logger.info("[remove_area] area=%s", area.id)
    await remove_pots(session, area.pots, now)
    await reconcile_decorations(session, garden)
    await session.commit()


@router.post("/areas/{area_id}/pots", response_model=PotOut, status_code=201)
async def create_pot(
    body: PotCreate,
    area: Area = Depends(get_area),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> Pot:
    taken = await lock_area(session, area)
    pot = Pot(area_id=area.id, created_at=now, plants=[], **body.model_dump())
    require_free(Footprint(pot.x, pot.y, pot.w, pot.h), area, taken.values())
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
    others = await lock_area(session, area)
    others.pop(pot.id)
    changes = body.changes()
    moved = changes.get("sheltered", pot.sheltered) != pot.sheltered
    for field, value in changes.items():
        setattr(pot, field, value)
    require_free(Footprint(pot.x, pot.y, pot.w, pot.h), area, others.values())
    if moved:
        # The watering rules rebuild the days a pot spent inside from these rows: one for each change of the flag.
        action = LogAction.sheltered if pot.sheltered else LogAction.unsheltered
        session.add(CareLog(garden_id=area.garden_id, pot_id=pot.id, action=action, created_at=now))
        logger.info("[shelter] pot=%s action=%s", pot.id, action)
    await commit_pot(session)
    return pot


@router.post("/areas/{area_id}/plantings", response_model=list[PotOut], status_code=201)
async def create_plantings(
    body: PlantingsCreate,
    area: Area = Depends(get_area),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> list[Pot]:
    entries = [catalogue_entry(item.catalogue_key) for item in body.items]
    taken = await lock_area(session, area)
    sizes = [(item.w, item.h) for item in body.items for _ in range(item.count)]
    spots = place_all(area.width_ft, area.depth_ft, list(taken.values()), sizes)
    if spots is None:
        raise HTTPException(409, "There is not room for all of these.")
    free = iter(spots)
    pots = []
    for entry, item in zip(entries, body.items):
        profile = await get_or_create_profile(session, entry)
        for spot in islice(free, item.count):
            plant = Plant(care_profile=profile, name=entry.name, stage=item.stage)
            pots.append(
                Pot(area_id=area.id, x=spot.x, y=spot.y, w=spot.w, h=spot.h, size=item.size, created_at=now,
                    plants=[plant])
            )
    session.add_all(pots)
    await commit_pot(session)
    logger.info("[plantings] area=%s pots=%s", area.id, [(pot.id, pot.x, pot.y, pot.w, pot.h) for pot in pots])
    return pots


@router.delete("/pots/{pot_id}", status_code=204)
async def delete_pot(
    pot: Pot = Depends(get_pot), session: AsyncSession = Depends(get_session), now: datetime = Depends(get_now)
) -> None:
    await remove_pots(session, [pot], now)
    await session.commit()


async def plant_source(body: PlantCreate, http: httpx.AsyncClient) -> Entry | OnlinePlant | str:
    if body.catalogue_key is not None:
        return catalogue_entry(body.catalogue_key)
    if body.scientific_name is None:
        return body.name
    entry = match_scientific_name(body.scientific_name, body.common_name)
    if entry is not None:
        return entry
    plant = await look_up(body.scientific_name, body.common_name, http)
    logger.info(
        "[create_plant] online pick inat_id=%s species=%s matched=%s notes=%s",
        body.inat_id, plant.scientific_name, plant.estimate.matched, plant.notes is not None,
    )
    return plant


@router.post("/pots/{pot_id}/plants", response_model=PlantOut, status_code=201)
async def create_plant(
    body: PlantCreate,
    pot: Pot = Depends(get_pot),
    session: AsyncSession = Depends(get_session),
    http: httpx.AsyncClient = Depends(get_http),
) -> Plant:
    source = await plant_source(body, http)
    name = source if isinstance(source, str) else source.name
    profile = await get_or_create_profile(session, source)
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
