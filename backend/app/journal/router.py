import logging
from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.deps import current_garden, get_now, get_session
from app.garden.deps import get_plant
from app.journal.schemas import JournalOut
from app.journal.service import stories
from app.models import Area, Garden, Plant, Pot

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
    )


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
