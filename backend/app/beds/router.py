from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.beds.schemas import BedOut, CropOut, PlantingIn
from app.beds.service import plant_squares
from app.beds.spacing import crop_out, crops
from app.deps import current_garden, get_now, get_session
from app.ids import RowId
from app.models import Garden

router = APIRouter(prefix="/beds")


@router.get("/crops", response_model=list[CropOut])
def list_crops() -> list[dict[str, Any]]:
    return [crop_out(entry) for entry in crops()]


@router.post("/{decoration_id}/plantings", response_model=BedOut, status_code=201)
async def plant(
    decoration_id: RowId,
    body: PlantingIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> dict[str, Any]:
    return await plant_squares(session, garden, decoration_id, body, now)
