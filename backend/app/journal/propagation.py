import logging
from datetime import date, datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, computed_field
from sqlalchemy import ColumnElement, Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased, selectinload

from app.catalogue.propagation import ACTIONS, METHODS, Method, Viability, viability_of
from app.clock import garden_today
from app.deps import current_garden, get_now, get_session
from app.garden.deps import get_plant
from app.garden.schemas import PlantLook
from app.models import CareLog, Garden, LogAction, Plant
from app.quests.actions import add_answer, can_undo, care_at, check_planted_by, earlier, lock_pots, on_day
from app.journal.schemas import Kin
from app.quests.schemas import FedOut, WateringDay

logger = logging.getLogger(__name__)
router = APIRouter()

CARE: dict[Method, str] = {"cutting": "cutting", "division": "division", "seed": "seed saving"}
LOGGED: dict[Method, str] = {
    "cutting": "Logged a cutting from the {} {}.",
    "division": "Logged a division of the {} {}.",
    "seed": "Logged seed saved from the {} {}.",
}


# A list of the newest is all a new pot picks its parent from.
RECENT = 20


class PropagatedIn(BaseModel):
    method: Method
    on: WateringDay | None = None


class Parent(PlantLook):
    id: int
    name: str
    variety: str | None
    removed_at: datetime | None = Field(exclude=True)

    @computed_field
    def growing(self) -> bool:
        return self.removed_at is None


class PropagationOut(BaseModel):
    log_id: int
    method: Method
    on: date
    plant: Parent


class PacketOut(BaseModel):
    """Seed he saved, its year the day he saved it; `sown` counts the plants grown from it."""

    log_id: int
    saved_on: date
    parent: Parent
    viability: Viability | None
    sown: int


def kin(garden: Garden, plant: Plant, action: LogAction, at: datetime) -> Kin:
    return Kin(
        plant_id=plant.id, name=plant.name, method=METHODS[action], on=garden_today(garden.timezone, at),
        growing=plant.removed_at is None,
    )


def linked(garden: Garden, *where: ColumnElement[bool]) -> Select:
    return (
        select(CareLog.action, CareLog.created_at, Plant)
        .where(CareLog.garden_id == garden.id, CareLog.action.in_(METHODS), *where)
        .order_by(Plant.id)
    )


async def family(session: AsyncSession, garden: Garden, plant: Plant) -> tuple[Kin | None, list[Kin]]:
    """The plant a pot grew from and the pots grown from it, as he linked them; each holds the day it was taken."""
    parent = (await session.execute(
        linked(garden, CareLog.id == plant.parent_log_id).join(Plant, Plant.id == CareLog.plant_id)
    )).one_or_none()
    children = await session.execute(
        linked(garden, CareLog.plant_id == plant.id).join(Plant, Plant.parent_log_id == CareLog.id)
    )
    return (
        kin(garden, parent.Plant, parent.action, parent.created_at) if parent else None,
        [kin(garden, child, action, at) for action, at, child in children],
    )


@router.get("/propagations", response_model=list[PropagationOut])
async def propagations(
    garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> list[PropagationOut]:
    rows = await session.execute(
        select(CareLog.id, CareLog.action, CareLog.created_at, Plant)
        .join(Plant, Plant.id == CareLog.plant_id)
        .where(CareLog.garden_id == garden.id, CareLog.action.in_(METHODS))
        .order_by(CareLog.created_at.desc(), CareLog.id.desc())
        .limit(RECENT)
        .options(selectinload(Plant.care_profile))
    )
    return [
        PropagationOut(
            log_id=log_id,
            method=METHODS[action],
            on=garden_today(garden.timezone, at),
            plant=Parent.model_validate(plant),
        )
        for log_id, action, at, plant in rows
    ]


# Every packet he has saved, newest first. Viability is how long seed typically keeps, never a date it runs out.
@router.get("/seed-tin", response_model=list[PacketOut])
async def seed_tin(
    garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> list[PacketOut]:
    child = aliased(Plant)
    sown = select(func.count()).where(child.parent_log_id == CareLog.id).scalar_subquery()
    rows = await session.execute(
        select(CareLog.id, CareLog.created_at, Plant, sown)
        .join(Plant, Plant.id == CareLog.plant_id)
        .where(CareLog.garden_id == garden.id, CareLog.action == LogAction.seed_saved)
        .order_by(CareLog.created_at.desc(), CareLog.id.desc())
        .options(selectinload(Plant.care_profile))
    )
    return [
        PacketOut(
            log_id=log_id,
            saved_on=garden_today(garden.timezone, at),
            parent=Parent.model_validate(plant),
            viability=viability_of(plant.care_profile.catalogue_key),
            sown=count,
        )
        for log_id, at, plant, count in rows
    ]


# A record of real propagation: one log per method, plant and garden day, paying nothing and asking for nothing.
@router.post("/plants/{plant_id}/propagated", response_model=FedOut, status_code=201)
async def propagated(
    body: PropagatedIn,
    plant: Plant = Depends(get_plant),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> FedOut:
    today = garden_today(garden.timezone, now)
    on = body.on or today
    at = care_at(garden, today, on, now, CARE[body.method])
    if plant.created_at:
        check_planted_by(garden, plant.created_at, on)
    await lock_pots(session, [plant.pot_id])
    action = ACTIONS[body.method]
    log_id = await session.scalar(
        select(CareLog.id).where(CareLog.plant_id == plant.id, CareLog.action == action, on_day(garden, on)).limit(1)
    )
    if log_id is None:
        log_id = await add_answer(session, garden, now, at, {}, pot_id=plant.pot_id, plant_id=plant.id, action=action)
    result = FedOut(
        log_id=log_id,
        can_undo=await can_undo(session, garden, log_id, now),
        message=LOGGED[body.method].format(plant.name, earlier(on, today)),
    )
    await session.commit()
    logger.info("[propagated] plant=%s method=%s on=%s log=%s", plant.id, body.method, on, log_id)
    return result
