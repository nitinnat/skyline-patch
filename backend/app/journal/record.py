import logging
from collections import defaultdict
from collections.abc import Sequence
from datetime import date, datetime
from itertools import groupby
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel
from sqlalchemy import Date, Integer, Row, String, cast, func, literal_column, null, or_, select, tuple_, union_all
from sqlalchemy.dialects.postgresql import aggregate_order_by, distinct_on
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.garden.growth import grows
from app.garden.schemas import PlantLook
from app.journal.service import STAGE_LOGS
from app.kitchen.methods import BY_KEY
from app.kitchen.models import PantryItem
from app.models import Area, AreaKind, CareLog, Garden, LogAction, Plant, Pot, Stage
from app.quests.photos import photo_url
from app.quests.titles import apart, places_apart
from app.season import Season, season_on, season_start


logger = logging.getLogger(__name__)


class HarvestedPlant(PlantLook):
    id: int
    name: str
    variety: str | None
    stage: Stage


# `harvested` is a plant ended by its last harvest, as "Harvested the lot" does.
class Removal(BaseModel):
    on: date
    how: Literal["harvested", "cleared", "died"]


class Harvested(BaseModel):
    plant: HarvestedPlant
    place: str
    removed: Removal | None
    count: int
    picked: int | None
    first_on: date
    last_on: date


class SeasonHarvests(BaseModel):
    season: Season
    start: date
    plants: list[Harvested]


class FirstHarvest(BaseModel):
    name: str
    day: date


class YearHarvests(BaseModel):
    year: int
    plants: int
    harvests: int
    picked: int | None
    first: FirstHarvest
    seasons: list[SeasonHarvests]


class HarvestsOut(BaseModel):
    years: list[YearHarvests]


def removal(plant: Plant, last_harvest: datetime, zone: ZoneInfo) -> Removal | None:
    if plant.removed_at is None:
        return None
    how = "died" if plant.removed_reason == "died" else "harvested" if plant.removed_at == last_harvest else "cleared"
    return Removal(on=plant.removed_at.astimezone(zone).date(), how=how)


# What was counted, leaving out the picks that said no amount; None where none did.
def counted(days: Sequence[Row]) -> int | None:
    amounts = [day.picked for day in days if day.picked is not None]
    return sum(amounts) if amounts else None


def harvested(plant: Plant, area: Area, days: Sequence[Row], last_harvest: datetime, zone: ZoneInfo) -> Harvested:
    return Harvested(
        plant=HarvestedPlant.model_validate(plant),
        place=area.name,
        removed=removal(plant, last_harvest, zone),
        count=sum(day.count for day in days),
        picked=counted(days),
        first_on=days[0].day,
        last_on=days[-1].day,
    )


# Every harvest the gardener logged, whether its plant still grows or not: a calendar year at a time, newest first,
# and within it the seasons the harvests fell in. Only what the care log holds is counted: a pick that said how many
# adds to what was picked, and one that did not adds only to the harvests.
async def read_harvests(session: AsyncSession, garden: Garden) -> HarvestsOut:
    zone = ZoneInfo(garden.timezone)
    day = cast(func.timezone(garden.timezone, CareLog.created_at), Date).label("day")
    days = (
        await session.execute(
            select(
                CareLog.plant_id, day, func.count().label("count"), func.sum(CareLog.amount).label("picked"),
                func.min(CareLog.id).label("first_log"), func.max(CareLog.created_at).label("last_at"),
            )
            .where(CareLog.garden_id == garden.id, CareLog.action == LogAction.picked, CareLog.plant_id.is_not(None))
            .group_by(CareLog.plant_id, "day")
            .order_by("day", "first_log")
        )
    ).all()
    grown = {
        plant.id: (plant, area)
        for plant, area in await session.execute(
            select(Plant, Area)
            .join(Pot, Pot.id == Plant.pot_id)
            .join(Area, Area.id == Pot.area_id)
            .where(Plant.id.in_({row.plant_id for row in days}))
            .options(selectinload(Plant.care_profile))
        )
    }
    last_harvest = {row.plant_id: row.last_at for row in days}
    years = []
    for year, in_year in groupby(days, lambda row: row.day.year):
        in_year = list(in_year)
        seasons = []
        for start, in_season in groupby(in_year, lambda row: season_start(row.day)):
            by_plant = defaultdict(list)
            for row in in_season:
                by_plant[row.plant_id].append(row)
            seasons.append(
                SeasonHarvests(
                    season=season_on(start, garden.latitude),
                    start=start,
                    plants=[harvested(*grown[plant_id], rows, last_harvest[plant_id], zone) for plant_id, rows in by_plant.items()],
                )
            )
        years.append(
            YearHarvests(
                year=year,
                plants=len({row.plant_id for row in in_year}),
                harvests=sum(row.count for row in in_year),
                picked=counted(in_year),
                first=FirstHarvest(name=grown[in_year[0].plant_id][0].name, day=in_year[0].day),
                seasons=seasons[::-1],
            )
        )
    return HarvestsOut(years=years[::-1])


