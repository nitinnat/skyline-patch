import logging
from collections import defaultdict
from collections.abc import Mapping
from dataclasses import dataclass, replace
from datetime import date, datetime
from typing import Any

from fastapi import HTTPException
from sqlalchemy import Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.beds.models import BedPlanting, RaisedBed
from app.beds.rules import BedFacts, Start
from app.farm.catalogue import ITEMS, Item
from app.garden.footprints import Footprint, turned
from app.greenhouse.models import Sowing
from app.models import Area, AreaKind, Garden, OwnedDecoration, Plant, Pot, PotSize, Sun
from app.trials.models import TrialPlanting

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Bed:
    decoration: OwnedDecoration
    pot_id: int
    area: Area

    @property
    def item(self) -> Item:
        """The decoration's item at the bed's size: the size bought is its largest."""
        return replace(ITEMS[self.decoration.item_key], w=self.area.width_ft, h=self.area.depth_ft)

    @property
    def footprint(self) -> Footprint | None:
        x, y, turns = self.decoration.x, self.decoration.y, self.decoration.turns
        return None if x is None else Footprint(x, y, *turned(self.area.width_ft, self.area.depth_ft, turns))


def bed_areas() -> Select:
    return select(Pot.area_id).join(RaisedBed, RaisedBed.pot_id == Pot.id)


async def add_bed(session: AsyncSession, garden: Garden, decoration: OwnedDecoration, now: datetime) -> None:
    """A bought bed is a growing area at once: its own area, sunny and open to the rain until Setup says otherwise,
    and one pot over all of it that its plantings share, so the whole bed is watered as one."""
    item = ITEMS[decoration.item_key]
    count = await session.scalar(select(func.count()).select_from(Area).where(Area.garden_id == garden.id))
    pot = Pot(x=0, y=0, w=item.w, h=item.h, size=PotSize.L, created_at=now)
    area = Area(
        garden_id=garden.id, name=item.name.partition(",")[0], width_ft=item.w, depth_ft=item.h, sun=Sun.S,
        rain_reaches=True, sort_order=count, kind=AreaKind.bed, pots=[pot],
    )
    session.add(area)
    await session.flush()
    session.add(RaisedBed(decoration_id=decoration.id, pot_id=pot.id))
    logger.info("[add_bed] garden=%s decoration=%s area=%s pot=%s", garden.id, decoration.id, area.id, pot.id)


async def load_beds(session: AsyncSession, garden: Garden) -> list[Bed]:
    rows = await session.execute(
        select(OwnedDecoration, RaisedBed.pot_id, Area)
        .join(RaisedBed, RaisedBed.decoration_id == OwnedDecoration.id)
        .join(Pot, Pot.id == RaisedBed.pot_id)
        .join(Area, Area.id == Pot.area_id)
        .where(OwnedDecoration.garden_id == garden.id, Area.removed_at.is_(None), Pot.removed_at.is_(None))
        .order_by(OwnedDecoration.id)
    )
    return [Bed(decoration, pot_id, area) for decoration, pot_id, area in rows]


async def bed_items(session: AsyncSession, garden: Garden) -> dict[int, Item]:
    return {bed.decoration.id: bed.item for bed in await load_beds(session, garden)}


async def live_plantings(session: AsyncSession, pot_ids: list[int]) -> list[tuple[BedPlanting, int]]:
    rows = await session.execute(
        select(BedPlanting, Plant.pot_id)
        .join(Plant, Plant.id == BedPlanting.plant_id)
        .where(Plant.pot_id.in_(pot_ids), Plant.removed_at.is_(None))
        .order_by(BedPlanting.plant_id)
    )
    return [(planting, pot_id) for planting, pot_id in rows]


def bed_out(bed: Bed, plantings: list[BedPlanting], trial: dict[str, Any] | None = None) -> dict[str, Any]:
    item = ITEMS[bed.decoration.item_key]
    return {
        "decoration_id": bed.decoration.id,
        "pot_id": bed.pot_id,
        "area_id": bed.area.id,
        "name": bed.area.name,
        "sun": bed.area.sun,
        "w": bed.area.width_ft,
        "h": bed.area.depth_ft,
        "max_w": item.w,
        "max_h": item.h,
        "plantings": plantings,
        "trial": trial,
    }


async def beds_view(session: AsyncSession, beds: list[Bed], trials: Mapping[int, dict[str, Any]]) -> list[dict[str, Any]]:
    """`trials` holds the trial beds' trials, by the bed's decoration."""
    planted = defaultdict(list)
    for planting, pot_id in await live_plantings(session, [bed.pot_id for bed in beds]):
        planted[pot_id].append(planting)
    return [bed_out(bed, planted[bed.pot_id], trials.get(bed.decoration.id)) for bed in beds]


async def planting_starts(session: AsyncSession, garden: Garden) -> dict[int, Start]:
    """How each live planting of the garden's beds began, by its plant, with the day it came up if it was raised in a
    greenhouse tray."""
    beds = await load_beds(session, garden)
    rows = await session.execute(
        select(BedPlanting.plant_id, BedPlanting.sown_on, BedPlanting.planted_out_on, Sowing.sprouted_on)
        .join(Plant, Plant.id == BedPlanting.plant_id)
        .outerjoin(Sowing, Sowing.plant_id == BedPlanting.plant_id)
        .where(Plant.pot_id.in_([bed.pot_id for bed in beds]), Plant.removed_at.is_(None))
    )
    return {plant_id: Start(*started) for plant_id, *started in rows}


async def require_empty_bed(session: AsyncSession, decoration_id: int) -> None:
    """Holds the bed's pot, as a planting does, so the bed is put away before a planting or after it and never
    around one. Call it before the garden row is locked: pots come before the garden in the writers' order."""
    pot_id = await session.scalar(select(RaisedBed.pot_id).where(RaisedBed.decoration_id == decoration_id))
    if pot_id is None:
        return
    await session.execute(select(Pot.id).where(Pot.id == pot_id).with_for_update(key_share=True))
    tried = select(TrialPlanting.id).where(TrialPlanting.decoration_id == decoration_id).limit(1)
    if await live_plantings(session, [pot_id]) or await session.scalar(tried) is not None:
        raise HTTPException(409, "Clear the bed's plantings before putting it away.")


async def bed_facts(session: AsyncSession, garden: Garden) -> dict[int, BedFacts]:
    beds = await load_beds(session, garden)
    sown: dict[int, list[date]] = {bed.pot_id: [] for bed in beds}
    for planting, pot_id in await live_plantings(session, list(sown)):
        if planting.sown_on is not None and planting.planted_out_on is None:
            sown[pot_id].append(planting.sown_on)
    return {bed.pot_id: BedFacts(bed.area.name, tuple(sown[bed.pot_id])) for bed in beds}
