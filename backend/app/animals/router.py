from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.animals.schemas import AdoptIn, AnimalsOut
from app.animals.service import adopt, animals_view
from app.deps import current_garden, get_now, get_session
from app.models import Garden

router = APIRouter(prefix="/farm/animals")


@router.get("", response_model=AnimalsOut)
async def animals(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    return await animals_view(session, garden, now)


@router.post("/adopt", response_model=AnimalsOut)
async def adopt_animal(
    body: AdoptIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    adopted = await adopt(session, garden, body.species, body.request_id, now)
    await session.commit()
    return adopted
