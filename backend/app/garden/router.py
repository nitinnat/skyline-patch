import logging
from datetime import datetime
from itertools import islice
from typing import Annotated, Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.beds.service import fit_bed, keep_bed, keep_bed_pot
from app.deps import current_garden, get_http, get_now, get_session
from app.farm.ground import move_to_area, require_ground_move
from app.farm.service import reconcile_decorations
from app.garden.deps import get_area, get_plant, get_pot
from app.garden.footprints import Footprint, place_all
from app.garden.growth import grows
from app.ids import RowId
from app.journal.service import celebrated_by, stories
from app.quests.actions import add_log
from app.garden.schemas import (
    AreaCreate,
    AreaOut,
    AreaPatch,
    GardenCreate,
    GardenOut,
    GardenPatch,
    PlantChanged,
    PlantCreate,
    PlantOut,
    PlantPatch,
    PlantingsCreate,
    PotCreate,
    PotOut,
    PotArea,
    PotPatch,
    ROOM_RULE,
    in_its_room,
)
from app.garden.service import (
    catalogue_entry,
    commit_pot,
    garden_tree,
    lock_area,
    lock_pot,
    new_plant,
    plant_source,
    remove_plant,
    remove_pots,
    require_free,
)
from app.models import Area, AreaKind, CareLog, Garden, LogAction, Plant, Pot
from app.outside import OPEN_METEO, Lookups, SearchText
from app.profiles.service import get_or_create_profile
from app.towns.lookup import PLACEHOLDER, Town, get_towns, nearest_town
from app.weather.client import Place, search_places
from app.weather.service import forget_forecast, lock_weather

logger = logging.getLogger(__name__)
router = APIRouter()
PLACES = Lookups[list[Place]](OPEN_METEO)


@router.get("/garden", response_model=GardenOut)
async def read_garden(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    towns: list[Town] = Depends(get_towns),
) -> Garden:
    if garden.place_name is None:
        garden.place_name = town_label(garden, towns)
        if garden.place_name is not None:
            await session.commit()
            logger.info("[read_garden] garden=%s named its place from the nearest town", garden.id)
    return await garden_tree(session, garden)


def town_label(garden: Garden, towns: list[Town]) -> str | None:
    if (garden.latitude, garden.longitude) == PLACEHOLDER:
        return None
    town = nearest_town(garden.latitude, garden.longitude, towns)
    return town.label if town else None


@router.patch("/garden", response_model=GardenOut)
async def update_garden(
    body: GardenPatch,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
    towns: list[Town] = Depends(get_towns),
) -> Garden:
    place = (garden.latitude, garden.longitude, garden.timezone)
    changes = body.changes()
    if changes.keys() & {"latitude", "longitude", "timezone"}:
        await lock_weather(session, garden)
    for field, value in changes.items():
        setattr(garden, field, value)
    if (garden.latitude, garden.longitude) != place[:2] and "place_name" not in changes:
        garden.place_name = town_label(garden, towns)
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
    try:
        await session.commit()
    except IntegrityError:
        raise HTTPException(409, "A garden already exists.") from None
    logger.info("[create_garden] garden=%s", garden.id)
    return garden


@router.get("/geocode")
async def geocode(
    q: SearchText, now: datetime = Depends(get_now), http: httpx.AsyncClient = Depends(get_http)
) -> list[Place]:
    if not q.strip():
        return []
    try:
        return await PLACES.answer(q.strip().casefold(), now, lambda: search_places(q.strip(), http))
    except (httpx.HTTPError, ValueError, TimeoutError) as exc:
        logger.warning("[geocode] place search failed with %s", type(exc).__name__)
        raise HTTPException(502, "Place search is unavailable.") from None


@router.get("/town")
def town(
    lat: Annotated[float, Query(ge=-90, le=90)],
    lon: Annotated[float, Query(ge=-180, le=180)],
    towns: list[Town] = Depends(get_towns),
) -> Town | None:
    return nearest_town(lat, lon, towns)


