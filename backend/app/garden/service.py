import logging
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime

import httpx
from fastapi import HTTPException
from sqlalchemy import ColumnElement, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.catalogue import Entry, get, match_scientific_name
from app.catalogue.lookup import OnlinePlant, look_up
from app.catalogue.propagation import METHODS
from app.garden.deps import LIVE_PLANTS, POTS
from app.garden.footprints import Footprint
from app.garden.schemas import PlantCreate
from app.models import Area, AreaKind, CareLog, Garden, LogAction, Plant, Pot, Quest, QuestStatus
from app.profiles.service import get_or_create_profile

logger = logging.getLogger(__name__)

REMOVED_WITH_POT = "Removed with its pot"
QUESTS_LOCK = 2

# Writers lock rows in one order, area, then pots by id, then their plants, the quest write lock and quests, then the
# garden, so no two of them wait on each other. Each lock re-reads the row and refuses one that was removed while the
# request waited for it. Quest sync takes the weather and quest write locks and quest rows only, and every caller
# commits it before an action takes any lock here. Sync and the actions still meet on quest rows, so every statement
# that locks several of them takes them through `lock_quests`, in its order.


async def lock_area(session: AsyncSession, area: Area) -> dict[int, Footprint]:
    """Pots in one area are placed one request at a time: the area's row stays locked until the commit, and the
    footprints are read after the lock, so two requests never both find the same cells free."""
    locked = await session.scalar(
        select(Area)
        .where(Area.id == area.id, Area.removed_at.is_(None))
        .with_for_update(key_share=True)
        .options(POTS)
        .execution_options(populate_existing=True)
    )
    if locked is None:
        raise HTTPException(404, "Area not found.")
    rows = await session.execute(
        select(Pot.id, Pot.x, Pot.y, Pot.w, Pot.h).where(Pot.area_id == area.id, Pot.removed_at.is_(None))
    )
    return {pot_id: Footprint(x, y, w, h) for pot_id, x, y, w, h in rows}


async def remove_plant(session: AsyncSession, plant: Plant, reason: str, now: datetime) -> None:
    """The caller holds the pot's lock. A plant another request removed while this one waited for it is refused, so
    a plant is removed once."""
    removed = await session.scalar(
        update(Plant)
        .where(Plant.id == plant.id, Plant.removed_at.is_(None))
        .values(removed_at=now, removed_reason=reason)
        .returning(Plant.id)
    )
    if removed is None:
        raise HTTPException(404, "Plant not found.")


async def lock_pot(session: AsyncSession, pot_id: int) -> None:
    """FOR NO KEY UPDATE, so care log rows that reference the pot can still be inserted. The pot is re-read under the
    lock, so a request that waited acts on what the request before it committed."""
    locked = await session.scalar(
        select(Pot)
        .where(Pot.id == pot_id, Pot.removed_at.is_(None))
        .with_for_update(key_share=True)
        .options(LIVE_PLANTS)
        .execution_options(populate_existing=True)
    )
    if locked is None:
        raise HTTPException(404, "Pot not found.")


async def lock_quest_writes(session: AsyncSession, garden_id: int) -> None:
    """Held by whoever writes quest rows by a predicate after locking them, so no sync opens or adds a row in between
    that the write would then lock out of order."""
    await session.execute(select(func.pg_advisory_xact_lock(QUESTS_LOCK, garden_id)))


async def lock_quests(session: AsyncSession, *where: ColumnElement[bool]) -> None:
    await session.execute(select(Quest.id).where(*where).order_by(Quest.pot_id, Quest.kind, Quest.id).with_for_update())


def require_free(spot: Footprint, area: Area, taken: Iterable[Footprint]) -> None:
    if not spot.inside(area.width_ft, area.depth_ft):
        raise HTTPException(409, "The pot must sit inside the area.")
    if any(spot.overlaps(other) for other in taken):
        raise HTTPException(409, "That spot already has a pot.")


async def commit_pot(session: AsyncSession) -> None:
    try:
        await session.commit()
    except IntegrityError as exc:
        constraint = exc.orig.__cause__.constraint_name
        if constraint != "uq_pots_area_cell":
            logger.exception("[commit_pot] constraint=%s", constraint)
            raise
        raise HTTPException(409, "That spot already has a pot.") from None


