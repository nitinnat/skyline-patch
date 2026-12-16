import logging
from collections.abc import Mapping
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from pydantic import BaseModel
from sqlalchemy import ColumnElement, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.garden.growth_model import around
from app.journal.almanac import frost_year, frosty, midsummer
from app.journal.service import STAGE_LOGS
from app.models import CareLog, FirstKind, Garden, LogAction, Plant, Stage, YearFirst
from app.quests.sync import load_pot_facts
from app.weather.client import DayWeather
from app.weather.conditions import CONDITIONS, Condition
from app.weather.service import measured_here, stored_days

logger = logging.getLogger(__name__)

SNOW = frozenset(CONDITIONS[Condition.snow])
# A first the farm missed by more than this passes without its moment; it stays on the calendar page all the same.
RECENT = timedelta(days=7)


class PlantDay(BaseModel):
    name: str
    on: date


class Bloom(PlantDay):
    around: str


class DueFirst(BaseModel):
    kind: FirstKind
    year: int
    on: date
    name: str | None


class FirstsOut(BaseModel):
    """The garden's firsts, all from its own records. Frost and snow are the cold season's, which turns at midsummer:
    `first_frost` and `first_snow` are this one's so far, and `last_first_frost` the one before's first frost, given
    only where every day up to it was measured. The flower and harvest are the calendar year's, and `bloom` is the
    soonest flowering the growth outlooks expect. `due` are the recent firsts whose farm moment has not played yet."""

    year: int
    first_frost: date | None
    first_snow: date | None
    last_first_frost: date | None
    first_flower: PlantDay | None
    first_harvest: PlantDay | None
    bloom: Bloom | None
    due: list[DueFirst]


def cold_season(today: date, latitude: float) -> int:
    return today.year if midsummer(today.year, latitude) <= today else today.year - 1


def weather_firsts(days: Mapping[date, DayWeather], latitude: float, today: date) -> tuple[date | None, ...]:
    season = cold_season(today, latitude)
    since = midsummer(season, latitude)
    measured = sorted(day for day in days if since <= day < today)
    before = frost_year(days, season - 1, latitude, today).first_autumn
    return (
        next((day for day in measured if frosty(days[day])), None),
        next((day for day in measured if days[day].weather_code in SNOW), None),
        before.on if before.state == "settled" else None,
    )


def due_firsts(happened: list[DueFirst], marked: set[tuple[FirstKind, int]], today: date) -> list[DueFirst]:
    return [first for first in happened if (first.kind, first.year) not in marked and today - first.on <= RECENT]


async def first_logged(
    session: AsyncSession, garden: Garden, since: datetime, zone: ZoneInfo, *where: ColumnElement[bool]
) -> PlantDay | None:
    row = (
        await session.execute(
            select(Plant.name, CareLog.created_at)
            .join(Plant, Plant.id == CareLog.plant_id)
            .where(CareLog.garden_id == garden.id, CareLog.created_at >= since, *where)
            .order_by(CareLog.created_at, CareLog.id)
            .limit(1)
        )
    ).first()
    return row and PlantDay(name=row.name, on=row.created_at.astimezone(zone).date())


async def read_firsts(session: AsyncSession, garden: Garden, now: datetime) -> FirstsOut:
    today, zone = garden_today(garden.timezone, now), ZoneInfo(garden.timezone)
    season = cold_season(today, garden.latitude)
    since = midsummer(season - 1, garden.latitude)
    days = await stored_days(session, garden, since, today - timedelta(days=1), measured_here(garden))
    first_frost, first_snow, last_first_frost = weather_firsts(days, garden.latitude, today)
    new_year = datetime.combine(today.replace(month=1, day=1), time(), zone)
    expected = [
        (plant.outlook.flowers_on, plant.name, plant.outlook)
        for pot in await load_pot_facts(session, garden, today, {})
        for plant in pot.plants
        if plant.outlook and plant.outlook.flowers_on and plant.outlook.flowers_on > today
        and plant.stage is not Stage.blooming
    ]
    soonest = min(expected, key=lambda bloom: bloom[0], default=None)
    first_flower = await first_logged(
        session, garden, new_year, zone, CareLog.action.in_(STAGE_LOGS), CareLog.note == Stage.blooming
    )
    first_harvest = await first_logged(session, garden, new_year, zone, CareLog.action == LogAction.picked)
    happened = [
        DueFirst(kind=kind, year=year, on=on, name=name)
        for kind, year, on, name in (
            (FirstKind.frost, season, first_frost, None),
            (FirstKind.snow, season, first_snow, None),
            (FirstKind.flower, today.year, first_flower and first_flower.on, first_flower and first_flower.name),
            (FirstKind.harvest, today.year, first_harvest and first_harvest.on, first_harvest and first_harvest.name),
        )
        if on
    ]
    marked = {
        (kind, year)
        for kind, year in await session.execute(
            select(YearFirst.kind, YearFirst.year).where(YearFirst.garden_id == garden.id)
        )
    }
    out = FirstsOut(
        year=today.year,
        first_frost=first_frost,
        first_snow=first_snow,
        last_first_frost=last_first_frost,
        first_flower=first_flower,
        first_harvest=first_harvest,
        bloom=soonest and Bloom(name=soonest[1], on=soonest[0], around=around(soonest[2], soonest[0], today)),
        due=due_firsts(happened, marked, today),
    )
    logger.info(
        "[read_firsts] garden=%s day=%s measured_days=%s frost=%s snow=%s flower=%s harvest=%s bloom=%s due=%s",
        garden.id, today, len(days), out.first_frost, out.first_snow, out.first_flower and out.first_flower.on,
        out.first_harvest and out.first_harvest.on, out.bloom and out.bloom.on,
        [f"{first.kind}-{first.year}" for first in out.due],
    )
    return out
