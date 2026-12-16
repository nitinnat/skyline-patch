import logging
import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from enum import StrEnum

from fastapi import HTTPException
from sqlalchemy import DateTime, ForeignKey, Index, delete, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from app.catalogue import get as catalogue_entry
from app.clock import garden_today
from app.db import Base
from app.garden.climate import mean_f
from app.garden.growth_model import share_of_day
from app.models import Area, CareLog, CareProfile, Garden, LogAction, Plant, Pot, Stage
from app.weather.client import DayWeather
from app.weather.service import stored_days

logger = logging.getLogger(__name__)
DAY = timedelta(days=1)


class Brood(Base):
    """Eggs a butterfly laid on one of his plants on the farm, and the caterpillar and chrysalis they become: the
    farm's own, never part of the real care record. One still growing ends quietly when its plant goes dormant or
    is taken out; one that emerged is kept for the field guide's "Raised here"."""

    __tablename__ = "broods"
    __table_args__ = (
        Index("uq_broods_growing", "plant_id", "kind", unique=True, postgresql_where=text("emerged_on IS NULL")),
        Index("ix_broods_garden", "garden_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id", ondelete="CASCADE"))
    kind: Mapped[str]
    plant_id: Mapped[int | None] = mapped_column(ForeignKey("plants.id", ondelete="SET NULL"))
    laid_on: Mapped[date]
    laid_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    emerged_on: Mapped[date | None]


class Phase(StrEnum):
    egg = "egg"
    caterpillar = "caterpillar"
    chrysalis = "chrysalis"
    emerged = "emerged"


# Monarch Watch gives the threshold and the degree-days for each stage (45, 187 and 120 above 11.5 C, Zalucki 1982);
# a full day here is FULL_DAY_ABOVE_F (20 F, 11.1 C) above the threshold, so each stage is its degree-days over 11.1.
MONARCH = "https://www.monarchwatch.org/update/2005/0114_teaching.html"
# Most caterpillars are timed from a 50 F base in extension degree-day tables.
BASE_50 = "https://hort.extension.wisc.edu/degree-days-for-common-insect-pests"


@dataclass(frozen=True)
class Development:
    """How a butterfly grows from egg to adult on its host genera: the days it spends as an egg, a caterpillar and a
    chrysalis in warm summer weather, the quickest each source gives, and the mean temperature below which it does
    not develop. A cooler day counts for a share of one, as a plant's growth does."""

    hosts: tuple[str, ...]
    days: tuple[float, float, float]
    floor_f: float
    source: str
    floor_source: str = BASE_50


DEVELOPMENT: dict[str, Development] = {
    "monarch": Development(("Asclepias",), (4, 17, 11), 52.7, MONARCH, MONARCH),
    "cabbage_white": Development(
        ("Brassica", "Raphanus", "Tropaeolum"), (5, 11, 6), 50, "https://vegento.russell.wisc.edu/?p=612"
    ),
    "painted_lady": Development(
        ("Malva", "Alcea", "Cirsium"), (3, 5, 7), 50,
        "https://hort.extension.wisc.edu/articles/painted-lady-butterfly-vanessa-cardui/",
    ),
    "red_admiral": Development(
        ("Urtica",), (4, 18, 9), 50, "https://biodiversity.unitir.edu.al/Albania_vanessa_atalanta.html"
    ),
    "clouded_sulphur": Development(
        ("Trifolium", "Medicago"), (5, 21, 10), 50,
        "https://massaudubon.org/nature-wildlife/insects-arachnids/butterfly-atlas/find-a-butterfly?id=22",
    ),
    "eastern_tiger_swallowtail": Development(
        ("Prunus", "Liriodendron", "Fraxinus"), (10, 21, 10), 50,
        "https://georgiawildlife.com/out-my-backdoor-butterfly-beauty-fragile-and-short-lived",
    ),
}


def genus_of(scientific: str) -> str | None:
    """As `genusOf` in frontend/src/world/hosts.ts: "Brassica oleracea var. sabellica" is Brassica; a name not
    written as a scientific one has none."""
    found = re.match(r"^(?:×\s?)?([A-Z][a-z]+)(?:\s|$)", scientific.strip())
    return found[1] if found else None


def hosts(kind: str, catalogue_key: str | None) -> bool:
    entry = catalogue_entry(catalogue_key) if catalogue_key else None
    genus = genus_of(entry.scientific_name) if entry and entry.scientific_name else None
    return genus is not None and genus in DEVELOPMENT[kind].hosts


