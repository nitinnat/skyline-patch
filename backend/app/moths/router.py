from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import current_garden, get_now, get_session
from app.models import Garden
from app.moths.schemas import MothSheetOut
from app.moths.service import read_moth_sheet

router = APIRouter(prefix="/farm/moth-sheet")


@router.get("", response_model=MothSheetOut)
async def moth_sheet(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    read = await read_moth_sheet(session, garden, now)
    await session.commit()
    return read
