import logging
import time
from collections.abc import Mapping
from dataclasses import asdict, replace
from datetime import date, datetime, time as day_time
from typing import Annotated
from zoneinfo import ZoneInfo

import httpx
from fastapi import APIRouter, Depends, Query, UploadFile
from sqlalchemy import and_, case, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.beds.spacing import crops
from app.beds.rules import next_water_on
from app.beds.store import bed_facts
from app.clock import garden_today
from app.deps import current_garden, get_http, get_now, get_session
from app.garden.deps import POTS, get_plant, get_pot
from app.garden.growth_model import expected_footing, expected_line
from app.ids import RowId
from app.journal.service import last_fed
from app.models import Area, CareLog, Category, Garden, LogAction, Plant, Pot, Quest, QuestKind, QuestStatus
from app.quests.actions import (
    add_pot_note, add_pot_photo, answer_all, answer_all_water, complete_quest, feed_pot, pot_history, undo_answers,
    water_pot,
)
from app.quests.economy import FROST_F, HEAT_F, RAIN_RESET_IN, WINDY_MPH
from app.quests.outlook import cold_crops, days_ahead
from app.quests.photos import stored_photo
from app.quests.rules import DAY, rest_reason, water_due
from app.quests.schemas import (
    ActionOut, AnswerAllOut, CompleteIn, FedIn, FedOut, HistoryEntry, NotedOut, NoteIn, OutlookOut, PotPhotoOut,
    TodayOut, UndoIn, UndoOut, WaterAllIn, WaterIn, WrapUpOut,
)
from app.quests.sync import load_pot_facts, sync_quests
from app.quests.titles import places_apart, quest_title
from app.quests.wrap_up import mark_wrap_up_seen, read_wrap_up
from app.weather.client import DayWeather
from app.weather.conditions import condition_for
from app.weather.figures import Coming, Reading, night_lows
from app.weather.service import OUTLOOK_DAYS, get_weather, stored_days, stored_hours

router = APIRouter()
logger = logging.getLogger(__name__)

def tonight_low(weather: Mapping[date, DayWeather], today: date, coming: Coming | None = None) -> float | None:
    """The low `coming` calls tonight's, or without the hours, today's low, as `headline` reads it."""
    if coming is None:
        return weather[today].temp_min_f if today in weather else None
    return next((night.value for night in coming.nights if night.when == "tonight"), None)


def headline(weather: Mapping[date, DayWeather], today: date, coming: Coming | None = None) -> str | None:
    if coming is None:
        nights = [
            Reading(weather[day].temp_min_f, when)
            for day, when in ((today, "tonight"), (today + DAY, "tomorrow night"))
            if day in weather
        ]
    else:
        nights = coming.nights
    for night in nights:
        if night.value <= FROST_F:
            return f"Frost {night.when}"
    if today not in weather:
        return None
    now = weather[today]
    if now.precip_in >= RAIN_RESET_IN:
        return "Rain today"
    if now.temp_max_f >= HEAT_F:
        return "Heat today"
    if coming is None:
        gust = now.wind_gust_mph
    else:
        gust = None if coming.gust is None else coming.gust.value
    if gust is not None and gust >= WINDY_MPH:
        return "Windy today"
    return None


