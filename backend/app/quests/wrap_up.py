import logging
from dataclasses import replace
from datetime import date, datetime, time
from zoneinfo import ZoneInfo

from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import CareLog, Garden, LogAction, Plant, Quest, QuestKind, QuestStatus, WeatherDay
from app.quests.economy import FROST_F, HEAT_F, RAIN_RESET_IN, WINDY_MPH
from app.quests.rules import DAY, whole
from app.quests.schemas import GrewOut, PickedTally, WrapUpOut
from app.season import season_start
from app.weather.client import DayWeather
from app.weather.figures import night_lows
from app.weather.service import stored_hours

logger = logging.getLogger(__name__)

EVENING_HOUR = 18
TRACE_IN = 0.02


# The day is summed up once nothing is left to answer: as soon as the last job is answered, or in the evening on a day
# that had no jobs. An evening with jobs still open waits for the care, so the card never calls the day quiet too soon.
def wrap_up_due(local: datetime, seen_on: date | None, answered: int, still_open: int) -> bool:
    if seen_on == local.date() or still_open:
        return False
    return answered > 0 or local.hour >= EVENING_HOUR


def forecast_line(day: DayWeather) -> str:
    if day.temp_min_f <= FROST_F:
        sky = "frost overnight"
    elif day.precip_in >= RAIN_RESET_IN:
        sky = "rain"
    elif day.precip_in >= TRACE_IN:
        sky = "a little rain"
    elif day.temp_max_f >= HEAT_F:
        sky = "hot"
    elif day.wind_gust_mph >= WINDY_MPH:
        sky = "windy"
    else:
        sky = "dry"
    return f"Tomorrow: {sky}, {whole(day.temp_max_f)}°F high and {whole(day.temp_min_f)}°F low."


async def read_wrap_up(session: AsyncSession, garden: Garden, now: datetime) -> WrapUpOut:
    zone = ZoneInfo(garden.timezone)
    local = now.astimezone(zone)
    today = local.date()
    tally = {
        row.status: row
        for row in await session.execute(
            select(Quest.status, func.count().label("count"))
            .join(Plant, Plant.id == Quest.plant_id)
            .where(Quest.garden_id == garden.id, Quest.day == today)
            .where(
                or_(
                    Quest.status == QuestStatus.done,
                    and_(Quest.status == QuestStatus.open, Plant.removed_at.is_(None)),
                )
            )
            .group_by(Quest.status)
        )
    }
    answered = tally[QuestStatus.done].count if QuestStatus.done in tally else 0
    still_open = tally[QuestStatus.open].count if QuestStatus.open in tally else 0
    # What today's quests have paid, which an undone answer keeps: `sync_quests` never rewrites a paid reward.
    earned = await session.scalar(
        select(func.coalesce(func.sum(Quest.reward_coins), 0))
        .where(Quest.garden_id == garden.id, Quest.day == today, Quest.paid, Quest.kind != QuestKind.project)
    )
    # A plant that grew twice today is named once, at its newest stage.
    grew = {
        row.plant_id: GrewOut(plant_id=row.plant_id, name=row.name, stage=row.note)
        for row in await session.execute(
            select(CareLog.plant_id, Plant.name, CareLog.note)
            .join(Plant, Plant.id == CareLog.plant_id)
            .where(CareLog.garden_id == garden.id, CareLog.action == LogAction.grew)
            .where(CareLog.created_at >= datetime.combine(today, time(), zone))
            .where(CareLog.created_at < datetime.combine(today + DAY, time(), zone))
            .order_by(CareLog.created_at, CareLog.id)
        )
    }
    picked = await session.execute(
        select(CareLog.plant_id, Plant.name, func.count().label("count"), func.sum(CareLog.amount).label("picked"))
        .join(Plant, Plant.id == CareLog.plant_id)
        .where(CareLog.garden_id == garden.id, CareLog.action == LogAction.picked)
        .where(CareLog.created_at >= datetime.combine(season_start(today), time(), zone))
        .group_by(CareLog.plant_id, Plant.name)
        .order_by(func.count().desc(), CareLog.plant_id)
    )
    tomorrow = (
        await session.execute(
            select(WeatherDay.day, WeatherDay.temp_min_f, WeatherDay.temp_max_f, WeatherDay.precip_in,
                   WeatherDay.wind_gust_mph)
            .where(WeatherDay.garden_id == garden.id, WeatherDay.day == today + DAY)
        )
    ).one_or_none()
    # Tomorrow's low is the night that starts tomorrow, as on the Weather sheet's Tomorrow row, where the hours cover it.
    lows = night_lows(await stored_hours(session, garden))
    return WrapUpOut(
        day=today,
        show=wrap_up_due(local, garden.wrap_up_on, answered, still_open),
        answered=answered,
        coins_earned=earned,
        xp_earned=earned,
        grew=list(grew.values()),
        picked=[PickedTally.model_validate(row, from_attributes=True) for row in picked],
        tomorrow=(
            forecast_line(replace(DayWeather(*tomorrow), temp_min_f=lows.get(today + DAY, tomorrow.temp_min_f)))
            if tomorrow
            else None
        ),
    )


async def mark_wrap_up_seen(session: AsyncSession, garden: Garden, now: datetime) -> None:
    today = now.astimezone(ZoneInfo(garden.timezone)).date()
    await session.execute(update(Garden).where(Garden.id == garden.id).values(wrap_up_on=today))
    logger.info("[wrap_up] garden=%s day=%s seen", garden.id, today)
