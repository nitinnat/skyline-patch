import logging
from datetime import date, timedelta
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.farm.catalogue import PLOTS
from app.interior.catalogue import PRESSED_FRAME
from app.interior.models import OwnedFurniture
from app.models import Area, AreaKind, Garden, LandPlot, Plant, Pot, Stage
from app.restoration.natives import mix_for, region_at
from app.workshop.meadow import in_bloom
from app.workshop.models import Bunch, Frame, Pressing
from app.workshop.rack_models import Drying

logger = logging.getLogger(__name__)

# Royal Horticultural Society, "Pressing flowers and leaves": in a wooden plant press, "leave for 2-4 weeks to fully
# dry out". The farm's press takes the short end.
PRESS_DAYS = 14
PRESS_SOURCE = "https://www.rhs.org.uk/education-learning/school-gardening/resources/gardening-club/pressing-flowers-and-leaves"
WILDFLOWERS = "Wildflowers"


async def blooming_plants(session: AsyncSession, garden: Garden, pot_id: int | None = None) -> list[Plant]:
    """The blooming plant of each of his pots and beds out on the farm, the first one planted where a bed has more."""
    query = (
        select(Plant)
        .join(Pot, Pot.id == Plant.pot_id)
        .join(Area, Area.id == Pot.area_id)
        .where(Area.garden_id == garden.id, Area.kind != AreaKind.indoor, Area.removed_at.is_(None))
        .where(Pot.removed_at.is_(None), Plant.removed_at.is_(None), Plant.stage == Stage.blooming)
        .options(selectinload(Plant.care_profile))
        .order_by(Plant.pot_id, Plant.id)
    )
    plants = await session.scalars(query if pot_id is None else query.where(Pot.id == pot_id))
    first: dict[int, Plant] = {}
    for plant in plants:
        first.setdefault(plant.pot_id, plant)
    return list(first.values())


async def blooming_meadows(session: AsyncSession, garden: Garden, today: date) -> list[LandPlot]:
    natives = mix_for(region_at(garden.latitude, garden.longitude))
    plots = await session.scalars(
        select(LandPlot).where(LandPlot.garden_id == garden.id, LandPlot.future == "meadow", LandPlot.sown_on.is_not(None))
        .order_by(LandPlot.id)
    )
    return [plot for plot in plots if in_bloom(plot.sown_on, today, natives)]


async def gathered_today(session: AsyncSession, garden: Garden, today: date) -> set[tuple[str, int]]:
    rows = await session.execute(
        select(Bunch.source_kind, Bunch.source_id).where(Bunch.garden_id == garden.id, Bunch.gathered_on == today)
    )
    return {(kind, source) for kind, source in rows}


def bunch_out(bunch: Bunch, plant: Plant | None) -> dict[str, Any]:
    return {"id": bunch.id, "name": bunch.name, "gathered_on": bunch.gathered_on, "plant": plant}


def pressing_out(pressing: Pressing, bunch: Bunch, plant: Plant | None, today: date) -> dict[str, Any]:
    return {"id": pressing.id, "bunch": bunch_out(bunch, plant), "started_on": pressing.started_on,
            "ready_on": pressing.ready_on, "days_left": max(0, (pressing.ready_on - today).days),
            "ready": today >= pressing.ready_on}


async def bunches(session: AsyncSession, garden: Garden) -> tuple[list[tuple[Bunch, Pressing | None]], dict[int, Plant]]:
    """Every bunch he has gathered and not hung to dry, with its pressing, if pressed, and the plants they came from."""
    rows = await session.execute(
        select(Bunch, Pressing)
        .outerjoin(Pressing, Pressing.bunch_id == Bunch.id)
        .outerjoin(Drying, Drying.bunch_id == Bunch.id)
        .where(Bunch.garden_id == garden.id, Drying.id.is_(None))
        .order_by(Bunch.gathered_on, Bunch.id)
    )
    pairs = list(rows.tuples())
    ids = {bunch.plant_id for bunch, _ in pairs if bunch.plant_id is not None}
    plants = await session.scalars(select(Plant).where(Plant.id.in_(ids)).options(selectinload(Plant.care_profile)))
    return pairs, {plant.id: plant for plant in plants}


def frame_out(frame: Frame, pairs: list[tuple[Bunch, Pressing | None]], plants: dict[int, Plant]) -> dict[str, Any]:
    return {"id": frame.id, "furniture_id": frame.furniture_id, "made_on": frame.made_on,
            "flowers": [bunch_out(bunch, plants.get(bunch.plant_id)) for bunch, pressing in pairs
                        if pressing is not None and pressing.frame_id == frame.id]}


