from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import current_garden, get_now, get_session
from app.hens.schemas import CoopOut, EggsCollectedOut
from app.hens.service import collect_eggs, read_coop
from app.models import Garden

router = APIRouter(prefix="/farm/henhouse")


@router.get("", response_model=CoopOut)
async def henhouse(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    read = await read_coop(session, garden, now)
    await session.commit()
    return read


@router.post("/collect", response_model=EggsCollectedOut)
async def collect(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    collected = await collect_eggs(session, garden, now)
    await session.commit()
    return collected
