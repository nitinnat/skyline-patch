import logging
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.deps import current_garden, get_now, get_session
from app.garden.deps import get_plant
from app.journal.schemas import JournalOut, PickedOut, SymptomIn, SymptomOut
from app.journal.service import celebrated_by, noticed, stories
from app.models import Area, Category, Garden, LogAction, Plant, Pot
from app.quests.actions import add_log

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/plants/{plant_id}/journal", response_model=JournalOut)
async def read_journal(
    plant: Plant = Depends(get_plant),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> JournalOut:
    yard = await session.scalar(select(Area.name).join(Pot).where(Pot.id == plant.pot_id))
    story = (await stories(session, garden, [plant], now))[plant.id]
    return JournalOut(
        plant={
            "id": plant.id,
            "pot_id": plant.pot_id,
            "name": plant.name,
            "variety": plant.variety,
            "species": plant.care_profile.display_name,
            "stage": plant.stage,
            "yard": yard,
            "since": story.since,
        },
        photos=story.photos,
        milestones=story.milestones,
        totals=story.totals,
        threads=story.threads,
    )


@router.post("/plants/{plant_id}/symptoms", response_model=SymptomOut)
async def look_closer(
    body: SymptomIn,
    plant: Plant = Depends(get_plant),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> SymptomOut:
    log_id = await add_log(
        session, garden, now, pot_id=plant.pot_id, plant_id=plant.id, action=LogAction.noticed, note=body.symptom
    )
    result = SymptomOut(log_id=log_id, **noticed(plant, body.symptom, garden_today(garden.timezone, now)).model_dump())
    await session.commit()
    logger.info(
        "[look_closer] plant=%s symptom=%s log=%s check_back_on=%s",
        plant.id, body.symptom, result.log_id, result.check_back_on,
    )
    return result


# A harvest is counted, never paid: coins come only from quests.
@router.post("/plants/{plant_id}/picked", response_model=PickedOut)
async def pick(
    plant: Plant = Depends(get_plant),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> PickedOut:
    if plant.care_profile.category is not Category.fruiting:
        raise HTTPException(409, "Only a fruiting plant is picked.")
    log_id = await add_log(session, garden, now, pot_id=plant.pot_id, plant_id=plant.id, action=LogAction.picked)
    story = (await stories(session, garden, [plant], now))[plant.id]
    result = PickedOut(
        log_id=log_id,
        picked=story.totals.picked,
        milestone=celebrated_by(story, log_id),
        message=f"{plant.name}: {story.totals.picked} picked.",
    )
    await session.commit()
    logger.info("[picked] plant=%s log=%s picked=%s milestone=%s", plant.id, log_id, result.picked, result.milestone)
    return result


@router.post("/plants/{plant_id}/journal/seen", status_code=204)
async def mark_journal_seen(
    plant: Plant = Depends(get_plant),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> None:
    today = garden_today(garden.timezone, now)
    await session.execute(update(Plant).where(Plant.id == plant.id).values(journal_seen_on=today))
    await session.commit()
    logger.info("[journal] plant=%s day=%s seen", plant.id, today)
