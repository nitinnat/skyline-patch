from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.deps import current_garden, get_now, get_session
from app.models import Garden, LandPlot
from app.restoration.schemas import FutureIn, PlotFutureOut, RestorationOut, TrailIn
from app.restoration.service import choose_future, lay_trail, restoration_view, sow_meadow

router = APIRouter(prefix="/restoration")


@router.get("", response_model=RestorationOut)
async def restoration(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    return await restoration_view(session, garden, garden_today(garden.timezone, now))


@router.put("/{plot_key}", response_model=PlotFutureOut)
async def choose(
    plot_key: str,
    body: FutureIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> LandPlot:
    plot = await choose_future(session, garden, plot_key, body.future)
    await session.commit()
    return plot


@router.post("/{plot_key}/sow", response_model=PlotFutureOut)
async def sow(
    plot_key: str,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> LandPlot:
    plot = await sow_meadow(session, garden, plot_key, garden_today(garden.timezone, now))
    await session.commit()
    return plot


@router.put("/{plot_key}/trail", response_model=PlotFutureOut)
async def trail(
    plot_key: str,
    body: TrailIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> LandPlot:
    plot = await lay_trail(session, garden, plot_key, body.tiles)
    await session.commit()
    return plot
