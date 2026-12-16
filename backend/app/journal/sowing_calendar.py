import logging
import math
from collections.abc import Iterable, Mapping
from datetime import date, datetime, timedelta
from typing import Literal

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.catalogue.schemas import Days, Entry
from app.catalogue.service import get
from app.clock import garden_today
from app.garden.growth_model import middle
from app.journal.almanac import Frost, frost_years, midsummer
from app.models import Area, CareProfile, Garden, Plant, Pot
from app.weather.client import DayWeather
from app.weather.service import measured_here, stored_days

logger = logging.getLogger(__name__)

DAY = timedelta(days=1)

# `dated`: a settled half of the year held a frost. `none`: settled halves were measured and held no frost at all.
# `unknown`: no half has been measured through yet.
FrostState = Literal["dated", "none", "unknown"]


class FrostLine(BaseModel):
    """`measured` is the frost the calendar rests on, the latest last spring frost or the earliest first autumn frost
    of every settled year; `on` is the same day of the frost year carried into the calendar's season."""

    state: FrostState
    measured: date | None
    on: date | None


class SowingRow(BaseModel):
    """Indoor sowing counts back the catalogue's days to transplant from the day after the last frost. Direct sowing
    opens that day and closes when the catalogue's days to harvest, or to flower, would run past the first autumn
    frost; `short` says they already do on the day it opens."""

    key: str
    name: str
    scientific_name: str
    growing: bool
    sow_indoors: date | None
    transplant: date | None
    direct_from: date | None
    direct_until: date | None
    short: bool
    germinate_days: Days
    transplant_days: Days | None
    crop_days: Days | None
    crop: Literal["harvest", "flower"] | None
    sources: list[str]


class SowingCalendarOut(BaseModel):
    season: int
    spring: FrostLine
    autumn: FrostLine
    rows: list[SowingRow]


def settled(frosts: Iterable[tuple[int, Frost]], latitude: float) -> tuple[list[tuple[timedelta, date]], bool]:
    """Each settled frost with how far from its year's midsummer it fell, and whether any settled half held none."""
    held = [(year, frost.on) for year, frost in frosts if frost.state == "settled"]
    return [(on - midsummer(year, latitude), on) for year, on in held if on], any(on is None for _, on in held)


def frost_line(frosts: list[tuple[timedelta, date]], frost_free: bool, pick, latitude: float, season: int) -> FrostLine:
    if not frosts:
        return FrostLine(state="none" if frost_free else "unknown", measured=None, on=None)
    offset, measured = pick(frosts)
    return FrostLine(state="dated", measured=measured, on=midsummer(season, latitude) + offset)


def season_of(autumn: list[tuple[timedelta, date]], latitude: float, today: date) -> int:
    """The frost year still growing: its first autumn frost, or its midsummer where none is known, is yet to come."""
    end = min((offset for offset, _ in autumn), default=timedelta(0))
    return next(year for year in range(today.year - 1, today.year + 2) if midsummer(year, latitude) + end > today)


def before(day: date, days: Days | None) -> date | None:
    return None if days is None else day - timedelta(days=math.ceil(middle(days)))


def sowing_row(entry: Entry, growing: bool, spring: FrostLine, autumn: FrostLine) -> SowingRow | None:
    growth = entry.growth
    if growth is None or growth.germinate_days is None:
        return None
    crop_days, crop = (growth.harvest_days, "harvest") if growth.harvest_days else (growth.flower_days, "flower")
    opens = spring.on + DAY if spring.on else None
    closes = before(autumn.on, crop_days) if opens and autumn.on else None
    short = closes is not None and closes < opens
    return SowingRow(
        key=entry.key,
        name=entry.name,
        scientific_name=entry.scientific_name,
        growing=growing,
        sow_indoors=before(opens, growth.transplant_days) if opens else None,
        transplant=opens if opens and growth.transplant_days else None,
        direct_from=None if short else opens,
        direct_until=None if short else closes,
        short=short,
        germinate_days=growth.germinate_days,
        transplant_days=growth.transplant_days,
        crop_days=crop_days,
        crop=crop if crop_days else None,
        sources=growth.sources,
    )


def sowing_calendar(
    days: Mapping[date, DayWeather], growing: Iterable[str], latitude: float, today: date, planned: Entry | None = None
) -> SowingCalendarOut:
    """Dates only from frost halves measured through; a plant's dates come from the catalogue's sourced day counts.
    `planned` is one more catalogue plant he is thinking of growing."""
    years = frost_years({day: weather for day, weather in days.items() if day < today}, latitude, today)
    spring, spring_free = settled(((year.year, year.last_spring) for year in years), latitude)
    autumn, autumn_free = settled(((year.year, year.first_autumn) for year in years), latitude)
    season = season_of(autumn, latitude, today)
    last = frost_line(spring, spring_free, max, latitude, season)
    first = frost_line(autumn, autumn_free, min, latitude, season)
    grown = dict.fromkeys(growing)
    entries = [(entry, True) for key in grown if (entry := get(key))]
    if planned and planned.key not in grown:
        entries.append((planned, False))
    rows = [row for entry, mine in entries if (row := sowing_row(entry, mine, last, first))]
    return SowingCalendarOut(season=season, spring=last, autumn=first, rows=sorted(rows, key=lambda row: row.name))


async def read_sowing_calendar(
    session: AsyncSession, garden: Garden, now: datetime, planned: Entry | None = None
) -> SowingCalendarOut:
    today = garden_today(garden.timezone, now)
    days = await stored_days(session, garden, date.min, today - DAY, measured_here(garden))
    growing = await session.scalars(
        select(CareProfile.catalogue_key)
        .join(Plant, Plant.care_profile_id == CareProfile.id)
        .join(Pot, Pot.id == Plant.pot_id)
        .join(Area, Area.id == Pot.area_id)
        .where(
            Area.garden_id == garden.id,
            Plant.removed_at.is_(None),
            Pot.removed_at.is_(None),
            CareProfile.catalogue_key.is_not(None),
        )
        .distinct()
    )
    out = sowing_calendar(days, growing.all(), garden.latitude, today, planned)
    logger.info(
        "[read_sowing_calendar] garden=%s season=%s spring=%s autumn=%s rows=%s planned=%s",
        garden.id, out.season, out.spring.state, out.autumn.state, len(out.rows), planned and planned.key,
    )
    return out
