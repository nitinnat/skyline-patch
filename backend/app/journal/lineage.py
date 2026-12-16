from datetime import date, datetime

from pydantic import BaseModel, Field, computed_field
from sqlalchemy import ColumnElement, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased, selectinload

from app.catalogue.propagation import METHODS, Method
from app.clock import garden_today
from app.garden.schemas import PlantLook
from app.models import CareLog, Garden, LogAction, Plant

# The rooting jars the cottage's kitchen sill holds.
SILL = 6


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


async def newest(session: AsyncSession, garden: Garden, limit: int, *where: ColumnElement[bool]) -> list[PropagationOut]:
    rows = await session.execute(
        select(CareLog.id, CareLog.action, CareLog.created_at, Plant)
        .join(Plant, Plant.id == CareLog.plant_id)
        .where(CareLog.garden_id == garden.id, *where)
        .order_by(CareLog.created_at.desc(), CareLog.id.desc())
        .limit(limit)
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


# The cuttings standing in rooting jars on the cottage's kitchen sill: those no pot has been set up from yet, newest
# first, as many as the sill holds.
async def rooting(session: AsyncSession, garden: Garden) -> list[PropagationOut]:
    child = aliased(Plant)
    potted = select(child.id).where(child.parent_log_id == CareLog.id).exists()
    return await newest(session, garden, SILL, CareLog.action == LogAction.cutting, ~potted)