class Named(BaseModel):
    id: int
    name: str


class AlbumPhoto(BaseModel):
    id: int
    url: str
    thumb_url: str
    day: date
    stage: Stage | None
    plant: Named | None
    # A photo of a pot that held several plants at the time, named after them.
    pot: Named | None
    area: Named | None
    # A photo of a batch made in his real kitchen, by its method's name.
    batch: str | None


class PhotosOut(BaseModel):
    photos: list[AlbumPhoto]
    next_offset: int | None
    plants: list[Named]
    pots: list[Named]
    areas: list[Named]


def named(id: int | None, name: str | None) -> Named | None:
    return None if id is None else Named(id=id, name=name)


HELD_THEN = (
    Plant.pot_id == CareLog.pot_id,
    func.coalesce(Plant.created_at, literal_column("'-infinity'")) <= CareLog.created_at,
    or_(Plant.removed_at.is_(None), Plant.removed_at > CareLog.created_at),
)
# A photo is a plant's when it names the plant, or was taken of a pot that held that plant and no other at the time.
LONE_PLANT = select(func.min(Plant.id)).where(*HELD_THEN).having(func.count() == 1).correlate(CareLog).scalar_subquery()
# Otherwise it is its pot's, under the names of the plants the pot held then.
HELD_NAMES = (
    select(func.string_agg(Plant.name, aggregate_order_by(literal_column("', '"), Plant.id)))
    .where(*HELD_THEN)
    .correlate(CareLog)
    .scalar_subquery()
)


def photo_stage(row: Row) -> Stage | None:
    if row.before_action is LogAction.sown:
        return Stage.seedling
    if row.before_action is not None:
        return Stage(row.before_note) if row.before_note in Stage else None
    if row.after_note not in Stage:
        return None

    # Growth can skip stages. The next destination tells us the earlier stage only when one transition fits.
    after = Stage(row.after_note)
    grew = row.after_action is LogAction.grew
    possible = [stage for stage in Stage if stage is not after and grows(stage, after) == grew]
    return possible[0] if len(possible) == 1 else None


