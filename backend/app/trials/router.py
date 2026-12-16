from dataclasses import asdict
from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.beds.schemas import CropOut
from app.beds.spacing import spacing
from app.deps import current_garden, get_now, get_session
from app.ids import RowId
from app.models import Garden
from app.trials.schemas import TrialPlantingIn, TrialRecordOut
from app.trials.service import (
    clear_trial,
    end_trial,
    end_trials,
    sow_trial,
    start_trials,
    trial_plants,
    trial_records,
)

router = APIRouter(prefix="/trials")


@router.get("/plants", response_model=list[CropOut])
def list_trial_plants(q: Annotated[str, Query(max_length=60)] = "") -> list[dict[str, Any]]:
    return [{**entry.model_dump(), **asdict(spacing(entry))} for entry in trial_plants(q)]


@router.get("/records", response_model=list[TrialRecordOut])
async def list_trial_records(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> list[dict[str, Any]]:
    return await trial_records(session, garden)


@router.put("/{decoration_id}", status_code=204)
async def start(
    decoration_id: RowId,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> None:
    await start_trials(session, garden, decoration_id)


@router.delete("/{decoration_id}", status_code=204)
async def end(
    decoration_id: RowId,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> None:
    await end_trials(session, garden, decoration_id)


@router.post("/{decoration_id}/plantings", status_code=204)
async def sow(
    decoration_id: RowId,
    body: TrialPlantingIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> None:
    await sow_trial(session, garden, decoration_id, body, now)


@router.delete("/{decoration_id}/plantings/{trial_id}", status_code=204)
async def clear(
    decoration_id: RowId,
    trial_id: RowId,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> None:
    await clear_trial(session, garden, decoration_id, trial_id)


@router.post("/{decoration_id}/plantings/{trial_id}/end", status_code=204)
async def end_one(
    decoration_id: RowId,
    trial_id: RowId,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> None:
    await end_trial(session, garden, decoration_id, trial_id, now)
