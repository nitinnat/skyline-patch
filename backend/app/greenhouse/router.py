from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import current_garden, get_now, get_session
from app.greenhouse.schemas import BuiltOut, PlantedOutOut, PlantOutIn, PottedUpOut, PotUpIn, SownOut, SowIn, TrayOut
from app.greenhouse.service import add_tray, build_greenhouse, mark_sprouted, plant_out, pot_up, sow
from app.ids import RowId
from app.models import Garden

router = APIRouter(prefix="/greenhouse")


@router.post("/build", response_model=BuiltOut)
async def build(garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)) -> BuiltOut:
    coins = await build_greenhouse(session, garden)
    await session.commit()
    return BuiltOut(coins=coins)


@router.post("/trays", response_model=TrayOut, status_code=201)
async def create_tray(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> TrayOut:
    tray = await add_tray(session, garden, now)
    await session.commit()
    return TrayOut(id=tray.id, slot=tray.x)


@router.post("/trays/{tray_id}/sowings", response_model=SownOut, status_code=201)
async def create_sowing(
    tray_id: RowId,
    body: SowIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> SownOut:
    sowing = await sow(session, garden, tray_id, body, now)
    await session.commit()
    return SownOut(plant_id=sowing.plant_id, first_cell=sowing.first_cell)


@router.post("/sowings/{plant_id}/sprouted", status_code=204)
async def sprouted(
    plant_id: RowId,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> None:
    await mark_sprouted(session, garden, plant_id, now)
    await session.commit()


@router.post("/sowings/{plant_id}/pot-up", response_model=PottedUpOut)
async def potted_up(
    plant_id: RowId,
    body: PotUpIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> PottedUpOut:
    await pot_up(session, garden, plant_id, body.pot_id, now)
    await session.commit()
    return PottedUpOut(plant_id=plant_id, pot_id=body.pot_id)


@router.post("/sowings/{plant_id}/plant-out", response_model=PlantedOutOut)
async def planted_out(
    plant_id: RowId,
    body: PlantOutIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> PlantedOutOut:
    planted, left = await plant_out(session, garden, plant_id, body, now)
    await session.commit()
    return PlantedOutOut(plant_id=plant_id, planted=planted, left=left)