# Every photo the gardener took in the garden, newest first, whether its plant still grows or not.
async def read_photos(
    session: AsyncSession,
    garden: Garden,
    offset: int,
    limit: int,
    plant_id: int | None,
    pot_id: int | None,
    area_id: int | None,
) -> PhotosOut:
    logger.debug("[read_photos] garden=%s offset=%s limit=%s plant=%s pot=%s area=%s",
                 garden.id, offset, limit, plant_id, pot_id, area_id)
    zone = ZoneInfo(garden.timezone)
    nothing = null()
    shots = union_all(
        select(
            CareLog.id, CareLog.photo_path, CareLog.created_at, CareLog.plant_id.label("named_plant_id"),
            func.coalesce(CareLog.plant_id, LONE_PLANT).label("plant_id"), CareLog.pot_id,
            HELD_NAMES.label("pot_name"), Pot.area_id, cast(nothing, String).label("batch"),
        )
        .outerjoin(Pot, Pot.id == CareLog.pot_id)
        .where(CareLog.garden_id == garden.id, CareLog.action == LogAction.photo),
        # Photos of batches he made in his real kitchen, which belong to no plant or place.
        select(
            PantryItem.id, PantryItem.photo_path, PantryItem.made_real_at, cast(nothing, Integer),
            cast(nothing, Integer), cast(nothing, Integer), cast(nothing, String), cast(nothing, Integer),
            PantryItem.method,
        ).where(PantryItem.garden_id == garden.id, PantryItem.photo_path.is_not(None)),
    ).subquery()
    page = (
        select(
            shots, Plant.name.label("plant_name"), Plant.created_at.label("plant_created_at"),
            Area.name.label("area_name"), Area.kind.label("area_kind"),
        )
        .outerjoin(Plant, Plant.id == shots.c.plant_id)
        .outerjoin(Area, Area.id == shots.c.area_id)
        .order_by(shots.c.created_at.desc(), shots.c.id.desc())
        .offset(offset)
        .limit(limit + 1)
    )
    if plant_id is not None:
        page = page.where(shots.c.plant_id == plant_id)
    if pot_id is not None:
        page = page.where(shots.c.plant_id.is_(None), shots.c.pot_id == pot_id)
    if area_id is not None:
        page = page.where(shots.c.area_id == area_id)
    page = page.subquery()
    shot_order = tuple_(page.c.created_at, page.c.id)
    log_order = tuple_(CareLog.created_at, CareLog.id)
    history = (
        select(CareLog.action, CareLog.note)
        .where(CareLog.garden_id == garden.id, CareLog.plant_id == page.c.plant_id)
        .correlate(page)
    )
    moved_later = history.where(
        CareLog.action.in_((LogAction.potted_up, LogAction.planted_out)), log_order > shot_order,
    ).exists()
    # A tray's past occupants can include plants that have moved out or been split. A destination pot's
    # current occupant may have arrived after the photo. Keep the album's attribution, but don't infer a stage.
    named_photo = page.c.named_plant_id.is_not(None)
    stage_owner = or_(
        named_photo,
        (page.c.area_kind != AreaKind.nursery) & ~moved_later,
    )
    before = (
        history.where(CareLog.action.in_((*STAGE_LOGS, LogAction.sown)), log_order < shot_order)
        .order_by(CareLog.created_at.desc(), CareLog.id.desc())
        .limit(1)
        .lateral()
    )
    after = (
        history.where(CareLog.action.in_(STAGE_LOGS), log_order > shot_order)
        .order_by(CareLog.created_at, CareLog.id)
        .limit(1)
        .lateral()
    )
    rows = (
        await session.execute(
            select(
                page, before.c.action.label("before_action"), before.c.note.label("before_note"),
                after.c.action.label("after_action"), after.c.note.label("after_note"),
            )
            .select_from(
                page.outerjoin(before, stage_owner).outerjoin(
                    after, stage_owner & before.c.action.is_(None) & or_(named_photo, page.c.plant_created_at.is_not(None)),
                )
            )
            .order_by(page.c.created_at.desc(), page.c.id.desc())
        )
    ).all()
    plants = (
        await session.execute(
            select(Plant.id, Plant.name, Area.name)
            .outerjoin(Pot, Pot.id == Plant.pot_id)
            .outerjoin(Area, Area.id == Pot.area_id)
            .where(Plant.id.in_(select(shots.c.plant_id)))
            .order_by(func.lower(Plant.name), Plant.id)
        )
    ).all()
    places = places_apart(plants)
    shared = shots.c.plant_id.is_(None) & shots.c.pot_name.is_not(None)
    pots = await session.execute(
        select(shots.c.pot_id, shots.c.pot_name)
        .where(shared)
        .ext(distinct_on(shots.c.pot_id))
        .order_by(shots.c.pot_id, shots.c.created_at.desc())
    )
    areas = await session.execute(
        select(Area.id, Area.name).where(Area.id.in_(select(shots.c.area_id))).order_by(Area.sort_order, Area.id)
    )
    logger.debug("[read_photos] garden=%s returned=%s more=%s", garden.id, min(len(rows), limit), len(rows) > limit)
    return PhotosOut(
        photos=[
            AlbumPhoto(
                id=row.id,
                url=photo_url(row.photo_path),
                thumb_url=f"{photo_url(row.photo_path)}?thumb=1",
                day=row.created_at.astimezone(zone).date(),
                stage=photo_stage(row),
                plant=named(row.plant_id, row.plant_name),
                pot=named(row.pot_id, row.pot_name) if row.plant_id is None and row.pot_name else None,
                area=named(row.area_id, row.area_name),
                batch=row.batch and BY_KEY[row.batch].name,
            )
            for row in rows[:limit]
        ],
        next_offset=offset + limit if len(rows) > limit else None,
        plants=[Named(id=id, name=apart(name, places.get(id))) for id, name, _ in plants],
        pots=sorted((Named(id=id, name=name) for id, name in pots), key=lambda pot: (pot.name.lower(), pot.id)),
        areas=[Named(id=id, name=name) for id, name in areas],
    )
