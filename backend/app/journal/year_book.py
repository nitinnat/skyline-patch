import logging
from collections import defaultdict
from collections.abc import Mapping
from datetime import date, datetime, time, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel
from sqlalchemy import ColumnElement, and_, extract, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.deps import current_garden, get_now, get_session
from app.farm.visitors import VISITORS
from app.journal.almanac import HALF_YEAR, frost_year, frosty, midsummer
from app.journal.firsts import SNOW, PlantDay, first_logged
from app.journal.record import YearHarvests, counted, read_harvests
from app.journal.service import STAGE_LOGS
from app.models import CareLog, Garden, LogAction, Sighting, Stage, WeatherDay
from app.projects.catalogue import PROJECTS
from app.projects.models import ProjectClaim
from app.weather.client import DayWeather
from app.weather.service import measured_here, stored_days

logger = logging.getLogger(__name__)
router = APIRouter()

TOP_CROPS = 6
BLOOMED = (CareLog.action.in_(STAGE_LOGS), CareLog.note == Stage.blooming)
# The care that makes a year of the garden's own: a sowing, a flowering or a harvest.
KEPT = or_(CareLog.action.in_((LogAction.sown, LogAction.picked)), and_(*BLOOMED))


class YearFirsts(BaseModel):
    sown: PlantDay | None
    flower: PlantDay | None
    harvest: PlantDay | None
    last_spring_frost: date | None
    first_autumn_frost: date | None
    first_snow: date | None


class Reading(BaseModel):
    on: date
    value: float


class YearWeather(BaseModel):
    days: int
    rain_in: float
    frost_nights: int
    hottest: Reading
    coldest: Reading
    wettest: Reading | None


class Crop(BaseModel):
    name: str
    harvests: int
    picked: int | None


class YearHarvest(BaseModel):
    plants: int
    harvests: int
    picked: int | None
    crops: list[Crop]


class Finished(BaseModel):
    key: str
    name: str
    on: date


class Visit(BaseModel):
    kind: str
    on: date


class YearBookOut(BaseModel):
    year: int
    so_far: bool
    firsts: YearFirsts
    harvest: YearHarvest | None
    weather: YearWeather | None
    projects: list[Finished]
    visitors: list[Visit]


class YearsOut(BaseModel):
    years: list[int]


async def recorded_years(session: AsyncSession, garden: Garden, today: date) -> list[int]:
    def year_of(at: ColumnElement) -> ColumnElement[int]:
        return func.distinct(extract("year", func.timezone(garden.timezone, at)))

    years = {
        *await session.scalars(select(year_of(CareLog.created_at)).where(CareLog.garden_id == garden.id, KEPT)),
        *await session.scalars(select(year_of(Sighting.first_seen_at)).where(
                Sighting.garden_id == garden.id, Sighting.first_seen_at.is_not(None)
            )),
        *await session.scalars(
            select(func.distinct(extract("year", ProjectClaim.claimed_on))).where(ProjectClaim.garden_id == garden.id)
        ),
        *await session.scalars(
            select(func.distinct(extract("year", WeatherDay.day))).where(
                WeatherDay.garden_id == garden.id, WeatherDay.day < today, measured_here(garden)
            )
        ),
    }
    return sorted((int(year) for year in years), reverse=True)


# The frosts that fell in the calendar year, whichever frost year they close or open, and only where every day they
# rest on was measured.
def year_weather(
    days: Mapping[date, DayWeather], year: int, latitude: float, today: date
) -> tuple[YearWeather | None, date | None, date | None, date | None]:
    frosts = [frost_year(days, each, latitude, today) for each in (year, year + 1)]
    spring = next(
        (f.last_spring.on for f in frosts if f.last_spring.state == "settled" and f.last_spring.on
         and f.last_spring.on.year == year),
        None,
    )
    autumn = next(
        (f.first_autumn.on for f in frosts if f.first_autumn.state == "settled" and f.first_autumn.on
         and f.first_autumn.on.year == year),
        None,
    )
    measured = [days[day] for day in sorted(days) if day.year == year]
    snow = next(
        (day.day for day in measured if day.day >= midsummer(year, latitude) and day.weather_code in SNOW), None
    )
    if not measured:
        return None, spring, autumn, snow
    wettest = max(measured, key=lambda day: day.precip_in)
    weather = YearWeather(
        days=len(measured),
        rain_in=round(sum(day.precip_in for day in measured), 2),
        frost_nights=sum(frosty(day) for day in measured),
        hottest=Reading(on=(hot := max(measured, key=lambda day: day.temp_max_f)).day, value=hot.temp_max_f),
        coldest=Reading(on=(cold := min(measured, key=lambda day: day.temp_min_f)).day, value=cold.temp_min_f),
        wettest=Reading(on=wettest.day, value=wettest.precip_in) if wettest.precip_in > 0 else None,
    )
    return weather, spring, autumn, snow