def phase_on(kind: str, laid_on: date, today: date, temps: Mapping[date, DayWeather]) -> tuple[Phase, date | None]:
    """Where a brood laid on `laid_on` has got to by the start of `today`, each day before it counting for the share
    of a day its warmth gives (a day without weather on record counts in full, as for a plant), and the day it
    emerged if it has."""
    development = DEVELOPMENT[kind]
    egg, caterpillar, chrysalis = development.days
    grown = 0.0
    day = laid_on
    while day < today:
        weather = temps.get(day)
        grown += 1.0 if weather is None else share_of_day(mean_f(weather), development.floor_f)
        day += DAY
        if grown >= egg + caterpillar + chrysalis:
            return Phase.emerged, day
    return (Phase.egg if grown < egg else Phase.caterpillar if grown < egg + caterpillar else Phase.chrysalis), None


@dataclass(frozen=True)
class Seen:
    id: int
    kind: str
    plant_id: int | None
    pot_id: int | None
    laid_on: date
    phase: Phase
    emerged_on: date | None


async def _held(session: AsyncSession, garden: Garden):
    return (
        await session.execute(
            select(Brood, Plant, Pot.id)
            .outerjoin(Plant, Plant.id == Brood.plant_id)
            .outerjoin(Pot, Pot.id == Plant.pot_id)
            .where(Brood.garden_id == garden.id)
            .order_by(Brood.laid_on, Brood.id)
        )
    ).all()


# When each plant went dormant, by its stage log, earliest first.
async def _dormancies(session: AsyncSession, garden: Garden) -> dict[int, list[datetime]]:
    times: dict[int, list[datetime]] = {}
    for plant_id, at in await session.execute(
        select(CareLog.plant_id, CareLog.created_at)
        .where(CareLog.garden_id == garden.id, CareLog.action == LogAction.stage_changed, CareLog.note == Stage.dormant.value)
        .order_by(CareLog.created_at)
    ):
        times.setdefault(plant_id, []).append(at)
    return times


async def list_broods(session: AsyncSession, garden: Garden, now: datetime) -> list[Seen]:
    """Every brood brought up to today, or to the day its plant first went dormant or was taken out after the laying:
    one that had finished by then emerges, and one that had not ends, with nothing said, even if the plant has since
    woken."""
    today = garden_today(garden.timezone, now)
    rows = await _held(session, garden)
    growing = [brood.laid_on for brood, _, _ in rows if brood.emerged_on is None]
    temps = await stored_days(session, garden, min(growing), today) if growing else {}
    dormant = await _dormancies(session, garden) if growing else {}
    seen: list[Seen] = []
    ended: list[int] = []
    for brood, plant, pot_id in rows:
        if brood.emerged_on is None:
            if plant is not None:
                slept = next((garden_today(garden.timezone, at) for at in dormant.get(plant.id, []) if at >= brood.laid_at), None)
                removed = garden_today(garden.timezone, plant.removed_at) if plant.removed_at else None
                stopped = min((day for day in (slept, removed) if day is not None), default=None)
                phase, brood.emerged_on = phase_on(brood.kind, brood.laid_on, stopped or today, temps)
            if plant is None or (brood.emerged_on is None and (stopped is not None or plant.stage is Stage.dormant)):
                ended.append(brood.id)
                continue
        else:
            phase = Phase.emerged
        seen.append(Seen(brood.id, brood.kind, brood.plant_id, pot_id, brood.laid_on, phase, brood.emerged_on))
    if ended:
        await session.execute(delete(Brood).where(Brood.id.in_(ended)))
    logger.info("[list_broods] garden=%s broods=%s ended=%s", garden.id, len(seen), len(ended))
    return seen


async def lay_brood(session: AsyncSession, garden: Garden, kind: str, plant_id: int, now: datetime) -> None:
    """A butterfly laid on one of his plants: the plant must be his, in leaf and one its caterpillars eat. Laying
    again on a plant that already holds its brood changes nothing."""
    if kind not in DEVELOPMENT:
        raise HTTPException(404, "Butterfly not found.")
    found = (
        await session.execute(
            select(Plant, CareProfile.catalogue_key)
            .join(CareProfile, CareProfile.id == Plant.care_profile_id)
            .join(Pot, Pot.id == Plant.pot_id)
            .join(Area, Area.id == Pot.area_id)
            .where(Plant.id == plant_id, Area.garden_id == garden.id, Plant.removed_at.is_(None), Pot.removed_at.is_(None))
        )
    ).first()
    if found is None:
        raise HTTPException(404, "Plant not found.")
    plant, catalogue_key = found
    if plant.stage is Stage.dormant or not hosts(kind, catalogue_key):
        raise HTTPException(422, "Its caterpillars do not eat this plant now.")
    await session.execute(
        insert(Brood)
        .values(garden_id=garden.id, kind=kind, plant_id=plant_id, laid_on=garden_today(garden.timezone, now), laid_at=now)
        .on_conflict_do_nothing(index_elements=["plant_id", "kind"], index_where=text("emerged_on IS NULL"))
    )
    logger.info("[lay_brood] garden=%s kind=%s plant=%s", garden.id, kind, plant_id)
