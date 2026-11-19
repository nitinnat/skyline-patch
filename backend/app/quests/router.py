from collections.abc import Mapping
from datetime import date, datetime

import httpx
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import current_garden, get_http, get_now, get_session
from app.garden.router import POTS
from app.models import Area, Garden, Plant, Quest, QuestKind, QuestStatus
from app.quests.economy import RAIN_RESET_IN
from app.quests.rules import DAY, rest_reason
from app.quests.schemas import TodayOut
from app.quests.sync import sync_quests
from app.weather.client import DayWeather

router = APIRouter()

TITLES = {
    QuestKind.water: "Water the {}",
    QuestKind.protect: "Shelter the {}",
    QuestKind.bring_out: "Bring the {} back out",
    QuestKind.look_in: "Look in on the {}",
}
FROST_F, HEAT_F, WINDY_MPH = 32, 95, 30


def quest_title(kind: QuestKind, plant_name: str) -> str:
    return TITLES[kind].format(plant_name)


def headline(weather: Mapping[date, DayWeather], today: date) -> str | None:
    lows = [weather[day].temp_min_f for day in (today, today + DAY) if day in weather]
    if lows and min(lows) <= FROST_F:
        return "Frost tonight"
    if today not in weather:
        return None
    now = weather[today]
    if now.precip_in >= RAIN_RESET_IN:
        return "Rain today"
    if now.temp_max_f >= HEAT_F:
        return "Heat today"
    if now.wind_gust_mph >= WINDY_MPH:
        return "Windy today"
    return None


@router.get("/today", response_model=TodayOut)
async def read_today(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> TodayOut:
    synced = await sync_quests(session, garden, now, http)
    await session.commit()
    areas = await session.scalars(
        select(Area).where(Area.garden_id == garden.id).order_by(Area.sort_order, Area.id).options(POTS)
    )
    quests = await session.execute(
        select(
            Quest.id, Quest.kind, Quest.pot_id, Quest.plant_id, Quest.reason, Quest.reward_coins, Quest.status,
            Plant.name.label("plant_name"),
        )
        .join(Plant, Plant.id == Quest.plant_id)
        .where(Quest.garden_id == garden.id, Quest.day == synced.today, Quest.status != QuestStatus.expired)
        .where(Plant.removed_at.is_(None))
        .order_by(Quest.status != QuestStatus.open, Quest.id)
    )
    payload = TodayOut.model_validate(
        {
            "garden": garden,
            "day": synced.today,
            "headline": headline(synced.weather, synced.today),
            "weather": synced.weather.get(synced.today),
            "areas": areas.all(),
            "quests": [{**row._asdict(), "title": quest_title(row.kind, row.plant_name)} for row in quests],
        }
    )
    resting = {pot.id: rest_reason(pot, synced.weather, synced.today) for pot in synced.pots}
    for area in payload.areas:
        for pot in area.pots:
            # A pot another request added since the sync has no facts yet, and no plants to rest.
            pot.rest_reason = resting.get(pot.id)
    return payload
