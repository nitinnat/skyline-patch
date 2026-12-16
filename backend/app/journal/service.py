import logging
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import ColumnElement, CompoundSelect, Row, and_, func, literal_column, or_, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.clock import garden_today
from app.garden.growth import GROWTH
from app.journal.schemas import Celebrated, CareThread, CareTotals, JournalPhoto, Milestone
from app.journal.tips import care_tip
from app.models import CareLog, Category, Garden, LogAction, Plant, Stage, WeatherDay
from app.quests.economy import CHECK_BACK_DAYS, FROST_F
from app.quests.photos import photo_url
from app.weather.service import measured_here

logger = logging.getLogger(__name__)

WATERINGS = (50, 100)
RECENT_WATERINGS = 10
STAGE_LOGS = (LogAction.grew, LogAction.stage_changed)
MOVES = (LogAction.sheltered, LogAction.unsheltered)
CELEBRATED = ("first_flower", "first_fruit", "first_harvest")
OUTCOMES = {LogAction.looked_better: "better", LogAction.looked_same: "same", LogAction.looked_worse: "worse"}


@dataclass
class Story:
    since: date | None
    photos: list[JournalPhoto]
    milestones: list[Milestone]
    totals: CareTotals
    threads: list[CareThread]
    waterings: list[date]
    watered_on: list[date]
    sheltered_frosts: list[date]


@dataclass(frozen=True)
class Earlier:
    """What today's milestones need from the log before the rows `tell` is given, counted and not replayed."""

    since: date | None = None
    watered: int = 0
    harvests: int = 0


def stage_before(action: LogAction, stage: Stage) -> Stage:
    """A stage log records only where the plant went, so where it started is the step that move came from."""
    if action is LogAction.grew:
        return Stage.dormant if stage is Stage.seedling else GROWTH[GROWTH.index(stage) - 1]
    return Stage.growing if stage is Stage.dormant else GROWTH[GROWTH.index(stage) + 1]


def a_year_on(day: date) -> date:
    return date(day.year + 1, 3, 1) if (day.month, day.day) == (2, 29) else day.replace(year=day.year + 1)


def under_shelter(shelter: list[tuple[date, bool]], day: date) -> bool:
    """Whether the pot spent any part of `day` under shelter."""
    before = [inside for moved, inside in shelter if moved < day]
    return bool(before and before[-1]) or any(inside for moved, inside in shelter if moved == day)


def sheltered_through(shelter: list[tuple[date, bool]], frosts: Iterable[date]) -> list[date]:
    return [frost for frost in sorted(frosts) if under_shelter(shelter, frost)]


def noticed(plant: Plant, symptom: str, day: date, fed: date | None) -> CareThread:
    return CareThread(
        noticed_on=day,
        symptom=symptom,
        tip=care_tip(symptom, plant.name, plant.care_profile, fed and (day - fed).days),
        check_back_on=day + timedelta(days=CHECK_BACK_DAYS),
    )


