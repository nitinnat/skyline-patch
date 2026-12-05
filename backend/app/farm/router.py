from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import current_garden, get_now, get_session
from app.farm.schemas import BuyIn, BuyOut, DecorationOut, FarmOut, LandBought, PlaceIn
from app.farm.service import buy_item, buy_land, farm_view, place_decoration, store_decoration
from app.models import Garden, OwnedDecoration

router = APIRouter(prefix="/farm")


@router.get("", response_model=FarmOut)
async def read_farm(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    return await farm_view(session, garden, now)


@router.post("/buy", response_model=BuyOut)
async def buy(
    body: BuyIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    bought = await buy_item(session, garden, body.item_key, now)
    await session.commit()
    return bought


@router.post("/land/{plot_key}", response_model=LandBought)
async def buy_plot(
    plot_key: str,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    bought = await buy_land(session, garden, plot_key, now)
    await session.commit()
    return bought


@router.post("/decorations/{decoration_id}/place", response_model=DecorationOut)
async def place(
    decoration_id: int,
    body: PlaceIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> OwnedDecoration:
    decoration = await place_decoration(session, garden, decoration_id, body.x, body.y)
    await session.commit()
    return decoration


@router.post("/decorations/{decoration_id}/store", response_model=DecorationOut)
async def store(
    decoration_id: int, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> OwnedDecoration:
    decoration = await store_decoration(session, garden, decoration_id)
    await session.commit()
    return decoration
