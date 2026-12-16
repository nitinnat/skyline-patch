from datetime import datetime

from fastapi import APIRouter, Depends, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import current_garden, get_now, get_session
from app.ids import RowId
from app.kitchen.book import BatchIn, BatchOut, BookOut, JarOut, MadeOut, make_batch, make_real, read_book, read_pantry
from app.kitchen.larder import LarderOut, read_larder
from app.models import Garden

router = APIRouter()


@router.get("/kitchen/larder", response_model=LarderOut)
async def larder(garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)) -> LarderOut:
    return await read_larder(session, garden)


@router.get("/kitchen/book", response_model=BookOut)
async def book(garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)) -> BookOut:
    return await read_book(session, garden)


@router.get("/kitchen/pantry", response_model=list[JarOut])
async def pantry(garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)) -> list[JarOut]:
    return await read_pantry(session, garden)


@router.post("/kitchen/batches", response_model=BatchOut, status_code=201)
async def batch(
    body: BatchIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> BatchOut:
    return await make_batch(session, garden, body, now)


@router.post("/kitchen/batches/{batch_id}/real", response_model=MadeOut, status_code=201)
async def real(
    batch_id: RowId,
    file: UploadFile | None = None,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> MadeOut:
    return await make_real(session, garden, batch_id, file, now)
