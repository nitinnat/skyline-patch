from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import current_garden, get_now, get_session
from app.hive.schemas import CollectedOut, HiveOut
from app.hive.service import collect_honey, read_hive
from app.models import Garden

router = APIRouter(prefix="/farm/hive")


@router.get("", response_model=HiveOut)
async def hive(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    read = await read_hive(session, garden, now)
    await session.commit()
    return read


@router.post("/collect", response_model=CollectedOut)
async def collect(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    collected = await collect_honey(session, garden, now)
    await session.commit()
    return collected