async def workshop_view(session: AsyncSession, garden: Garden, today: date) -> dict[str, Any]:
    taken = await gathered_today(session, garden, today)
    sources = [
        {"kind": "pot", "id": plant.pot_id, "name": plant.name, "plot_key": None, "plant": plant,
         "gathered": ("pot", plant.pot_id) in taken}
        for plant in await blooming_plants(session, garden)
    ] + [
        {"kind": "plot", "id": plot.id, "name": PLOTS[plot.plot_key].name, "plot_key": plot.plot_key,
         "plant": None, "gathered": ("plot", plot.id) in taken}
        for plot in await blooming_meadows(session, garden, today)
    ]
    pairs, plants = await bunches(session, garden)
    frames = await session.scalars(select(Frame).where(Frame.garden_id == garden.id).order_by(Frame.id))
    return {
        "sources": sources,
        "basket": [bunch_out(bunch, plants.get(bunch.plant_id)) for bunch, pressing in pairs if pressing is None],
        "pressings": [
            pressing_out(pressing, bunch, plants.get(bunch.plant_id), today)
            for bunch, pressing in sorted(((b, p) for b, p in pairs if p is not None and p.frame_id is None),
                                          key=lambda pair: pair[1].id)
        ],
        "frames": [frame_out(frame, pairs, plants) for frame in frames],
        "press_days": PRESS_DAYS,
        "source": PRESS_SOURCE,
    }


async def gather(session: AsyncSession, garden: Garden, kind: str, source_id: int, today: date) -> dict[str, Any]:
    plant = None
    if kind == "pot":
        owned = await session.scalar(
            select(Pot.id).join(Area, Area.id == Pot.area_id)
            .where(Pot.id == source_id, Area.garden_id == garden.id, Pot.removed_at.is_(None))
        )
        if owned is None:
            raise HTTPException(404, "No such pot.")
        found = await blooming_plants(session, garden, source_id)
        if not found:
            raise HTTPException(409, "Nothing is in flower there.")
        plant = found[0]
        name = plant.name
    else:
        plot = await session.scalar(select(LandPlot.id).where(LandPlot.id == source_id, LandPlot.garden_id == garden.id))
        if plot is None:
            raise HTTPException(404, "No such land.")
        if all(meadow.id != plot for meadow in await blooming_meadows(session, garden, today)):
            raise HTTPException(409, "Nothing is in flower there.")
        name = WILDFLOWERS
    bunch_id = await session.scalar(
        insert(Bunch)
        .values(garden_id=garden.id, source_kind=kind, source_id=source_id, plant_id=plant and plant.id, name=name,
                gathered_on=today)
        .on_conflict_do_nothing()
        .returning(Bunch.id)
    )
    if bunch_id is None:
        raise HTTPException(409, "Already gathered there today.")
    logger.info("[gather] garden=%s source=%s:%s plant=%s", garden.id, kind, source_id, plant and plant.id)
    return bunch_out(await session.get_one(Bunch, bunch_id), plant)


async def press(session: AsyncSession, garden: Garden, bunch_id: int, today: date) -> dict[str, Any]:
    bunch = await session.scalar(select(Bunch).where(Bunch.id == bunch_id, Bunch.garden_id == garden.id))
    if bunch is None:
        raise HTTPException(404, "No such bunch.")
    if await session.scalar(select(Drying.id).where(Drying.bunch_id == bunch.id)):
        raise HTTPException(409, "That bunch is on the drying rack.")
    pressing_id = await session.scalar(
        insert(Pressing)
        .values(garden_id=garden.id, bunch_id=bunch.id, started_on=today, ready_on=today + timedelta(days=PRESS_DAYS))
        .on_conflict_do_nothing()
        .returning(Pressing.id)
    )
    if pressing_id is None:
        raise HTTPException(409, "That bunch is already in the press.")
    pressing = await session.get_one(Pressing, pressing_id)
    plant = await session.scalar(
        select(Plant).where(Plant.id == bunch.plant_id).options(selectinload(Plant.care_profile))
    ) if bunch.plant_id else None
    logger.info("[press] garden=%s bunch=%s ready_on=%s", garden.id, bunch.id, pressing.ready_on)
    return pressing_out(pressing, bunch, plant, today)


async def make_frame(session: AsyncSession, garden: Garden, pressing_ids: list[int], today: date) -> dict[str, Any]:
    """Mounts finished pressings in a new frame, a wall piece that goes to the shed."""
    pressings = (await session.scalars(
        select(Pressing).where(Pressing.id.in_(pressing_ids), Pressing.garden_id == garden.id).with_for_update()
    )).all()
    if len(pressings) != len(pressing_ids):
        raise HTTPException(404, "No such pressing.")
    if any(pressing.frame_id is not None for pressing in pressings):
        raise HTTPException(409, "That pressing is already framed.")
    if any(today < pressing.ready_on for pressing in pressings):
        raise HTTPException(409, "That pressing is not dry yet.")
    furniture = OwnedFurniture(garden_id=garden.id, item_key=PRESSED_FRAME.key)
    session.add(furniture)
    await session.flush()
    frame = Frame(garden_id=garden.id, furniture_id=furniture.id, made_on=today)
    session.add(frame)
    await session.flush()
    for pressing in pressings:
        pressing.frame_id = frame.id
    logger.info("[make_frame] garden=%s frame=%s furniture=%s pressings=%s", garden.id, frame.id, furniture.id, pressing_ids)
    return frame_out(frame, *await bunches(session, garden))
