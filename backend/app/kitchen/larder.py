import logging
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import date
from itertools import groupby
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.catalogue.harvest import harvest_of, unit_of
from app.catalogue.service import get
from app.farm.service import lock_farm
from app.hens.service import EGG_NAME, EGGS, collected_eggs
from app.hive.schemas import HoneyLine
from app.hive.service import read_honey
from app.journal.record import HarvestedPlant
from app.kitchen.models import LarderUse
from app.models import CareLog, CareProfile, Category, Garden, LogAction, Plant

logger = logging.getLogger(__name__)

# The larder's shelves in the order the sheet shows them.
SHELVES = (Category.fruiting, Category.leafy_herb, Category.generic, Category.shrub, Category.flowering, Category.succulent)


@dataclass(frozen=True)
class Pick:
    plant: Plant
    amount: int | None
    day: date


class LarderLine(BaseModel):
    plant_key: str
    name: str
    unit: str
    count: int
    first_picked: date
    last_picked: date
    plant: HarvestedPlant | None = None


# The farm's own shelf, for what its animals give rather than the garden.
class LarderShelf(BaseModel):
    category: Category | Literal["farm"]
    lines: list[LarderLine]


class LarderOut(BaseModel):
    shelves: list[LarderShelf]
    honey: list[HoneyLine]


def key_of(plant: Plant) -> str:
    return plant.care_profile.catalogue_key or plant.care_profile.species_key


def line(key: str, picks: list[Pick], used: int) -> LarderLine:
    profile = picks[-1].plant.care_profile
    entry = get(profile.catalogue_key) if profile.catalogue_key else None
    count = sum(pick.amount or 1 for pick in picks) - used
    return LarderLine(
        plant_key=key,
        name=entry.name if entry else profile.display_name,
        unit=unit_of(harvest_of(profile.category, profile.catalogue_key), profile.catalogue_key, count),
        count=count,
        first_picked=picks[0].day,
        last_picked=picks[-1].day,
        plant=HarvestedPlant.model_validate(picks[-1].plant),
    )


# Everything picked, counted by the plant it came from rather than its pot, less what the kitchen has taken. A pick
# adds the fruit it said it took; a cut or a whole plant, and a pick that said no number, adds one. Nothing decays.
def stock(picks: Iterable[Pick], used: Mapping[str, int]) -> list[LarderShelf]:
    by_key: dict[str, list[Pick]] = {}
    for pick in sorted(picks, key=lambda pick: pick.day):
        by_key.setdefault(key_of(pick.plant), []).append(pick)
    lines = [(by[-1].plant.care_profile.category, line(key, by, used.get(key, 0))) for key, by in by_key.items()]
    lines.sort(key=lambda shelved: (SHELVES.index(shelved[0]), shelved[1].name))
    return [LarderShelf(category=category, lines=[row for _, row in rows]) for category, rows in groupby(lines, lambda s: s[0])]


async def used_of(session: AsyncSession, garden: Garden) -> dict[str, int]:
    return dict(
        (await session.execute(
            select(LarderUse.plant_key, func.sum(LarderUse.amount)).where(LarderUse.garden_id == garden.id).group_by(LarderUse.plant_key)
        )).all()
    )


async def read_larder(session: AsyncSession, garden: Garden) -> LarderOut:
    zone = ZoneInfo(garden.timezone)
    rows = await session.execute(
        select(Plant, CareLog.amount, CareLog.created_at)
        .join(Plant, Plant.id == CareLog.plant_id)
        .where(CareLog.garden_id == garden.id, CareLog.action == LogAction.picked)
        .order_by(CareLog.created_at, CareLog.id)
        .options(selectinload(Plant.care_profile))
    )
    picks = [Pick(plant, amount, at.astimezone(zone).date()) for plant, amount, at in rows]
    used = await used_of(session, garden)
    shelves = stock(picks, used)
    if coop := await collected_eggs(session, garden):
        eggs = coop.collected - used.get(EGGS, 0)
        shelves.append(LarderShelf(category="farm", lines=[LarderLine(
            plant_key=EGGS, name=EGG_NAME, unit="egg" if eggs == 1 else "eggs", count=eggs,
            first_picked=coop.first_collected, last_picked=coop.last_collected,
        )]))
    logger.info("[read_larder] garden=%s picks=%s used=%s lines=%s", garden.id, len(picks), len(used), sum(len(s.lines) for s in shelves))
    return LarderOut(shelves=shelves, honey=await read_honey(session, garden))


# What the kitchen took stays taken: a pick corrected down or undone after a batch used it must leave at least that
# much picked. Called after the change, before the commit; it queues on the garden row as a batch does, so it sees any
# batch made meanwhile, and a batch made after it sees the change.
async def refuse_overdrawn(session: AsyncSession, garden: Garden) -> None:
    await session.flush()
    await lock_farm(session, garden)
    key = func.coalesce(CareProfile.catalogue_key, CareProfile.species_key)
    picked = dict(
        (await session.execute(
            select(key, func.sum(func.coalesce(CareLog.amount, 1)))
            .join(Plant, Plant.id == CareLog.plant_id)
            .join(CareProfile, CareProfile.id == Plant.care_profile_id)
            .where(CareLog.garden_id == garden.id, CareLog.action == LogAction.picked)
            .group_by(key)
        )).all()
    )
    if coop := await collected_eggs(session, garden):
        picked[EGGS] = coop.collected
    short = sorted(plant_key for plant_key, amount in (await used_of(session, garden)).items() if picked.get(plant_key, 0) < amount)
    if short:
        logger.info("[refuse_overdrawn] garden=%s short=%s", garden.id, short)
        raise HTTPException(409, "Some of this went into the kitchen, so the pick can't come down that far.")