def tell(
    plant: Plant, logs: Sequence[Row], frosts: set[date], today: date, zone: ZoneInfo, earlier: Earlier = Earlier()
) -> Story:
    stages = [log for log in logs if log.action in STAGE_LOGS]
    stage = stage_before(stages[0].action, Stage(stages[0].note)) if stages else plant.stage
    reached = {stage}
    photos, milestones, shelter, threads, waterings = [], [], [], [], []
    watered, harvests, picked = earlier.watered, earlier.harvests, None
    fed, feeds = None, 0
    for log in logs:
        day = log.created_at.astimezone(zone).date()
        match log.action:
            case LogAction.watered:
                watered += 1
                waterings.append(day)
                if watered == 1:
                    milestones.append(Milestone(kind="first_watered", day=day))
                if watered in WATERINGS:
                    milestones.append(Milestone(kind=f"waterings_{watered}", day=day))
            case LogAction.grew | LogAction.stage_changed:
                stage = Stage(log.note)
                if stage not in reached and (log.action is LogAction.grew or stage is Stage.dormant):
                    kind = "first_flower" if stage is Stage.blooming else "stage"
                    milestones.append(Milestone(kind=kind, day=day, stage=stage, log_id=log.id))
                reached.add(stage)
            case LogAction.sheltered | LogAction.unsheltered:
                shelter.append((day, log.action is LogAction.sheltered))
            case LogAction.picked:
                harvests += 1
                if log.amount is not None:
                    picked = (picked or 0) + log.amount
                if harvests == 1:
                    kind = "first_fruit" if plant.care_profile.category is Category.fruiting else "first_harvest"
                    milestones.append(Milestone(kind=kind, day=day, log_id=log.id))
            case LogAction.fed:
                fed, feeds = day, feeds + 1
            case LogAction.photo:
                photos.append(JournalPhoto(id=log.id, url=photo_url(log.photo_path), day=day, stage=stage))
            case LogAction.noticed:
                threads.append(noticed(plant, log.note, day, fed))
            case LogAction.looked_better | LogAction.looked_same | LogAction.looked_worse if (
                threads and threads[-1].outcome is None
            ):
                threads[-1].outcome, threads[-1].outcome_on = OUTCOMES[log.action], day
    for thread in threads:
        thread.photo = next((photo for photo in reversed(photos) if photo.day == thread.noticed_on), None)
    since = earlier.since or (logs[0].created_at.astimezone(zone).date() if logs else None)
    # No frost before the first move can have been spent under shelter, and there may be years of them.
    sheltered = sheltered_through(shelter, (day for day in frosts if shelter[0][0] <= day <= today)) if shelter else []
    if sheltered:
        milestones.append(Milestone(kind="frost", day=sheltered[0]))
    if since and a_year_on(since) <= today:
        milestones.append(Milestone(kind="year", day=a_year_on(since)))
    milestones.sort(key=lambda milestone: milestone.day)
    totals = CareTotals(watered=watered, sheltered=sum(inside for _, inside in shelter), photos=len(photos),
                        harvests=harvests, picked=picked, fed=feeds)
    return Story(
        since, photos, milestones, totals, threads, list(reversed(waterings[-RECENT_WATERINGS:])), waterings, sheltered
    )


# A log is a plant's when it names the plant, or names no plant and was made on its pot while the plant was in it:
# from its arrival there, its last move in or else when it was added, until it was removed (specs/picks). A removed
# plant's history stays with it, and a plant moved to another pot keeps the entries that name it.
Moved = aliased(CareLog)
MOVED_IN = (
    select(func.max(Moved.created_at))
    .where(Moved.plant_id == Plant.id, Moved.action.in_((LogAction.potted_up, LogAction.planted_out)))
    .correlate(Plant)
    .scalar_subquery()
)
NAMED = CareLog.plant_id == Plant.id
ON_ITS_POT = and_(
    CareLog.plant_id.is_(None),
    CareLog.pot_id == Plant.pot_id,
    # Not an OR with the missing date, so that the arrival bounds the index scan.
    CareLog.created_at >= func.coalesce(MOVED_IN, Plant.created_at, literal_column("'-infinity'")),
    CareLog.created_at < func.coalesce(Plant.removed_at, literal_column("'infinity'")),
)


OWNS = (NAMED, ON_ITS_POT)


def owned_logs(garden: Garden, plants: Iterable[Plant], *where: ColumnElement[bool]) -> CompoundSelect:
    """One select for each way of owning a log, so each reads its own index: `or_(*OWNS)` as the join would compare
    every log with every plant."""
    ids = [plant.id for plant in plants]
    return union_all(
        *(
            select(Plant.id.label("owner"), CareLog.id, CareLog.action, CareLog.note, CareLog.photo_path,
                   CareLog.amount, CareLog.created_at)
            .join(Plant, owns)
            .where(CareLog.garden_id == garden.id, Plant.id.in_(ids), *where)
            for owns in OWNS
        )
    ).order_by("created_at", "id")


async def logged_before(
    session: AsyncSession, plants: set[int], action: LogAction, start: datetime, most: int
) -> dict[int, int]:
    """How many logs of one kind each plant had before `start`, counting no more than `most` of each way of owning."""
    if not plants:
        return {}
    named, on_its_pot = (
        select(func.count())
        .select_from(
            select(CareLog.id)
            .where(owns, CareLog.action == action, CareLog.created_at < start)
            .limit(most)
            .correlate(Plant)
            .subquery()
        )
        .scalar_subquery()
        for owns in OWNS
    )
    return dict((await session.execute(select(Plant.id, named + on_its_pot).where(Plant.id.in_(plants)))).all())


