import calendar
import logging
from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping
from datetime import date, datetime, timedelta
from statistics import fmean
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.models import CareLog, Garden, LogAction
from app.quests.economy import FROST_F, HEAT_F
from app.season import Season, season_on, season_start
from app.weather.client import DayWeather
from app.weather.service import measured_here, stored_days

logger = logging.getLogger(__name__)

ENOUGH_DAYS = 30
WEEK = 7
HALF_YEAR = timedelta(days=182)
RECORDED = (LogAction.watered, LogAction.sheltered)

# `settled`: every day the answer rests on was measured and its half of the year is over. `so_far`: the half is not
# over yet. `gaps`: the half is over, but days it rests on were never measured.
Settled = Literal["settled", "so_far", "gaps"]


class Frost(BaseModel):
    on: date | None
    state: Settled


class FrostYear(BaseModel):
    year: int
    last_spring: Frost
    first_autumn: Frost
    frost_free_days: int | None


class Month(BaseModel):
    start: date
    days: int
    of: int
    rain_in: float
    high_f: float
    low_f: float


class Week(BaseModel):
    start: date
    end: date
    high_f: float
    low_f: float


class SeasonRecord(BaseModel):
    season: Season
    start: date
    days: int
    rain_in: float
    frost_nights: int
    hot_days: int
    watered: int
    sheltered: int


class AlmanacOut(BaseModel):
    measured_days: int
    since: date | None
    enough: bool
    frosts: list[FrostYear]
    months: list[Month]
    hottest: Week | None
    coldest: Week | None
    seasons: list[SeasonRecord]


def frosty(day: DayWeather) -> bool:
    return day.temp_min_f <= FROST_F


def days_between(start: date, end: date) -> Iterable[date]:
    return (start + timedelta(days=n) for n in range((end - start).days))


def midsummer(year: int, latitude: float) -> date:
    """Where a frost year splits into its spring and autumn halves: about the warmest time of the year."""
    return date(year, 1, 15) if latitude < 0 else date(year, 7, 15)


def frost_state(days: Mapping[date, DayWeather], rests_on: Iterable[date], over: bool) -> Settled:
    if not over:
        return "so_far"
    return "settled" if all(day in days for day in rests_on) else "gaps"


def frost_year(days: Mapping[date, DayWeather], year: int, latitude: float, today: date) -> FrostYear:
    mid = midsummer(year, latitude)
    start, end = mid - HALF_YEAR, mid + HALF_YEAR
    spring = max((day for day in days_between(start, mid) if day in days and frosty(days[day])), default=None)
    autumn = min((day for day in days_between(mid, end) if day in days and frosty(days[day])), default=None)
    last_spring = Frost(on=spring, state=frost_state(days, days_between(spring or start, mid), mid <= today))
    first_autumn = Frost(
        on=autumn,
        state=frost_state(days, days_between(mid, autumn or end), autumn is not None or end <= today),
    )
    known = spring and autumn and last_spring.state == first_autumn.state == "settled"
    return FrostYear(
        year=year,
        last_spring=last_spring,
        first_autumn=first_autumn,
        frost_free_days=(autumn - spring).days - 1 if known else None,
    )


def frost_years(days: Mapping[date, DayWeather], latitude: float, today: date) -> list[FrostYear]:
    years = {
        year for day in days for year in (day.year - 1, day.year, day.year + 1)
        if midsummer(year, latitude) - HALF_YEAR <= day < midsummer(year, latitude) + HALF_YEAR
    }
    return [frost_year(days, year, latitude, today) for year in sorted(years, reverse=True)]


def months(days: Mapping[date, DayWeather]) -> list[Month]:
    by_month = defaultdict(list)
    for day, weather in days.items():
        by_month[day.replace(day=1)].append(weather)
    return [
        Month(
            start=start,
            days=len(held),
            of=calendar.monthrange(start.year, start.month)[1],
            rain_in=round(sum(day.precip_in for day in held), 2),
            high_f=round(fmean(day.temp_max_f for day in held), 1),
            low_f=round(fmean(day.temp_min_f for day in held), 1),
        )
        for start, held in sorted(by_month.items(), reverse=True)
    ]


def weeks(days: Mapping[date, DayWeather]) -> list[Week]:
    """Every run of seven measured days in a row."""
    return [
        Week(
            start=run[0],
            end=run[-1],
            high_f=round(fmean(days[day].temp_max_f for day in run), 1),
            low_f=round(fmean(days[day].temp_min_f for day in run), 1),
        )
        for run in (list(days_between(start, start + timedelta(days=WEEK))) for start in sorted(days))
        if all(day in days for day in run)
    ]


def season_records(
    days: Mapping[date, DayWeather], care: Iterable[tuple[date, LogAction]], latitude: float
) -> list[SeasonRecord]:
    weather, logged = defaultdict(list), defaultdict(Counter)
    for day, held in days.items():
        weather[season_start(day)].append(held)
    for day, action in care:
        logged[season_start(day)][action] += 1
    return [
        SeasonRecord(
            season=season_on(start, latitude),
            start=start,
            days=len(weather[start]),
            rain_in=round(sum(day.precip_in for day in weather[start]), 2),
            frost_nights=sum(frosty(day) for day in weather[start]),
            hot_days=sum(day.temp_max_f >= HEAT_F for day in weather[start]),
            watered=logged[start][LogAction.watered],
            sheltered=logged[start][LogAction.sheltered],
        )
        for start in sorted(weather.keys() | logged.keys(), reverse=True)
    ]


def almanac(
    days: Mapping[date, DayWeather], care: Iterable[tuple[date, LogAction]], latitude: float, today: date
) -> AlmanacOut:
    """What his measured days say. Under ENOUGH_DAYS of them it says nothing beyond how many there are."""
    measured = {day: weather for day, weather in days.items() if day < today}
    enough = len(measured) >= ENOUGH_DAYS
    every_week = weeks(measured) if enough else []
    return AlmanacOut(
        measured_days=len(measured),
        since=min(measured, default=None),
        enough=enough,
        frosts=frost_years(measured, latitude, today) if enough else [],
        months=months(measured) if enough else [],
        hottest=max(every_week, key=lambda week: week.high_f, default=None),
        coldest=min(every_week, key=lambda week: week.low_f, default=None),
        seasons=season_records(measured, care, latitude) if enough else [],
    )


async def read_almanac(session: AsyncSession, garden: Garden, now: datetime) -> AlmanacOut:
    today, zone = garden_today(garden.timezone, now), ZoneInfo(garden.timezone)
    days = await stored_days(session, garden, date.min, today - timedelta(days=1), measured_here(garden))
    care = [
        (at.astimezone(zone).date(), action)
        for at, action in await session.execute(
            select(CareLog.created_at, CareLog.action).where(
                CareLog.garden_id == garden.id, CareLog.action.in_(RECORDED)
            )
        )
    ]
    out = almanac(days, care, garden.latitude, today)
    logger.info(
        "[read_almanac] garden=%s measured_days=%s enough=%s frost_years=%s months=%s seasons=%s",
        garden.id, out.measured_days, out.enough, len(out.frosts), len(out.months), len(out.seasons),
    )
    return out
