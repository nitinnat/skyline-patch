import logging
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from itertools import pairwise
from statistics import median
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.clock import garden_today
from app.journal.almanac import SeasonRecord, season_records
from app.journal.report_cards import PlantCard, Timing, read_report_cards
from app.journal.service import OUTCOMES
from app.journal.tips import SEEN, every
from app.models import Area, CareLog, Garden, LogAction, Plant, Pot
from app.season import Season, season_on, season_start
from app.weather.service import measured_here, stored_days

logger = logging.getLogger(__name__)

# A lesson is drawn only from at least this many gaps between watering days, looked-at problems, or measured days
# in each season compared.
GAPS = 6
LOOKED = 3
SEASON_DAYS = 60
# How far apart two watering paces must be before they say anything.
APART = 1.5
RAIN_IN = 1.0
RAIN_SHARE = 0.25
DAYS_APART = 5
THREADS = (LogAction.noticed, *OUTCOMES)
SAID = {"earlier": "earlier than", "later": "later than"}
STEP = {"first_flower": "flowered", "first_harvest": "gave its first harvest"}

Kind = Literal["places", "pace", "timing", "looked", "weather"]


class Lesson(BaseModel):
    kind: Kind
    finding: str
    numbers: list[str]
    source: str | None = None


class LessonsOut(BaseModel):
    season: Season
    start: date
    lessons: list[Lesson]


@dataclass(frozen=True)
class PotRecord:
    place: str
    plant: str | None
    every_days: float | None
    watered: list[date]


def gaps(days: Iterable[date]) -> list[int]:
    return [(after - before).days for before, after in pairwise(sorted(set(days)))]


def times(ratio: float) -> str:
    halves = round(ratio * 2) / 2
    return {2: "twice", 3: "three times", 4: "four times"}.get(halves, f"{halves:g} times")


def season_name(start: date, latitude: float) -> str:
    name = season_on(start, latitude)
    return f"{name} {start.year} to {start.year + 1}" if start.month == 12 else f"{name} {start.year}"


def places(pots: Iterable[PotRecord], name: str) -> Lesson | None:
    """The place whose pots were watered quickest against the slowest, each from its pots' own gaps."""
    pooled = defaultdict(list)
    for pot in pots:
        pooled[pot.place] += gaps(pot.watered)
    paced = sorted((median(held), place, len(held)) for place, held in pooled.items() if len(held) >= GAPS)
    if len(paced) < 2 or paced[-1][0] / paced[0][0] < APART:
        return None
    (quick, place, _), (slow, other, _) = paced[0], paced[-1]
    return Lesson(
        kind="places",
        finding=f"Pots in the {place} needed water {times(slow / quick)} as often as those in the {other} in {name}.",
        numbers=[f"{at}: usually {every(pace)}, from {held} gaps between waterings" for pace, at, held in (paced[0], paced[-1])],
    )


def pace(pots: Iterable[PotRecord], name: str) -> Lesson | None:
    """The plant whose watering strayed furthest from the catalogue's interval."""
    found = [
        (max(measured / pot.every_days, pot.every_days / measured), measured, len(held), pot)
        for pot in pots
        if pot.plant and pot.every_days and len(held := gaps(pot.watered)) >= GAPS
        for measured in [median(held)]
    ]
    ratio, measured, held, pot = max(found, key=lambda each: each[0], default=(0, 0, 0, None))
    if not pot or ratio < APART:
        return None
    side = "more" if measured < pot.every_days else "less"
    return Lesson(
        kind="pace",
        finding=f"Your {pot.plant} needed water {times(ratio)} {side} often than the catalogue suggests in {name}.",
        numbers=[
            f"Watered usually {every(measured)}, from {held} gaps between waterings",
            f"The catalogue suggests {every(pot.every_days)}",
        ],
    )


