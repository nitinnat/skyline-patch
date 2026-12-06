import logging
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import Row, and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.garden.growth import GROWTH
from app.journal.schemas import Celebrated, CareThread, CareTotals, JournalPhoto, Milestone
from app.journal.tips import care_tip
from app.models import CareLog, Garden, LogAction, Plant, Stage, WeatherDay
from app.quests.economy import CHECK_BACK_DAYS, FROST_F
from app.quests.photos import photo_url

logger = logging.getLogger(__name__)

WATERINGS = (50, 100)
STAGE_LOGS = (LogAction.grew, LogAction.stage_changed)
CELEBRATED = ("first_flower", "first_fruit")
OUTCOMES = {LogAction.looked_better: "better", LogAction.looked_same: "same", LogAction.looked_worse: "worse"}


@dataclass
class Story:
    since: date | None
    photos: list[JournalPhoto]
    milestones: list[Milestone]
    totals: CareTotals
    threads: list[CareThread]


def stage_before(action: LogAction, stage: Stage) -> Stage:
    """A stage log records only where the plant went, so where it started is the step that move came from."""
    if action is LogAction.grew:
        return Stage.dormant if stage is Stage.seedling else GROWTH[GROWTH.index(stage) - 1]
    return Stage.growing if stage is Stage.dormant else GROWTH[GROWTH.index(stage) + 1]


def a_year_on(day: date) -> date:
    return date(day.year + 1, 3, 1) if (day.month, day.day) == (2, 29) else day.replace(year=day.year + 1)


def frost_night(shelter: list[tuple[date, bool]], frosts: Iterable[date]) -> date | None:
    """The first frost day the pot spent any part of under shelter."""
    for frost in sorted(frosts):
        before = [inside for day, inside in shelter if day < frost]
        if (before and before[-1]) or any(inside for day, inside in shelter if day == frost):
            return frost
    return None


def noticed(plant: Plant, symptom: str, day: date) -> CareThread:
    return CareThread(
        noticed_on=day,
        symptom=symptom,
        tip=care_tip(symptom, plant.name, plant.care_profile),
        check_back_on=day + timedelta(days=CHECK_BACK_DAYS),
    )


def tell(plant: Plant, logs: Sequence[Row], frosts: set[date], today: date, zone: ZoneInfo) -> Story:
    stages = [log for log in logs if log.action in STAGE_LOGS]
    stage = stage_before(stages[0].action, Stage(stages[0].note)) if stages else plant.stage
    reached = {stage}
    photos, milestones, shelter, threads = [], [], [], []
    watered = picked = 0
    for log in logs:
        day = log.created_at.astimezone(zone).date()
        match log.action:
            case LogAction.watered:
                watered += 1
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
                picked += 1
                if picked == 1:
                    milestones.append(Milestone(kind="first_fruit", day=day, log_id=log.id))
            case LogAction.photo:
                photos.append(JournalPhoto(id=log.id, url=photo_url(log.photo_path), day=day, stage=stage))
            case LogAction.noticed:
                threads.append(noticed(plant, log.note, day))
            case LogAction.looked_better | LogAction.looked_same | LogAction.looked_worse if (
                threads and threads[-1].outcome is None
            ):
                threads[-1].outcome, threads[-1].outcome_on = OUTCOMES[log.action], day
    since = logs[0].created_at.astimezone(zone).date() if logs else None
    if frost := frost_night(shelter, (day for day in frosts if day <= today)):
        milestones.append(Milestone(kind="frost", day=frost))
    if since and a_year_on(since) <= today:
        milestones.append(Milestone(kind="year", day=a_year_on(since)))
    milestones.sort(key=lambda milestone: milestone.day)
    totals = CareTotals(watered=watered, sheltered=sum(inside for _, inside in shelter), photos=len(photos),
                        picked=picked)
    return Story(since, photos, milestones, totals, threads)


# A log is a plant's when it names the plant, or names no plant and was made on its pot since the plant arrived: a
# removed plant's history stays with it, and a plant moved to another pot keeps the entries that name it.
OWNS = or_(
    CareLog.plant_id == Plant.id,
    and_(
        CareLog.plant_id.is_(None),
        CareLog.pot_id == Plant.pot_id,
        or_(Plant.created_at.is_(None), CareLog.created_at >= Plant.created_at),
    ),
)


async def stories(session: AsyncSession, garden: Garden, plants: Sequence[Plant], now: datetime) -> dict[int, Story]:
    rows = await session.execute(
        select(Plant.id.label("owner"), CareLog.id, CareLog.action, CareLog.note, CareLog.photo_path,
               CareLog.created_at)
        .join(Plant, OWNS)
        .where(CareLog.garden_id == garden.id, Plant.id.in_([plant.id for plant in plants]))
        .order_by(CareLog.created_at, CareLog.id)
    )
    logs = defaultdict(list)
    for row in rows:
        logs[row.owner].append(row)
    frosts = set(
        await session.scalars(
            select(WeatherDay.day).where(WeatherDay.garden_id == garden.id, WeatherDay.temp_min_f <= FROST_F)
        )
    )
    today, zone = garden_today(garden.timezone, now), ZoneInfo(garden.timezone)
    return {plant.id: tell(plant, logs[plant.id], frosts, today, zone) for plant in plants}


async def fresh_milestones(session: AsyncSession, garden: Garden, plants: Sequence[Plant], now: datetime) -> set[int]:
    today = garden_today(garden.timezone, now)
    told = await stories(session, garden, [plant for plant in plants if plant.journal_seen_on != today], now)
    fresh = {plant_id for plant_id, story in told.items() if any(m.day == today for m in story.milestones)}
    logger.info("[milestones] garden=%s day=%s plants=%s fresh=%s", garden.id, today, len(told), sorted(fresh))
    return fresh


def celebrated_by(story: Story, log_id: int) -> Celebrated | None:
    """The milestone worth a celebration that this log, just made, gave the plant."""
    return next((m.kind for m in story.milestones if m.log_id == log_id and m.kind in CELEBRATED), None)
