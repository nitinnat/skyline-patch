from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import current_garden, get_session
from app.kitchen.larder import LarderOut, read_larder
from app.models import Garden

router = APIRouter()


@router.get("/kitchen/larder", response_model=LarderOut)
async def larder(garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)) -> LarderOut:
    return await read_larder(session, garden)
