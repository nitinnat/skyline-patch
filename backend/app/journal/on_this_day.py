import logging
from calendar import isleap
from datetime import date, datetime, time
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel
from sqlalchemy import case, extract, func, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.journal.almanac import frost_year, midsummer
from app.journal.firsts import cold_season
from app.journal.service import STAGE_LOGS
from app.models import Area, CareLog, Garden, LogAction, Plant, Pot, Stage, WeatherDay
from app.quests.economy import FROST_F
from app.quests.photos import photo_url
from app.weather.service import measured_here, stored_days

logger = logging.getLogger(__name__)

MemoryKind = Literal["first_harvest", "first_flower", "picked", "planted_out", "sown", "photo", "first_frost"]
# A plant gives one memory a day, the first of these it has.
RANK: tuple[MemoryKind, ...] = ("first_harvest", "first_flower", "picked", "planted_out", "sown", "photo")
REMEMBERED = (LogAction.picked, *STAGE_LOGS, LogAction.planted_out, LogAction.sown, LogAction.photo)
FIRST = case((CareLog.action == LogAction.picked, "first_harvest"), else_="first_flower")


class Memory(BaseModel):
    kind: MemoryKind
    day: date
    years_ago: int
    name: str | None = None
    place: str | None = None
    picked: int | None = None
    low_f: float | None = None
    photo: str | None = None


class OnThisDayOut(BaseModel):
    memories: list[Memory]


def same_day(today: date) -> list[tuple[int, int]]:
    """Today's month and day, and 29 February on a 28 February that has no 29th after it."""
    leap_day = (today.month, today.day) == (2, 28) and not isleap(today.year)
    return [(today.month, today.day), *([(2, 29)] if leap_day else [])]


def remembered(log, firsts: dict[tuple[int, str], datetime]) -> MemoryKind | None:
    if log.action is LogAction.picked:
        return "first_harvest" if firsts[log.plant_id, "first_harvest"] == log.created_at else "picked"
    if log.action in STAGE_LOGS:
        blooming = log.note == Stage.blooming and firsts[log.plant_id, "first_flower"] == log.created_at
        return "first_flower" if blooming else None
    return log.action.value


def plant_memories(logs, firsts: dict[tuple[int, str], datetime], zone: ZoneInfo, today: date) -> list[Memory]:
    found: dict[tuple[date, int], Memory] = {}
    photos: dict[tuple[date, int], str] = {}
    for log in logs:
        day, kind = log.created_at.astimezone(zone).date(), remembered(log, firsts)
        if log.photo_path:
            photos[day, log.plant_id] = photo_url(log.photo_path)
        held = found.get((day, log.plant_id))
        if kind and (held is None or RANK.index(kind) < RANK.index(held.kind)):
            found[day, log.plant_id] = Memory(
                kind=kind, day=day, years_ago=today.year - day.year, name=log.name, place=log.place,
                picked=held and held.picked,
            )
        if log.action is LogAction.picked and log.amount is not None:
            memory = found[day, log.plant_id]
            memory.picked = (memory.picked or 0) + log.amount
    for key, memory in found.items():
        memory.photo = photos.get(key)
    return list(found.values())


async def first_frosts(session: AsyncSession, garden: Garden, days: list[tuple[int, int]], today: date) -> list[Memory]:
    """The days of an earlier year whose frost was the first of that autumn, every day before it measured."""
    frosts = await session.scalars(
        select(WeatherDay.day).where(
            WeatherDay.garden_id == garden.id, WeatherDay.day < today.replace(month=1, day=1),
            WeatherDay.temp_min_f <= FROST_F, tuple_(extract("month", WeatherDay.day), extract("day", WeatherDay.day)).in_(days),
            measured_here(garden),
        )
    )
    found = []
    for day in frosts:
        season = cold_season(day, garden.latitude)
        weather = await stored_days(session, garden, midsummer(season, garden.latitude), day, measured_here(garden))
        first = frost_year(weather, season, garden.latitude, today).first_autumn
        if first.on == day and first.state == "settled":
            found.append(Memory(kind="first_frost", day=day, years_ago=today.year - day.year, low_f=weather[day].temp_min_f))
    return found


async def read_on_this_day(session: AsyncSession, garden: Garden, now: datetime) -> OnThisDayOut:
    today, zone = garden_today(garden.timezone, now), ZoneInfo(garden.timezone)
    days = same_day(today)
    local = func.timezone(garden.timezone, CareLog.created_at)
    logs = (
        await session.execute(
            select(CareLog.plant_id, CareLog.action, CareLog.note, CareLog.amount, CareLog.photo_path,
                   CareLog.created_at, Plant.name, Area.name.label("place"))
            .join(Plant, Plant.id == CareLog.plant_id)
            .join(Pot, Pot.id == Plant.pot_id)
            .join(Area, Area.id == Pot.area_id)
            .where(
                CareLog.garden_id == garden.id,
                CareLog.action.in_(REMEMBERED),
                CareLog.created_at < datetime.combine(today.replace(month=1, day=1), time(), zone),
                tuple_(extract("month", local), extract("day", local)).in_(days),
            )
            .order_by(CareLog.created_at, CareLog.id)
        )
    ).all()
    plants = {log.plant_id for log in logs}
    firsts = {
        (plant_id, kind): at
        for plant_id, kind, at in await session.execute(
            select(CareLog.plant_id, FIRST, func.min(CareLog.created_at))
            .where(
                CareLog.garden_id == garden.id,
                CareLog.plant_id.in_(plants),
                (CareLog.action == LogAction.picked) | (CareLog.action.in_(STAGE_LOGS) & (CareLog.note == Stage.blooming)),
            )
            .group_by(CareLog.plant_id, FIRST)
        )
    } if plants else {}
    memories = plant_memories(logs, firsts, zone, today) + await first_frosts(session, garden, days, today)
    memories.sort(key=lambda memory: (memory.years_ago, (*RANK, "first_frost").index(memory.kind)))
    logger.info("[on_this_day] garden=%s day=%s logs=%s memories=%s", garden.id, today, len(logs), len(memories))
    return OnThisDayOut(memories=memories)
