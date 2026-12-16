from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.deps import current_garden, get_now, get_session
from app.models import Garden
from app.workshop.rack import hang, make, rack_view
from app.workshop.rack_schemas import DriedPieceOut, DryingOut, HangIn, MakeIn, RackOut

router = APIRouter(prefix="/workshop/rack")


@router.get("", response_model=RackOut)
async def rack(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    return await rack_view(session, garden, garden_today(garden.timezone, now))


@router.post("/hang", response_model=DryingOut, status_code=201)
async def hang_bunch(
    body: HangIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    drying = await hang(session, garden, body.bunch_id, garden_today(garden.timezone, now))
    await session.commit()
    return drying


@router.post("/make", response_model=DriedPieceOut, status_code=201)
async def make_piece(
    body: MakeIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    piece = await make(session, garden, body.kind, body.drying_ids, garden_today(garden.timezone, now))
    await session.commit()
    return piece
