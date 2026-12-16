import logging
from collections.abc import Iterable
from dataclasses import asdict
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.beds.models import BedPlanting
from app.beds.service import bed_crop, claim_squares
from app.beds.store import bed_areas
from app.clock import garden_today
from app.farm.catalogue import GREENHOUSE
from app.farm.purchases import spend
from app.farm.service import lock_farm, reconcile_decorations
from app.garden.footprints import Footprint
from app.catalogue import Entry
from app.garden.service import Propagated, catalogue_entry, lock_area, lock_pot, propagated_from
from app.greenhouse.catalogue import BENCH_TRAYS, TRAY_CELLS
from app.greenhouse.models import Sowing
from app.greenhouse.schemas import PlantOutIn, SowIn
from app.greenhouse.view import IN_TRAYS, outlook_of
from app.models import Area, AreaKind, Garden, LogAction, Plant, Pot, PotSize, Stage, Sun
from app.profiles.service import get_or_create_profile
from app.quests.actions import add_log

logger = logging.getLogger(__name__)


async def greenhouse_area(session: AsyncSession, garden: Garden) -> Area | None:
    return await session.scalar(
        select(Area).where(Area.garden_id == garden.id, Area.kind == AreaKind.nursery, Area.removed_at.is_(None))
    )


async def build_greenhouse(session: AsyncSession, garden: Garden) -> int:
    """Building queues on the garden row with placing decorations, so a second tap finds it built and pays nothing.
    Its seed trays are pots in an area of its own, which Setup never shows. Decorations on its plot go back to the
    shed."""
    await lock_farm(session, garden)
    if await greenhouse_area(session, garden) is not None:
        raise HTTPException(409, f"The {GREENHOUSE.name.lower()} is already built.")
    coins = await spend(session, garden, GREENHOUSE.price, GREENHOUSE.level)
    count = await session.scalar(select(func.count()).select_from(Area).where(Area.garden_id == garden.id))
    session.add(
        Area(
            garden_id=garden.id, name="Greenhouse", width_ft=BENCH_TRAYS, depth_ft=1, sun=Sun.S, rain_reaches=False,
            sort_order=count, kind=AreaKind.nursery,
        )
    )
    await session.flush()
    await reconcile_decorations(session, garden)
    logger.info("[build_greenhouse] garden=%s price=%s coins=%s", garden.id, GREENHOUSE.price, coins)
    return coins


async def add_tray(session: AsyncSession, garden: Garden, now: datetime) -> Pot:
    area = await greenhouse_area(session, garden)
    if area is None:
        raise HTTPException(409, "Build the greenhouse first.")
    taken = {footprint.x for footprint in (await lock_area(session, area)).values()}
    slot = next((x for x in range(BENCH_TRAYS) if x not in taken), None)
    if slot is None:
        raise HTTPException(409, "The benches are full.")
    tray = Pot(area_id=area.id, x=slot, y=0, size=PotSize.S, created_at=now)
    session.add(tray)
    await session.flush()
    logger.info("[add_tray] garden=%s tray=%s slot=%s", garden.id, tray.id, slot)
    return tray


def free_run(sown: Iterable[tuple[int, int]], cells: int) -> int | None:
    """The first cell of the first run of `cells` empty cells, in reading order; `sown` are (first cell, cells)."""
    used = {first + k for first, count in sown for k in range(count)}
    return next((at for at in range(TRAY_CELLS - cells + 1) if not used & set(range(at, at + cells))), None)


async def seed_source(session: AsyncSession, garden: Garden, body: SowIn) -> Entry | Propagated:
    if body.packet is None:
        return catalogue_entry(body.catalogue_key)
    source = await propagated_from(session, garden.id, body.packet)
    if source.log.action is not LogAction.seed_saved:
        raise HTTPException(422, "Choose a packet from your seed tin.")
    return source


async def seedlings(session: AsyncSession, source: Entry | Propagated, body: SowIn, now: datetime) -> Plant:
    """Seed from the tin grows under its parent's name and care and names the packet; seed may not come true, so it
    takes no variety he does not give."""
    if isinstance(source, Propagated):
        return Plant(
            care_profile=source.parent.care_profile, name=source.parent.name, variety=body.variety,
            stage=Stage.seedling, created_at=now, parent_log_id=source.log.id,
        )
    return Plant(
        care_profile=await get_or_create_profile(session, source), name=source.name, variety=body.variety,
        stage=Stage.seedling, created_at=now,
    )


async def sow(session: AsyncSession, garden: Garden, tray_id: int, body: SowIn, now: datetime) -> Sowing:
    source = await seed_source(session, garden, body)
    today = garden_today(garden.timezone, now)
    sown_on = body.sown_on or today
    if sown_on > today:
        raise HTTPException(422, "Seeds can't be sown on a day still to come.")
    tray = await session.scalar(select(Pot).join(Area).where(Pot.id == tray_id, Area.garden_id == garden.id, *IN_TRAYS))
    if tray is None:
        raise HTTPException(404, "Tray not found.")
    await lock_pot(session, tray.id)
    sown = await session.execute(
        select(Sowing.first_cell, Sowing.cells)
        .join(Plant, Plant.id == Sowing.plant_id)
        .where(Plant.pot_id == tray.id, Plant.removed_at.is_(None))
    )
    first = free_run(sown.all(), body.cells)
    if first is None:
        raise HTTPException(409, f"This tray has no run of {body.cells} empty cells.")
    plant = await seedlings(session, source, body, now)
    plant.pot_id = tray.id
    session.add(plant)
    await session.flush()
    sowing = Sowing(plant_id=plant.id, first_cell=first, cells=body.cells, sown_on=sown_on)
    session.add(sowing)
    await add_log(session, garden, now, pot_id=tray.id, plant_id=plant.id, action=LogAction.sown)
    logger.info(
        "[sow] garden=%s tray=%s plant=%s species=%s packet=%s cells=%s-%s sown_on=%s",
        garden.id, tray.id, plant.id, plant.care_profile.catalogue_key, body.packet, first, first + body.cells - 1, sown_on,
    )
    return sowing


