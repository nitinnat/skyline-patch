from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Path
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import current_garden, get_now, get_session
from app.models import Garden
from app.projects.schemas import ClaimOut, GardenYearOut, ProjectOut
from app.projects.service import claim_project, garden_year, list_projects

router = APIRouter(prefix="/projects")


@router.get("", response_model=list[ProjectOut])
async def read_projects(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> list[ProjectOut]:
    return await list_projects(session, garden, now)


@router.get("/year", response_model=GardenYearOut)
async def read_garden_year(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> GardenYearOut:
    return await garden_year(session, garden)


@router.post("/{key}/claim", response_model=ClaimOut)
async def claim(
    key: Annotated[str, Path(max_length=40)],
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> ClaimOut:
    claimed = await claim_project(session, garden, key, now)
    await session.commit()
    return claimed