@router.get("/today", response_model=TodayOut)
async def read_today(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> TodayOut:
    started = time.perf_counter()
    synced = await sync_quests(session, garden, now, http)
    await session.commit()
    areas = (await session.scalars(
        select(Area)
        .where(Area.garden_id == garden.id, Area.removed_at.is_(None))
        .order_by(Area.sort_order, Area.id)
        .options(POTS)
    )).all()
    planted = {
        pot.id: garden_today(garden.timezone, min(plant.created_at or pot.created_at for plant in pot.plants))
        for area in areas for pot in area.pots if pot.plants
    }
    start = datetime.combine(synced.today, day_time(), ZoneInfo(garden.timezone))
    watered_earlier = select(CareLog.id).where(
        CareLog.pot_id == Quest.pot_id, CareLog.quest_id == Quest.id,
        CareLog.action == LogAction.watered, CareLog.created_at < start
    ).exists()
    quests = (await session.execute(
        select(
            Quest.id, Quest.kind, Quest.pot_id, Quest.plant_id, Quest.reason, Quest.status,
            # A quest an undo reopened has paid, and offers nothing for a second answer.
            case((and_(Quest.paid, Quest.status == QuestStatus.open), 0), else_=Quest.reward_coins).label("reward_coins"),
            Quest.paid, Quest.check_back, Quest.cause, Quest.forecast, Plant.name.label("plant_name"),
            watered_earlier.label("watered_earlier"),
        )
        .join(Plant, Plant.id == Quest.plant_id)
        .where(Quest.garden_id == garden.id, Quest.day == synced.today, Quest.status != QuestStatus.expired)
        .where(Plant.removed_at.is_(None))
        .order_by(Quest.status != QuestStatus.open, Quest.id)
    )).all()
    fed = await last_fed(session, garden, [plant for area in areas for pot in area.pots for plant in pot.plants])
    beds = await bed_facts(session, garden)
    names = {pot_id: bed.name for pot_id, bed in beds.items()}
    places = places_apart((plant.id, plant.name, area.name) for area in areas for pot in area.pots for plant in pot.plants)
    payload = TodayOut.model_validate(
        {
            "garden": garden,
            "day": synced.today,
            "headline": headline(synced.weather, synced.today, synced.coming),
            "weather": synced.weather.get(synced.today),
            "tonight_low_f": tonight_low(synced.weather, synced.today, synced.coming),
            "areas": areas,
            "quests": [
                {
                    **row._asdict(),
                    "title": quest_title(
                        row.kind, row.plant_name, row.check_back, names.get(row.pot_id), places.get(row.plant_id)
                    ),
                }
                for row in quests
            ],
        }
    )
    backdated = {row.pot_id for row in quests if row.watered_earlier}
    resting = {pot.id: rest_reason(pot, synced.weather, synced.today) for pot in synced.pots}
    for pot in synced.pots:
        if pot.id in backdated and not resting[pot.id] and not water_due(pot, synced.weather, synced.today):
            resting[pot.id] = "Watered recently."
    forecast = synced.weather | await stored_days(session, garden, synced.today, synced.today + OUTLOOK_DAYS * DAY)
    next_water = {pot.id: next_water_on(pot, beds.get(pot.id), forecast, synced.today) for pot in synced.pots}
    outlooks = {plant.id: plant.outlook for pot in synced.pots for plant in pot.plants if plant.outlook}
    harvests = {plant.id: plant.harvest for pot in synced.pots for plant in pot.plants}
    for area in payload.areas:
        for pot in area.pots:
            # A pot another request added since the sync has no facts yet, and no plants to rest.
            pot.rest_reason = resting.get(pot.id)
            pot.next_water_on = next_water.get(pot.id)
            pot.planted_on = planted.get(pot.id)
            pot.last_fed_on = fed.get(pot.id)
            for plant in pot.plants:
                plant.harvest_now = harvests.get(plant.id)
                if plant.id in outlooks:
                    plant.expected = expected_line(
                        outlooks[plant.id], plant.stage, plant.category is Category.fruiting, synced.today
                    )
                    plant.expected_footing = expected_footing(outlooks[plant.id], plant.stage, synced.today)
    logger.info(
        "[read_today] garden=%s day=%s pots=%s quests=%s forecast_days=%s ms=%.0f",
        garden.id, synced.today, len(synced.pots), len(payload.quests), len(forecast),
        (time.perf_counter() - started) * 1000,
    )
    return payload


@router.get("/outlook", response_model=OutlookOut)
async def read_outlook(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> OutlookOut:
    """The forecast days after today and what each is likely to mean for the garden. It only informs: no quest is
    made from it and nothing is paid."""
    today = garden_today(garden.timezone, now)
    weather = await get_weather(session, garden, now, http, OUTLOOK_DAYS)
    await session.commit()
    pots = await load_pot_facts(session, garden, today, weather, growth=False)
    lows = night_lows(await stored_hours(session, garden))
    nights = {day: replace(found, temp_min_f=lows.get(day, found.temp_min_f)) for day, found in weather.items()}
    ahead = days_ahead(pots, await bed_facts(session, garden), nights, today)
    cold = cold_crops(crops(), weather, today)
    logger.info(
        "[read_outlook] garden=%s day=%s days=%s week_notes=%s notes=%s cold_crops=%s",
        garden.id, today, len(ahead.days), len(ahead.week), sum(len(day.notes) for day in ahead.days), len(cold),
    )
    return OutlookOut.model_validate(
        {
            "week": ahead.week,
            "days": [
                {
                    **asdict(day.weather),
                    "sky": None if day.weather.weather_code is None else condition_for(day.weather.weather_code),
                    "notes": day.notes,
                }
                for day in ahead.days
            ],
            "cold": cold,
        }
    )


@router.post("/pots/{pot_id}/water", response_model=ActionOut)
async def water(
    pot_id: RowId,
    body: WaterIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> ActionOut:
    synced = await sync_quests(session, garden, now, http)
    await session.commit()
    result = await water_pot(session, garden, synced, pot_id, body, now)
    await session.commit()
    return result


@router.post("/quests/protect/answer-all", response_model=AnswerAllOut)
async def shelter_all(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> AnswerAllOut:
    synced = await sync_quests(session, garden, now, http)
    await session.commit()
    result = await answer_all(session, garden, synced, QuestKind.protect, now)
    await session.commit()
    return result


@router.post("/quests/water/answer-all", response_model=AnswerAllOut)
async def water_all(
    body: WaterAllIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> AnswerAllOut:
    synced = await sync_quests(session, garden, now, http)
    await session.commit()
    result = await answer_all_water(session, garden, synced, body, now)
    await session.commit()
    return result


@router.post("/quests/{quest_id}/complete", response_model=ActionOut)
async def complete(
    quest_id: RowId,
    body: CompleteIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> ActionOut:
    synced = await sync_quests(session, garden, now, http)
    await session.commit()
    result = await complete_quest(session, garden, synced, quest_id, body, now)
    await session.commit()
    return result


@router.post("/answers/undo", response_model=UndoOut)
async def undo(
    body: UndoIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> UndoOut:
    result = await undo_answers(session, garden, body.log_ids, now)
    await session.commit()
    return result


@router.post("/pots/{pot_id}/photo", response_model=PotPhotoOut, status_code=201)
async def add_pot_photo_route(
    file: UploadFile,
    pot: Pot = Depends(get_pot),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> PotPhotoOut:
    async with stored_photo(file) as photo_path:
        result = await add_pot_photo(session, garden, pot.id, photo_path, file.size, now)
        await session.commit()
    return result


@router.post("/pots/{pot_id}/note", response_model=NotedOut, status_code=201)
async def add_pot_note_route(
    body: NoteIn,
    pot: Pot = Depends(get_pot),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> NotedOut:
    result = await add_pot_note(session, garden, pot, body.note, now)
    await session.commit()
    return result


@router.post("/pots/{pot_id}/fed", response_model=FedOut, status_code=201)
async def feed_route(
    body: FedIn,
    pot: Pot = Depends(get_pot),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> FedOut:
    result = await feed_pot(session, garden, pot, body.on, now)
    await session.commit()
    return result


@router.post("/plants/{plant_id}/photo", response_model=PotPhotoOut, status_code=201)
async def add_plant_photo_route(
    file: UploadFile,
    plant: Plant = Depends(get_plant),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> PotPhotoOut:
    async with stored_photo(file) as photo_path:
        result = await add_pot_photo(session, garden, plant.pot_id, photo_path, file.size, now, plant.id)
        await session.commit()
    return result


@router.get("/wrap-up", response_model=WrapUpOut)
async def read_wrap_up_route(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> WrapUpOut:
    return await read_wrap_up(session, garden, now)


@router.post("/wrap-up/seen", status_code=204)
async def mark_wrap_up_seen_route(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> None:
    await mark_wrap_up_seen(session, garden, now)
    await session.commit()


@router.get("/pots/{pot_id}/history", response_model=list[HistoryEntry])
async def read_history(
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    pot: Pot = Depends(get_pot),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> list[HistoryEntry]:
    return await pot_history(session, garden, pot.id, limit, now)