async def tray_sowing(session: AsyncSession, garden: Garden, plant_id: int) -> tuple[Sowing, Plant]:
    found = (
        await session.execute(
            select(Sowing, Plant)
            .join(Plant, Plant.id == Sowing.plant_id)
            .join(Pot, Pot.id == Plant.pot_id)
            .join(Area, Area.id == Pot.area_id)
            .where(Sowing.plant_id == plant_id, Area.garden_id == garden.id, Plant.removed_at.is_(None), *IN_TRAYS)
            .options(selectinload(Plant.care_profile))
        )
    ).one_or_none()
    if found is None:
        raise HTTPException(404, "No seedlings of that plant are in a tray.")
    sowing, plant = found
    return sowing, plant


async def mark_sprouted(session: AsyncSession, garden: Garden, plant_id: int, now: datetime) -> None:
    sowing, plant = await tray_sowing(session, garden, plant_id)
    if sowing.sprouted_on is not None:
        return
    sowing.sprouted_on = garden_today(garden.timezone, now)
    await add_log(session, garden, now, pot_id=plant.pot_id, plant_id=plant.id, action=LogAction.sprouted)
    logger.info("[sprouted] garden=%s plant=%s on=%s", garden.id, plant.id, sowing.sprouted_on)


async def up_sowing(session: AsyncSession, garden: Garden, plant_id: int, now: datetime) -> tuple[Sowing, Plant]:
    sowing, plant = await tray_sowing(session, garden, plant_id)
    if outlook_of(sowing, plant, garden_today(garden.timezone, now)).phase == "sown":
        raise HTTPException(409, "Wait until the seedlings are up.")
    return sowing, plant


async def move_plant(session: AsyncSession, plant: Plant, pot_id: int) -> None:
    moved = await session.scalar(
        update(Plant)
        .where(Plant.id == plant.id, Plant.pot_id == plant.pot_id, Plant.removed_at.is_(None))
        .values(pot_id=pot_id)
        .returning(Plant.id)
        .execution_options(synchronize_session=False)
    )
    if moved is None:
        raise HTTPException(409, "Those seedlings have already moved.")


async def pot_up(session: AsyncSession, garden: Garden, plant_id: int, pot_id: int, now: datetime) -> None:
    """The seedlings move to the pot as the same plant, so its sowing, its sprouting and everything logged against it
    go with it; the tray's own waterings stay with the tray."""
    sowing, plant = await up_sowing(session, garden, plant_id, now)
    target = await session.scalar(
        select(Pot.id)
        .join(Area)
        .where(Pot.id == pot_id, Pot.removed_at.is_(None), Area.garden_id == garden.id, Area.removed_at.is_(None))
        .where(Area.kind != AreaKind.nursery)
    )
    if target is None:
        raise HTTPException(404, "Pot not found.")
    if await session.scalar(bed_areas().where(Pot.id == target)) is not None:
        raise HTTPException(409, "Plant seedlings out into a vegetable bed's squares instead.")
    await lock_pot(session, target)
    await move_plant(session, plant, target)
    await add_log(session, garden, now, pot_id=target, plant_id=plant.id, action=LogAction.potted_up)
    logger.info("[pot_up] garden=%s plant=%s tray=%s pot=%s", garden.id, plant.id, plant.pot_id, target)


async def plant_out(
    session: AsyncSession, garden: Garden, plant_id: int, body: PlantOutIn, now: datetime
) -> tuple[int, int]:
    """The seedlings go into a vegetable bed's free squares as the same plant, so the planting keeps its sowing, its
    sprouting and its journal, and grows on from the day it came up. Squares that take fewer plants than were sown
    leave the rest in the tray as a sowing of their own, on its last cells. Returns how many went out and how many
    stay."""
    sowing, plant = await up_sowing(session, garden, plant_id, now)
    spot = Footprint(body.x, body.y, body.w, body.h)
    entry = bed_crop(plant.care_profile.catalogue_key)
    bed, _, rule = await claim_squares(session, garden, body.decoration_id, entry, spot)
    planted = min(sowing.cells, rule.count(body.w, body.h))
    left = sowing.cells - planted
    tray_id = plant.pot_id
    await move_plant(session, plant, bed.pot_id)
    today = garden_today(garden.timezone, now)
    session.add(
        BedPlanting(plant_id=plant.id, **asdict(spot), count=planted, sown_on=sowing.sown_on, planted_out_on=today)
    )
    if left:
        rest = Plant(
            pot_id=tray_id, care_profile=plant.care_profile, name=plant.name, variety=plant.variety, stage=plant.stage,
            created_at=plant.created_at,
        )
        session.add(rest)
        await session.flush()
        session.add(
            Sowing(
                plant_id=rest.id, first_cell=sowing.first_cell + planted, cells=left, sown_on=sowing.sown_on,
                sprouted_on=sowing.sprouted_on,
            )
        )
    sowing.cells = planted
    await add_log(session, garden, now, pot_id=bed.pot_id, plant_id=plant.id, action=LogAction.planted_out)
    logger.info(
        "[plant_out] garden=%s plant=%s tray=%s bed=%s squares=%sx%s at=%s,%s planted=%s left=%s",
        garden.id, plant.id, tray_id, bed.decoration.id, body.w, body.h, body.x, body.y, planted, left,
    )
    return planted, left