async def last_fed(session: AsyncSession, garden: Garden, plants: Iterable[Plant]) -> dict[int, date]:
    """The day of the latest feed the plants own, by the pot each plant is in now."""
    feeds = owned_logs(garden, plants, CareLog.action == LogAction.fed).subquery()
    rows = await session.execute(
        select(Plant.pot_id, func.max(feeds.c.created_at)).join(Plant, Plant.id == feeds.c.owner).group_by(Plant.pot_id)
    )
    return {pot_id: garden_today(garden.timezone, at) for pot_id, at in rows}


async def frost_days(session: AsyncSession, garden: Garden) -> set[date]:
    return set(
        await session.scalars(
            select(WeatherDay.day).where(
                WeatherDay.garden_id == garden.id, WeatherDay.temp_min_f <= FROST_F, measured_here(garden)
            )
        )
    )


async def stories(session: AsyncSession, garden: Garden, plants: Sequence[Plant], now: datetime) -> dict[int, Story]:
    logs = defaultdict(list)
    for row in await session.execute(owned_logs(garden, plants)):
        logs[row.owner].append(row)
    frosts = await frost_days(session, garden)
    today, zone = garden_today(garden.timezone, now), ZoneInfo(garden.timezone)
    return {plant.id: tell(plant, logs[plant.id], frosts, today, zone) for plant in plants}


async def fresh_milestones(session: AsyncSession, garden: Garden, plants: Sequence[Plant], now: datetime) -> set[int]:
    """The plants `stories` would give a milestone dated today, told from today's rows. The log before today is
    counted, and replayed only where a milestone needs its order: the stages of a plant that changed stage today,
    and the shelter moves when today is a frost."""
    today, zone = garden_today(garden.timezone, now), ZoneInfo(garden.timezone)
    start = datetime.combine(today, time(), zone)
    unseen = [plant for plant in plants if plant.journal_seen_on != today]
    frosts = await frost_days(session, garden)
    recent = (await session.execute(owned_logs(garden, unseen, CareLog.created_at >= start))).all()

    def did(*actions: LogAction) -> set[int]:
        return {row.owner for row in recent if row.action in actions}

    replayed = [and_(CareLog.action.in_(STAGE_LOGS), Plant.id.in_(staged))] if (staged := did(*STAGE_LOGS)) else []
    if today in frosts:
        replayed.append(CareLog.action.in_(MOVES))
    older = (
        (await session.execute(owned_logs(garden, unseen, CareLog.created_at < start, or_(*replayed)))).all()
        if replayed
        else []
    )
    logs = defaultdict(list)
    for row in (*older, *recent):
        logs[row.owner].append(row)
    watered = await logged_before(session, did(LogAction.watered), LogAction.watered, start, WATERINGS[-1])
    harvests = await logged_before(session, did(LogAction.picked), LogAction.picked, start, 1)
    first_logs = await session.execute(
        select(
            Plant.id,
            func.least(*(select(func.min(CareLog.created_at)).where(owns).scalar_subquery() for owns in OWNS)),
        ).where(Plant.id.in_([plant.id for plant in unseen]))
    )
    since = {plant_id: first and first.astimezone(zone).date() for plant_id, first in first_logs}
    fresh = {
        plant.id
        for plant in unseen
        if any(
            milestone.day == today
            for milestone in tell(
                plant, logs[plant.id], frosts, today, zone,
                Earlier(since[plant.id], watered.get(plant.id, 0), harvests.get(plant.id, 0)),
            ).milestones
        )
    }
    logger.info("[milestones] garden=%s day=%s plants=%s fresh=%s", garden.id, today, len(unseen), sorted(fresh))
    return fresh


def celebrated_by(story: Story, log_id: int) -> Celebrated | None:
    """The milestone worth a celebration that this log, just made, gave the plant."""
    return next((m.kind for m in story.milestones if m.log_id == log_id and m.kind in CELEBRATED), None)
