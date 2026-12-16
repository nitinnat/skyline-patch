from contextlib import nullcontext
from datetime import date, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Form, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.deps import current_garden, get_now, get_session
from app.farm.schemas import (
    BuyIn,
    BuyOut,
    BuyPieceOut,
    DecorationOut,
    FarmOut,
    FurnitureOut,
    LandBought,
    Landscaped,
    LandscapeIn,
    PlaceIn,
    PlacePieceIn,
    SightingOut,
    UpgradeHomeOut,
    UpgradeIn,
)
from app.farm.service import (
    buy_item,
    buy_land,
    farm_view,
    landscape,
    list_sightings,
    log_real_sighting,
    place_decoration,
    record_sighting,
    require_visitor,
    store_decoration,
    upgrade_home,
)
from app.ids import RowId
from app.interior.models import OwnedFurniture
from app.interior.service import buy_piece, place_piece, store_piece
from app.models import Garden, OwnedDecoration, Sighting
from app.quests.photos import stored_photo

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
    bought = await buy_item(session, garden, body.item_key, body.request_id, now)
    await session.commit()
    return bought


@router.post("/home/upgrade", response_model=UpgradeHomeOut)
async def upgrade(
    body: UpgradeIn, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> dict[str, Any]:
    upgraded = await upgrade_home(session, garden, body.key)
    await session.commit()
    return upgraded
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


@router.post("/landscape", response_model=Landscaped)
async def lay(
    body: LandscapeIn, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> dict[str, Any]:
    laid = await landscape(session, garden, body.kind, [(spot.x, spot.y, spot.layer) for spot in body.spots])
    await session.commit()
    return laid


@router.post("/decorations/{decoration_id}/place", response_model=DecorationOut)
async def place(
    decoration_id: RowId,
    body: PlaceIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> OwnedDecoration:
    decoration = await place_decoration(session, garden, decoration_id, body.x, body.y, body.turns)
    await session.commit()
    return decoration


@router.post("/decorations/{decoration_id}/store", response_model=DecorationOut)
async def store(
    decoration_id: RowId, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> OwnedDecoration:
    decoration = await store_decoration(session, garden, decoration_id)
    await session.commit()
    return decoration


@router.post("/furniture/buy", response_model=BuyPieceOut)
async def buy_furniture(
    body: BuyIn, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> dict[str, Any]:
    bought = await buy_piece(session, garden, body.item_key, body.request_id)
    await session.commit()
    return bought


@router.post("/furniture/{furniture_id}/place", response_model=FurnitureOut)
async def place_furniture(
    furniture_id: RowId,
    body: PlacePieceIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> OwnedFurniture:
    furniture = await place_piece(session, garden, furniture_id, body.interior, body.x, body.y, body.turns)
    await session.commit()
    return furniture


@router.post("/furniture/{furniture_id}/store", response_model=FurnitureOut)
async def store_furniture(
    furniture_id: RowId, garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> OwnedFurniture:
    furniture = await store_piece(session, garden, furniture_id)
    await session.commit()
    return furniture


@router.get("/sightings", response_model=list[SightingOut])
async def sightings(
    garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> list[Sighting]:
    return await list_sightings(session, garden)


@router.post("/sightings/{kind}", response_model=SightingOut)
async def sighted(
    kind: str,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> Sighting:
    sighting = await record_sighting(session, garden, kind, now)
    await session.commit()
    return sighting


@router.post("/sightings/{kind}/real", response_model=SightingOut)
async def seen_for_real(
    kind: str,
    seen_on: Annotated[date, Form(ge=date(2000, 1, 1))],
    file: UploadFile | None = None,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> Sighting:
    require_visitor(kind)
    async with stored_photo(file) if file else nullcontext() as photo_path:
        sighting, replaced = await log_real_sighting(session, garden, kind, seen_on, photo_path, now)
        await session.commit()
    if replaced:
        (settings.media_dir / replaced).unlink(missing_ok=True)
    return sighting