def timing(cards: Iterable[PlantCard], start: date, end: date, name: str) -> Lesson | None:
    """A plant that flowered or gave its first harvest in the season outside the catalogue's days from sowing."""
    for card in cards:
        for step, when in (("first_flower", card.flowers), ("first_harvest", card.harvest)):
            if not (when.on and start <= when.on < end and when.against in SAID):
                continue
            return Lesson(
                kind="timing",
                finding=f"Your {card.plant.name} {STEP[step]} {when.days} days from sowing in {name}, "
                f"{SAID[when.against]} the {books(when)} the books give.",
                numbers=[f"Sown {when_on(card.sown_on)}", f"{STEP[step].capitalize()} {when_on(when.on)}"],
                source=card.sources[0] if card.sources else None,
            )
    return None


def books(when: Timing) -> str:
    low, high = when.books
    return f"{low} days" if low == high else f"{low} to {high} days"


def when_on(day: date) -> str:
    return f"{day:%b} {day.day}"


def looked(threads: Iterable[tuple[date, str, str | None]], start: date, end: date, name: str) -> Lesson | None:
    """How the problems he looked closer at in the season had turned out by the check-back."""
    answered = [(symptom, outcome) for day, symptom, outcome in threads if start <= day < end and outcome]
    if len(answered) < LOOKED:
        return None
    better = sum(outcome == "better" for _, outcome in answered)
    common = max(SEEN, key=lambda symptom: sum(seen == symptom for seen, _ in answered))
    return Lesson(
        kind="looked",
        finding=f"Of the {len(answered)} problems you looked closer at in {name}, {better} looked better by the check-back.",
        numbers=[
            f"{sum(outcome == kind for _, outcome in answered)} looked {kind}" for kind in ("better", "same", "worse")
        ]
        + [f"Most often seen: {SEEN[common]}"],
    )


def threads(logs: Iterable[tuple[int, date, LogAction, str | None]]) -> list[tuple[date, str, str | None]]:
    """Each problem noticed and how it was answered, paired as the journal pairs them: an answer goes to the plant's
    latest problem still open."""
    found, open_by = [], {}
    for owner, day, action, note in logs:
        if action is LogAction.noticed:
            found.append([day, note, None])
            open_by[owner] = found[-1]
        elif (thread := open_by.pop(owner, None)) is not None:
            thread[2] = OUTCOMES[action]
    return [(day, symptom, outcome) for day, symptom, outcome in found]


def weather(records: Iterable[SeasonRecord], start: date, latitude: float) -> Lesson | None:
    """The season against the same season a year before, when both were measured through most of their days."""
    by_start = {record.start: record for record in records}
    now, then = by_start.get(start), by_start.get(start.replace(year=start.year - 1))
    if not (now and then and now.days >= SEASON_DAYS and then.days >= SEASON_DAYS):
        return None
    this, last = season_name(now.start, latitude), season_name(then.start, latitude)
    rain = now.rain_in - then.rain_in
    if abs(rain) >= RAIN_IN and abs(rain) >= RAIN_SHARE * max(now.rain_in, then.rain_in):
        finding = (
            f"{this.capitalize()} brought {now.rain_in:.1f} in of rain, {abs(rain):.1f} in "
            f"{'more' if rain > 0 else 'less'} than {last}."
        )
    elif abs(hot := now.hot_days - then.hot_days) >= DAYS_APART:
        finding = (
            f"{this.capitalize()} had {now.hot_days} days at 95°F or more, {abs(hot)} "
            f"{'more' if hot > 0 else 'fewer'} than {last}."
        )
    elif abs(cold := now.frost_nights - then.frost_nights) >= DAYS_APART:
        finding = (
            f"{this.capitalize()} had {now.frost_nights} frost nights, {abs(cold)} "
            f"{'more' if cold > 0 else 'fewer'} than {last}."
        )
    else:
        return None
    return Lesson(
        kind="weather",
        finding=finding,
        numbers=[
            f"{name.capitalize()}: {record.days} days measured, {record.rain_in:.1f} in of rain, "
            f"{record.frost_nights} frost nights, {record.hot_days} days at 95°F or more"
            for name, record in ((this, now), (last, then))
        ],
    )


