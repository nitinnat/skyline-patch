from collections import defaultdict
from collections.abc import Sequence
from datetime import date, datetime
from itertools import groupby
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel
from sqlalchemy import Date, Row, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.garden.schemas import PlantLook
from app.models import Area, CareLog, Garden, LogAction, Plant, Pot, Stage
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
