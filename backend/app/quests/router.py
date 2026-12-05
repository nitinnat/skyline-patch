from collections.abc import Mapping, Sequence
from datetime import date, datetime
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, Query, UploadFile
from sqlalchemy import RowMapping, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import current_garden, get_http, get_now, get_session
from app.garden.router import POTS, get_pot
from app.models import Area, Garden, Plant, Pot, Quest, QuestStatus
from app.quests.actions import add_pot_photo, attach_photo, complete_quest, pot_history, water_pot
from app.quests.economy import RAIN_RESET_IN
from app.quests.rules import DAY, rest_reason
from app.quests.schemas import ActionOut, CompleteIn, HistoryEntry, PhotoOut, PotPhotoOut, TodayOut, WaterIn
from app.quests.sync import sync_quests
from app.quests.titles import quest_title
from app.weather.client import DayWeather

router = APIRouter()

FROST_F, HEAT_F, WINDY_MPH = 32, 95, 30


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
        select(Area)
        .where(Area.garden_id == garden.id, Area.removed_at.is_(None))
        .order_by(Area.sort_order, Area.id)
        .options(POTS)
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


@router.post("/pots/{pot_id}/water", response_model=ActionOut)
async def water(
    pot_id: int,
    body: WaterIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> ActionOut:
    synced = await sync_quests(session, garden, now, http)
    result = await water_pot(session, garden, synced, pot_id, body, now)
    await session.commit()
    return result


@router.post("/quests/{quest_id}/complete", response_model=ActionOut)
async def complete(
    quest_id: int,
    body: CompleteIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> ActionOut:
    synced = await sync_quests(session, garden, now, http)
    result = await complete_quest(session, garden, synced, quest_id, body, now)
    await session.commit()
    return result


@router.post("/care-log/{log_id}/photo", response_model=PhotoOut)
async def add_photo(
    log_id: int,
    file: UploadFile,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> PhotoOut:
    photo_url = await attach_photo(session, garden, log_id, file)
    await session.commit()
    return PhotoOut(photo_url=photo_url)


@router.post("/pots/{pot_id}/photo", response_model=PotPhotoOut, status_code=201)
async def add_pot_photo_route(
    file: UploadFile,
    pot: Pot = Depends(get_pot),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> PotPhotoOut:
    result = await add_pot_photo(session, garden, pot, file, now)
    await session.commit()
    return result


@router.get("/pots/{pot_id}/history", response_model=list[HistoryEntry])
async def read_history(
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    pot: Pot = Depends(get_pot),
    session: AsyncSession = Depends(get_session),
) -> Sequence[RowMapping]:
    return await pot_history(session, pot.id, limit)
