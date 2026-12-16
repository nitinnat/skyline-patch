from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.deps import current_garden, get_now, get_session
from app.models import Garden
from app.workshop.schemas import BunchOut, FrameIn, FrameOut, GatherIn, PressIn, PressingOut, WorkshopOut
from app.workshop.service import gather, make_frame, press, workshop_view

router = APIRouter(prefix="/workshop")


@router.get("", response_model=WorkshopOut)
async def workshop(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    return await workshop_view(session, garden, garden_today(garden.timezone, now))


@router.post("/gather", response_model=BunchOut, status_code=201)
async def gather_flowers(
    body: GatherIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    bunch = await gather(session, garden, body.source_kind, body.source_id, garden_today(garden.timezone, now))
    await session.commit()
    return bunch


@router.post("/press", response_model=PressingOut, status_code=201)
async def press_bunch(
    body: PressIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    pressing = await press(session, garden, body.bunch_id, garden_today(garden.timezone, now))
    await session.commit()
    return pressing


@router.post("/frames", response_model=FrameOut, status_code=201)
async def frame_pressings(
    body: FrameIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    frame = await make_frame(session, garden, body.pressing_ids, garden_today(garden.timezone, now))
    await session.commit()
    return frame
