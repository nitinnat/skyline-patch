from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import current_garden, get_now, get_session
from app.models import Garden
from app.wood.schemas import MadeOut, MakeIn, WoodGathered
from app.wood.service import gather_wood, make_piece

router = APIRouter(prefix="/farm/wood")


@router.post("/gather", response_model=WoodGathered)
async def gather(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    gathered = await gather_wood(session, garden, now)
    await session.commit()
    return gathered


@router.post("/make", response_model=MadeOut, status_code=201)
async def make(
    body: MakeIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    made = await make_piece(session, garden, body.key, body.request_id, now)
    await session.commit()
    return made