def require_yard(area: Area) -> None:
    if area.kind is AreaKind.ground:
        raise HTTPException(409, "Plant on the open ground from the farm itself.")


@router.post("/areas", response_model=AreaOut, status_code=201)
async def create_area(
    body: AreaCreate, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> Area:
    count = await session.scalar(select(func.count()).select_from(Area).where(Area.garden_id == garden.id))
    area = Area(garden_id=garden.id, sort_order=count, pots=[], **body.model_dump())
    session.add(area)
    await reconcile_decorations(session, garden)
    await session.commit()
    logger.info("[create_area] area=%s size=%sx%s", area.id, area.width_ft, area.depth_ft)
    return area


@router.patch("/areas/{area_id}", response_model=AreaOut)
async def update_area(
    body: AreaPatch,
    area: Area = Depends(get_area),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> Area:
    footprints = await lock_area(session, area)
    changes = body.changes()
    if area.kind is AreaKind.ground and changes.keys() - {"name", "sun", "rain_reaches"}:
        raise HTTPException(422, "The open ground has no size or kind to change.")
    for field, value in changes.items():
        setattr(area, field, value)
    if not in_its_room(area.kind, area.room):
        raise HTTPException(422, ROOM_RULE)
    inside = area.kind is AreaKind.ground or all(
        footprint.inside(area.width_ft, area.depth_ft) for footprint in footprints.values()
    )
    if not await fit_bed(session, garden, area) and not inside:
        raise HTTPException(409, "Move or remove the pots outside the new size first.")
    await reconcile_decorations(session, garden)
    await session.commit()
    logger.info("[update_area] area=%s changed=%s", area.id, sorted(changes))
    return area


@router.delete("/areas/{area_id}", status_code=204)
async def delete_area(
    area: Area = Depends(get_area),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> None:
    await lock_area(session, area)
    await keep_bed(session, area)
    area.removed_at = now
    logger.info("[remove_area] area=%s", area.id)
    await remove_pots(session, garden, Pot.area_id == area.id, now)
    await reconcile_decorations(session, garden)
    await session.commit()


@router.post("/areas/{area_id}/pots", response_model=PotOut, status_code=201)
async def create_pot(
    body: PotCreate,
    area: Area = Depends(get_area),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> Pot:
    """A pot made with its first plant is one write, so a failure leaves neither behind. The online lookup runs before
    the area lock; the plant's profile is written after it, as batch planting does."""
    require_yard(area)
    source = await plant_source(session, area.garden_id, body.plant, http, now) if body.plant else None
    taken = await lock_area(session, area)
    pot = Pot(area_id=area.id, created_at=now, plants=[], **body.model_dump(exclude={"plant"}))
    require_free(Footprint(pot.x, pot.y, pot.w, pot.h), area, taken.values())
    if body.plant:
        pot.plants.append(await new_plant(session, body.plant, source, now))
    session.add(pot)
    await commit_pot(session)
    logger.info("[create_pot] area=%s pot=%s plants=%s", area.id, pot.id, [plant.id for plant in pot.plants])
    return pot


@router.patch("/pots/{pot_id}", response_model=PotOut)
async def update_pot(
    body: PotPatch,
    pot: Pot = Depends(get_pot),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> Pot:
    changes = body.changes()
    # A bed is covered by hand through its pot's shelter flag; anything else would move or reshape the pot.
    if changes.keys() - {"sheltered"}:
        await keep_bed_pot(session, pot)
    area = await session.get_one(Area, pot.area_id)
    others = await lock_area(session, area)
    await lock_pot(session, pot.id)
    del others[pot.id]
    moved = changes.get("sheltered", pot.sheltered) != pot.sheltered
    for field, value in changes.items():
        setattr(pot, field, value)
    spot = Footprint(pot.x, pot.y, pot.w, pot.h)
    if area.kind is AreaKind.ground:
        await require_ground_move(session, garden, spot, others.values())
    else:
        require_free(spot, area, others.values())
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
    require_yard(area)
    entries = [catalogue_entry(item.catalogue_key) for item in body.items]
    taken = await lock_area(session, area)
    sizes = [(item.w, item.h) for item in body.items for _ in range(item.count)]
    spots = place_all(area.width_ft, area.depth_ft, list(taken.values()), sizes)
    if spots is None:
        raise HTTPException(409, "There is not room for all of these.")
    # Profiles are found or made in one order, by catalogue key, so two batches in different areas that both add
    # new species wait on each other's profile rows in the same order instead of deadlocking.
    profiles = {}
    for key, entry in sorted({entry.key: entry for entry in entries}.items()):
        profiles[key] = await get_or_create_profile(session, entry)
    free = iter(spots)
    pots = []
    for entry, item in zip(entries, body.items, strict=True):
        profile = profiles[entry.key]
        for spot in islice(free, item.count):
            plant = Plant(care_profile=profile, name=entry.name, stage=item.stage, created_at=now)
            pots.append(
                Pot(area_id=area.id, x=spot.x, y=spot.y, w=spot.w, h=spot.h, size=item.size, created_at=now,
                    plants=[plant])
            )
    session.add_all(pots)
    await commit_pot(session)
    logger.info("[plantings] area=%s pots=%s", area.id, [(pot.id, pot.x, pot.y, pot.w, pot.h) for pot in pots])
    return pots


@router.post("/pots/{pot_id}/area", response_model=PotOut)
async def change_pot_area(
    pot_id: RowId,
    body: PotArea,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> Pot:
    """The pot is read in the body of the route, so a bad area id is a 422 before an unknown pot is a 404."""
    pot = await get_pot(pot_id, garden, session)
    await move_to_area(session, garden, pot, body.area_id)
    await commit_pot(session)
    return pot


@router.delete("/pots/{pot_id}", status_code=204)
async def delete_pot(
    pot: Pot = Depends(get_pot),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> None:
    await keep_bed_pot(session, pot)
    await lock_pot(session, pot.id)
    await remove_pots(session, garden, Pot.id == pot.id, now)
    await session.commit()


@router.post("/pots/{pot_id}/plants", response_model=PlantOut, status_code=201)
async def create_plant(
    body: PlantCreate,
    pot: Pot = Depends(get_pot),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> Plant:
    source = await plant_source(session, garden.id, body, http, now)
    await lock_pot(session, pot.id)
    plant = await new_plant(session, body, source, now)
    plant.pot_id = pot.id
    session.add(plant)
    await session.commit()
    logger.info("[create_plant] pot=%s plant=%s profile=%s", pot.id, plant.id, plant.care_profile_id)
    return plant


@router.patch("/plants/{plant_id}", response_model=PlantChanged)
async def update_plant(
    body: PlantPatch,
    plant: Plant = Depends(get_plant),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> PlantChanged:
    changes = body.changes()
    milestone = None
    if changes.get("stage", plant.stage) != plant.stage:
        grew = grows(plant.stage, changes["stage"])
        log_id = await add_log(
            session,
            garden,
            now,
            pot_id=plant.pot_id,
            plant_id=plant.id,
            action=LogAction.grew if grew else LogAction.stage_changed,
            note=changes["stage"].value,
        )
        milestone = celebrated_by((await stories(session, garden, [plant], now))[plant.id], log_id)
        logger.info("[stage] plant=%s stage=%s grew=%s milestone=%s", plant.id, changes["stage"], grew, milestone)
    for field, value in changes.items():
        setattr(plant, field, value)
    await session.commit()
    return PlantChanged.model_validate(plant).model_copy(update={"milestone": milestone})


@router.delete("/plants/{plant_id}", status_code=204)
async def delete_plant(
    reason: Literal["died", "removed"],
    plant: Plant = Depends(get_plant),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> None:
    await lock_pot(session, plant.pot_id)
    await remove_plant(session, plant, reason, now)
    await session.commit()
    logger.info("[remove_plant] plant=%s reason=%s", plant.id, reason)
