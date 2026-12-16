from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Path
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import current_garden, get_now, get_session
from app.ids import RowId
from app.models import Garden
from app.plans.models import PlanItem
from app.plans.schemas import PlanItemIn, PlanItemOut, PlansOut
from app.plans.service import add_item, plans_view, remove_item

router = APIRouter(prefix="/plans")

SeasonKey = Annotated[str, Path(pattern=r"^\d{4}-(spring|summer|autumn|winter)$")]


@router.get("", response_model=PlansOut)
async def plans(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    return await plans_view(session, garden, now)


@router.post("/{season}/items", response_model=PlanItemOut, status_code=201)
async def plan(
    season: SeasonKey,
    body: PlanItemIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> PlanItem:
    return await add_item(session, garden, season, body, now)


@router.delete("/items/{item_id}", status_code=204)
async def unplan(
    item_id: RowId,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> None:
    await remove_item(session, garden, item_id)
