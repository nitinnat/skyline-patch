from collections import defaultdict
from collections.abc import Sequence
from datetime import date, datetime
from itertools import groupby
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel
from sqlalchemy import Date, Row, cast, func, literal_column, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.garden.schemas import PlantLook
from app.models import Area, CareLog, Garden, LogAction, Plant, Pot, Stage
from app.quests.photos import photo_url
from app.season import Season, season_on, season_start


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
    first: FirstHarvest
    seasons: list[SeasonHarvests]


class HarvestsOut(BaseModel):
    years: list[YearHarvests]


def removal(plant: Plant, last_harvest: datetime, zone: ZoneInfo) -> Removal | None:
    if plant.removed_at is None:
        return None
    how = "died" if plant.removed_reason == "died" else "harvested" if plant.removed_at == last_harvest else "cleared"
    return Removal(on=plant.removed_at.astimezone(zone).date(), how=how)


def harvested(plant: Plant, area: Area, days: Sequence[Row], last_harvest: datetime, zone: ZoneInfo) -> Harvested:
    return Harvested(
        plant=HarvestedPlant.model_validate(plant),
        place=area.name,
        removed=removal(plant, last_harvest, zone),
        count=sum(day.count for day in days),
        first_on=days[0].day,
        last_on=days[-1].day,
    )


# Every harvest the gardener logged, whether its plant still grows or not: a calendar year at a time, newest first,
# and within it the seasons the harvests fell in. Only what the care log holds is counted.
async def read_harvests(session: AsyncSession, garden: Garden) -> HarvestsOut:
    zone = ZoneInfo(garden.timezone)
    day = cast(func.timezone(garden.timezone, CareLog.created_at), Date).label("day")
    days = (
        await session.execute(
            select(
                CareLog.plant_id, day, func.count().label("count"), func.min(CareLog.id).label("first_log"),
                func.max(CareLog.created_at).label("last_at"),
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
    plant: Named | None
    area: Named | None


class PhotosOut(BaseModel):
    photos: list[AlbumPhoto]
    next_offset: int | None
    plants: list[Named]
    areas: list[Named]


def named(id: int | None, name: str | None) -> Named | None:
    return None if id is None else Named(id=id, name=name)


# A photo is a plant's when it names the plant, or was taken of a pot that held that plant and no other at the time.
LONE_PLANT = (
    select(func.min(Plant.id))
    .where(
        Plant.pot_id == CareLog.pot_id,
        func.coalesce(Plant.created_at, literal_column("'-infinity'")) <= CareLog.created_at,
        or_(Plant.removed_at.is_(None), Plant.removed_at > CareLog.created_at),
    )
    .having(func.count() == 1)
    .correlate(CareLog)
    .scalar_subquery()
)


# Every photo the gardener took in the garden, newest first, whether its plant still grows or not.
async def read_photos(
    session: AsyncSession, garden: Garden, offset: int, limit: int, plant_id: int | None, area_id: int | None
) -> PhotosOut:
    zone = ZoneInfo(garden.timezone)
    shots = (
        select(
            CareLog.id, CareLog.photo_path, CareLog.created_at,
            func.coalesce(CareLog.plant_id, LONE_PLANT).label("plant_id"), Pot.area_id,
        )
        .outerjoin(Pot, Pot.id == CareLog.pot_id)
        .where(CareLog.garden_id == garden.id, CareLog.action == LogAction.photo)
        .subquery()
    )
    page = (
        select(shots, Plant.name.label("plant_name"), Area.name.label("area_name"))
        .outerjoin(Plant, Plant.id == shots.c.plant_id)
        .outerjoin(Area, Area.id == shots.c.area_id)
        .order_by(shots.c.created_at.desc(), shots.c.id.desc())
        .offset(offset)
        .limit(limit + 1)
    )
    if plant_id is not None:
        page = page.where(shots.c.plant_id == plant_id)
    if area_id is not None:
        page = page.where(shots.c.area_id == area_id)
    rows = (await session.execute(page)).all()
    plants = await session.execute(
        select(Plant.id, Plant.name).where(Plant.id.in_(select(shots.c.plant_id))).order_by(func.lower(Plant.name), Plant.id)
    )
    areas = await session.execute(
        select(Area.id, Area.name).where(Area.id.in_(select(shots.c.area_id))).order_by(Area.sort_order, Area.id)
    )
    return PhotosOut(
        photos=[
            AlbumPhoto(
                id=row.id,
                url=photo_url(row.photo_path),
                thumb_url=f"{photo_url(row.photo_path)}?thumb=1",
                day=row.created_at.astimezone(zone).date(),
                plant=named(row.plant_id, row.plant_name),
                area=named(row.area_id, row.area_name),
            )
            for row in rows[:limit]
        ],
        next_offset=offset + limit if len(rows) > limit else None,
        plants=[Named(id=id, name=name) for id, name in plants],
        areas=[Named(id=id, name=name) for id, name in areas],
    )
