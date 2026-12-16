import logging
from datetime import date, datetime

from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.catalogue.service import get
from app.clock import garden_today
from app.farm.service import lock_farm
from app.kitchen.larder import read_larder
from app.kitchen.methods import BY_KEY, METHODS, Kind, MethodKey, Vessel
from app.kitchen.models import LarderUse, PantryItem
from app.models import Garden

logger = logging.getLogger(__name__)


class BatchIn(BaseModel):
    method: MethodKey
    plant_key: str = Field(min_length=1, max_length=80)


class BatchOut(BaseModel):
    id: int
    method: str
    plant_key: str
    made_on: date


class JarOut(BaseModel):
    id: int
    name: str
    method: str
    vessel: Vessel
    plant_key: str
    color: str
    made_on: date


class SourceOut(BaseModel):
    title: str
    url: str


class PageOut(BaseModel):
    key: str
    name: str
    kind: Kind
    vessel: Vessel
    produce: str
    takes: list[str]
    amount: int
    source: SourceOut
    batches: int
    first_made: date | None


class BookOut(BaseModel):
    methods: list[PageOut]


async def read_book(session: AsyncSession, garden: Garden) -> BookOut:
    made = {
        method: (batches, first)
        for method, batches, first in await session.execute(
            select(PantryItem.method, func.count(), func.min(PantryItem.made_on))
            .where(PantryItem.garden_id == garden.id)
            .group_by(PantryItem.method)
        )
    }
    return BookOut(methods=[
        PageOut(
            key=method.key, name=method.name, kind=method.kind, vessel=method.vessel, produce=method.produce,
            takes=list(method.takes), amount=method.amount,
            source=SourceOut(title=method.source.title, url=method.source.url),
            batches=made.get(method.key, (0, None))[0], first_made=made.get(method.key, (0, None))[1],
        )
        for method in METHODS
    ])


# A batch takes its produce from the larder and stands in the pantry. Batches queue on the garden row, so two made at
# once both see what the other took and the larder never goes below nothing.
async def make_batch(session: AsyncSession, garden: Garden, body: BatchIn, now: datetime) -> BatchOut:
    method = BY_KEY[body.method]
    if body.plant_key not in method.takes:
        raise HTTPException(422, f"{method.name} is not made from that.")
    await lock_farm(session, garden)
    stock = {line.plant_key: line.count for shelf in (await read_larder(session, garden)).shelves for line in shelf.lines}
    if stock.get(body.plant_key, 0) < method.amount:
        raise HTTPException(409, f"{method.name} takes {method.amount} from the larder, and there is not enough yet.")
    today = garden_today(garden.timezone, now)
    use = LarderUse(garden_id=garden.id, plant_key=body.plant_key, amount=method.amount, used_on=today, reason=method.key)
    session.add(use)
    await session.flush()
    item = PantryItem(garden_id=garden.id, larder_use_id=use.id, method=method.key, plant_key=body.plant_key, made_on=today)
    session.add(item)
    await session.commit()
    logger.info("[make_batch] garden=%s method=%s plant_key=%s amount=%s item=%s", garden.id, method.key, body.plant_key, method.amount, item.id)
    return BatchOut(id=item.id, method=item.method, plant_key=item.plant_key, made_on=item.made_on)


# The pantry, in the order its batches were made, each in its method's vessel and the colour of what went into it.
async def read_pantry(session: AsyncSession, garden: Garden) -> list[JarOut]:
    items = await session.scalars(select(PantryItem).where(PantryItem.garden_id == garden.id).order_by(PantryItem.id))
    jars = []
    for item in items:
        method, look = BY_KEY[item.method], get(item.plant_key).look
        jars.append(JarOut(
            id=item.id, name=method.name, method=item.method, vessel=method.vessel, plant_key=item.plant_key,
            color=look.fruit_color or look.leaf_color, made_on=item.made_on,
        ))
    logger.info("[read_pantry] garden=%s jars=%s", garden.id, len(jars))
    return jars
