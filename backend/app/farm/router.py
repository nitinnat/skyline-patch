from contextlib import nullcontext
from datetime import date, datetime
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, Form, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.deps import current_garden, get_http, get_now, get_session
from app.farm.broods import Seen, lay_brood, list_broods
from app.farm.counts import VisitorCount, counts_by_season, keep_count, start_count
from app.farm.ground import plant_at
from app.farm.sketches import Sketch, keep_sketch, list_sketches
from app.farm.schemas import (
    BroodOut,
    BuyIn,
    BuyOut,
    BuyPieceOut,
    CountIn,
    CountOut,
    CountsOut,
    DecorationOut,
    FarmOut,
    FurnitureOut,
    LampIn,
    LandBought,
    Landscaped,
    LandscapeIn,
    LayIn,
    PlaceIn,
    PlacePieceIn,
    PlantAtIn,
    SightingOut,
    SketchIn,
    SketchOut,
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
    switch_lamp,
    upgrade_home,
)
from app.garden.schemas import PotOut
from app.garden.service import commit_pot, plant_source
from app.ids import RowId
from app.interior.models import OwnedFurniture
from app.interior.service import buy_piece, place_piece, store_piece
from app.models import Garden, OwnedDecoration, Pot, Sighting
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


@router.post("/plant", response_model=PotOut, status_code=201)
async def plant(
    body: PlantAtIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> Pot:
    """The online lookup runs before any lock, as when a pot is made in an area."""
    source = await plant_source(session, garden.id, body.plant, http, now)
    pot = await plant_at(session, garden, body.x, body.y, body.size, body.plant, source, now)
    await commit_pot(session)
    return pot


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


@router.patch("/decorations/{decoration_id}", response_model=DecorationOut)
async def switch(
    decoration_id: RowId,
    body: LampIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> OwnedDecoration:
    decoration = await switch_lamp(session, garden, decoration_id, body.lit)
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


@router.get("/sketches", response_model=list[SketchOut])
async def sketches(
    garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> list[Sketch]:
    return await list_sketches(session, garden)


@router.post("/sketches", response_model=SketchOut, status_code=201)
async def sketched(
    body: SketchIn,
    response: Response,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> Sketch:
    sketch, new = await keep_sketch(session, garden, body.visitor_key, body.act, now)
    await session.commit()
    if not new:
        response.status_code = 200
    return sketch


@router.get("/broods", response_model=list[BroodOut])
async def broods(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> list[Seen]:
    seen = await list_broods(session, garden, now)
    await session.commit()
    return seen


@router.post("/broods", response_model=list[BroodOut])
async def laid(
    body: LayIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> list[Seen]:
    await lay_brood(session, garden, body.kind, body.plant_id, now)
    seen = await list_broods(session, garden, now)
    await session.commit()
    return seen


@router.get("/counts", response_model=CountsOut)
async def counts(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    return await counts_by_season(session, garden, now)


@router.post("/counts", response_model=CountOut)
async def count_started(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> VisitorCount:
    count = await start_count(session, garden, now)
    await session.commit()
    return count


@router.put("/counts/{count_id}", response_model=CountOut)
async def count_kept(
    count_id: RowId,
    body: CountIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> VisitorCount:
    count = await keep_count(session, garden, count_id, body.tally, now)
    await session.commit()
    return count
