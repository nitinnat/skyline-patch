import logging
from calendar import monthrange
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.journal.almanac import HALF_YEAR, frost_year, midsummer
from app.journal.on_this_day import FIRST
from app.journal.service import STAGE_LOGS
from app.models import CareLog, Garden, LogAction, Plant, Stage
from app.weather.service import measured_here, stored_days

logger = logging.getLogger(__name__)

Fact = Literal["first_harvest", "first_flower", "first_frost", "harvests"]


@dataclass(frozen=True)
class YearSummary:
    """One year from the garden's records: each plant's first harvest and first flower, the day of every harvest, and
    the first frost of the autumn that falls in the year, where every day up to it was measured."""

    firsts: dict[tuple[str, str], date]
    picked: tuple[date, ...]
    first_frost: date | None


class Comparison(BaseModel):
    """A fact both years hold. `change` is in days for a first (later is positive) and in harvests for the total
    (more is positive); `on` is this year's day of the first."""

    kind: Fact
    change: int
    name: str | None = None
    on: date | None = None


class YearOnYearOut(BaseModel):
    year: int
    to_date: date | None
    lines: list[Comparison]


def calendar_gap(this: date, last: date) -> int:
    """Days from last year's date, moved onto this year's calendar, to this one: a leap day moves to 28 February."""
    return (this - date(this.year, last.month, min(last.day, monthrange(this.year, last.month)[1]))).days


def compare(this: YearSummary, last: YearSummary, to_date: date | None = None) -> list[Comparison]:
    """The firsts and frost both years have, newest first, then the harvest count. With `to_date`, this year is still
    under way and its harvests count against last year's up to the same date."""
    lines = [
        Comparison(kind=kind, name=name, on=on, change=calendar_gap(on, last.firsts[kind, name]))
        for (kind, name), on in this.firsts.items()
        if (kind, name) in last.firsts
    ]
    if this.first_frost and last.first_frost:
        lines.append(Comparison(kind="first_frost", on=this.first_frost, change=calendar_gap(this.first_frost, last.first_frost)))
    lines.sort(key=lambda line: line.on, reverse=True)
    if this.picked and last.picked:
        then = [day for day in last.picked if to_date is None or calendar_gap(to_date, day) >= 0]
        lines.append(Comparison(kind="harvests", change=len(this.picked) - len(then)))
    return lines


async def year_summary(session: AsyncSession, garden: Garden, year: int, today: date) -> YearSummary:
    zone = ZoneInfo(garden.timezone)
    within = (
        CareLog.garden_id == garden.id,
        CareLog.created_at >= datetime.combine(date(year, 1, 1), time(), zone),
        CareLog.created_at < datetime.combine(date(year + 1, 1, 1), time(), zone),
    )
    firsts = await session.execute(
        select(Plant.name, FIRST, func.min(CareLog.created_at))
        .join(Plant, Plant.id == CareLog.plant_id)
        .where(
            *within,
            (CareLog.action == LogAction.picked) | (CareLog.action.in_(STAGE_LOGS) & (CareLog.note == Stage.blooming)),
        )
        .group_by(Plant.name, FIRST)
    )
    picked = await session.scalars(select(CareLog.created_at).where(*within, CareLog.action == LogAction.picked))
    mid = midsummer(year, garden.latitude)
    weather = await stored_days(session, garden, mid, min(mid + HALF_YEAR, today - timedelta(days=1)), measured_here(garden))
    frost = frost_year(weather, year, garden.latitude, today).first_autumn
    return YearSummary(
        firsts={(kind, name): at.astimezone(zone).date() for name, kind, at in firsts},
        picked=tuple(at.astimezone(zone).date() for at in picked),
        first_frost=frost.on if frost.state == "settled" else None,
    )


async def read_year_on_year(session: AsyncSession, garden: Garden, year: int, today: date) -> YearOnYearOut:
    to_date = today if year == today.year else None
    lines = compare(
        await year_summary(session, garden, year, today), await year_summary(session, garden, year - 1, today), to_date
    )
    logger.info("[read_year_on_year] garden=%s year=%s to_date=%s lines=%s", garden.id, year, to_date, len(lines))
    return YearOnYearOut(year=year, to_date=to_date, lines=lines)
