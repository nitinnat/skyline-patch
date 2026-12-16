import logging
from datetime import datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.catalogue.propagation import Method
from app.clock import garden_today
from app.deps import current_garden, get_now, get_session
from app.garden.deps import get_plant
from app.models import CareLog, Garden, LogAction, Plant
from app.quests.actions import add_answer, can_undo, care_at, check_planted_by, earlier, lock_pots, on_day
from app.quests.schemas import FedOut, WateringDay

logger = logging.getLogger(__name__)
router = APIRouter()

ACTIONS: dict[Method, LogAction] = {
    "cutting": LogAction.cutting,
    "division": LogAction.divided,
    "seed": LogAction.seed_saved,
}
CARE: dict[Method, str] = {"cutting": "cutting", "division": "division", "seed": "seed saving"}
LOGGED: dict[Method, str] = {
    "cutting": "Logged a cutting from the {} {}.",
    "division": "Logged a division of the {} {}.",
    "seed": "Logged seed saved from the {} {}.",
}


class PropagatedIn(BaseModel):
    method: Method
    on: WateringDay | None = None


# A record of real propagation: one log per method, plant and garden day, paying nothing and asking for nothing.
@router.post("/plants/{plant_id}/propagated", response_model=FedOut, status_code=201)
async def propagated(
    body: PropagatedIn,
    plant: Plant = Depends(get_plant),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> FedOut:
    today = garden_today(garden.timezone, now)
    on = body.on or today
    at = care_at(garden, today, on, now, CARE[body.method])
    if plant.created_at:
        check_planted_by(garden, plant.created_at, on)
    await lock_pots(session, [plant.pot_id])
    action = ACTIONS[body.method]
    log_id = await session.scalar(
        select(CareLog.id).where(CareLog.plant_id == plant.id, CareLog.action == action, on_day(garden, on)).limit(1)
    )
    if log_id is None:
        log_id = await add_answer(session, garden, now, at, {}, pot_id=plant.pot_id, plant_id=plant.id, action=action)
    result = FedOut(
        log_id=log_id,
        can_undo=await can_undo(session, garden, log_id, now),
        message=LOGGED[body.method].format(plant.name, earlier(on, today)),
    )
    await session.commit()
    logger.info("[propagated] plant=%s method=%s on=%s log=%s", plant.id, body.method, on, log_id)
    return result
