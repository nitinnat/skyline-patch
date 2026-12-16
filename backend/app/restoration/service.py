import logging
from dataclasses import asdict
from datetime import date
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.farm.catalogue import PLOTS
from app.farm.layout import POND, POND_LAND, Tile
from app.farm.service import decoration_tiles, landscape_plants, load_layout, lock_farm
from app.models import Garden, LandPlot, LandscapeTile
from app.restoration.forms import FORMS
from app.restoration.natives import mix_for, region_at
from app.restoration.shrubs import shrubs_for
from app.restoration.trail import trail_fault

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
        "pond_edge": [{**asdict(native), "form": FORMS[native.symbol]} for native in mix_for(region, pond=True)],
        "shrubs": [asdict(shrub) for shrub in shrubs_for(region)],
        "sow_now": region is not None and today.month in region.sow,
        "plots": plots.all(),
    }


async def dig_pond(session: AsyncSession, garden: Garden, plot_key: str) -> None:
    """The pond's ground must be clear of decorations, paving and landscape plants."""
    corner = (await load_layout(session, garden)).land[plot_key].rect
    water = {(corner.x + x, corner.y + y) for x, y, _ in POND}
    laid = await session.execute(
        select(LandscapeTile.x, LandscapeTile.y)
        .where(LandscapeTile.garden_id == garden.id, LandscapeTile.layer.in_(("ground", "plant")))
    )
    if water & (await decoration_tiles(session, garden) | {(x, y) for x, y in laid}):
        raise HTTPException(409, "Clear the decorations and landscaping from the pond's ground first.")


async def choose_future(session: AsyncSession, garden: Garden, plot_key: str, future: str | None) -> LandPlot:
    if future == "pond":
        if plot_key != POND_LAND:
            raise HTTPException(409, "Only Brook Clearing has a brook to feed a pond.")
        await lock_farm(session, garden)
    plot = await owned_plot(session, garden, plot_key)
    if future == "pond" and plot.future != "pond":
        await dig_pond(session, garden, plot_key)
    if plot.future != future:
        plot.future, plot.sown_on, plot.trail = future, None, None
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


async def lay_trail(session: AsyncSession, garden: Garden, plot_key: str, tiles: list[Tile]) -> LandPlot:
    """Mows `tiles` through a sown meadow as its one trail, in place of any it had; none lets the trail grow back."""
    await lock_farm(session, garden)
    plot = await owned_plot(session, garden, plot_key)
    if plot.future != "meadow" or plot.sown_on is None:
        raise HTTPException(409, "Sow the meadow before mowing a trail through it.")
    layout = await load_layout(session, garden)
    if tiles:
        taken = await decoration_tiles(session, garden) | await landscape_plants(session, garden)
        hedges = await session.execute(
            select(LandscapeTile.x, LandscapeTile.y, LandscapeTile.layer)
            .where(LandscapeTile.garden_id == garden.id, LandscapeTile.kind == "hedge")
        )
        fault = trail_fault(layout, plot_key, tiles, taken, {(x, y, layer) for x, y, layer in hedges})
        if fault:
            raise HTTPException(409, fault)
    corner = layout.land[plot_key].rect
    plot.trail = [[x - corner.x, y - corner.y] for x, y in tiles] or None
    logger.info("[lay_trail] garden=%s plot=%s tiles=%s", garden.id, plot_key, len(tiles))
    return plot
