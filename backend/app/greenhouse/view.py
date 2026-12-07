from dataclasses import asdict
from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.beds.spacing import crop, spacing
from app.catalogue import get as catalogue_entry
from app.catalogue.schemas import Entry
from app.farm.catalogue import GREENHOUSE
from app.greenhouse.catalogue import BENCH_TRAYS, TRAY_CELLS, TRAY_COLUMNS
from app.greenhouse.models import Sowing
from app.greenhouse.timing import SowingOutlook, sowing_outlook
from app.models import Area, AreaKind, Garden, Plant, Pot

IN_TRAYS = (Area.kind == AreaKind.nursery, Area.removed_at.is_(None), Pot.removed_at.is_(None))


async def tray_sowings(session: AsyncSession, garden: Garden) -> list[tuple[Sowing, Plant]]:
    """The sowings still in a tray: a plant potted up or removed has left it."""
    rows = await session.execute(
        select(Sowing, Plant)
        .join(Plant, Plant.id == Sowing.plant_id)
        .join(Pot, Pot.id == Plant.pot_id)
        .join(Area, Area.id == Pot.area_id)
        .where(Area.garden_id == garden.id, Plant.removed_at.is_(None), *IN_TRAYS)
        .order_by(Sowing.first_cell)
        .options(selectinload(Plant.care_profile))
    )
    return [(sowing, plant) for sowing, plant in rows]


def entry_of(plant: Plant) -> Entry | None:
    key = plant.care_profile.catalogue_key
    return catalogue_entry(key) if key else None


def outlook_of(sowing: Sowing, plant: Plant, today: date) -> SowingOutlook:
    entry = entry_of(plant)
    return sowing_outlook(entry.growth if entry else None, sowing.sown_on, sowing.sprouted_on, today)


async def expected_sprouts(session: AsyncSession, garden: Garden, today: date) -> dict[int, date]:
    """The day each tray sowing the gardener has not yet seen come up is expected to, where the catalogue says."""
    return {
        plant.id: sprouts_on
        for sowing, plant in await tray_sowings(session, garden)
        if sowing.sprouted_on is None and (sprouts_on := outlook_of(sowing, plant, today).sprouts_on)
    }


async def greenhouse_view(session: AsyncSession, garden: Garden, today: date) -> dict[str, Any]:
    trays = await session.scalars(
        select(Pot).join(Area).where(Area.garden_id == garden.id, *IN_TRAYS).order_by(Pot.x)
    )
    sown: dict[int, list[dict[str, Any]]] = {}
    for sowing, plant in await tray_sowings(session, garden):
        entry = entry_of(plant)
        sown.setdefault(plant.pot_id, []).append(
            {
                "plant_id": plant.id,
                "name": plant.name,
                "variety": plant.variety,
                "category": plant.care_profile.category,
                "first_cell": sowing.first_cell,
                "cells": sowing.cells,
                "sown_on": sowing.sown_on,
                "sprouted_on": sowing.sprouted_on,
                "light": entry.light if entry else plant.care_profile.light,
                "spread_in": entry.look.spread_in if entry else None,
                "spacing": asdict(spacing(entry)) if entry and crop(entry.key) else None,
                **asdict(outlook_of(sowing, plant, today)),
            }
        )
    return {
        **asdict(GREENHOUSE),
        "cells": TRAY_CELLS,
        "columns": TRAY_COLUMNS,
        "benches": BENCH_TRAYS,
        "trays": [{"id": tray.id, "slot": tray.x, "sowings": sown.get(tray.id, [])} for tray in trays],
    }
