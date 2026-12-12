import logging
from collections.abc import Sequence
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.deps import current_garden, get_now, get_session
from app.models import Garden, Postcard, PostcardKind, SeasonName
from app.postcards.schemas import Caption, PostcardOut, SeasonSeenIn, Year
from app.quests.photos import stored_photo
from app.season import season_key

logger = logging.getLogger(__name__)
router = APIRouter()


@router.post("/season/seen", status_code=204)
async def mark_season_seen(
    body: SeasonSeenIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> None:
    if body.season != season_key(garden_today(garden.timezone, now), garden.latitude):
        raise HTTPException(409, "Only the season the garden is in can be marked seen.")
    await session.execute(update(Garden).where(Garden.id == garden.id).values(season_seen=body.season))
    await session.commit()
    logger.info("[season_seen] garden=%s season=%s", garden.id, body.season)


@router.post("/postcards", response_model=PostcardOut, status_code=201)
async def add_postcard(
    file: UploadFile,
    season: Annotated[SeasonName, Form()],
    year: Annotated[Year, Form()],
    kind: Annotated[PostcardKind, Form()],
    caption: Annotated[Caption | None, Form()] = None,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> Postcard:
    async with stored_photo(file) as photo_path:
        postcard = Postcard(garden_id=garden.id, season=season, year=year, kind=kind, photo_path=photo_path,
                            caption=caption, created_at=now)
        session.add(postcard)
        await session.commit()
    logger.info("[postcard] garden=%s id=%s kind=%s season=%s-%s file=%s bytes=%s", garden.id, postcard.id, kind,
                year, season, photo_path, file.size)
    return postcard


@router.get("/postcards", response_model=list[PostcardOut])
async def read_postcards(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> Sequence[Postcard]:
    return (
        await session.scalars(
            select(Postcard).where(Postcard.garden_id == garden.id).order_by(Postcard.created_at, Postcard.id)
        )
    ).all()