def catalogue_entry(key: str) -> Entry:
    entry = get(key)
    if entry is None:
        raise HTTPException(422, "That plant is not in the catalogue.")
    return entry


async def remove_pots(session: AsyncSession, garden: Garden, which: ColumnElement[bool], now: datetime) -> None:
    """Statements rather than loaded objects, so a plant another request added while this one waited for the pot's
    lock is removed with it."""
    pots = list(await session.scalars(
        select(Pot.id).where(which, Pot.removed_at.is_(None)).order_by(Pot.id).with_for_update(key_share=True)
    ))
    await session.execute(update(Pot).where(Pot.id.in_(pots)).values(removed_at=now))
    plants = list(await session.scalars(
        update(Plant)
        .where(Plant.pot_id.in_(pots), Plant.removed_at.is_(None))
        .values(removed_at=now, removed_reason=REMOVED_WITH_POT)
        .returning(Plant.id)
    ))
    await lock_quest_writes(session, garden.id)
    await lock_quests(session, Quest.pot_id.in_(pots), Quest.status == QuestStatus.open)
    expired = await session.execute(
        update(Quest).where(Quest.pot_id.in_(pots), Quest.status == QuestStatus.open).values(status=QuestStatus.expired)
    )
    logger.info("[remove_pots] pots=%s plants=%s expired=%s", pots, plants, expired.rowcount)


async def garden_tree(session: AsyncSession, garden: Garden) -> Garden:
    areas = selectinload(Garden.areas.and_(Area.removed_at.is_(None), Area.kind != AreaKind.nursery)).options(POTS)
    return (await session.execute(select(Garden).where(Garden.id == garden.id).options(areas))).scalar_one()


@dataclass(frozen=True)
class Propagated:
    log: CareLog
    parent: Plant


async def propagated_from(session: AsyncSession, garden_id: int, log_id: int) -> Propagated:
    """A logged cutting, division or saved seed of the garden's, whether or not its parent is still growing."""
    row = (await session.execute(
        select(CareLog, Plant)
        .join(Plant, Plant.id == CareLog.plant_id)
        .where(CareLog.id == log_id, CareLog.garden_id == garden_id, CareLog.action.in_(METHODS))
        .options(selectinload(Plant.care_profile))
    )).one_or_none()
    if row is None:
        raise HTTPException(422, "Choose a cutting, division or saved seed you logged.")
    return Propagated(*row)


async def plant_source(
    session: AsyncSession, garden_id: int, body: PlantCreate, http: httpx.AsyncClient, now: datetime
) -> Entry | OnlinePlant | str | Propagated:
    if body.from_log is not None:
        return await propagated_from(session, garden_id, body.from_log)
    if body.catalogue_key is not None:
        return catalogue_entry(body.catalogue_key)
    if body.scientific_name is None:
        return body.name
    entry = match_scientific_name(body.scientific_name, body.common_name)
    if entry is not None:
        return entry
    plant = await look_up(body.scientific_name, body.common_name, http, now)
    logger.info(
        "[create_plant] online pick inat_id=%s species=%s matched=%s notes=%s",
        body.inat_id, plant.scientific_name, plant.estimate.matched, plant.notes is not None,
    )
    return plant


async def new_plant(
    session: AsyncSession, body: PlantCreate, source: Entry | OnlinePlant | str | Propagated, now: datetime
) -> Plant:
    if isinstance(source, Propagated):
        # A cutting or division is the parent again; saved seed may not come true, so it does not take the variety.
        clone = source.log.action is not LogAction.seed_saved
        parent = source.parent
        return Plant(
            care_profile=parent.care_profile,
            name=parent.name,
            variety=body.variety or (parent.variety if clone else None),
            stage=body.stage,
            created_at=now,
            parent_log_id=source.log.id,
        )
    profile = await get_or_create_profile(session, source)
    name = source if isinstance(source, str) else source.name
    return Plant(care_profile=profile, name=name, variety=body.variety, stage=body.stage, created_at=now)