def lessons(
    start: date,
    latitude: float,
    pots: Iterable[PotRecord],
    cards: Iterable[PlantCard],
    looked_at: Iterable[tuple[date, str, str | None]],
    records: Iterable[SeasonRecord],
) -> LessonsOut:
    """Up to three findings from the season that began on `start`, each only from enough of his own records."""
    end, name = season_start(start + timedelta(days=100)), str(season_on(start, latitude))
    pots = list(pots)
    found = [
        places(pots, name),
        pace(pots, name),
        timing(cards, start, end, name),
        looked(looked_at, start, end, name),
        weather(records, start, latitude),
    ]
    return LessonsOut(season=season_on(start, latitude), start=start, lessons=[lesson for lesson in found if lesson][:3])


async def pot_records(session: AsyncSession, garden: Garden, start: date, end: date, zone: ZoneInfo) -> list[PotRecord]:
    """Each pot watered in the season, with its one kind of plant there through the season, if it had only one."""
    begin, until = (datetime.combine(day, datetime.min.time(), zone) for day in (start, end))
    watered = defaultdict(list)
    for pot_id, at in await session.execute(
        select(CareLog.pot_id, CareLog.created_at).where(
            CareLog.garden_id == garden.id,
            CareLog.action == LogAction.watered,
            CareLog.pot_id.is_not(None),
            CareLog.created_at >= begin,
            CareLog.created_at < until,
        )
    ):
        watered[pot_id].append(at.astimezone(zone).date())
    place = dict((await session.execute(select(Pot.id, Area.name).join(Area).where(Pot.id.in_(watered)))).all())
    grown = defaultdict(list)
    for plant in await session.scalars(
        select(Plant)
        .where(
            Plant.pot_id.in_(watered),
            or_(Plant.created_at.is_(None), Plant.created_at < until),
            or_(Plant.removed_at.is_(None), Plant.removed_at >= begin),
        )
        .options(selectinload(Plant.care_profile))
    ):
        grown[plant.pot_id].append(plant)
    return [
        PotRecord(
            place=place[pot],
            plant=plants[0].name if one else None,
            every_days=plants[0].care_profile.water_interval_days if one else None,
            watered=days,
        )
        for pot, days in watered.items()
        for plants in [grown[pot]]
        for one in [len({plant.care_profile_id for plant in plants}) == 1]
    ]


async def read_lessons(session: AsyncSession, garden: Garden, now: datetime) -> LessonsOut:
    """The lessons of the last season to have ended."""
    today, zone = garden_today(garden.timezone, now), ZoneInfo(garden.timezone)
    start = season_start(season_start(today) - timedelta(days=1))
    end, a_year_before = season_start(today), start.replace(year=start.year - 1)
    days = await stored_days(session, garden, a_year_before, end - timedelta(days=1), measured_here(garden))
    logs = await session.execute(
        select(CareLog.plant_id, CareLog.pot_id, CareLog.created_at, CareLog.action, CareLog.note)
        .where(
            CareLog.garden_id == garden.id,
            CareLog.action.in_(THREADS),
            CareLog.created_at >= datetime.combine(start, datetime.min.time(), zone),
        )
        .order_by(CareLog.created_at, CareLog.id)
    )
    out = lessons(
        start,
        garden.latitude,
        await pot_records(session, garden, start, end, zone),
        (await read_report_cards(session, garden, now)).plants,
        threads((plant or -pot, at.astimezone(zone).date(), action, note) for plant, pot, at, action, note in logs),
        season_records(days, [], garden.latitude),
    )
    logger.info(
        "[read_lessons] garden=%s season=%s start=%s lessons=%s",
        garden.id, out.season, out.start, [lesson.kind for lesson in out.lessons],
    )
    return out
