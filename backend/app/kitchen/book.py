import logging
from collections import defaultdict
from datetime import date, datetime
from zoneinfo import ZoneInfo

from fastapi import HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.catalogue.service import get
from app.clock import garden_today
from app.farm.service import lock_farm
from app.hens.service import EGG_COLOR, EGG_NAME, EGGS
from app.kitchen.larder import read_larder
from app.kitchen.methods import BY_KEY, METHODS, Kind, MethodKey, Vessel
from app.kitchen.models import LarderUse, PantryItem
from app.models import Garden
from app.quests.photos import photo_url, stored_photo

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
    made_real: bool


# One batch of a method, and whether he logged making it in his real kitchen too, with its photo.
class MadeOut(BaseModel):
    id: int
    produce: str
    made_on: date
    made_real_on: date | None
    photo_url: str | None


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
    made: list[MadeOut]


class BookOut(BaseModel):
    methods: list[PageOut]


# The name and colour of what a batch was made from: a catalogue plant's, or the farm's eggs.
def produce(plant_key: str) -> tuple[str, str]:
    if plant_key == EGGS:
        return EGG_NAME, EGG_COLOR
    entry = get(plant_key)
    return entry.name, entry.look.fruit_color or entry.look.leaf_color


def made_out(item: PantryItem, zone: ZoneInfo) -> MadeOut:
    return MadeOut(
        id=item.id, produce=produce(item.plant_key)[0], made_on=item.made_on,
        made_real_on=item.made_real_at and item.made_real_at.astimezone(zone).date(),
        photo_url=item.photo_path and photo_url(item.photo_path),
    )


async def read_book(session: AsyncSession, garden: Garden) -> BookOut:
    zone = ZoneInfo(garden.timezone)
    made = defaultdict(list)
    for item in await session.scalars(select(PantryItem).where(PantryItem.garden_id == garden.id).order_by(PantryItem.id)):
        made[item.method].append(made_out(item, zone))
    return BookOut(methods=[
        PageOut(
            key=method.key, name=method.name, kind=method.kind, vessel=method.vessel, produce=method.produce,
            takes=list(method.takes), amount=method.amount,
            source=SourceOut(title=method.source.title, url=method.source.url),
            batches=len(made[method.key]), first_made=made[method.key][0].made_on if made[method.key] else None,
            made=made[method.key],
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
        method = BY_KEY[item.method]
        jars.append(JarOut(
            id=item.id, name=method.name, method=item.method, vessel=method.vessel, plant_key=item.plant_key,
            color=produce(item.plant_key)[1], made_on=item.made_on, made_real=item.made_real_at is not None,
        ))
    logger.info("[read_pantry] garden=%s jars=%s", garden.id, len(jars))
    return jars


# He made this batch in his real kitchen too. It is logged once, with the photo he took of it if he has one; the photo
# is stripped of its metadata on the way in, as every garden photo is, and shows in the Album beside them.
async def make_real(session: AsyncSession, garden: Garden, batch_id: int, file: UploadFile | None, now: datetime) -> MadeOut:
    item = await session.scalar(
        select(PantryItem).where(PantryItem.id == batch_id, PantryItem.garden_id == garden.id).with_for_update()
    )
    if item is None:
        raise HTTPException(404, "Batch not found.")
    if item.made_real_at is not None:
        raise HTTPException(409, "That batch is already marked as made for real.")
    item.made_real_at = now
    if file is None:
        await session.commit()
    else:
        async with stored_photo(file) as name:
            item.photo_path = name
            await session.commit()
    logger.info("[make_real] garden=%s item=%s photo=%s", garden.id, item.id, item.photo_path is not None)
    return made_out(item, ZoneInfo(garden.timezone))
