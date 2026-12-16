import logging
from dataclasses import asdict
from datetime import date
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.farm.catalogue import PLOTS
from app.models import Garden, LandPlot
from app.restoration.forms import FORMS
from app.restoration.natives import mix_for, region_at

logger = logging.getLogger(__name__)


async def owned_plot(session: AsyncSession, garden: Garden, plot_key: str) -> LandPlot:
    plot = PLOTS.get(plot_key)
    if plot is None:
        raise HTTPException(404, "No such land.")
    owned = await session.scalar(
        select(LandPlot).where(LandPlot.garden_id == garden.id, LandPlot.plot_key == plot_key).with_for_update()
    )
    if owned is None:
        raise HTTPException(409, f"{plot.name} is not yours yet.")
    return owned


async def restoration_view(session: AsyncSession, garden: Garden, today: date) -> dict[str, Any]:
    region = region_at(garden.latitude, garden.longitude)
    plots = await session.scalars(select(LandPlot).where(LandPlot.garden_id == garden.id).order_by(LandPlot.id))
    return {
        "region": region and asdict(region),
        "natives": [{**asdict(native), "form": FORMS[native.symbol]} for native in mix_for(region)],
        "sow_now": region is not None and today.month in region.sow,
        "plots": plots.all(),
    }


async def choose_future(session: AsyncSession, garden: Garden, plot_key: str, future: str | None) -> LandPlot:
    plot = await owned_plot(session, garden, plot_key)
    if plot.future != future:
        plot.future, plot.sown_on = future, None
    logger.info("[choose_future] garden=%s plot=%s future=%s", garden.id, plot_key, future)
    return plot


async def sow_meadow(session: AsyncSession, garden: Garden, plot_key: str, today: date) -> LandPlot:
    plot = await owned_plot(session, garden, plot_key)
    region = region_at(garden.latitude, garden.longitude)
    if plot.future != "meadow":
        raise HTTPException(409, "Choose a meadow for this land first.")
    if region is None:
        raise HTTPException(409, "Native meadow mixes cover the lower 48 states only.")
    if plot.sown_on is not None:
        raise HTTPException(409, "This meadow is already sown.")
    if today.month not in region.sow:
        raise HTTPException(409, "It is not sowing time for a meadow where you are.")
    plot.sown_on = today
    logger.info("[sow_meadow] garden=%s plot=%s region=%s sown_on=%s", garden.id, plot_key, region.key, today)
    return plot