def year_harvest(record: YearHarvests | None) -> YearHarvest | None:
    if record is None:
        return None
    crops = defaultdict(list)
    for season in record.seasons:
        for row in season.plants:
            crops[row.plant.name].append(row)
    tallies = [
        Crop(name=name, harvests=sum(row.count for row in rows), picked=counted(rows)) for name, rows in crops.items()
    ]
    tallies.sort(key=lambda crop: (-crop.harvests, -(crop.picked or 0), crop.name))
    return YearHarvest(
        plants=record.plants, harvests=record.harvests, picked=record.picked, crops=tallies[:TOP_CROPS]
    )


# The book of one calendar year: its firsts, harvests, weather, finished projects and new visitors, every line from
# the garden's own records. Nothing is filled in where nothing was kept.
async def read_year_book(session: AsyncSession, garden: Garden, year: int, now: datetime) -> YearBookOut:
    today, zone = garden_today(garden.timezone, now), ZoneInfo(garden.timezone)
    start, end = datetime.combine(date(year, 1, 1), time(), zone), datetime.combine(date(year + 1, 1, 1), time(), zone)
    days = await stored_days(
        session, garden, midsummer(year, garden.latitude) - HALF_YEAR,
        min(midsummer(year + 1, garden.latitude) + HALF_YEAR, today - timedelta(days=1)), measured_here(garden),
    )
    weather, spring, autumn, snow = year_weather(days, year, garden.latitude, today)
    before = CareLog.created_at < end
    harvests = next((each for each in (await read_harvests(session, garden)).years if each.year == year), None)
    claims = await session.execute(
        select(ProjectClaim.key, ProjectClaim.claimed_on)
        .where(ProjectClaim.garden_id == garden.id, extract("year", ProjectClaim.claimed_on) == year)
        .order_by(ProjectClaim.claimed_on, ProjectClaim.id)
    )
    sightings = await session.execute(
        select(Sighting.kind, Sighting.first_seen_at)
        .where(Sighting.garden_id == garden.id, Sighting.first_seen_at >= start, Sighting.first_seen_at < end)
        .order_by(Sighting.first_seen_at, Sighting.kind)
    )
    book = YearBookOut(
        year=year,
        so_far=year == today.year,
        firsts=YearFirsts(
            sown=await first_logged(session, garden, start, zone, before, CareLog.action == LogAction.sown),
            flower=await first_logged(session, garden, start, zone, before, *BLOOMED),
            harvest=await first_logged(session, garden, start, zone, before, CareLog.action == LogAction.picked),
            last_spring_frost=spring,
            first_autumn_frost=autumn,
            first_snow=snow,
        ),
        harvest=year_harvest(harvests),
        weather=weather,
        projects=[Finished(key=key, name=PROJECTS[key].name, on=on) for key, on in claims if key in PROJECTS],
        visitors=[Visit(kind=kind, on=at.astimezone(zone).date()) for kind, at in sightings if kind in VISITORS],
    )
    logger.info(
        "[read_year_book] garden=%s year=%s measured_days=%s harvests=%s projects=%s visitors=%s",
        garden.id, year, weather and weather.days, book.harvest and book.harvest.harvests, len(book.projects),
        len(book.visitors),
    )
    return book


@router.get("/year-book", response_model=YearsOut)
async def year_book_years(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> YearsOut:
    return YearsOut(years=await recorded_years(session, garden, garden_today(garden.timezone, now)))


@router.get("/year-book/{year}", response_model=YearBookOut)
async def year_book(
    year: Annotated[int, Path(ge=1900, le=9998)],
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> YearBookOut:
    if year not in await recorded_years(session, garden, garden_today(garden.timezone, now)):
        raise HTTPException(404, "The garden kept nothing that year.")
    return await read_year_book(session, garden, year, now)
