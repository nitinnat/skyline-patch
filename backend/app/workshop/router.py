from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.deps import current_garden, get_now, get_session
from app.ids import RowId
from app.models import Garden
from app.workshop.candles import candles_view, pour, set_out
from app.workshop.schemas import (
    BunchOut,
    CandleOut,
    CandlesOut,
    FrameIn,
    FrameOut,
    GatherIn,
    PressIn,
    PressingOut,
    WorkshopOut,
)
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


@router.get("/candles", response_model=CandlesOut)
async def candles(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    return await candles_view(session, garden, garden_today(garden.timezone, now))


@router.post("/candles", response_model=CandleOut, status_code=201)
async def pour_candle(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    candle = await pour(session, garden, garden_today(garden.timezone, now))
    await session.commit()
    return candle


@router.post("/candles/{candle_id}/set-out", response_model=CandleOut)
async def set_out_candle(
    candle_id: RowId,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    candle = await set_out(session, garden, candle_id, garden_today(garden.timezone, now))
    await session.commit()
    return candle
